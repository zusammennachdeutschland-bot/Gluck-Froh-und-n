#!/usr/bin/env python3
"""
Telegram mirror (Server 3) — Grain recordings -> per-group private Telegram channels.

WHAT IT DOES (hourly GitHub Actions job, fully self-sustained, NO AI in the
video pipeline — the automation alone creates channels, uploads and invites):
  1. Lists new Grain recordings (the source of truth for WHAT to upload).
  2. Confirms each recording is a finished session (CALENDAR/ZOOM-AWARE
     trigger — see confirm_session()): a recording only uploads when the
     session actually happened per the teacher's schedule/Zoom evidence.
  3. Resolves (or auto-creates) the group's private Telegram channel,
     turns Restrict Saving Content ON, and creates one per-family invite
     link (usage_limit=2).
  4. Downloads the mp4 via the existing Node download step
     (scripts/telegram-download.mjs -> grainMirrorCommon.downloadRecording)
     and uploads it with Telethon (MTProto user session — NOT a bot; the
     Bot API caps video uploads at 50 MB and lessons are 60-100 MB).
  5. Writes the message link to Firestore recording_mirrors/{grainId}
     (providers.telegram) so the parent portal can show a "Watch on
     Telegram" button, and the channel mapping to telegram_channels/.

DESIGN (from the integration study
~/workspace/research_notes/telegram-integration-study-20261206-1731/report.md):
  - One private channel per group: "🎓 Deutsch · <group name verbatim>".
  - Runner logs in AS the teacher's Telegram account (Telethon StringSession).
  - No secrets in code or logs. Logs never contain t.me links, invite
    links, channel ids or secrets (public repo — Actions logs are public).
  - Free only, forever. No Premium. Flood waits are honoured, never forced.

THIN WRAPPER: every Telegram call goes through TelegramGateway (one method
per Telethon call). To swap Telethon for another MTProto library later,
replace TelegramGateway only — the runner never touches Telethon directly.
Similarly every Firestore access goes through MirrorStore, and every Grain
access through GrainClient, so each side can be swapped independently.

SECRETS REQUIRED (GitHub repo Settings -> Secrets and variables -> Actions)
  TELEGRAM_API_ID          - api_id from https://my.telegram.org/apps
  TELEGRAM_API_HASH        - api_hash from https://my.telegram.org/apps
  TELEGRAM_SESSION_STRING  - Telethon StringSession (one-time login on the
                             teacher's own computer; the teacher pastes it
                             himself — never send it in chat/email)
  GRAIN_API_TOKEN          - Grain API token (same as the YouTube mirror)
  FIREBASE_SERVICE_ACCOUNT - Firebase service-account private key (full JSON)
  FIREBASE_DATABASE_ID     - Firestore database id (non-default database)

OPTIONAL SETTING (Firestore mirror_settings/provider):
  telegramEnabled (bool, default true) — set false to pause Telegram only.

OPTIONAL SETTING (env TELEGRAM_MIRROR_SINCE, ISO datetime):
  pilot floor — recordings starting before this instant are out of scope,
  in BOTH the Grain list window and the mirror-doc seed. Unset = no floor
  (current behaviour). Pilot value: 2026-12-04T00:00:00+02:00 — start
  from Friday Dec 4 only; Dec-3 recordings never re-enter through the
  7-day seed. A value that is not a valid ISO datetime fails the run
  loudly (exit 1) instead of silently scoping nothing.

EXIT CODES: 0 ok (including "nothing to do" and "paused by setting"),
1 usage/config error, 2 blocked by FloodWait (recorded in Firestore;
next run retries).
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

GRAIN_API_ORIGIN = "https://api.grain.com"
GRAIN_API_VERSION = "2026-10-01"
DEFAULT_FIREBASE_DATABASE_ID = (
    "ai-studio-remixgluckgerman-fc71e704-09a9-492f-82ad-623b4e7b445e"
)
OWNER_UID = "oGDnAuh9HMYRklNcfTmlGpkyT3r1"
MIRRORS_COLLECTION = "recording_mirrors"
MIRROR_SETTINGS_COLLECTION = "mirror_settings"
MIRROR_SETTINGS_DOC = "provider"
TELEGRAM_CHANNELS_COLLECTION = "telegram_channels"
SNAPSHOTS_COLLECTION = "parent_portal_snapshots"
CAIRO_TZ = ZoneInfo("Africa/Cairo")

LIST_WINDOW_HOURS = 48          # Grain list window (same as the YT mirror)
SEED_WINDOW_DAYS = 30           # mirror docs this old without Telegram are re-queued (N43: Grain retains recordings 30 days, so a held/failed recording must stay retryable until its Grain source expires — the old 7-day window froze held/failed/uploading chips forever)
SESSION_GRACE_MINUTES = 5       # a finished session must be >= 5 min old
SLOT_TOLERANCE_MINUTES = 15     # a recording may start this far off its published slot
MIRROR_SINCE_ENV = "TELEGRAM_MIRROR_SINCE"  # optional ISO pilot floor (see docstring)
UPLOADING_STALE_MINUTES = 30    # 'uploading' older than this is retried
MAX_UPLOADS_PER_RUN = 10        # hourly runs: ~40 lessons/week, 10 covers Fri+Sat catch-up
PART_1_MIN_SECONDS = 1800       # retained for compatibility; part detection uses the offset rule (S8-56), not duration
PART_2_START_OFFSET_MINUTES = 25  # part 2 starts this far after the scheduled time in its title (YT mirror loneRecordingPart)
CAPTION_MAX_CHARS = 1024
CHANNEL_TITLE_PREFIX = "🎓 Deutsch · "
CHANNEL_PHOTO_REL_PATH = "public/assets/brand/teacher-crest-logo.png"
CHANNEL_PHOTO_FALLBACK_REL_PATH = "public/assets/brand/teacher-crest-logo.webp"
# One Telegram chat folder per weekday (Arabic titles — the teacher's own
# navigation). Dialog filters are per-account: they show ONLY on the
# teacher's Telegram; parents never see them. A chat belongs in ONE
# custom folder: a group with lessons on two weekdays keeps the weekday
# of the recording that created its channel, and is never moved later.
WEEKDAY_FOLDERS = {
    "Friday": "الجمعة",
    "Saturday": "السبت",
    "Sunday": "الأحد",
    "Monday": "الاثنين",
    "Tuesday": "الثلاثاء",
    "Wednesday": "الأربعاء",
    "Thursday": "الخميس",
}
SUMMARY_MESSAGE_MAX_CHARS = 3500  # Telegram text cap is 4096; stay under it
SUMMARY_RETRY_LIMIT = 20          # pending summaries posted per run, oldest first
CHANNEL_ABOUT = (
    "Private Aufzeichnungen dieser Gruppe · Private lesson recordings for "
    "this group only. Bitte den Einladungslink nicht weitergeben. | "
    "Do not share the invite link."
)

TELETHON_VERSION_PIN = "telethon==1.45.0"  # GitHub archived 2026-02-21, moved to Codeberg


def log(msg: str) -> None:
    print(f"[telegram-mirror] {sanitize_log_text(msg)}", flush=True)


# ---------------------------------------------------------------------------
# Pure helpers — logging safety, dates, titles
# ---------------------------------------------------------------------------

def sanitize_log_text(text) -> str:
    """Strip anything that looks like a Telegram link/id or a secret.

    Invite links and t.me/c message links are access tokens — they must
    never appear in a public Actions log. Channel ids are stripped too.
    """
    out = str(text or "")
    # Team27: Grain token / bearer / telegram.me / Grain+Zoom access
    # links leaked (only t.me was stripped) into public Actions logs.
    out = re.sub(r"grain_pat_[A-Za-z0-9._~+/=-]+", "grain_pat_[REDACTED]", out, flags=re.I)
    out = re.sub(r"\bBearer\s+[A-Za-z0-9._~+/=-]+", "Bearer [REDACTED]", out, flags=re.I)
    out = re.sub(r"https?://(?:t\.me|telegram\.me|telegram\.dog)/[^\s\"']+", "[telegram-link]", out, flags=re.I)
    out = re.sub(r"\b(?:t\.me|telegram\.me|telegram\.dog)/[^\s\"']+", "[telegram-link]", out, flags=re.I)
    out = re.sub(r"\b[^\s\"']*grain\.(?:com|co)/[^\s\"']*", "[grain-url]", out, flags=re.I)
    out = re.sub(r"\b[^\s\"']*zoom(?:gov)?\.us/(?:j|my|w|s|rec|wc)/[^\s\"']*", "[zoom-url]", out, flags=re.I)
    out = re.sub(r"\b(zak|pwd|access_token)=[^\s&\"']+", r"\1=[redacted]", out, flags=re.I)
    # Credential-shaped values must never reach a public Actions log if a
    # Telethon/Firestore exception echoes its inputs. Redact labelled
    # secrets first, then very long token/session-shaped strings.
    out = re.sub(
        r"(?i)\b(session(?:_string)?|api_hash|api_id|password|token|secret)"
        r"(\s*[:=]\s*)[^\s,;\"']+",
        r"\1\2[redacted]",
        out,
    )
    out = re.sub(r"\b[A-Za-z0-9+/=_-]{80,}\b", "[redacted]", out)
    out = re.sub(r"-\d{10,}", "[channel-id]", out)
    out = re.sub(r"\b\d{10,}\b", "[id]", out)
    return out



# Round31: ONE recording-start parser, parity with
# src/shared/recordingStartTime.ts / grainMirrorCommon.mjs. Raw
# fromisoformat read epoch s/ms, numeric/Arabic strings and Firestore
# shapes as unparsable (pairing/sort/seed/ended broke) and let
# far-future poison sort newest. 0 = unknown. Naive = Cairo wall.
_MIN_START_MS = datetime(2000, 1, 1, tzinfo=timezone.utc).timestamp() * 1000
_START_ISO_RE = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})"
    r"(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?\s*"
    r"(Z|z|[+-]\d{2}(?::?\d{2})?)?)?$"
)


def _fold_start_digits(text: str) -> str:
    out = []
    for ch in text:
        code = ord(ch)
        if 0x0660 <= code <= 0x0669:
            out.append(str(code - 0x0660))
        elif 0x06F0 <= code <= 0x06F9:
            out.append(str(code - 0x06F0))
        elif 0xFF10 <= code <= 0xFF19:
            out.append(str(code - 0xFF10))
        else:
            out.append(ch)
    return "".join(out)


def _epoch_start_ms(n, now_ms: float) -> float:
    try:
        value = float(n)
    except (TypeError, ValueError):
        return 0.0
    if value != value or value in (float("inf"), float("-inf")) or value <= 0:
        return 0.0
    ms = round(value * 1000) if 1e9 <= value <= 4.2e9 else round(value)
    if ms < _MIN_START_MS or ms > now_ms + 30 * 24 * 3600_000:
        return 0.0
    return float(ms)


def _start_numeric_value(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v) if v == v and abs(v) != float("inf") else None
    if isinstance(v, str) and v.strip():
        t = _fold_start_digits(v.strip())
        if re.fullmatch(r"\d+(\.\d+)?", t):
            return float(t)
    return None


def parse_recording_start_ms(raw, now_ms: float | None = None) -> float:
    if now_ms is None:
        now_ms = datetime.now(timezone.utc).timestamp() * 1000
    if isinstance(raw, bool):
        return 0.0
    if isinstance(raw, (int, float)):
        return _epoch_start_ms(raw, now_ms)
    if isinstance(raw, datetime):
        return _epoch_start_ms(raw.timestamp() * 1000, now_ms)
    if isinstance(raw, dict):
        seconds = _start_numeric_value(raw.get("seconds"))
        if seconds is None:
            seconds = _start_numeric_value(raw.get("_seconds"))
        if seconds is not None and seconds > 0:
            nanos = _start_numeric_value(raw.get("nanoseconds"))
            if nanos is None:
                nanos = _start_numeric_value(raw.get("_nanoseconds")) or 0
            return _epoch_start_ms(seconds * 1000 + nanos / 1e6, now_ms)
        return 0.0
    if not isinstance(raw, str) or not raw.strip():
        return 0.0
    trimmed = _fold_start_digits(raw.strip())
    if re.fullmatch(r"\d+(\.\d+)?", trimmed):
        return _epoch_start_ms(float(trimmed), now_ms)
    m = _START_ISO_RE.match(trimmed)
    if not m:
        return 0.0
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    hour = int(m.group(4)) if m.group(4) else 0
    minute = int(m.group(5)) if m.group(5) else 0
    second = int(m.group(6)) if m.group(6) else 0
    frac_ms = int((m.group(7) + "000")[:3]) if m.group(7) else 0
    zone = m.group(8)
    try:
        wall = datetime(year, month, day, hour, minute, second, frac_ms * 1000)
    except ValueError:
        return 0.0
    if zone in ("Z", "z"):
        aware = wall.replace(tzinfo=timezone.utc)
    elif zone:
        sign = -1 if zone[0] == "-" else 1
        digits = zone[1:].replace(":", "")
        off_h = int(digits[:2])
        off_m = int(digits[2:4]) if len(digits) > 2 else 0
        if off_h > 14 or off_m > 59:
            return 0.0
        aware = wall.replace(
            tzinfo=timezone(sign * timedelta(hours=off_h, minutes=off_m))
        )
    else:
        aware = wall.replace(tzinfo=CAIRO_TZ)
    return _epoch_start_ms(aware.timestamp() * 1000, now_ms)


def normalize_recording_start_datetime(raw) -> str:
    ms = parse_recording_start_ms(raw)
    if not ms:
        return ""
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%S."
    ) + f"{int(ms) % 1000:03d}Z"


def cairo_date_string(iso_datetime) -> str:
    """YYYY-MM-DD in Africa/Cairo for a recording start (any shape)."""
    ms = parse_recording_start_ms(iso_datetime)
    if not ms:
        return ""
    return datetime.fromtimestamp(ms / 1000, CAIRO_TZ).strftime("%Y-%m-%d")


def cairo_weekday_time(iso_datetime) -> tuple[str, str]:
    """(English weekday name, HH:mm) in Africa/Cairo for a recording start."""
    ms = parse_recording_start_ms(iso_datetime)
    if not ms:
        return ("", "")
    d = datetime.fromtimestamp(ms / 1000, CAIRO_TZ)
    return (d.strftime("%A"), d.strftime("%H:%M"))


def _minutes_since_midnight(hhmm: str) -> int | None:
    """'HH:MM' -> minutes since midnight, or None when unparsable."""
    try:
        hours, minutes = str(hhmm or "").split(":")
        h, m = int(hours), int(minutes)
    except (ValueError, AttributeError):
        return None
    # Team27: "25:99" read as 1599 and could slot-match by accident.
    if not (0 <= h <= 23 and 0 <= m <= 59):
        return None
    return h * 60 + m


def slot_matches(weekday: str, hhmm: str, slots: set) -> bool:
    """Same-weekday published slot within SLOT_TOLERANCE_MINUTES of the
    recording's actual start. Grain's start_datetime is when the recording
    really began — a minute or two off the published slot is normal (the
    host starts the meeting/recording slightly early or late), so an
    exact-minute match holds real lessons (dry-run #1, 2026-12-06: Adam
    Ramy, Sat 21:00, held as schedule-unconfirmed although the slot
    (Saturday, 21:00) was published). ±15 min can never cross into the
    next slot: back-to-back lessons are >= 45 min apart (15 < 45/2)."""
    if not weekday or not hhmm:
        return False
    start_min = _minutes_since_midnight(hhmm)
    if start_min is None:
        return False
    _WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    for slot_weekday, slot_hhmm in slots:
        slot_min = _minutes_since_midnight(slot_hhmm)
        if slot_min is None:
            continue
        if slot_weekday == weekday:
            if abs(start_min - slot_min) <= SLOT_TOLERANCE_MINUTES:
                return True
        elif slot_weekday in _WEEK and weekday in _WEEK:
            # Team27: a 23:55 slot starting 00:05 next weekday (or a
            # 00:05 slot started 23:55 the night before) is within
            # tolerance across midnight — weekday equality held it.
            day_delta = (_WEEK.index(weekday) - _WEEK.index(slot_weekday)) % 7
            if day_delta == 1 and (start_min + 1440) - slot_min <= SLOT_TOLERANCE_MINUTES:
                return True
            if day_delta == 6 and (slot_min + 1440) - start_min <= SLOT_TOLERANCE_MINUTES:
                return True
    return False


def parse_mirror_since(value: str) -> datetime | None:
    """Pilot floor from TELEGRAM_MIRROR_SINCE (ISO datetime, e.g.
    2026-12-04T00:00:00+02:00). ''/unset -> None (no floor, current
    behaviour). A naive value is read as Cairo time (lessons run on
    Cairo time). Raises ValueError on garbage so a typo'd floor fails
    loudly instead of silently scoping nothing (or everything)."""
    value = str(value or "").strip()
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError(
            f"{MIRROR_SINCE_ENV} is not a valid ISO datetime: {value!r}"
        ) from None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=CAIRO_TZ)
    return dt


def _normalize_dashes(title: str) -> str:
    """Collapse the em-dash separator (" — ", U+2014) to the en-dash one
    (" – ", U+2013) so both title shapes parse the same way. Bare Grain
    titles carry no suffix at all; the suffixed titles are the video
    titles the YouTube/Dailymotion mirrors build ("{Grain title} — {date}
    — {part}", em-dash — cf. grainMirrorCommon PART_SUFFIX), which
    surface again in seeded mirror docs. Only the spaced separators are
    normalized — the hyphen-minus " - " inside the base title is
    untouched."""
    return str(title or "").replace(" — ", " – ")


_PART_ORDINALS = {"الأول": 1, "الثاني": 2, "الثالث": 3}
_ARABIC_INDIC = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def _positive_part(value) -> int | None:
    """Any positive part number (int or numeric string), else None.
    S8-129: part 4+ must survive round-trips, not collapse to 1/2."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value >= 1 else None
    text = str(value or "").strip().translate(_ARABIC_INDIC)
    if text.isdigit() and int(text) >= 1:
        return int(text)
    return None




def parse_part_marker(title: str) -> int | None:
    """The part number when the title carries the part suffix
    " – {date} – الجزء الأول/الثاني/الثالث/N" (either dash variant —
    see _normalize_dashes; S8-129: any positive N). The suffix is
    NEVER on a bare Grain title: it is appended by the
    YouTube/Dailymotion mirrors to their video titles
    (grainMirrorCommon partSuffix, em-dash), and only reaches this
    script through seeded mirror docs. None when the title carries no
    part marker (every bare Grain title, e.g. the Adam Ramy pilot
    title)."""
    parts = _normalize_dashes(title).split(" – ")
    if len(parts) < 2:
        return None
    tail = parts[-1].strip()
    if not tail.startswith("الجزء "):
        return None
    word = tail[len("الجزء "):].strip()
    if word in _PART_ORDINALS:
        return _PART_ORDINALS[word]
    return _positive_part(word)


def base_title(title: str) -> str:
    """Title without the " – {date} – {part}" suffix (either dash
    variant). NOTE: this is NOT a lesson identity — pair parts with
    sibling_key(), never with this: the "{Weekday} - {HH:mm} - {Group}"
    segment is the scheduled slot time, so part 1 and part 2 of one
    lesson normally share it, but the title alone still cannot tell two
    separate lessons of one group on one day apart."""
    return _normalize_dashes(title).split(" – ")[0].strip()


def find_part_siblings(recording: Recording, all_recordings: list[Recording]) -> list[Recording]:
    """Same Cairo day + same (normalized) group name, excluding self.
    Unlike find_siblings (full-title match), this pairs part 1 and part 2
    of one lesson, whose titles differ in the part word AND in the
    "{Weekday} - {HH:mm}" segment (each part carries its own start
    time)."""
    key = sibling_key(
        recording.group_name or parse_group_name_from_title(recording.title),
        recording.start_datetime,
    )
    if key is None:
        return []
    return [
        r for r in (all_recordings or [])
        if r.id != recording.id
        and sibling_key(
            r.group_name or parse_group_name_from_title(r.title),
            r.start_datetime,
        ) == key
    ]


_BAD_GROUP_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}")


_STANDARDIZED_WEEKDAYS = (
    "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
    "Saturday", "Sonntag", "Montag", "Dienstag", "Mittwoch",
    "Donnerstag", "Freitag", "Samstag",
)
_STANDARDIZED_TITLE_RE = re.compile(
    r"^(" + "|".join(_STANDARDIZED_WEEKDAYS) +
    r")\s*-\s*(\d{1,2}):(\d{2})\s*-\s*(.+)$",
    re.IGNORECASE,
)


def _strip_mirror_title_suffix(title: str) -> str:
    clean = _normalize_dashes(title).strip()
    # CROSS165-X4: JS/client strip hyphen-minus suffixes too — a
    # decorated "... - 2026-12-04" title uploaded to YouTube but was
    # terminally ignored here. Base must still be standardized.
    clean = re.sub(
        r"\s+[–-]\s+\d{4}-\d{2}-\d{2}(\s+[–-]\s+الجزء\s+\S+)?$",
        "", clean,
    )
    clean = re.sub(r"\s+[–-]\s+الجزء\s+\S+$", "", clean)
    return clean.strip()


def parse_standardized_title(title: str) -> tuple[str, str, str] | None:
    """(weekday, HH:mm, group) only for the app's standardized title.

    Abdo's rule (2026-12-17): bare names and every other nonstandard
    Grain title are terminally ignored by the mirrors — no Telegram
    upload, no channel guess, and no repeated held/retry queue entry.
    A decorated mirror-doc title counts only when removing its
    date/part suffix leaves the exact standardized base title.
    """
    match = _STANDARDIZED_TITLE_RE.match(_strip_mirror_title_suffix(title))
    if not match:
        return None
    hour, minute = int(match.group(2)), int(match.group(3))
    group = match.group(4).strip()
    if hour > 23 or minute > 59 or not group:
        return None
    # Team27 parity: punctuation-only / control-char group is junk,
    # never a real group (phantom channel named "-").
    if not any(ch.isalnum() for ch in group) or any(ord(ch) < 32 or ord(ch) == 127 for ch in group):
        return None
    # FIX165-G (30 P3): parity with JS/client parsers — a group
    # segment ending in "(Part N)" is nonstandard and terminally
    # ignored; accepting it uploaded to a phantom "G1 (Part 2)"
    # channel.
    if "الجزء" in group or _BAD_GROUP_DATE_RE.search(group):
        return None
    if re.search(r"\(Part \d+\)\s*$", group, re.IGNORECASE):
        return None
    return (match.group(1), f"{hour:02d}:{minute:02d}", group)


def is_standardized_title(title: str) -> bool:
    return parse_standardized_title(title) is not None


def parse_group_name_from_title(title: str) -> str:
    parsed = parse_standardized_title(title)
    return parsed[2] if parsed else ""

def normalize_name(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[_-]+", " ", str(name or "").strip().lower()))


def resolve_schedule_entry(group_name: str, schedule_view: dict):
    """Exact normalized schedule match only. Near-spelling guesses were
    removed with bare-name acceptance: a nonstandard title is ignored,
    and a standardized title must name its group exactly (normalization
    only folds case, underscores/hyphens and repeated spaces)."""
    key = normalize_name(group_name)
    return schedule_view.get(key) if key else None

def sibling_key(group_name: str, start_datetime: str) -> tuple[str, str] | None:
    """(normalized group name, Cairo date) — the lesson identity shared by
    part 1 and part 2 of one lesson. Grain titles carry each recording's
    own start time in the "{Weekday} - {HH:mm} - {Group}" segment, so
    only the parsed group name + the date is stable across both parts
    (live run #6 proved the base-title match never fires: part 1
    "Friday - 07:30 - ..." vs part 2 "Friday - 08:15 - ..."). None when
    the group or the date is unknowable."""
    group = normalize_name(group_name)
    day = cairo_date_string(start_datetime)
    if not group or not day:
        return None
    return (group, day)



def _is_bad_group_name(name: str) -> bool:
    """True when a parsed group name still carries a date/part suffix —
    i.e. the title parsers failed to strip it. A real group name never
    contains 'الجزء' or a date (live run #7: the seed parsed
    "Nour und Linda — 2026-12-04 — الجزء الثاني" as a group and created
    a phantom channel for it)."""
    text = str(name or "")
    return "الجزء" in text or bool(_BAD_GROUP_DATE_RE.search(text))


def _is_phantom_channel_signature(key: str, group_name: str) -> bool:
    """True when a telegram_channels doc looks like the run-#7 phantom:
    its key or stored group name still carries a date/part suffix. Real
    group channel names never contain either."""
    return _is_bad_group_name(key) or _is_bad_group_name(group_name)


def _cairo_minutes_of_day(iso_datetime) -> int:
    """Minutes since midnight in Africa/Cairo for a recording start, or -1."""
    ms = parse_recording_start_ms(iso_datetime)
    if not ms:
        return -1
    d = datetime.fromtimestamp(ms / 1000, CAIRO_TZ)
    return d.hour * 60 + d.minute


def _start_datetime_or_none(iso_datetime):
    """Aware datetime for a recording start (any shape), or None."""
    ms = parse_recording_start_ms(iso_datetime)
    if not ms:
        return None
    return datetime.fromtimestamp(ms / 1000, timezone.utc)


def part_by_marker_or_offset(recording: Recording) -> int:
    """Part 1 / 2 for the sibling decision. The part marker is
    authoritative when present — it only exists on the video titles the
    YouTube/Dailymotion mirrors build (seeded mirror docs), where the
    mirror already decided the part. Bare Grain titles carry no marker
    at all, so the YT mirror's lone-recording rule decides instead
    (grainMirrorCommon loneRecordingPart): a recording starting more
    than PART_2_START_OFFSET_MINUTES after the scheduled time parsed
    from its title is part 2, else part 1; no usable title time is
    part 1. The title time is the SCHEDULED slot time — part 1 and
    part 2 of one lesson share the identical title and differ only in
    startDatetime."""
    marker = parse_part_marker(recording.title)
    if marker is not None:
        return marker
    m = re.search(r" - (\d{1,2}):(\d{2}) - ", str(recording.title or ""))
    if not m:
        return 1
    scheduled = int(m.group(1)) * 60 + int(m.group(2))
    actual = _cairo_minutes_of_day(recording.start_datetime)
    if actual < 0:
        return 1
    offset = actual - scheduled
    # Cross-midnight part 2 (army20 #4): wrap a negative offset when
    # the wrapped value is a plausible segment offset.
    if offset < 0 and offset + 1440 <= 180:
        offset += 1440
    return 2 if offset > PART_2_START_OFFSET_MINUTES else 1


def _mirror_doc_part(doc: dict) -> int | None:
    """Stored part (any positive number, S8-129) of a mirror doc, from
    the top-level `part` field the YouTube/Dailymotion/Telegram writers
    store, else the provider entries. None when the doc carries no
    part anywhere."""
    if not isinstance(doc, dict):
        return None
    part = _positive_part(doc.get("part"))
    if part is not None:
        return part
    for provider in (doc.get("providers") or {}).values():
        if isinstance(provider, dict):
            part = _positive_part(provider.get("part"))
            if part is not None:
                return part
    return None


def slugify_group_key(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", normalize_name(name)).strip("-")
    if slug:
        if len(slug) <= 64:
            return slug
        # Review21: plain truncation collided long names differing
        # only after char 64 into one channel — keep a hash suffix.
        digest = hashlib.sha256(str(name or "").encode("utf-8")).hexdigest()[:8]
        return f"{slug[:55].rstrip('-')}-{digest}"
    # F34: a non-Latin-only name (e.g. Arabic-only) slugged to '' — the
    # old constant "unnamed-group" collided every such group into ONE
    # channel. Fall back to a stable per-name hash so distinct names get
    # distinct, stable keys.
    digest = hashlib.sha256(str(name or "").encode("utf-8")).hexdigest()[:8]
    return f"unnamed-{digest}"


def build_channel_title(group_name: str) -> str:
    return CHANNEL_TITLE_PREFIX + str(group_name or "").strip()


def build_caption(recording: "Recording", part: int) -> str:
    """Video caption (<=1024 chars). Date/time/part/duration only — never
    surnames, phones, addresses, schools, DOB or payment info."""
    date = cairo_date_string(recording.start_datetime)
    weekday, hhmm = cairo_weekday_time(recording.start_datetime)
    lines = [f"📹 Deutsch · {recording.group_name}"]
    if date and hhmm:
        lines.append(f"🗓 {date} · {hhmm}")
    elif date:
        lines.append(f"🗓 {date}")
    if _positive_part(part) is not None:
        # S8-129: "von 2" is only true for the usual two-part lesson.
        lines.append(f"Teil {part} von 2" if part in (1, 2) else f"Teil {part}")
    minutes = round((recording.duration_seconds or 0) / 60)
    if minutes > 0:
        lines.append(f"⏱ {minutes} Min")
    caption = "\n".join(lines)
    return caption[:CAPTION_MAX_CHARS]


def is_telegram_message_link(url: str) -> bool:
    return bool(re.match(r"^https://t\.me/c/\d+/\d+$", str(url or "").strip()))


def resolve_channel_photo_path(repo_root: Path) -> Path | None:
    """The teacher's logo for the channel photo, resolved relative to the
    repo root (the Actions checkout). PNG first; the .webp fallback if the
    PNG is ever missing. None when neither exists — the runner then skips
    the photo instead of failing (a missing logo must never block an
    upload)."""
    for rel in (CHANNEL_PHOTO_REL_PATH, CHANNEL_PHOTO_FALLBACK_REL_PATH):
        candidate = Path(repo_root) / rel
        if candidate.is_file():
            return candidate
    return None


def weekday_folder_title(weekday_en: str) -> str | None:
    """Arabic folder title for an English weekday name (as returned by
    cairo_weekday_time), or None for an unknown weekday."""
    return WEEKDAY_FOLDERS.get(str(weekday_en or "").strip())


def build_report_view(snapshots: list[dict]) -> dict[str, dict]:
    """First snapshot per group (keyed by NORMALIZED group name) — the
    runner's source for lesson summaries. All students in one group share
    the same lesson report, so any of their snapshots carries the same
    taught/homework text (only the per-student `done` flag differs, which
    the summary never uses)."""
    view: dict[str, dict] = {}
    for snap in snapshots:
        if not isinstance(snap, dict):
            continue
        group_name = str(snap.get("groupName") or "").strip()
        if not group_name:
            student = snap.get("student") or {}
            group_name = str(student.get("groupName") or "").strip()
        if not group_name:
            continue
        key = normalize_name(group_name)
        if key not in view:
            view[key] = snap
    return view


def find_lesson_summary(snapshot: dict | None, recording_date: str,
                        recording_id: str = "") -> tuple[str, str] | None:
    """(what-was-explained, homework) for THIS recording's lesson, from
    one published parent-portal snapshot — or None when the report is
    not there yet / incomplete / cannot be bound to this lesson.
    Never invents text: BOTH fields must be present and non-empty, and
    the homework row must match the recording's date exactly.

    Source fields (see parentPortalSnapshotPublisher.ts):
      - explained = snapshot `taught` — resolveTaughtTodayTopic, i.e.
        report.arabicTopicsExplained else lesson.topic; NEVER teacherNotes
        (teacher-private notes are leak-guarded out of snapshots).
      - homework = newest `openHomework` row whose `date` is the
        recording date, `writtenText` = report.arabicHomeworkRequired
        || report.homeworkDescription (placeholders are already
        skipped by the publisher).
    `taught` and the first homework row belong to the NEWEST reported
    lesson and carry no lesson id/time of their own, so they are only
    trusted for a recording of that newest lesson:
      - recordings[0] (newest lesson, part 1) must be on the recording
        date, as before;
      - S8-130: two lessons of one group on the SAME day used to mix
        (date-only matching posted the newer lesson's summary under
        the older video). When the snapshot's recordings carry this
        recording's Grain id, it must belong to the newest lesson's
        slot set (recordings[0], plus recordings[1] when that entry
        is its part-2 slot) — an older same-day lesson gets no
        summary from this snapshot. When the id is absent (legacy
        snapshot / slot without a Grain id), any same-day ambiguity
        signal — 2+ taughtHistory entries or 2+ homework rows on the
        date — also blocks the summary rather than guessing.
    The summary stays unposted until a later run can prove the match
    (the retry pass re-checks every run); only what-was-explained +
    homework are ever returned, never attendance/grades/payment."""
    if not isinstance(snapshot, dict) or not recording_date:
        return None
    taught = str(snapshot.get("taught") or "").strip()
    if not taught:
        return None
    homework_rows = [
        row for row in (snapshot.get("openHomework") or [])
        if isinstance(row, dict)
        and str(row.get("date") or "") == recording_date
        and str(row.get("writtenText") or "").strip()
    ]
    if not homework_rows:
        return None
    homework = str(homework_rows[0].get("writtenText") or "").strip()
    recordings = [
        r for r in (snapshot.get("recordings") or []) if isinstance(r, dict)
    ]
    if not recordings:
        return None
    if str(recordings[0].get("date") or "") != recording_date:
        return None
    # Newest lesson's slot set: part 1, plus its part-2 entry (the
    # publisher appends part 2 right after part 1, title-suffixed).
    newest_ids = set()
    first_id = str(recordings[0].get("grainRecordingId") or "").strip()
    if first_id:
        newest_ids.add(first_id)
    if len(recordings) > 1:
        second = recordings[1]
        second_id = str(second.get("grainRecordingId") or "").strip()
        if (
            second_id
            and str(second.get("date") or "") == recording_date
            and str(second.get("title") or "").strip().endswith("الجزء الثاني")
        ):
            newest_ids.add(second_id)
    rid = str(recording_id or "").strip()
    known_ids = {
        str(r.get("grainRecordingId") or "").strip()
        for r in recordings
    } - {""}
    if rid and rid in known_ids:
        # Bound by Grain id: only the newest lesson may use `taught`.
        if rid not in newest_ids:
            return None
    else:
        # Unbound: refuse when the day is ambiguous (two reported
        # lessons / two homework rows on the same date).
        taught_same_day = [
            e for e in (snapshot.get("taughtHistory") or [])
            if isinstance(e, dict)
            and str(e.get("date") or "") == recording_date
            and str(e.get("text") or "").strip()
        ]
        if len(taught_same_day) > 1 or len(homework_rows) > 1:
            return None
    return (taught, homework)

def build_summary_message(group_name: str, recording_date: str,
                          taught: str, homework: str) -> str:
    """ONE short Arabic message, posted under the video. ONLY what was
    explained + the homework — the builder never receives attendance,
    evaluation, grades or payment data, so none of it can leak in."""
    header = f"📚 ملخص حصة {group_name} — {recording_date}"
    # CrossC: an uncapped header (very long group name) ate the whole
    # budget and the final slice cut the homework off again.
    if len(header) > SUMMARY_MESSAGE_MAX_CHARS // 4:
        header = header[:SUMMARY_MESSAGE_MAX_CHARS // 4 - 1].rstrip() + "…"
    homework_line = f"📝 الواجب: {homework}"
    # Review21: truncating the joined message could cut the homework
    # off entirely under a long taught text — shrink taught instead,
    # homework always survives whole.
    if len(homework_line) > SUMMARY_MESSAGE_MAX_CHARS // 2:
        homework_line = homework_line[:SUMMARY_MESSAGE_MAX_CHARS // 2 - 1].rstrip() + "…"
    budget = SUMMARY_MESSAGE_MAX_CHARS - len(header) - len(homework_line) - 2
    taught_text = str(taught or "")
    if len(taught_text) + len("ما تم شرحه: ") > budget:
        taught_text = taught_text[:max(0, budget - len("ما تم شرحه: ") - 1)].rstrip() + "…"
    lines = [header, f"ما تم شرحه: {taught_text}", homework_line]
    return "\n".join(lines)[:SUMMARY_MESSAGE_MAX_CHARS]


def _same_peer(a, b) -> bool:
    """Same Telegram peer (channel): compare channel ids when available,
    else plain equality (the fake gateway uses bare ints as peers)."""
    a_id = getattr(a, "channel_id", None)
    b_id = getattr(b, "channel_id", None)
    if a_id is not None and b_id is not None:
        return int(a_id) == int(b_id)
    return a == b


def _filter_title_text(title) -> str:
    """Plain text of a DialogFilter title. The server returns a
    TextWithEntities object, never a bare str — comparing it directly
    with == against a str is always False, so without this the folder
    would never be found and would be recreated on every run."""
    text = getattr(title, "text", None)
    if isinstance(text, str):
        return text
    return title if isinstance(title, str) else ""


def _copy_dialog_filter(f, include_peers):
    """Copy a DialogFilter with a new include_peers list, preserving every
    other field (muted/read/archived exclusions, emoticon, colour, ...)."""
    from telethon.tl.types import DialogFilter

    return DialogFilter(
        id=f.id, title=f.title,
        pinned_peers=getattr(f, "pinned_peers", None),
        include_peers=include_peers,
        exclude_peers=getattr(f, "exclude_peers", None),
        contacts=getattr(f, "contacts", None),
        non_contacts=getattr(f, "non_contacts", None),
        groups=getattr(f, "groups", None),
        broadcasts=getattr(f, "broadcasts", None),
        bots=getattr(f, "bots", None),
        exclude_muted=getattr(f, "exclude_muted", None),
        exclude_read=getattr(f, "exclude_read", None),
        exclude_archived=getattr(f, "exclude_archived", None),
        title_noanimate=getattr(f, "title_noanimate", None),
        emoticon=getattr(f, "emoticon", None),
        color=getattr(f, "color", None),
    )


# ---------------------------------------------------------------------------
# Data shapes
# ---------------------------------------------------------------------------

@dataclass
class Recording:
    id: str = ""
    title: str = ""
    group_name: str = ""
    start_datetime: str = ""
    end_datetime: str = ""
    duration_seconds: int = 0
    media_type: str = ""
    share_url: str = ""
    zoom_meeting_id: str = ""
    zoom_meeting_url: str = ""


def _num_shape(value) -> float | None:
    """Round32: numeric/Arabic-digit string shapes (seeded/imported
    mirror docs); bool is never a number. Parity: grainMirrorCommon
    numShape / recordingMirrorCore."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
        return num if num == num and num not in (float("inf"), float("-inf")) else None
    if not isinstance(value, str) or not value.strip():
        return None
    folded = "".join(
        str(ord(ch) - (0xFF10 if ord(ch) >= 0xFF10 else 0x06F0 if ord(ch) >= 0x06F0 else 0x0660))
        if ("٠" <= ch <= "٩" or "۰" <= ch <= "۹" or "０" <= ch <= "９") else ch
        for ch in value.strip()
    )
    if not re.fullmatch(r"-?\d+(\.\d+)?", folded):
        return None
    return float(folded)


def _mirror_removed(doc) -> bool:
    """Round32: `removed` tombstone variants — truthy read deleted a
    LIVE recording's artifacts on removed:'false'; 'true'/1/'yes'
    must retract. Parity: TS/JS isRemovedFlag."""
    if not isinstance(doc, dict):
        return False
    value = doc.get("removed")
    return value is True or (value == 1 and not isinstance(value, bool)) or (
        isinstance(value, str) and value.strip().lower() in ("true", "yes", "1")
    )


def _status_token(entry) -> str:
    """Round32: stored tg status spellings (' Complete ') classify
    canonically (JS normStatusToken parity) — exact read re-uploaded
    a complete mirror / ignored a held/blocked one."""
    value = entry.get("status") if isinstance(entry, dict) else None
    return value.strip().lower() if isinstance(value, str) else ""


def _safe_duration_seconds(value) -> int:
    """Team27: seeded mirror docs are untrusted — int("abc")/int(NaN)
    crashed the whole run during candidate building, before the
    per-recording guard. Unknown duration is 0, never invented."""
    num = _num_shape(value)
    if num is None or num <= 0:
        return 0
    return min(int(num), 48 * 3600)

def normalize_recording(raw: dict) -> Recording:
    """Same precedence as grainMirrorCommon.normalizeRecording
    (duration_ms -> duration_seconds -> duration -> 0; a missing duration
    is NEVER invented), plus the Zoom evidence fields the trigger needs."""
    raw = raw if isinstance(raw, dict) else {}
    # Team E1 2026-12-21: first USABLE value wins (JS common parity) —
    # NaN duration_ms crashed round(), negative/bool/zero shadowed a
    # valid duration_seconds. bool is an int subclass: exclude it.
    def _usable(value) -> float | None:
        # Round32: numeric/Arabic-digit string durations (JS parity).
        num = _num_shape(value)
        return num if num is not None and num > 0 else None

    duration = 0
    for candidate in (
        round((_usable(raw.get("duration_ms")) or 0) / 1000),
        int(_usable(raw.get("duration_seconds")) or 0),
        int(_usable(raw.get("duration")) or 0),
    ):
        if candidate > 0:
            # Team27: cap poisoned huge durations (JS parity, 48h).
            duration = min(candidate, 48 * 3600)
            break
    # Team27: non-scalar fields stringified to "{...}" dict reprs and
    # entered queues; only str/int/float scalars are real values.
    def _scalar(value) -> str:
        return str(value).strip() if isinstance(value, (str, int, float)) and not isinstance(value, bool) else ""

    title = _scalar(raw.get("title"))
    return Recording(
        id=_scalar(raw.get("id")),
        title=title,
        group_name=parse_group_name_from_title(title),
        start_datetime=(
            normalize_recording_start_datetime(
                raw.get("start_datetime") if raw.get("start_datetime") is not None
                else raw.get("startDatetime")
            )
            or normalize_recording_start_datetime(raw.get("created_at"))
        ),
        end_datetime=normalize_recording_start_datetime(
            raw.get("end_datetime") if raw.get("end_datetime") is not None
            else raw.get("endDatetime")
        ),
        duration_seconds=duration,
        media_type=_scalar(raw.get("media_type") or raw.get("mediaType")).lower(),
        share_url=_scalar(raw.get("share_url") or raw.get("public_url") or raw.get("url")),
        zoom_meeting_id=_scalar(raw.get("zoomMeetingId") or raw.get("zoom_meeting_id")),
        zoom_meeting_url=str(
            raw.get("zoomMeetingUrl") or raw.get("zoom_meeting_url") or ""
        ).strip(),
    )


SIBLING_MAX_GAP_MINUTES = 120


def _recording_start_ms(r: Recording) -> float:
    return parse_recording_start_ms(getattr(r, "start_datetime", ""))


def cluster_siblings(recording: Recording, candidates: list[Recording]) -> list[Recording]:
    """Time-cluster around `recording` (army20 #4, identical rule to
    grainMirrorCommon.clusterSiblings): consecutive segments of one
    lesson start within SIBLING_MAX_GAP_MINUTES of each other; a far
    same-title recording is a separate lesson, and the cluster may
    cross Cairo midnight when the gap fits."""
    # Team27: duplicate ids counted as extra segments (JS parity).
    _seen: set[str] = set()
    group = []
    for r in [recording, *(candidates or [])]:
        rid = str(getattr(r, "id", "") or "").strip()
        if r and rid and rid not in _seen:
            _seen.add(rid)
            group.append(r)
    ordered = sorted(group, key=_recording_start_ms)
    idx = next(
        (i for i, r in enumerate(ordered)
         if str(r.id).strip() == str(recording.id).strip()), -1
    )
    if idx < 0:
        return []
    max_gap_ms = SIBLING_MAX_GAP_MINUTES * 60 * 1000

    def linked(a: Recording, b: Recording) -> bool:
        gap = _recording_start_ms(b) - _recording_start_ms(a)
        return (
            not _recording_start_ms(a)
            or not _recording_start_ms(b)
            or 0 <= gap <= max_gap_ms
        )

    lo = idx
    while lo > 0 and linked(ordered[lo - 1], ordered[lo]):
        lo -= 1
    hi = idx
    while hi < len(ordered) - 1 and linked(ordered[hi], ordered[hi + 1]):
        hi += 1
    return [r for r in ordered[lo:hi + 1] if str(r.id).strip() != str(recording.id).strip()]


def detect_part(recording: Recording, siblings: list[Recording]) -> int:
    """Part detection — identical rule to grainMirrorCommon.detectPart,
    plus the Grain title's own part marker, which is authoritative when
    present (the marker survives even when a part 2 runs longer than
    30 min, which would fool the duration fallback).
    Marker present: it decides (except a 1/2 marker with 3+ siblings
    — see N44; a 3+ marker, S8-129, always decides). Siblings
    present: numbered 1..n by start order. No siblings: the shared
    loneRecordingPart offset rule (S8-56) — starting >25 min after
    the scheduled time in the title is part 2, else part 1; a lone
    SHORT lesson at its slot is part 1, never part 2 by duration."""
    marker = parse_part_marker(recording.title)
    # army20 #4: only the time-cluster numbers together.
    group = [r for r in [recording, *cluster_siblings(recording, siblings)] if r]
    # N44 (third-pass review 2026-12-07): the marker only expresses
    # part 1/2, so with 3+ siblings start order decides — a third
    # segment seeded from a video titled "— الجزء الثاني" by the old
    # 2-only rule would otherwise stay mislabelled part 2.
    if marker is not None and (marker >= 3 or len(group) < 3):
        return marker
    if len(group) >= 2:
        def start_ms(r: Recording) -> float:
            return parse_recording_start_ms(r.start_datetime)
        ordered = sorted(group, key=start_ms)
        return next(i + 1 for i, r in enumerate(ordered) if str(r.id).strip() == str(recording.id).strip())
    return part_by_marker_or_offset(recording)


def find_siblings(recording: Recording, all_recordings: list[Recording]) -> list[Recording]:
    """Same (case-insensitive) title AND same time cluster (army20 #4,
    identical rule to grainMirrorCommon.findSiblings). Bare Grain
    titles carry the scheduled slot time, so part 1 and part 2 of one
    lesson share the identical title and ARE paired here (detect_part
    orders them by start) — but a makeup/second lesson hours later is
    a separate lesson, not "part 2", and a part 2 starting after
    Cairo midnight still pairs with its 23:30 part 1."""
    title = recording.title.strip().lower()
    same_title = [
        r for r in (all_recordings or [])
        if str(r.id).strip() != str(recording.id).strip()
        and r.title.strip().lower() == title
    ]
    return cluster_siblings(recording, same_title)


# ---------------------------------------------------------------------------
# Schedule view (calendar/Zoom-aware trigger) — built from the published
# parent-portal snapshots, the only schedule the runner can read.
#
# A snapshot carries groupId + student id + nextLesson/nextLessons
# (date/time/type/title). The runner builds, per group:
#   slots   = {(weekday, HH:mm)} the group actually meets at
#   students = [studentId, ...] whose parents belong in the channel
#
# The Grain recording list stays the source of truth for WHAT to upload;
# this view is the TRIGGER: it proves a session happened on the schedule.
# ---------------------------------------------------------------------------

@dataclass
class GroupSchedule:
    group_id: str = ""
    group_name: str = ""
    student_ids: list[str] = field(default_factory=list)
    student_names: dict[str, str] = field(default_factory=dict)
    slots: set = field(default_factory=set)  # {(weekday_en, "HH:MM")}
    # F31: {"YYYY-MM-DD"} from snapshot attendance.last — date-level
    # only (those entries carry NO time), so a one-off/rescheduled
    # lesson without a Zoom id can still confirm on its date.
    completed_dates: set = field(default_factory=set)
    # S7-19: two DIFFERENT groups (distinct groupIds) sharing one
    # normalized name. Their students/slots must never merge into one
    # channel/invite set — the entry is flagged ambiguous and every
    # consumer (confirm, channel sync, summaries) holds/skips it.
    # Snapshots carry no Zoom id, so ownership cannot be proven from
    # the recording's Zoom id either; holding is the safe outcome
    # until one group is renamed.
    ambiguous: bool = False
    group_ids: set = field(default_factory=set)


def build_schedule_view(snapshots: list[dict]) -> dict[str, GroupSchedule]:
    """Keyed by NORMALIZED group name. A group with no snapshot at all is
    simply absent — confirm_session() treats that as title-authoritative
    (a brand-new group meets before its first snapshot is published)."""
    view: dict[str, GroupSchedule] = {}
    for snap in snapshots:
        if not isinstance(snap, dict):
            continue
        group_name = str(snap.get("groupName") or "").strip()
        if not group_name:
            # Snapshots carry the group name nested under student.groupName.
            student = snap.get("student") or {}
            group_name = str(student.get("groupName") or "").strip()
        if not group_name:
            continue
        key = normalize_name(group_name)
        snap_group_id = str(snap.get("groupId") or "").strip()
        entry = view.setdefault(
            key,
            GroupSchedule(
                group_id=snap_group_id,
                group_name=group_name,
            ),
        )
        if snap_group_id:
            if entry.group_ids and snap_group_id not in entry.group_ids:
                # S7-19: same name, different group — do not merge this
                # snapshot's students/slots into the first group's entry.
                entry.ambiguous = True
                entry.group_ids.add(snap_group_id)
                continue
            entry.group_ids.add(snap_group_id)
            if not entry.group_id:
                entry.group_id = snap_group_id
        student_id = str(snap.get("studentId") or "").strip()
        if student_id and student_id not in entry.student_ids:
            entry.student_ids.append(student_id)
            student = snap.get("student") or {}
            entry.student_names[student_id] = str(student.get("name") or "").strip()
        lessons = []
        if isinstance(snap.get("nextLessons"), list):
            lessons.extend(snap["nextLessons"])
        if isinstance(snap.get("nextLesson"), dict):
            lessons.append(snap["nextLesson"])
        for lesson in lessons:
            if not isinstance(lesson, dict):
                continue
            date = str(lesson.get("date") or "").strip()
            hhmm = str(lesson.get("time") or "").strip()
            if not date or not hhmm:
                continue
            try:
                weekday = datetime.strptime(date, "%Y-%m-%d").strftime("%A")
            except ValueError:
                continue
            entry.slots.add((weekday, hhmm))
        # F31: completed-lesson dates from attendance.last ({date, title,
        # status} — NO time). Cancelled lessons never reach `last` (the
        # publisher filters them), so every date here is a lesson held.
        attendance = snap.get("attendance") or {}
        last = attendance.get("last") if isinstance(attendance, dict) else None
        if isinstance(last, list):
            for att in last:
                if not isinstance(att, dict):
                    continue
                att_date = str(att.get("date") or "").strip()
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", att_date):
                    entry.completed_dates.add(att_date)
    return view


def session_ended(recording: Recording, now: datetime) -> bool:
    """True when the session is over AND past the grace period, so Grain
    has finalized the file. A recording with no end yet is a live meeting
    (or a stalled upload) — never mirrored mid-session."""
    grace = timedelta(minutes=SESSION_GRACE_MINUTES)
    end_ms = parse_recording_start_ms(recording.end_datetime)
    if end_ms:
        end = datetime.fromtimestamp(end_ms / 1000, timezone.utc)
        return now - end >= grace
    start_ms = parse_recording_start_ms(recording.start_datetime)
    if start_ms:
        start = datetime.fromtimestamp(start_ms / 1000, timezone.utc)
        if recording.duration_seconds > 0:
            return now - (start + timedelta(seconds=min(recording.duration_seconds, 48 * 3600))) >= grace
        return now - start > timedelta(hours=2)
    return False


def confirm_session(
    recording: Recording, schedule_view: dict[str, GroupSchedule], now: datetime
) -> tuple[str, str]:
    """CALENDAR/ZOOM-AWARE trigger. Returns (decision, reason).
    Decisions: 'confirmed' (upload), 'not-ready' (skip quietly this run),
    'held' (standardized title awaiting schedule proof), and 'ignored'
    (bare/nonstandard title: terminal, never enters the upload queue).

    A Grain recording existing at all IS evidence a meeting ran — the
    schedule/Zoom check below is the guard that places the video in the
    RIGHT group channel and keeps stray/test meetings out of channels:
      - Zoom evidence (Grain attaches the Zoom meeting id/url) -> confirmed.
      - Title slot (weekday + time) matches a published slot within
        SLOT_TOLERANCE_MINUTES -> confirmed (see slot_matches()).
      - Group has NO snapshot yet (brand-new group) -> confirmed, the
        Grain title is authoritative until the first snapshot lands.
      - Bare/nonstandard title -> ignored (nonstandard-title), even with
        Zoom evidence: only the app's standardized title is eligible.
      - Group HAS snapshots but neither Zoom nor slot matches -> held.
        Typical causes: the group was renamed (snapshots still carry the
        old name), or a stray meeting. Nothing is uploaded to a wrong
        channel.
      - Date-level fallback (F31): a one-off or rescheduled lesson with
        no Zoom id and no slot match still confirms when the group held
        a lesson on the recording's Cairo date (attendance.last dates —
        those entries carry no time, so this is date-level, not a slot
        match).
    """
    parsed = parse_standardized_title(recording.title)
    if parsed is None:
        return ("ignored", "nonstandard-title")
    if not session_ended(recording, now):
        return ("not-ready", "session-not-ended")
    group_name = recording.group_name or parsed[2]
    if _is_bad_group_name(group_name):
        return ("ignored", "nonstandard-title")
    entry = resolve_schedule_entry(group_name, schedule_view)
    if entry is not None and entry.ambiguous:
        # S7-19: two groups share this name; snapshots carry no Zoom
        # id to prove ownership, so never guess a channel.
        return ("held", "ambiguous-group-name")
    if recording.zoom_meeting_id or recording.zoom_meeting_url:
        return ("confirmed", "zoom-id")
    if entry is None:
        return ("confirmed", "new-group-title-authoritative")
    weekday, hhmm = cairo_weekday_time(recording.start_datetime)
    if slot_matches(weekday, hhmm, entry.slots):
        return ("confirmed", "schedule-slot")
    # F31: date-level fallback — snapshot attendance.last carries no
    # time, so a one-off/rescheduled lesson (no Zoom id, no slot match)
    # confirms when this group held a lesson on the recording's date.
    day = cairo_date_string(recording.start_datetime)
    if day and day in entry.completed_dates:
        return ("confirmed", "schedule-completed-date")
    return ("held", "schedule-unconfirmed")


def hold_detail(recording: Recording, schedule_view: dict[str, GroupSchedule], reason: str) -> str:
    """One-line evidence for a hold, so the next dry-run shows WHY instead
    of a bare reason. Contains only a weekday/time and slot list — never
    links, ids or secrets (log() sanitizes anyway)."""
    if reason == "schedule-unconfirmed":
        entry = resolve_schedule_entry(recording.group_name, schedule_view)
        weekday, hhmm = cairo_weekday_time(recording.start_datetime)
        slots = sorted(entry.slots) if entry else []
        return f"recorded {weekday or '?'} {hhmm or '?'} vs slots {slots}"
    if reason == "nonstandard-title":
        return f"title {recording.title!r} is not standardized"
    return ""


# ---------------------------------------------------------------------------
# Grain client (list only — download reuses the existing Node step)
# ---------------------------------------------------------------------------

class GrainClient:
    """Minimal Grain list client with the same semantics as
    grainMirrorCommon.listGrainRecordings: POST /recordings with
    filter.after_datetime, cursor pagination, oldest first."""

    def __init__(self, token: str):
        self.token = token

    def list_recordings(self, after_datetime: str) -> list[Recording]:
        import urllib.request

        out: list[Recording] = []
        # Team E1 2026-12-21: repeat-cursor + duplicate-id guards
        # (JS listGrainRecordings parity); sort by instant below, not
        # ISO string (offsets broke oldest-first ordering).
        seen_ids: set[str] = set()
        seen_cursors: set[str] = set()
        cursor = ""
        for _page in range(50):
            body: dict = {"filter": {"after_datetime": after_datetime}}
            if cursor:
                body["cursor"] = cursor
            req = urllib.request.Request(
                f"{GRAIN_API_ORIGIN}/_/public-api/v2/recordings",
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {self.token}",
                    "Public-Api-Version": GRAIN_API_VERSION,
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=60) as res:
                data = json.loads(res.read().decode("utf-8"))
            # Team27: non-dict body crashed; missing arrays silently
            # read as an empty queue. Fail loudly (JS parity).
            if not isinstance(data, dict) or not (
                isinstance(data.get("recordings"), list) or isinstance(data.get("data"), list)
            ):
                raise ValueError("Grain API list response had an unexpected shape")
            items = data.get("recordings") if isinstance(data.get("recordings"), list) else data.get("data")
            for raw in items:
                rec = normalize_recording(raw)
                if rec.id and rec.id not in seen_ids:
                    seen_ids.add(rec.id)
                    out.append(rec)
            raw_cursor = data.get("cursor") if data.get("cursor") is not None else data.get("next_cursor")
            if raw_cursor is not None and raw_cursor != "" and not isinstance(raw_cursor, (str, int, float)):
                raise ValueError("Grain API list response carried an unusable cursor")
            nxt = str(raw_cursor or "").strip()
            if not nxt or nxt in seen_cursors:
                break
            seen_cursors.add(nxt)
            cursor = nxt
        out.sort(key=_recording_start_ms)
        return out


# ---------------------------------------------------------------------------
# Firestore store (google-cloud-firestore, lazy import — unit tests inject
# a fake store and never need the SDK)
# ---------------------------------------------------------------------------

class MirrorStore:
    """All Firestore access for the runner. Admin SDK bypasses rules;
    firestore.rules still gates the teacher's app (owner-only get)."""

    def __init__(self, service_account_json: str, database_id: str):
        from google.cloud import firestore  # noqa: F401  (lazy: tests don't need it)

        self._firestore = firestore
        import google.oauth2.service_account as service_account

        info = json.loads(service_account_json)
        creds = service_account.Credentials.from_service_account_info(info)
        self.db = firestore.Client(credentials=creds, database=database_id)
        self._ts = firestore.SERVER_TIMESTAMP

    # -- mirrors ------------------------------------------------------------
    def get_mirror(self, grain_id: str) -> dict | None:
        snap = self.db.collection(MIRRORS_COLLECTION).document(grain_id).get()
        return snap.to_dict() if snap.exists else None

    def write_mirror(self, grain_id: str, doc: dict) -> None:
        # S8-55: never write an ownerless mirror doc (app reads are
        # owner-only; an ownerless intermediate state is invisible).
        doc = {"ownerUid": OWNER_UID, **(doc or {})}
        self.db.collection(MIRRORS_COLLECTION).document(grain_id).set(doc, merge=True)

    def list_recent_mirrors(self, limit: int = 1000) -> list[dict]:
        """Newest mirror docs first (for the 30-day seed: recordings that
        aged out of the 48h Grain list window before their Telegram turn)."""
        docs = (
            self.db.collection(MIRRORS_COLLECTION)
            .order_by("updatedAt", direction=self._firestore.Query.DESCENDING)
            .limit(limit)
            .stream()
        )
        out = []
        for d in docs:
            data = d.to_dict() or {}
            data["_id"] = d.id
            out.append(data)
        return out

    # -- settings -----------------------------------------------------------
    def telegram_enabled(self) -> bool:
        snap = (
            self.db.collection(MIRROR_SETTINGS_COLLECTION)
            .document(MIRROR_SETTINGS_DOC)
            .get()
        )
        if not snap.exists:
            return True
        data = snap.to_dict() or {}
        return data.get("telegramEnabled", True) is not False

    # -- snapshots (schedule view) ------------------------------------------
    def list_snapshots(self) -> list[dict]:
        out = []
        for d in self.db.collection(SNAPSHOTS_COLLECTION).stream():
            data = d.to_dict() or {}
            data.setdefault("studentId", d.id)
            out.append(data)
        return out

    # -- telegram channels ----------------------------------------------------
    def get_channel(self, group_key: str) -> dict | None:
        snap = (
            self.db.collection(TELEGRAM_CHANNELS_COLLECTION)
            .document(group_key)
            .get()
        )
        return snap.to_dict() if snap.exists else None

    def write_channel(self, group_key: str, doc: dict) -> None:
        self.db.collection(TELEGRAM_CHANNELS_COLLECTION).document(group_key).set(
            doc, merge=True
        )

    def delete_channel(self, group_key: str) -> None:
        self.db.collection(TELEGRAM_CHANNELS_COLLECTION).document(group_key).delete()

    def list_channels(self) -> list[dict]:
        """All telegram_channels docs (one-time phantom-channel cleanup:
        the runner must see docs the schedule view never mentions)."""
        out = []
        for d in self.db.collection(TELEGRAM_CHANNELS_COLLECTION).stream():
            data = d.to_dict() or {}
            data["_id"] = d.id
            out.append(data)
        return out

    def clear_telegram_provider(self, grain_id: str) -> None:
        """Delete ONLY providers.telegram on a mirror doc, so the
        recording re-queues as not-yet-mirrored (one-time phantom-channel
        repair). DELETE_FIELD — a merge write could never remove the key."""
        self.db.collection(MIRRORS_COLLECTION).document(grain_id).update(
            {"providers.telegram": self._firestore.DELETE_FIELD}
        )

    def server_timestamp(self):
        return self._ts


def telegram_provider_doc(
    status: str,
    channel_id=None,
    message_id=None,
    message_link=None,
    part=None,
    reason=None,
    blocked_until=None,
    updated_at=None,
) -> dict:
    """providers.telegram entry inside recording_mirrors/{grainId}.
    Complete ONLY when status == 'complete' AND url is a real t.me/c link
    (same rule as the other providers)."""
    doc: dict = {"status": status}
    if channel_id is not None:
        doc["channelId"] = channel_id
    if message_id is not None:
        doc["messageId"] = message_id
    if message_link:
        doc["messageLink"] = message_link
        doc["url"] = message_link
    if _positive_part(part) is not None:
        doc["part"] = _positive_part(part)
    if reason:
        doc["reason"] = reason
    if blocked_until:
        doc["blockedUntil"] = blocked_until
    if updated_at is not None:
        doc["updatedAt"] = updated_at
    return doc


def _preserve_summary_fields(new_doc: dict, old_tg: dict | None) -> dict:
    """Carry summaryPosted/summaryMessageId across a providers.telegram
    rewrite, so an upload-state write never erases the summary's
    exactly-once/retraction bookkeeping."""
    old_tg = old_tg or {}
    for field in ("summaryPosted", "summaryMessageId"):
        if old_tg.get(field) is not None and new_doc.get(field) is None:
            new_doc[field] = old_tg[field]
    return new_doc


def _tg_video_already_sent(tg: dict | None) -> bool:
    """True when the video message is already in the channel: either a
    complete mirror, or a stored channelId+messageId from a send that
    succeeded before the complete-write (status 'uploaded'). Such a
    recording must only be FINALIZED (export link + complete write),
    never re-uploaded."""
    tg = tg or {}
    if _status_token(tg) == "complete" and is_telegram_message_link(
        str(tg.get("url") or "")
    ):
        return True
    return bool(tg.get("channelId") and tg.get("messageId"))


def _mirror_seed_fields(rec: Recording, part: int | None = None) -> dict:
    """Top-level mirror-doc fields that let a recording re-enter a later
    run's queue through the mirror-doc seed (Bug C): the seed needs
    title + startDatetime (+ part when known) and skips docs without
    them. Only non-empty values are included, so a write never clobbers
    a field with an empty string."""
    # S8-55: ownerUid on EVERY intermediate write — recording_mirrors
    # reads are owner-only, so a held/uploading/failed doc written
    # before any complete mirror existed was invisible to the app.
    fields: dict = {"ownerUid": OWNER_UID}
    if rec.id:
        fields["grainRecordingId"] = rec.id
    if rec.title:
        fields["title"] = rec.title
    if rec.start_datetime:
        fields["startDatetime"] = rec.start_datetime
    if rec.duration_seconds:
        fields["durationSeconds"] = rec.duration_seconds
    if _positive_part(part) is not None:
        fields["part"] = _positive_part(part)
    return fields


# ---------------------------------------------------------------------------
# Telegram gateway — THIN WRAPPER, the only place that knows Telethon.
# One method per Telethon call; the runner never touches Telethon directly.
# To swap libraries later, replace this class only.
# ---------------------------------------------------------------------------

class FloodWait(Exception):
    """Flood wait with a mandatory wait in seconds. Telethon raises its own
    FloodWaitError with the same .seconds attribute — the runner accepts
    either (duck-typed) so tests can simulate it without Telethon."""

    def __init__(self, seconds: int):
        super().__init__(f"Flood wait: {seconds}s")
        self.seconds = seconds


class TelegramGateway:
    """Wraps a logged-in Telethon client (built by build_telegram_client).
    All Telethon imports are lazy, inside the methods, so importing this
    module never needs Telethon installed (unit tests, --help)."""

    def __init__(self, client):
        self._client = client
        self._peers: dict[int, object] = {}  # channel_id -> InputChannel

    def register_channel(self, channel_id: int, access_hash) -> None:
        """Remember how to address an adopted channel: Telethon cannot
        resolve a bare channel id that is not in its in-memory/session
        cache — a positive bare int is read as a USER id, so the call
        fails with 'Could not find the input entity for PeerUser(...)'
        (live run #6, Adam Ramy's adopted channel). An InputChannel(id,
        access_hash) resolves directly, with no cache lookup. A missing
        hash is ignored — the bare id still resolves for freshly
        created channels (in Telethon's in-memory cache)."""
        if access_hash is None:
            return
        try:
            from telethon.tl.types import InputChannel
            self._peers[int(channel_id)] = InputChannel(int(channel_id), int(access_hash))
        except (ImportError, TypeError, ValueError):
            return

    def _peer(self, channel_id):
        """InputChannel when the access hash is registered, else the bare
        id (unchanged behaviour for freshly created channels)."""
        try:
            return self._peers.get(int(channel_id), channel_id)
        except (TypeError, ValueError):
            return channel_id

    async def find_channel_access_hash(self, channel_id: int) -> int | None:
        """Access hash for a channel adopted from the telegram_channels
        doc (pre-access-hash code never stored one), recovered from the
        account's own dialogs, matched by channel id. None when the
        channel is not among the account's dialogs — the caller then
        proceeds with the bare id and any failure is logged, never
        fatal to the upload."""
        try:
            target = int(channel_id)
        except (TypeError, ValueError):
            return None
        try:
            dialogs = await self._client.get_dialogs()
        except Exception:
            return None
        for dialog in dialogs or []:
            entity = getattr(dialog, "entity", None)
            candidate = getattr(entity, "id", None)
            if candidate is None:
                candidate = getattr(dialog, "id", None)
            if candidate == target:
                access_hash = getattr(entity, "access_hash", None)
                if access_hash:
                    try:
                        return int(access_hash)
                    except (TypeError, ValueError):
                        return None
        return None

    async def create_channel(self, title: str, about: str) -> dict:
        from telethon.tl.functions.channels import CreateChannelRequest

        result = await self._client(
            CreateChannelRequest(title=title, about=about, broadcast=True, megagroup=False)
        )
        channel = result.chats[0]
        return {
            "id": int(channel.id),
            "access_hash": getattr(channel, "access_hash", None),
            "title": str(channel.title or ""),
        }

    async def delete_channel(self, channel_id: int) -> None:
        """Delete the channel itself (one-time phantom-channel repair).
        Resolved via _peer so an adopted channel is addressed as
        InputChannel(id, access_hash), never a bare id."""
        from telethon.tl.functions.channels import DeleteChannelRequest

        await self._client(DeleteChannelRequest(channel=self._peer(channel_id)))

    async def enable_content_protection(self, channel_id: int) -> None:
        from telethon.tl.functions.messages import ToggleNoForwardsRequest

        await self._client(
            ToggleNoForwardsRequest(peer=self._peer(channel_id), enabled=True)
        )

    async def create_invite_link(self, channel_id: int, label: str) -> str:
        from telethon.tl.functions.messages import ExportChatInviteRequest

        invite = await self._client(
            ExportChatInviteRequest(
                peer=self._peer(channel_id), title=label, usage_limit=2
            )
        )
        return str(invite.link)

    async def revoke_invite_link(self, channel_id: int, link: str) -> None:
        from telethon.tl.functions.messages import EditExportedChatInviteRequest

        await self._client(
            EditExportedChatInviteRequest(
                peer=self._peer(channel_id), link=link, revoked=True
            )
        )

    async def upload_video(
        self, channel_id: int, file_path: str, caption: str, progress=None
    ) -> int:
        """Returns the message id in the channel. supports_streaming so
        parents can play before the whole file downloads; NEVER
        force_document (that would send the mp4 as a generic file)."""
        msg = await self._client.send_file(
            self._peer(channel_id),
            file_path,
            caption=caption,
            supports_streaming=True,
            progress_callback=progress,
        )
        return int(msg.id)

    async def export_message_link(self, channel_id: int, message_id: int) -> str:
        from telethon.tl.functions.channels import ExportMessageLinkRequest

        result = await self._client(
            ExportMessageLinkRequest(channel=self._peer(channel_id), id=message_id)
        )
        return str(result.link)

    async def remove_member(self, channel_id: int, user) -> None:
        """Remove = ban in a channel (rejoin blocked until unbanned)."""
        from telethon.tl.functions.channels import EditBannedRequest
        from telethon.tl.types import ChatBannedRights

        await self._client(
            EditBannedRequest(
                self._peer(channel_id),
                user,
                ChatBannedRights(until_date=None, view_messages=True),
            )
        )

    async def unban_member(self, channel_id: int, user) -> None:
        from telethon.tl.functions.channels import EditBannedRequest
        from telethon.tl.types import ChatBannedRights

        await self._client(
            EditBannedRequest(self._peer(channel_id), user, ChatBannedRights(until_date=None))
        )

    async def rename_channel(self, channel_id: int, title: str) -> None:
        from telethon.tl.functions.channels import EditTitleRequest

        try:
            await self._client(EditTitleRequest(self._peer(channel_id), title))
        except Exception as e:
            # Already that title (live 2026-12-17): a no-op, not a failure.
            if "not modified" in str(e).lower() or "CHAT_NOT_MODIFIED" in str(e):
                return
            raise

    async def set_channel_photo(self, channel_id: int, photo_path: str) -> None:
        """Set the channel photo to the teacher's logo. The file is
        uploaded first, then set as the channel photo."""
        from telethon.tl.functions.channels import EditPhotoRequest
        from telethon.tl.types import InputChatUploadedPhoto

        uploaded = await self._client.upload_file(photo_path)
        await self._client(
            EditPhotoRequest(channel=self._peer(channel_id), photo=InputChatUploadedPhoto(file=uploaded))
        )

    async def send_message(self, channel_id: int, text: str) -> int:
        """Post a text message to the channel. Returns the message id."""
        msg = await self._client.send_message(self._peer(channel_id), text)
        return int(msg.id)

    async def delete_message(self, channel_id: int, message_id: int) -> None:
        """Delete one message from a channel (P9 retraction, fifth-pass
        review 2026-12-07). revoke=True removes it for everyone, not
        just for the teacher's account."""
        await self._client.delete_messages(
            self._peer(channel_id), message_id, revoke=True
        )

    async def find_message_id_with_text(
        self, channel_id: int, text: str, limit: int = 20
    ) -> int | None:
        """Message id of the recent exact-text match, or None.

        This is the crash-recovery check for the lesson summary: a
        previous run may have sent the message but died before writing
        summaryPosted. Returning the id (not just a bool) lets the caller
        store summaryMessageId so retraction can delete the summary too.
        Exact match is safe because the summary text is deterministic
        from (group, date, explained, homework)."""
        messages = await self._client.get_messages(self._peer(channel_id), limit=limit)
        for m in messages or []:
            body = getattr(m, "text", None)
            if body is None:
                body = getattr(m, "message", "") or ""
            if body == text:
                try:
                    return int(m.id)
                except (AttributeError, TypeError, ValueError):
                    return None
        return None

    async def has_message_with_text(self, channel_id: int, text: str, limit: int = 20) -> bool:
        return await self.find_message_id_with_text(channel_id, text, limit=limit) is not None

    async def add_channel_to_folder(self, channel_id: int, folder_title: str) -> bool:
        """Add the channel to the teacher's folder (folder_title),
        creating the folder if it does not exist. Dialog filters are
        per-account (the teacher's Telegram only). ONLY the filter whose
        title matches is ever updated, and only by adding this peer — the
        teacher's other folders are never deleted, renamed or rewritten.
        Returns True when the folder now contains the channel."""
        from telethon.tl.functions.messages import (
            GetDialogFiltersRequest,
            UpdateDialogFilterRequest,
        )
        from telethon.tl.types import DialogFilter, TextWithEntities

        result = await self._client(GetDialogFiltersRequest())
        filters = getattr(result, "filters", result) or []
        target = None
        max_id = 0
        for f in filters:
            fid = getattr(f, "id", None)
            if isinstance(fid, int):
                max_id = max(max_id, fid)
            if isinstance(f, DialogFilter) and _filter_title_text(
                getattr(f, "title", None)
            ) == folder_title:
                target = f
        peer = await self._client.get_input_entity(self._peer(channel_id))
        if target is not None:
            peers = list(target.include_peers or [])
            if any(_same_peer(p, peer) for p in peers):
                return True  # already in the folder
            peers.append(peer)
            await self._client(UpdateDialogFilterRequest(
                id=target.id, filter=_copy_dialog_filter(target, peers)
            ))
            return True
        new_id = max_id + 1
        # Telethon 1.45.0 DialogFilter requires pinned_peers and
        # exclude_peers (no defaults) and a TextWithEntities title — a
        # bare str has no _bytes() and fails at send time. Omitting the
        # two peer lists raised TypeError in live run #6 (folders_set 0).
        new_filter = DialogFilter(
            id=new_id,
            title=TextWithEntities(text=folder_title, entities=[]),
            pinned_peers=[],
            include_peers=[peer],
            exclude_peers=[],
        )
        await self._client(UpdateDialogFilterRequest(id=new_id, filter=new_filter))
        return True

    async def list_importers(self, channel_id: int) -> list[dict]:
        """Who joined via which invite link (best effort — used to remove
        a leaving student's parents). Returns [{user_id, invite_link}]."""
        from telethon.tl.functions.messages import GetChatInviteImportersRequest

        try:
            result = await self._client(
                GetChatInviteImportersRequest(
                    peer=self._peer(channel_id), offset_date=None, offset_user=0, limit=100
                )
            )
        except Exception:
            return []
        out = []
        for imp in getattr(result, "importers", []) or []:
            link = getattr(getattr(imp, "invite_link", None), "link", "") or ""
            out.append({"user_id": int(getattr(imp, "user_id", 0) or 0), "invite_link": str(link)})
        return out


def build_telegram_client(api_id: int, api_hash: str, session_string: str):
    """Log in as the teacher's user account via the stored session string.
    No password/code is needed at run time — the one-time login already
    happened on the teacher's own computer (see the module docstring)."""
    from telethon import TelegramClient
    from telethon.sessions import StringSession

    client = TelegramClient(StringSession(session_string), api_id, api_hash)
    client.flood_sleep_threshold = 60  # Telethon auto-sleeps waits < 60s
    return client


# ---------------------------------------------------------------------------
# Download — reuses the existing Node download step (grainMirrorCommon).
# ---------------------------------------------------------------------------

def download_recording(grain_id: str, dest_path: str, repo_root: Path) -> int:
    """Download one Grain recording via scripts/telegram-download.mjs.
    The driver reuses downloadRecording() — including the rule that the
    Authorization header is NEVER forwarded to the signed-URL host.
    Returns the file size in bytes. Raises on failure."""
    driver = repo_root / "scripts" / "telegram-download.mjs"
    proc = subprocess.run(
        ["node", str(driver), "--grain-id", grain_id, "--out", dest_path],
        capture_output=True,
        text=True,
        timeout=15 * 60,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"download failed for {grain_id}: "
            f"{sanitize_log_text((proc.stderr or proc.stdout or '').strip()[-300:])}"
        )
    # Never hand send_file a missing/empty file: a driver that exits 0
    # without writing (or writes 0 bytes) must fail here, before the
    # upload, so the recording retries instead of posting a broken
    # video. The ACTUAL file size wins over the driver's report.
    try:
        size = Path(dest_path).stat().st_size
    except OSError:
        raise RuntimeError(f"download failed for {grain_id}: no file written")
    if size <= 0:
        raise RuntimeError(f"download failed for {grain_id}: empty file")
    return size


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

def group_key_for(recording: Recording, schedule_view: dict[str, GroupSchedule]) -> str:
    """Stable telegram_channels doc id: the app groupId when the group is
    known from a published snapshot, else 'name:<slug>' (title-authoritative
    for a brand-new group). A later snapshot publish upgrades the doc:
    the runner copies the name-keyed doc to the groupId key once, then
    keeps using the groupId key."""
    entry = resolve_schedule_entry(recording.group_name, schedule_view)
    if entry is not None and entry.group_id:
        return entry.group_id
    return "name:" + slugify_group_key(recording.group_name)


def name_key_for(group_name: str) -> str:
    return "name:" + slugify_group_key(group_name)


def first_name(student_name: str) -> str:
    return (str(student_name or "").strip().split() or [""])[0]


class TelegramMirrorRunner:
    def __init__(self, store, gateway, grain_client, repo_root: Path,
                 temp_dir: Path, dry_run: bool = False, limit: int = MAX_UPLOADS_PER_RUN,
                 mirror_since: datetime | None = None):
        self.store = store
        self.gateway = gateway
        self.grain = grain_client
        self.repo_root = repo_root
        self.temp_dir = temp_dir
        self.dry_run = dry_run
        self.limit = limit
        self.mirror_since = mirror_since  # pilot floor (None = no floor)
        self._recent_mirrors_cache: list[dict] | None = None
        self.counts = {
            "listed": 0, "confirmed": 0, "uploaded": 0, "skipped": 0,
            "held": 0, "ignored": 0, "failed": 0, "channels_created": 0, "invites_created": 0,
            "photos_set": 0, "summaries_posted": 0, "folders_set": 0,
            "retracted": 0,
        }

    async def run(self, recording_id: str | None = None) -> dict:
        # Counts are per-run (a runner object may run twice in tests; a
        # GitHub run creates one runner and runs once).
        self.counts = {key: 0 for key in self.counts}
        self._recent_mirrors_cache = None
        if not self.store.telegram_enabled():
            log("Telegram mirror paused by mirror_settings/provider.telegramEnabled=false — nothing to do")
            return self.counts
        snapshots = self.store.list_snapshots()
        schedule_view = build_schedule_view(snapshots)
        report_view = build_report_view(snapshots)
        log(f"Schedule view: {len(schedule_view)} group(s) from {len(snapshots)} snapshot(s)")
        now = datetime.now(timezone.utc)
        floor = self.mirror_since
        if floor is not None:
            log(f"Mirror floor: {floor.isoformat()} — recordings starting before this are out of scope")

        # One-time repair of the run-#7 phantom channel (see
        # _cleanup_phantom_channels): must run BEFORE the seed is built,
        # so the re-queued part 2 enters this run's queue.
        if not self.dry_run:
            try:
                await self._cleanup_phantom_channels()
            except Exception as e:
                log(f"Phantom channel cleanup failed (run continues): "
                    f"{sanitize_log_text(str(e))[:200]}")

        candidates: list[Recording] = []
        if recording_id:
            mirror = self.store.get_mirror(recording_id)
            if mirror and mirror.get("title"):
                candidates = [Recording(
                    id=recording_id,
                    title=str(mirror.get("title") or ""),
                    group_name=parse_group_name_from_title(str(mirror.get("title") or "")),
                    start_datetime=str(mirror.get("startDatetime") or ""),
                    duration_seconds=_safe_duration_seconds(mirror.get("durationSeconds") or 0),
                )]
            else:
                # Single-recording mode resolves through the Grain list.
                after = (now - timedelta(hours=30 * 24)).isoformat()
                found = [r for r in self.grain.list_recordings(after) if r.id == recording_id]
                candidates = found
        else:
            after_dt = now - timedelta(hours=LIST_WINDOW_HOURS)
            if floor is not None and floor > after_dt:
                after_dt = floor
            after = after_dt.isoformat()
            listed = self.grain.list_recordings(after)
            candidates = list(listed)
            # Seed: mirror docs (last 30 days — Grain's retention) that
            # still lack Telegram — covers recordings that aged out of the
            # 48h list window. The seed reads up to 1000 docs (N43): at
            # ~26 recordings/day a 30-day window holds ~780 docs, so the
            # old 200-doc read truncated the oldest docs out of the seed
            # early. The floor bounds the seed too, so Dec-3 recordings
            # never re-enter through it (start_dt < max(cutoff, floor)).
            seen = {r.id for r in candidates}
            cutoff = now - timedelta(days=SEED_WINDOW_DAYS)
            if floor is not None and floor > cutoff:
                cutoff = floor
            for doc in self.store.list_recent_mirrors(limit=1000):
                gid = str(doc.get("_id") or doc.get("grainRecordingId") or "")
                if not gid or gid in seen:
                    continue
                providers = doc.get("providers") if isinstance(doc.get("providers"), dict) else {}
                tg = providers.get("telegram") if isinstance(providers.get("telegram"), dict) else {}
                start = str(doc.get("startDatetime") or "")
                if _mirror_removed(doc):
                    # P9 (fifth-pass review 2026-12-07): a retracted doc
                    # re-enters ONLY while it still holds a Telegram
                    # message to delete — the retraction branch clears
                    # the entry, so the next seed drops it. No Grain
                    # download is involved, so the 30-day retention
                    # cutoff does NOT apply here (a message posted 40
                    # days ago still needs deleting). Without a message
                    # id there is nothing to retract and the doc never
                    # re-enters. A summary-only remainder counts too:
                    # summaryMessageId may survive after the video entry
                    # was partially cleared.
                    if not tg.get("channelId") or not (
                        tg.get("messageId") or tg.get("summaryMessageId")
                    ):
                        continue
                else:
                    if _status_token(tg) == "complete" and is_telegram_message_link(
                        str(tg.get("url") or "")
                    ):
                        continue
                    if _status_token(tg) == "ignored":
                        # Terminal nonstandard title — never re-seed/retry.
                        continue
                    start_dt = _start_datetime_or_none(doc.get("startDatetime"))
                    if start_dt is None or start_dt < cutoff:
                        continue
                title = str(doc.get("title") or "")
                candidates.append(Recording(
                    id=gid, title=title,
                    group_name=parse_group_name_from_title(title),
                    start_datetime=normalize_recording_start_datetime(doc.get("startDatetime")),
                    duration_seconds=_safe_duration_seconds(doc.get("durationSeconds") or 0),
                ))
                seen.add(gid)
        # Team27: sort by instant, not ISO string — mixed offsets
        # broke oldest-first queue order (limit starved real lessons).
        candidates.sort(key=_recording_start_ms)
        self.counts["listed"] = len(candidates)
        log(f"Queue: {len(candidates)} recording(s) to consider")

        for rec in candidates:
            if self.counts["uploaded"] >= self.limit:
                log(f"Run upload limit reached ({self.limit}) — remaining deferred to the next hourly run")
                break
            try:
                await self._process_one(rec, schedule_view, now, candidates, report_view)
            except FloodWait as e:
                log(f"FloodWait ({e.seconds}s) — stopping uploads for this run; next hourly run retries")
                self.counts["failed"] += 1
                break
            except Exception as e:  # per-recording failure must not kill the run
                # A Telethon FloodWaitError from ANY call (create_channel,
                # content protection, ...) carries .seconds: stop the run
                # like the upload path does instead of hammering on.
                seconds = getattr(e, "seconds", None)
                flood = isinstance(seconds, (int, float)) and bool(seconds)
                log(f"FAILED {rec.id}: {sanitize_log_text(str(e))[:200]}")
                self.counts["failed"] += 1
                if not self.dry_run:
                    try:
                        mirror = self.store.get_mirror(rec.id) or {}
                        providers = dict(mirror.get("providers") or {})
                        old_tg = providers.get("telegram") or {}
                        if _status_token(old_tg) == "complete" and (
                            is_telegram_message_link(str(old_tg.get("url") or ""))
                        ):
                            pass  # already complete — never clobber it
                        elif old_tg.get("channelId") and old_tg.get("messageId"):
                            # The video is already in the channel; keep
                            # the ids so the next run finalizes instead
                            # of re-uploading a duplicate.
                            providers["telegram"] = _preserve_summary_fields(
                                telegram_provider_doc(
                                    "uploaded",
                                    channel_id=old_tg.get("channelId"),
                                    message_id=old_tg.get("messageId"),
                                    part=old_tg.get("part"),
                                    reason=sanitize_log_text(str(e))[:200],
                                    updated_at=self.store.server_timestamp(),
                                ), old_tg)
                            self.store.write_mirror(rec.id, {
                                **_mirror_seed_fields(rec),
                                "providers": providers,
                            })
                        elif flood:
                            providers["telegram"] = _preserve_summary_fields(
                                telegram_provider_doc(
                                    "blocked",
                                    channel_id=old_tg.get("channelId"),
                                    part=old_tg.get("part"),
                                    reason="flood-wait",
                                    blocked_until=(
                                        datetime.now(timezone.utc)
                                        + timedelta(seconds=int(seconds))
                                    ).isoformat(),
                                    updated_at=self.store.server_timestamp(),
                                ), old_tg)
                            self.store.write_mirror(rec.id, {
                                **_mirror_seed_fields(rec),
                                "providers": providers,
                            })
                        else:
                            providers["telegram"] = _preserve_summary_fields(
                                telegram_provider_doc(
                                    "failed",
                                    channel_id=old_tg.get("channelId"),
                                    part=old_tg.get("part"),
                                    reason=sanitize_log_text(str(e))[:200],
                                    updated_at=self.store.server_timestamp(),
                                ), old_tg)
                            self.store.write_mirror(rec.id, {
                                **_mirror_seed_fields(rec),
                                "providers": providers,
                            })
                    except Exception:
                        pass
                if flood:
                    log("FloodWait — stopping uploads for this run; next hourly run retries")
                    break
        # Maintenance pass (no new recording needed): new-student invites,
        # group renames, and leaving-student removal for groups that
        # already have a channel. Skipped in dry-run.
        if not self.dry_run:
            try:
                await self._sync_channels(schedule_view)
            except FloodWait:
                log("FloodWait during channel sync — stopping; next run retries")
            except Exception as e:
                log(f"Channel sync failed (uploads already done): {sanitize_log_text(str(e))[:200]}")
            # Summary retry/backfill pass: videos whose report was saved
            # after the upload (or uploaded by the pre-summary code) get
            # their one summary once the report exists.
            try:
                await self._post_pending_summaries(report_view, schedule_view)
            except Exception as e:
                log(f"Summary retry failed (uploads already done): {sanitize_log_text(str(e))[:200]}")
        return self.counts

    def _adopt_channel_key(self, key: str, group_name: str) -> str:
        """Upgrade a title-authoritative ('name:<slug>') channel doc to the
        app groupId key once snapshots exist. Without this, the first run
        after the first snapshot publish would create a SECOND channel for
        the same group. Returns the key to use (the groupId key, or the
        name key when the group is still unknown)."""
        if key.startswith("name:"):
            return key
        if self.store.get_channel(key):
            return key
        name_key = name_key_for(group_name)
        old = self.store.get_channel(name_key)
        if not old or not old.get("channelId"):
            return key
        adopted = dict(old)
        adopted["groupName"] = group_name
        adopted["updatedAt"] = self.store.server_timestamp()
        self.store.write_channel(key, adopted)
        self.store.delete_channel(name_key)
        log(f"Adopted channel doc {name_key} -> {key}")
        return key

    async def _cleanup_phantom_channels(self) -> None:
        """One-time repair of the run-#7 phantom channel (2026-12-07,
        teacher-approved): the seed parsed the YT-built video title
        "Friday - 15:00 - Nour und Linda — 2026-12-04 — الجزء الثاني"
        as a group name and created a channel for it, so part 2 sits in
        a parent-invisible channel with no invite links while part 1 is
        in the real "Nour und Linda" channel. The repair deletes the
        phantom Telegram channel + its telegram_channels doc and clears
        providers.telegram on the affected recording mirror(s), so the
        same run re-uploads part 2 into the real channel — the one
        exception to never-re-upload the teacher approved.

        Gated tightly: only a doc whose key or stored group name still
        carries a date/part suffix can ever match (real group names
        never contain either), and a doc with any family invite link is
        never touched. Idempotent: once the doc is gone it cannot
        re-fire. Never raises — a failure is logged and the run
        continues without the repair."""
        if self.dry_run:
            return
        try:
            docs = self.store.list_channels()
        except Exception as e:
            log("Phantom channel cleanup: cannot list channels "
                f"({sanitize_log_text(str(e))[:200]}) — skipping")
            return
        for doc in docs or []:
            if not isinstance(doc, dict):
                continue
            key = str(doc.get("_id") or "")
            group_name = str(doc.get("groupName") or "")
            if not _is_phantom_channel_signature(key, group_name):
                continue
            log(f"Phantom channel cleanup: doc {key!r} (group {group_name!r}) "
                "matches the bad-group-parse signature")
            families = doc.get("families") or {}
            has_invites = False
            if isinstance(families, dict):
                has_invites = any(
                    bool((fam or {}).get("inviteLink"))
                    for fam in families.values()
                    if isinstance(fam, dict)
                )
            if has_invites:
                log(f"Phantom channel cleanup: doc {key!r} has family invite "
                    "link(s) — leaving it untouched")
                continue
            try:
                channel_id = int(doc.get("channelId"))
            except (TypeError, ValueError):
                log(f"Phantom channel cleanup: doc {key!r} has no usable "
                    "channel id — leaving it untouched")
                continue
            try:
                await self._ensure_channel_access_hash(key, channel_id, doc)
                await self.gateway.delete_channel(channel_id)
            except Exception as e:
                log("Phantom channel cleanup: could not delete channel for "
                    f"doc {key!r} ({sanitize_log_text(str(e))[:200]}) — leaving it untouched")
                continue
            log(f"Phantom channel cleanup: deleted Telegram channel for doc {key!r}")
            try:
                self.store.delete_channel(key)
            except Exception as e:
                log("Phantom channel cleanup: channel deleted but doc "
                    f"{key!r} could not be removed ({sanitize_log_text(str(e))[:200]})")
                continue
            cleared = 0
            for mirror_doc in self._recent_mirror_docs():
                if not isinstance(mirror_doc, dict):
                    continue
                providers = mirror_doc.get("providers") or {}
                tg = providers.get("telegram") or {}
                try:
                    if int(tg.get("channelId") or 0) != channel_id:
                        continue
                except (TypeError, ValueError):
                    continue
                gid = str(mirror_doc.get("_id") or mirror_doc.get("grainRecordingId") or "")
                if not gid:
                    continue
                try:
                    self.store.clear_telegram_provider(gid)
                    cleared += 1
                except Exception as e:
                    log("Phantom channel cleanup: could not clear Telegram "
                        f"provider on mirror {gid} ({sanitize_log_text(str(e))[:200]})")
            log(f"Phantom channel cleanup: doc {key!r} removed, {cleared} "
                "recording mirror(s) re-queued — part 2 will re-upload to "
                "the real channel (approved one-time exception to "
                "never-re-upload)")
            # The mirror cache was populated before the clears — drop it
            # so the sibling check sees the cleared state.
            self._recent_mirrors_cache = None

    async def _sync_channels(self, schedule_view: dict[str, GroupSchedule]) -> None:
        """Lifecycle without a new recording: for every group in the
        schedule view that already has a channel — rename the channel when
        the group was renamed, create invite links for new students, and
        revoke links + remove members for students who left. The channel
        itself is created lazily on the group's first confirmed recording
        (the runner cannot see a group before its first snapshot/recording)."""
        for key, entry in schedule_view.items():
            if entry.ambiguous:
                # S7-19: never create invites for a merged same-name entry.
                log(f"Skipping channel sync for ambiguous group name \"{entry.group_name}\" (two groups share it)")
                continue
            group_key = entry.group_id or ("name:" + slugify_group_key(entry.group_name))
            group_key = self._adopt_channel_key(group_key, entry.group_name)
            doc = self.store.get_channel(group_key)
            if not doc or not doc.get("channelId"):
                continue
            channel_id = int(doc["channelId"])
            # Adopted channels must be addressed as InputChannel(id,
            # access_hash) — a bare id fails for channels Telethon has
            # not cached (live run #6). Recover the hash from the
            # account's dialogs once when the doc predates it.
            await self._ensure_channel_access_hash(group_key, channel_id, doc)
            # Backfill: channels created by the pre-photo code get the
            # teacher's logo once (flagged in the doc; never overwritten).
            await self._ensure_channel_photo(group_key, channel_id, doc, entry.group_name)
            # Backfill: channels created by the pre-folder code get filed
            # in their weekday folder once (never moved later).
            weekday_en = self._weekday_for_existing_channel(channel_id, entry)
            if weekday_en:
                await self._ensure_channel_folder(
                    group_key, channel_id, doc, entry.group_name, weekday_en
                )
            changed = False
            if str(doc.get("groupName") or "") != entry.group_name:
                await self.gateway.rename_channel(channel_id, build_channel_title(entry.group_name))
                doc["groupName"] = entry.group_name
                changed = True
                log(f"Renamed channel for group \"{entry.group_name}\"")
            families = dict(doc.get("families") or {})
            for student_id in entry.student_ids:
                if (families.get(student_id) or {}).get("inviteLink"):
                    continue
                label = f"Family: {first_name(entry.student_names.get(student_id, '')) or student_id}"
                link = await self.gateway.create_invite_link(channel_id, label)
                families[student_id] = {"inviteLink": link}
                changed = True
                self.counts["invites_created"] += 1
                log(f"Created invite link for one family in \"{entry.group_name}\"")
            for student_id in [s for s in families if s not in entry.student_ids]:
                fam = families.pop(student_id)
                link = str((fam or {}).get("inviteLink") or "")
                if link:
                    try:
                        await self.gateway.revoke_invite_link(channel_id, link)
                    except Exception:
                        pass
                try:
                    importers = await self.gateway.list_importers(channel_id)
                    for imp in importers:
                        if imp.get("invite_link") == link and imp.get("user_id"):
                            await self.gateway.remove_member(channel_id, imp["user_id"])
                except Exception:
                    pass  # link revoked above; member removal is best effort
                changed = True
                log(f"Removed one family from \"{entry.group_name}\" (link revoked)")
            if changed:
                doc["families"] = families
                doc["updatedAt"] = self.store.server_timestamp()
                self.store.write_channel(group_key, doc)

    async def _ensure_channel_access_hash(self, group_key: str, channel_id: int,
                                          channel_doc: dict | None) -> int | None:
        """Address an adopted channel as InputChannel(id, access_hash) —
        see TelegramGateway.register_channel for why a bare id fails
        (live run #6: 'Could not find the input entity for
        PeerUser(...)'). The hash is stored in the telegram_channels doc
        at creation; for older docs it is recovered once from the
        account's dialogs and stored. Never raises and never fails an
        upload or a sync pass: without a hash the gateway falls back to
        the bare id. Returns the hash when known, else None. Skipped in
        dry-run."""
        if self.dry_run:
            return None
        group_name = str((channel_doc or {}).get("groupName") or "").strip()
        access_hash = (channel_doc or {}).get("accessHash")
        if access_hash:
            try:
                self.gateway.register_channel(channel_id, int(access_hash))
                return int(access_hash)
            except (TypeError, ValueError):
                pass
        try:
            found = await self.gateway.find_channel_access_hash(channel_id)
        except Exception as e:
            log(f"Channel access-hash lookup failed for \"{group_name}\" — "
                "continuing with bare id: "
                f"{sanitize_log_text(str(e))[:200]}")
            return None
        if found:
            try:
                found = int(found)
            except (TypeError, ValueError):
                return None
            self.gateway.register_channel(channel_id, found)
            try:
                self.store.write_channel(group_key, {
                    "accessHash": found,
                    "updatedAt": self.store.server_timestamp(),
                })
            except Exception as e:
                # The hash is registered for this run; a failed persist
                # only means the next run recovers it again. It must
                # never abort the upload.
                log(f"Channel access-hash persist failed for \"{group_name}\" — "
                    f"upload continues: {sanitize_log_text(str(e))[:200]}")
            log(f"Recovered channel access hash for \"{group_name}\"")
            return found
        return None

    async def _ensure_content_protection(self, group_key: str, channel_id: int,
                                         channel_doc: dict | None,
                                         group_name: str,
                                         required: bool) -> bool:
        """Restrict Saving Content, once per channel (contentProtectionSet
        flag in the doc). For a NEWLY created channel (required=True) a
        failure raises — no video goes into an unprotected channel — but
        the channel doc is already persisted by then, so the next run
        reuses the SAME channel and retries instead of orphaning it and
        creating a duplicate. For a pre-existing channel the old code
        enabled protection at creation and only the flag is missing, so
        a failure is logged and the upload continues. The flag persist
        itself never fails an upload (re-enabling is idempotent)."""
        if self.dry_run:
            return False
        if (channel_doc or {}).get("contentProtectionSet"):
            return False
        try:
            await self.gateway.enable_content_protection(channel_id)
        except Exception as e:
            if required:
                raise
            log(f"Content protection check failed for \"{group_name}\" — "
                f"upload continues: {sanitize_log_text(str(e))[:200]}")
            return False
        try:
            self.store.write_channel(group_key, {
                "contentProtectionSet": True,
                "updatedAt": self.store.server_timestamp(),
            })
        except Exception as e:
            log(f"Content protection flag persist failed for \"{group_name}\" — "
                f"upload continues: {sanitize_log_text(str(e))[:200]}")
        return True

    async def _ensure_channel_photo(self, group_key: str, channel_id: int,
                                    channel_doc: dict | None, group_name: str) -> bool:
        """Set the channel photo to the teacher's logo, ONCE per channel.
        The telegram_channels doc carries a photoSet flag: when it is set
        the photo is never touched again, so a photo the teacher set
        manually by hand is never overwritten. A missing logo file or a
        failed set is logged and ignored — the photo must NEVER fail an
        upload (or a sync pass). Returns True when the photo was set."""
        if self.dry_run:
            return False
        if (channel_doc or {}).get("photoSet"):
            return False
        photo_path = resolve_channel_photo_path(self.repo_root)
        if photo_path is None:
            log("Channel photo file not found in the repo checkout — skipping photo")
            return False
        try:
            await self.gateway.set_channel_photo(channel_id, str(photo_path))
        except Exception as e:
            log(f"Channel photo failed for \"{group_name}\" — upload continues: "
                f"{sanitize_log_text(str(e))[:200]}")
            return False
        try:
            self.store.write_channel(group_key, {
                "photoSet": True,
                "updatedAt": self.store.server_timestamp(),
            })
        except Exception as e:
            log(f"Channel photo flag persist failed for \"{group_name}\" — "
                f"upload continues: {sanitize_log_text(str(e))[:200]}")
        self.counts["photos_set"] += 1
        log(f"Set channel photo for \"{group_name}\"")
        return True

    async def _ensure_channel_folder(self, group_key: str, channel_id: int,
                                     channel_doc: dict | None, group_name: str,
                                     weekday_en: str | None) -> bool:
        """File the channel in the teacher's weekday folder (Arabic title),
        ONCE per channel. The telegram_channels doc records folderSet =
        the English weekday the channel was filed under; a channel is
        never moved to another folder later (a group with lessons on two
        weekdays keeps the weekday of the recording that created it).
        Folder failures never fail an upload (or a sync pass). Returns
        True when the channel was filed."""
        if self.dry_run:
            return False
        title = weekday_folder_title(weekday_en) if weekday_en else None
        if not title:
            return False
        if (channel_doc or {}).get("folderSet"):
            return False  # already filed — never move it
        try:
            await self.gateway.add_channel_to_folder(channel_id, title)
        except Exception as e:
            if "DIALOG_FILTERS_TOO_MUCH" in str(e):
                # Account folder limit reached (live 2026-12-17): record
                # once so later runs stop retrying/logging; upload is
                # unaffected. Teacher frees a folder to re-enable.
                log(f"Channel folder skipped for \"{group_name}\" — "
                    "Telegram folder limit reached")
                try:
                    self.store.write_channel(group_key, {
                        "folderSet": "limit",
                        "updatedAt": self.store.server_timestamp(),
                    })
                except Exception:
                    pass
                return False
            log(f"Channel folder failed for \"{group_name}\" — upload continues: "
                f"{sanitize_log_text(str(e))[:200]}")
            return False
        try:
            self.store.write_channel(group_key, {
                "folderSet": weekday_en,
                "updatedAt": self.store.server_timestamp(),
            })
        except Exception as e:
            log(f"Channel folder flag persist failed for \"{group_name}\" — "
                f"upload continues: {sanitize_log_text(str(e))[:200]}")
        self.counts["folders_set"] += 1
        log(f"Added channel for \"{group_name}\" to folder \"{title}\"")
        return True

    def _weekday_for_existing_channel(self, channel_id: int, entry: GroupSchedule) -> str | None:
        """Weekday for backfilling a channel created by the pre-folder
        code: the weekday of its EARLIEST complete Telegram mirror (the
        recording that created the channel). Falls back to the group's
        schedule when every slot falls on the same weekday; when the group
        meets on several weekdays and no mirror exists yet, None — the
        next upload files it by its own recording's weekday."""
        best: tuple[str, str] | None = None
        for doc in self._recent_mirror_docs():
            tg = (doc.get("providers") or {}).get("telegram") or {}
            try:
                if int(tg.get("channelId") or 0) != int(channel_id):
                    continue
            except (TypeError, ValueError):
                continue
            if _status_token(tg) != "complete":
                continue
            start = str(doc.get("startDatetime") or "")
            weekday, _ = cairo_weekday_time(start)
            if not weekday:
                continue
            if best is None or start < best[0]:
                best = (start, weekday)
        if best is not None:
            return best[1]
        weekdays = {w for (w, _t) in (entry.slots or set())}
        if len(weekdays) == 1:
            return next(iter(weekdays))
        return None

    async def _post_lesson_summary(self, rec: Recording, channel_id: int,
                                   report_view: dict | None) -> bool:
        """Post the ONE short Arabic lesson summary (what was explained +
        homework, from the lesson report the teacher already saved) under
        the video that was just uploaded. Returns True when the summary is
        posted (or already was). Never raises — a summary failure must
        never fail the upload that already succeeded.

        Exactly-once, per recording: the mirror doc carries summaryPosted
        AND summaryMessageId. Both are written only AFTER a successful
        send, so a failed send leaves them unset and the next run retries.
        A crash between a successful send and the flag write is caught by
        the content check: find_message_id_with_text finds the already-
        posted text and stores its id, so the message is never posted
        twice and retraction can delete it later. Older docs that have
        summaryPosted without an id get the id backfilled the same way;
        if the exact text is no longer in recent history, nothing is
        reposted."""
        if self.dry_run:
            return False
        try:
            mirror = self.store.get_mirror(rec.id) or {}
            providers = dict(mirror.get("providers") or {})
            tg = dict(providers.get("telegram") or {})
            already_posted = bool(tg.get("summaryPosted"))
            if already_posted and tg.get("summaryMessageId"):
                return True
            snapshot = (report_view or {}).get(normalize_name(rec.group_name))
            date = cairo_date_string(rec.start_datetime)
            found = find_lesson_summary(snapshot, date, rec.id) if snapshot else None
            if not found:
                if already_posted:
                    return True
                log(f"No lesson summary yet for {rec.id} "
                    "(report not saved or incomplete) — will retry next run")
                return False
            taught, homework = found
            text = build_summary_message(rec.group_name, date, taught, homework)
            sent = False
            try:
                summary_message_id = await self.gateway.find_message_id_with_text(
                    channel_id, text
                )
                if summary_message_id:
                    # A previous run sent it but crashed before flagging
                    # it, or this is an older flag-only summary whose id
                    # is being backfilled for retraction.
                    log(f"Lesson summary already in channel for {rec.id} — marking posted")
                elif already_posted:
                    # Flag says it was posted, but the exact text is no
                    # longer in recent history (or the report changed).
                    # Never risk a duplicate just to recover the id.
                    return True
                else:
                    summary_message_id = await self.gateway.send_message(
                        channel_id, text
                    )
                    sent = True
                    log(f"Posted lesson summary for {rec.id}")
            except Exception as e:
                log(f"Lesson summary failed for {rec.id} (will retry next run): "
                    f"{sanitize_log_text(str(e))[:200]}")
                return False
            tg["summaryPosted"] = True
            if summary_message_id:
                tg["summaryMessageId"] = int(summary_message_id)
            providers["telegram"] = tg
            self.store.write_mirror(rec.id, {
                **_mirror_seed_fields(rec),
                "providers": providers,
            })
            if sent:
                self.counts["summaries_posted"] += 1
            return True
        except Exception as e:
            log(f"Lesson summary failed for {rec.id}: {sanitize_log_text(str(e))[:200]}")
            return False

    async def _post_pending_summaries(self, report_view: dict | None,
                                      schedule_view: dict | None = None) -> None:
        """Retry/backfill pass: mirrors whose video is complete but whose
        summary was never posted — the report was saved after the upload,
        or the video was uploaded by the pre-summary code (e.g. the
        rollout's first runs). Also backfills summaryMessageId on older
        flag-only summaries so retraction can delete them. Attempts at
        most SUMMARY_RETRY_LIMIT per run, oldest first
        (list_recent_mirrors is newest-first, so iterate in reverse).
        Skipped in dry-run."""
        if self.dry_run:
            return
        posted = 0
        attempts = 0
        # F30: the seed loop already pages with limit=1000 (N43) — the
        # backfill shared the 200-doc cap, so pending summaries past 200
        # never retried (30 days x ~26/day ~= 780 docs).
        docs = self.store.list_recent_mirrors(limit=1000)
        for doc in reversed(docs):
            if attempts >= SUMMARY_RETRY_LIMIT:
                break
            gid = str(doc.get("_id") or doc.get("grainRecordingId") or "")
            if not gid:
                continue
            # P9: never post a lesson summary for a removed recording.
            if _mirror_removed(doc):
                continue
            providers = doc.get("providers") or {}
            tg = providers.get("telegram") or {}
            if _status_token(tg) != "complete" or not is_telegram_message_link(
                str(tg.get("url") or "")
            ):
                continue
            if tg.get("summaryPosted") and tg.get("summaryMessageId"):
                continue
            channel_id = tg.get("channelId")
            if not channel_id:
                continue
            title = str(doc.get("title") or "")
            rec = Recording(
                id=gid, title=title,
                group_name=parse_group_name_from_title(title),
                start_datetime=str(doc.get("startDatetime") or ""),
                duration_seconds=_safe_duration_seconds(doc.get("durationSeconds") or 0),
            )
            if schedule_view is not None:
                # The summary goes to an adopted channel: resolve its
                # access hash first (same as the upload path), or the
                # send fails with 'Could not find the input entity'.
                ckey = self._adopt_channel_key(
                    group_key_for(rec, schedule_view), rec.group_name
                )
                cdoc = self.store.get_channel(ckey)
                if cdoc and cdoc.get("channelId"):
                    await self._ensure_channel_access_hash(
                        ckey, int(channel_id), cdoc
                    )
            was_posted = bool(tg.get("summaryPosted"))
            # S7-19: a same-name ambiguous group's summary could belong
            # to the other group — never post it into this channel.
            if schedule_view is not None:
                sched = schedule_view.get(normalize_name(rec.group_name))
                if sched is not None and sched.ambiguous:
                    continue
            # S7-12: count the attempt only when a summary is actually
            # available to post (or a flag-only backfill is owed).
            # Recordings whose report is not saved yet used to consume
            # the whole retry budget and starve ready summaries.
            snapshot = (report_view or {}).get(normalize_name(rec.group_name))
            summary_available = bool(
                snapshot
                and find_lesson_summary(snapshot, cairo_date_string(rec.start_datetime), rec.id)
            )
            if not summary_available and not was_posted:
                continue
            attempts += 1
            if await self._post_lesson_summary(
                rec, int(channel_id), report_view
            ) and not was_posted:
                posted += 1
        if posted:
            log(f"Posted {posted} pending lesson summar{'y' if posted == 1 else 'ies'}")

    def _recent_mirror_docs(self) -> list[dict]:
        """Recent mirror docs, fetched once per run and cached (the seed
        and the sibling check both need them; one Firestore query)."""
        if self._recent_mirrors_cache is None:
            try:
                # S8-127: 1000 like the seed — at 200 the part-1 sibling
                # fell out of the window inside Grain's 30-day retention.
                self._recent_mirrors_cache = self.store.list_recent_mirrors(limit=1000)
            except Exception:
                self._recent_mirrors_cache = []
        return self._recent_mirrors_cache

    def _sibling_part1_confirmed(self, rec: Recording, schedule_view,
                                 now: datetime, all_recordings: list[Recording]
                                 ) -> tuple[bool, str]:
        """Part-2 sibling confirmation (dry-run #5 finding, 2026-12-06):
        Zoom free cuts each lesson at 40 min, so part 2 starts ~40+ min
        after the lesson slot — the ±15 min slot tolerance can never
        confirm it, and parents would only ever get part 1. A part 2
        confirms when its part-1 sibling — SAME group, SAME Cairo date,
        starting EARLIER — either confirms by the normal trigger in this
        run, or already has a complete Telegram mirror from an earlier
        run. "Is part 2" is decided by part_by_marker_or_offset: the
        part marker is authoritative when present (it only exists on the
        video titles the YouTube/Dailymotion mirrors build, in seeded
        mirror docs); bare Grain titles carry no marker at all, so the
        YT lone-recording offset rule decides (>25 min after the
        scheduled time in the title). The link is group + date + the
        earlier start, NEVER time proximity alone: a part-2 start at
        slot+45 sits within 15 min of the NEXT lesson's slot, so
        widening the tolerance would mis-assign it to the next lesson.
        A part 2 with no confirmed part-1 sibling stays held. Returns
        (confirmed, evidence) — the evidence names the sibling recording
        id and how it confirmed, for the log line."""
        if part_by_marker_or_offset(rec) != 2:
            return (False, "")
        key = sibling_key(
            rec.group_name or parse_group_name_from_title(rec.title),
            rec.start_datetime,
        )
        if key is None:
            return (False, "")
        rec_start = _start_datetime_or_none(rec.start_datetime)
        if rec_start is None:
            return (False, "")
        # (a) Sibling in this run's queue: mirror already complete, or it
        # confirms by the normal trigger (zoom-id / slot / title). The
        # sibling must itself be part 1 and start earlier.
        for sib in find_part_siblings(rec, all_recordings):
            if part_by_marker_or_offset(sib) != 1:
                continue
            sib_start = _start_datetime_or_none(sib.start_datetime)
            if sib_start is None or sib_start >= rec_start:
                continue
            mirror = self.store.get_mirror(sib.id) or {}
            tg = (mirror.get("providers") or {}).get("telegram") or {}
            if _tg_video_already_sent(tg):
                return (True, f"part-1 sibling {sib.id} already mirrored")
            decision, reason = confirm_session(sib, schedule_view, now)
            if decision == "confirmed":
                return (True, f"part-1 sibling {sib.id} confirmed ({reason})")
        # (b) Sibling older than the 48h Grain window: not in the queue
        # (complete mirrors are skipped from the seed), so look for its
        # complete mirror doc directly — same group + same date, part 1
        # (the doc's stored `part` field when present, else the marker,
        # else the offset rule), starting earlier.
        for doc in self._recent_mirror_docs():
            if not isinstance(doc, dict):
                continue
            title = str(doc.get("title") or "")
            start = str(doc.get("startDatetime") or "")
            if sibling_key(parse_group_name_from_title(title), start) != key:
                continue
            doc_start = _start_datetime_or_none(start)
            if doc_start is None or doc_start >= rec_start:
                continue
            part = _mirror_doc_part(doc)
            if part is None:
                part = part_by_marker_or_offset(
                    Recording(title=title, start_datetime=start)
                )
            if part != 1:
                continue
            providers = doc.get("providers") or {}
            tg = providers.get("telegram") or {}
            if _tg_video_already_sent(tg):
                gid = str(doc.get("_id") or doc.get("grainRecordingId") or "")
                return (True, f"part-1 sibling {gid} already mirrored")
        return (False, "")

    def _summary_shared_with_live_recording(
        self, rec_id: str, channel_id: int, summary_message_id: int
    ) -> bool:
        """True when another non-removed complete mirror references the
        same summary message. A two-part lesson posts ONE summary and
        both part docs store its id; retracting one part must not delete
        the summary while the other part remains in the channel."""
        for doc in self.store.list_recent_mirrors(limit=1000):
            gid = str(doc.get("_id") or doc.get("grainRecordingId") or "")
            if not gid or gid == rec_id or _mirror_removed(doc):
                continue
            tg = (doc.get("providers") or {}).get("telegram") or {}
            try:
                same_summary = (
                    int(tg.get("channelId") or 0) == int(channel_id)
                    and int(tg.get("summaryMessageId") or 0)
                    == int(summary_message_id)
                )
            except (TypeError, ValueError):
                continue
            if same_summary and _status_token(tg) == "complete" and (
                is_telegram_message_link(str(tg.get("url") or ""))
            ):
                return True
        return False

    async def _retract_one(self, rec: Recording, mirror: dict,
                           schedule_view) -> None:
        """P9 retraction (fifth-pass review 2026-12-07): delete the
        Telegram video message and, when its id is stored and it is not
        shared with a live sibling part, the lesson-summary message;
        then clear providers.telegram. The `removed` flag stays on the
        doc so the recording never re-queues. Runs BEFORE any
        confirm/hold/upload logic — a removed recording is never
        (re-)uploaded, even when it is still inside the 48h Grain list.
        A delete failure counts as failed and retries on the next run;
        the provider entry is cleared only after successful deletes
        (or when there was no message at all)."""
        if self.dry_run:
            log(f"DRY RUN: would retract {rec.id} (removed from the library)")
            self.counts["retracted"] += 1
            return
        providers = dict(mirror.get("providers") or {})
        tg = providers.get("telegram") or {}
        channel_id = tg.get("channelId")
        message_ids: list[int] = []
        for raw_id in (tg.get("messageId"), tg.get("summaryMessageId")):
            try:
                message_id = int(raw_id)
            except (TypeError, ValueError):
                continue
            if message_id and message_id not in message_ids:
                message_ids.append(message_id)
        if channel_id and message_ids:
            try:
                key = group_key_for(rec, schedule_view)
                key = self._adopt_channel_key(key, rec.group_name)
                channel_doc = self.store.get_channel(key) or {}
                # Never raises (falls back to the bare id); the delete
                # itself decides whether the message is gone.
                await self._ensure_channel_access_hash(key, int(channel_id), channel_doc)
                def _as_int(value):
                    try:
                        return int(value)
                    except (TypeError, ValueError):
                        return None

                summary_message_id = _as_int(tg.get("summaryMessageId"))
                video_message_id = _as_int(tg.get("messageId"))
                deleted = 0
                for message_id in message_ids:
                    if (
                        summary_message_id
                        and message_id == summary_message_id
                        and message_id != video_message_id
                        and self._summary_shared_with_live_recording(
                            rec.id, int(channel_id), message_id
                        )
                    ):
                        log(
                            f"Retract {rec.id}: keeping shared lesson "
                            "summary for the remaining lesson part"
                        )
                        continue
                    await self.gateway.delete_message(
                        int(channel_id), int(message_id)
                    )
                    deleted += 1
                log(
                    f"Retracted {rec.id} — deleted {deleted} Telegram "
                    "message(s) from channel"
                )
            except Exception as e:
                log(f"Retract {rec.id} failed ({sanitize_log_text(str(e))[:200]}) — will retry next run")
                self.counts["failed"] += 1
                return
        else:
            log(f"Skip {rec.id} — removed from the library, no Telegram message to delete")
        try:
            self.store.clear_telegram_provider(rec.id)
        except Exception as e:
            log(f"Retract {rec.id}: could not clear telegram provider ({sanitize_log_text(str(e))[:200]})")
        self.counts["retracted"] += 1

    async def _finalize_uploaded(self, rec: Recording, providers: dict,
                                 old_tg: dict, channel_id: int,
                                 message_id: int, part) -> bool:
        """Export the message link and write the complete mirror for a
        video that is ALREADY in the channel. Never re-uploads. A
        failure here (link export, bad link format, Firestore write)
        keeps the 'uploaded' state with channelId+messageId so the
        next run finalizes again — previously such a failure erased
        the ids and the next run posted a duplicate video."""
        try:
            link = await self.gateway.export_message_link(channel_id, message_id)
            if not is_telegram_message_link(link):
                raise RuntimeError("Telegram returned an unexpected message link format")
            providers["telegram"] = _preserve_summary_fields(
                telegram_provider_doc(
                    "complete", channel_id=channel_id, message_id=message_id,
                    message_link=link, part=part,
                    updated_at=self.store.server_timestamp(),
                ), old_tg)
            self.store.write_mirror(rec.id, {
                "ownerUid": OWNER_UID,
                "grainRecordingId": rec.id,
                "title": rec.title,
                "startDatetime": rec.start_datetime,
                "durationSeconds": rec.duration_seconds,
                "mediaType": rec.media_type,
                "part": part,
                "providers": providers,
                "updatedAt": self.store.server_timestamp(),
            })
            return True
        except Exception as e:
            log(f"Finalize {rec.id} failed ({sanitize_log_text(str(e))[:200]}) — "
                "video already in channel; next run finalizes, no re-upload")
            self.counts["failed"] += 1
            try:
                providers["telegram"] = _preserve_summary_fields(
                    telegram_provider_doc(
                        "uploaded", channel_id=channel_id,
                        message_id=message_id, part=part,
                        reason=sanitize_log_text(str(e))[:200],
                        updated_at=self.store.server_timestamp(),
                    ), old_tg)
                self.store.write_mirror(rec.id, {
                    **_mirror_seed_fields(rec, _positive_part(part)),
                    "providers": providers,
                })
            except Exception:
                pass
            return False

    async def _process_one(self, rec: Recording, schedule_view, now: datetime,
                           all_recordings: list[Recording], report_view: dict | None = None) -> None:
        # --- idempotency: never re-upload a complete mirror ----------------
        mirror = self.store.get_mirror(rec.id) or {}
        providers = dict(mirror.get("providers") or {})
        tg = providers.get("telegram") or {}
        # P9 (fifth-pass review 2026-12-07): the teacher removed this
        # recording from the Grain library — retract the Telegram
        # message instead of (re-)uploading it. Runs BEFORE the
        # complete/blocked/uploading skips: a removed recording with a
        # complete mirror must still be deleted from the channel.
        if _mirror_removed(mirror):
            await self._retract_one(rec, mirror, schedule_view)
            return
        if _status_token(tg) == "complete" and is_telegram_message_link(str(tg.get("url") or "")):
            log(f"Skip {rec.id} — Telegram mirror already complete")
            self.counts["skipped"] += 1
            return
        if tg.get("channelId") and tg.get("messageId"):
            # A previous run's send_file succeeded but the complete-write
            # did not (status 'uploaded'). Finalize only — exporting the
            # link again — NEVER download/re-upload a duplicate. This
            # runs before the blocked/uploading/confirm checks: the
            # video is already in the channel, confirmation is moot.
            try:
                channel_id = int(tg["channelId"])
                message_id = int(tg["messageId"])
            except (TypeError, ValueError):
                channel_id = message_id = 0
            if channel_id and message_id:
                if self.dry_run:
                    log(f"DRY RUN: would finalize {rec.id} (already uploaded; no re-upload)")
                    self.counts["skipped"] += 1
                    return
                part = _positive_part(tg.get("part")) or _positive_part(mirror.get("part"))
                key = group_key_for(rec, schedule_view)
                key = self._adopt_channel_key(key, rec.group_name)
                channel_doc = self.store.get_channel(key) or {}
                await self._ensure_channel_access_hash(key, channel_id, channel_doc)
                if await self._finalize_uploaded(
                    rec, providers, tg, channel_id, message_id, part
                ):
                    log(f"Finalized {rec.id} — already uploaded, no re-upload")
                    await self._post_lesson_summary(rec, channel_id, report_view)
                return
        if _status_token(tg) == "ignored":
            log(f"Skip {rec.id} — nonstandard title already terminally ignored")
            self.counts["ignored"] += 1
            return
        if _status_token(tg) == "blocked" and tg.get("blockedUntil"):
            try:
                until = datetime.fromisoformat(str(tg["blockedUntil"]).replace("Z", "+00:00"))
                if until.tzinfo is None:
                    until = until.replace(tzinfo=timezone.utc)
                if until > now:
                    log(f"Skip {rec.id} — Telegram blocked until {tg['blockedUntil']}")
                    self.counts["skipped"] += 1
                    return
            except ValueError:
                pass
        if _status_token(tg) == "uploading" and tg.get("updatedAt"):
            # A crash between upload and Firestore write leaves 'uploading'.
            # < 30 min old: probably still uploading — skip this run.
            # Older: retry (a duplicate post in the channel is possible but
            # harmless; a silently lost video is worse).
            updated = tg.get("updatedAt")
            try:
                updated_dt = updated.to_datetime(timezone.utc) if hasattr(updated, "to_datetime") else datetime.fromisoformat(str(updated).replace("Z", "+00:00"))
                if updated_dt.tzinfo is None:
                    updated_dt = updated_dt.replace(tzinfo=timezone.utc)
                if now - updated_dt < timedelta(minutes=UPLOADING_STALE_MINUTES):
                    log(f"Skip {rec.id} — upload in progress (started < {UPLOADING_STALE_MINUTES} min ago)")
                    self.counts["skipped"] += 1
                    return
            except (ValueError, TypeError):
                pass

        # --- calendar/Zoom-aware trigger ------------------------------------
        decision, reason = confirm_session(rec, schedule_view, now)
        if decision == "ignored":
            # Bare/nonstandard title: persist the terminal state once so
            # the seed drops it forever; other recordings continue.
            log(f"Ignore {rec.id} — nonstandard title; no channel, no upload, no retry")
            self.counts["ignored"] += 1
            if not self.dry_run:
                providers["telegram"] = _preserve_summary_fields(
                    telegram_provider_doc(
                        "ignored", reason=reason,
                        updated_at=self.store.server_timestamp(),
                    ), tg)
                self.store.write_mirror(rec.id, {
                    **_mirror_seed_fields(rec),
                    "providers": providers,
                })
            return
        if decision == "not-ready":
            log(f"Skip {rec.id} — session not ended yet ({reason})")
            self.counts["skipped"] += 1
            return
        if decision == "held" and reason == "schedule-unconfirmed":
            # Part 2 of a lesson starts ~40+ min after the slot (Zoom
            # 40-min cut) — no tolerance window can confirm it without
            # mis-assigning it to the next lesson. Its part-1 sibling is
            # the proof instead (group + date + part marker, never time
            # proximity alone). A part 2 with no confirmed sibling stays held.
            sibling_ok, sibling_evidence = self._sibling_part1_confirmed(
                rec, schedule_view, now, all_recordings
            )
            if sibling_ok:
                decision, reason = "confirmed", f"sibling-part-1 ({sibling_evidence})"
        # Part for the caption + mirror doc (also recorded on held docs so
        # the seed can re-queue them — Bug C).
        part = detect_part(rec, find_siblings(rec, all_recordings))
        if decision == "held":
            detail = hold_detail(rec, schedule_view, reason)
            log(f"Hold {rec.id} — session unconfirmed ({reason})"
                + (f"; {detail}" if detail else "")
                + "; no channel, no upload")
            self.counts["held"] += 1
            if not self.dry_run:
                providers["telegram"] = telegram_provider_doc(
                    "held", reason=reason,
                    updated_at=self.store.server_timestamp(),
                )
                self.store.write_mirror(rec.id, {
                    **_mirror_seed_fields(rec, part),
                    "providers": providers,
                })
            return
        self.counts["confirmed"] += 1
        log(f"Confirmed {rec.id} (\"{rec.title}\") — {reason}")

        caption = build_caption(rec, part)

        if self.dry_run:
            log(f"DRY RUN: would upload {rec.id} part {part} to channel of \"{rec.group_name}\"")
            return

        # --- channel resolve / auto-create ----------------------------------
        key = group_key_for(rec, schedule_view)
        key = self._adopt_channel_key(key, rec.group_name)
        channel_doc = self.store.get_channel(key)
        entry = resolve_schedule_entry(rec.group_name, schedule_view)
        just_created = False
        if channel_doc and channel_doc.get("channelId"):
            channel_id = int(channel_doc["channelId"])
        else:
            just_created = True
            title = build_channel_title(rec.group_name)
            created = await self.gateway.create_channel(title, CHANNEL_ABOUT)
            channel_id = int(created["id"])
            # Persist the access hash at creation and register it at
            # once, so even the protection call below already addresses
            # the channel as InputChannel(id, access_hash).
            access_hash = created.get("access_hash")
            new_doc = {
                "ownerUid": OWNER_UID,
                "groupId": (entry.group_id if entry else ""),
                "groupName": rec.group_name,
                "channelId": channel_id,
                "families": {},
                "createdAt": self.store.server_timestamp(),
                "updatedAt": self.store.server_timestamp(),
            }
            if access_hash:
                try:
                    access_hash = int(access_hash)
                    self.gateway.register_channel(channel_id, access_hash)
                    new_doc["accessHash"] = access_hash
                except (TypeError, ValueError):
                    pass
            # Persist the channel doc BEFORE any further Telegram call:
            # if content protection (or anything after) fails, the next
            # run reuses this channel instead of orphaning it in
            # Telegram and creating a duplicate.
            self.store.write_channel(key, new_doc)
            self.counts["channels_created"] += 1
            log(f"Created private channel for \"{rec.group_name}\"")
            channel_doc = dict(new_doc)

        # Adopted channels must be addressed as InputChannel(id,
        # access_hash) — a bare id fails for channels Telethon has not
        # cached (live run #6). Fresh creates registered above; older
        # docs backfill the hash from the account's dialogs once.
        await self._ensure_channel_access_hash(key, channel_id, channel_doc or {})
        # Restrict Saving Content: required before the first video goes
        # into a new channel; a flag backfill for existing channels.
        await self._ensure_content_protection(
            key, channel_id, channel_doc or {}, rec.group_name,
            required=just_created,
        )

        # Channel photo = the teacher's logo, once per channel (also
        # backfills channels the pre-photo code created; never overwrites
        # a photo the teacher set manually — see _ensure_channel_photo).
        await self._ensure_channel_photo(key, channel_id, channel_doc or {}, rec.group_name)
        # Weekday folder: the channel is filed under the weekday of the
        # recording that created it (Arabic folder title, teacher's
        # Telegram only). Never moved later — see _ensure_channel_folder.
        weekday_en, _ = cairo_weekday_time(rec.start_datetime)
        await self._ensure_channel_folder(
            key, channel_id, channel_doc or {}, rec.group_name, weekday_en
        )

        # --- per-family invite links (usage_limit=2) ------------------------
        families = dict((channel_doc or {}).get("families") or {})
        for student_id in (entry.student_ids if entry else []):
            fam = families.get(student_id) or {}
            if fam.get("inviteLink"):
                continue
            label = f"Family: {first_name(entry.student_names.get(student_id, '')) or student_id}"
            try:
                link = await self.gateway.create_invite_link(channel_id, label)
            except Exception as e:
                # F32: one family's invite failing (e.g. Telethon
                # FloodWaitError, which the upload path converts but the
                # invite path never did) must not abort the video upload
                # for the whole recording — the missing invite is
                # backfilled by _sync_channels. The link itself is never
                # logged (it is an access token).
                log(f"Invite link failed for one family in \"{rec.group_name}\" (upload continues): {sanitize_log_text(str(e))[:200]}")
                continue
            # NOTE: the link itself is never logged (it is an access token).
            families[student_id] = {"inviteLink": link}
            try:
                self.store.write_channel(key, {
                    "families": families,
                    "updatedAt": self.store.server_timestamp(),
                })
            except Exception as e:
                # Persisting the invite must not abort the video upload;
                # _sync_channels backfills a fresh link next run.
                log(f"Invite link persist failed for one family in \"{rec.group_name}\" (upload continues): {sanitize_log_text(str(e))[:200]}")
                continue
            self.counts["invites_created"] += 1
            log(f"Created invite link for one family in \"{rec.group_name}\"")

        # --- download + upload (one at a time) -------------------------------
        self.temp_dir.mkdir(parents=True, exist_ok=True)
        dest = self.temp_dir / f"{rec.id}.mp4"
        providers["telegram"] = _preserve_summary_fields(
            telegram_provider_doc(
                "uploading", channel_id=channel_id, part=part,
                updated_at=self.store.server_timestamp(),
            ), tg)
        self.store.write_mirror(rec.id, {
            **_mirror_seed_fields(rec, part),
            "providers": providers,
        })
        finalized = False
        try:
            size = download_recording(rec.id, str(dest), self.repo_root)
            if not size or size <= 0:
                raise RuntimeError(f"download failed for {rec.id}: empty file")
            log(f"Downloaded {rec.id} ({size} bytes)")
            last_pct = [0]

            def progress(sent, total):
                pct = int(sent * 100 / total) if total else 0
                if pct - last_pct[0] >= 25:
                    last_pct[0] = pct
                    log(f"Upload {rec.id}: {pct}%")

            try:
                message_id = await self.gateway.upload_video(
                    channel_id, str(dest), caption, progress=progress
                )
            except Exception as e:
                seconds = getattr(e, "seconds", None)
                if isinstance(seconds, (int, float)) and seconds:
                    # Record the block so the next runs skip until it lifts.
                    blocked_until = (
                        datetime.now(timezone.utc) + timedelta(seconds=int(seconds))
                    ).isoformat()
                    providers["telegram"] = _preserve_summary_fields(
                        telegram_provider_doc(
                            "blocked", channel_id=channel_id, part=part,
                            reason="flood-wait", blocked_until=blocked_until,
                            updated_at=self.store.server_timestamp(),
                        ), tg)
                    self.store.write_mirror(rec.id, {
                        **_mirror_seed_fields(rec, part),
                        "providers": providers,
                    })
                    raise FloodWait(int(seconds)) from e
                raise
            # Persist channelId+messageId IMMEDIATELY: from here on the
            # video is in the channel, and any later failure (link
            # export, complete-write) must finalize on a later run,
            # never re-upload a duplicate.
            providers["telegram"] = _preserve_summary_fields(
                telegram_provider_doc(
                    "uploaded", channel_id=channel_id,
                    message_id=message_id, part=part,
                    updated_at=self.store.server_timestamp(),
                ), tg)
            self.store.write_mirror(rec.id, {
                **_mirror_seed_fields(rec, part),
                "providers": providers,
            })
            self.counts["uploaded"] += 1
            log(f"Uploaded {rec.id} part {part} to Telegram")
            finalized = await self._finalize_uploaded(
                rec, providers, tg, channel_id, message_id, part
            )
        finally:
            try:
                dest.unlink(missing_ok=True)
            except OSError:
                pass
        if not finalized:
            return

        # Lesson summary: one short Arabic message under the video (what
        # was explained + homework, from the saved report). Best effort —
        # it never fails the upload, and the retry pass picks it up later.
        await self._post_lesson_summary(rec, channel_id, report_view)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def parse_args(argv=None):
    p = argparse.ArgumentParser(description="Telegram mirror (Server 3): Grain -> private Telegram channels")
    p.add_argument("--recording-id", default="", help="Mirror a single Grain recording id")
    p.add_argument("--dry-run", action="store_true", help="List what would happen; no Telegram/Firestore writes, no downloads")
    p.add_argument("--limit", type=int, default=MAX_UPLOADS_PER_RUN, help="Max uploads this run (default 10)")
    p.add_argument("--temp-dir", default="", help="Download dir (default: $RUNNER_TEMP or ./tmp-telegram)")
    p.add_argument("--repo-root", default="", help="Repo root (default: parent of scripts/)")
    return p.parse_args(argv)


async def amain(argv=None) -> int:
    args = parse_args(argv)
    repo_root = Path(args.repo_root) if args.repo_root else Path(__file__).resolve().parent.parent
    temp_dir = Path(args.temp_dir) if args.temp_dir else Path(
        os.environ.get("RUNNER_TEMP") or (repo_root / "tmp-telegram")
    )

    def need(name: str) -> str:
        value = os.environ.get(name, "").strip()
        if not value:
            print(f"Missing required environment variable: {name}", file=sys.stderr)
            raise SystemExit(1)
        return value

    api_id_raw = need("TELEGRAM_API_ID")
    api_hash = need("TELEGRAM_API_HASH")
    session_string = need("TELEGRAM_SESSION_STRING")
    grain_token = need("GRAIN_API_TOKEN")
    service_account = need("FIREBASE_SERVICE_ACCOUNT")
    try:
        api_id = int(api_id_raw)
    except ValueError:
        print("TELEGRAM_API_ID must be a number", file=sys.stderr)
        return 1
    database_id = os.environ.get("FIREBASE_DATABASE_ID", "").strip() or DEFAULT_FIREBASE_DATABASE_ID
    try:
        mirror_since = parse_mirror_since(os.environ.get(MIRROR_SINCE_ENV, ""))
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 1

    store = MirrorStore(service_account, database_id)
    grain_client = GrainClient(grain_token)
    client = build_telegram_client(api_id, api_hash, session_string)
    try:
        await client.connect()
        gateway = TelegramGateway(client)
        runner = TelegramMirrorRunner(
            store, gateway, grain_client, repo_root, temp_dir,
            dry_run=args.dry_run, limit=args.limit, mirror_since=mirror_since,
        )
        try:
            counts = await runner.run(args.recording_id or None)
        except FloodWait as e:
            log(f"Run stopped by FloodWait ({e.seconds}s)")
            return 2
        log(f"Done: {counts}")
        return 0
    finally:
        try:
            await client.disconnect()
        except Exception:
            pass


def main(argv=None) -> int:
    return asyncio.run(amain(argv))


if __name__ == "__main__":
    raise SystemExit(main())
