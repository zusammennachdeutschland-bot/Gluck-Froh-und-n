#!/usr/bin/env python3
"""Unit tests for scripts/telegram-mirror.py.

Stdlib only, except the real-DialogFilter regression class at the end,
which constructs the REAL Telethon DialogFilter (skipped when telethon
is not installed — the GitHub workflow installs telethon==1.45.0, and
the scratch venv used to run this suite locally has it too). The runner
is tested through fakes: FakeStore (in-memory Firestore),
FakeGateway (in-memory TelegramGateway), FakeGrain (canned recordings),
and a stubbed download_recording (no node, no Grain).

Run:  python3 scripts/test_telegram_mirror.py
"""

import asyncio
import importlib.util
import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
# Honour $TMPDIR: /tmp may be a small/full tmpfs (parallel test runs fill
# it), and hardcoded /tmp paths made uploads fail with ENOSPC (uploaded=0).
TEST_TMP_ROOT = Path(tempfile.gettempdir())
SPEC = importlib.util.spec_from_file_location("telegram_mirror", HERE / "telegram-mirror.py")
tm = importlib.util.module_from_spec(SPEC)
sys.modules["telegram_mirror"] = tm  # dataclasses resolve types via sys.modules
SPEC.loader.exec_module(tm)

try:
    # Real Telethon classes, for the DialogFilter regression tests only.
    # The rest of the suite stays stdlib-only and runs without telethon.
    from telethon.tl.types import (
        DialogFilter as RealDialogFilter,
        InputChannel as RealInputChannel,
        InputPeerChannel as RealInputPeerChannel,
        TextWithEntities as RealTextWithEntities,
    )
    REAL_TELETHON = True
except ImportError:  # pragma: no cover - telethon installed by the workflow
    RealDialogFilter = RealInputChannel = RealInputPeerChannel = RealTextWithEntities = None
    REAL_TELETHON = False


# ---------------------------------------------------------------------------
# Fakes
# ---------------------------------------------------------------------------

class FakeStore:
    def __init__(self, snapshots=None):
        self.mirrors = {}
        self.channels = {}
        self.snapshots = snapshots or []
        self.enabled = True

    def get_mirror(self, grain_id):
        return self.mirrors.get(grain_id)

    def write_mirror(self, grain_id, doc):
        cur = self.mirrors.setdefault(grain_id, {})
        for key, value in doc.items():
            if key == "providers":
                cur.setdefault("providers", {}).update(value)
            else:
                cur[key] = value

    def list_recent_mirrors(self, limit=200):
        docs = []
        for gid, data in self.mirrors.items():
            d = dict(data)
            d["_id"] = gid
            docs.append(d)
        return docs[:limit]

    def telegram_enabled(self):
        return self.enabled

    def list_snapshots(self):
        return self.snapshots

    def get_channel(self, group_key):
        return self.channels.get(group_key)

    def write_channel(self, group_key, doc):
        cur = self.channels.setdefault(group_key, {})
        for key, value in doc.items():
            if key == "families":
                cur.setdefault("families", {}).update(value)
            else:
                cur[key] = value

    def delete_channel(self, group_key):
        self.channels.pop(group_key, None)

    def list_channels(self):
        docs = []
        for key, data in self.channels.items():
            d = dict(data)
            d["_id"] = key
            docs.append(d)
        return docs

    def clear_telegram_provider(self, grain_id):
        cur = self.mirrors.get(grain_id)
        if not cur:
            return
        (cur.get("providers") or {}).pop("telegram", None)

    def server_timestamp(self):
        return datetime.now(timezone.utc)


class FakeGateway:
    """In-memory TelegramGateway: same method names, no Telethon."""

    def __init__(self):
        self.channels = {}          # channel_id -> {"title":, "protected": bool}
        self.invites = {}           # (channel_id, label) -> link
        self.messages = {}          # channel_id -> [message_id]
        self.photos = {}            # channel_id -> photo path
        self.sent_texts = {}        # channel_id -> [text]
        self.sent_message_ids = {}  # channel_id -> [message_id], aligned with sent_texts
        self.folders = {}           # folder title -> {"id":, "peers": [channel_id]}
        self.removed = []           # (channel_id, user_id)
        self.revoked = []           # (channel_id, link)
        self.renamed = []           # (channel_id, title)
        self.importers = {}         # channel_id -> [{user_id, invite_link}]
        self.next_channel = -1001000000001
        self.next_msg = 1
        self.fail_upload_with = None
        self.fail_export_with = None
        self.fail_protection_with = None
        self.fail_photo_with = None
        self.fail_send_with = None
        self.fail_folder_with = None
        self.fail_invite_with = None
        self.registered = {}        # channel_id -> access_hash (register_channel)
        self.dialog_hashes = {}     # channel_id -> access_hash (find_channel_access_hash)
        self.channel_hashes = {}    # channel_id -> access_hash returned at creation
        self.deleted_channels = []  # channel ids passed to delete_channel
        self.deleted_messages = []  # (channel_id, message_id) passed to delete_message
        self.fail_hash_lookup_with = None

    async def create_channel(self, title, about):
        cid = self.next_channel
        self.next_channel -= 1
        access_hash = 900000000 + len(self.channels)
        self.channels[cid] = {"title": title, "about": about, "protected": False}
        self.channel_hashes[cid] = access_hash
        return {"id": cid, "title": title, "access_hash": access_hash}

    async def delete_channel(self, channel_id):
        self.deleted_channels.append(int(channel_id))
        self.channels.pop(int(channel_id), None)

    async def delete_message(self, channel_id, message_id):
        self.deleted_messages.append((int(channel_id), int(message_id)))
        msgs = self.messages.get(int(channel_id), [])
        if int(message_id) in msgs:
            msgs.remove(int(message_id))
        sent_ids = self.sent_message_ids.get(int(channel_id), [])
        if int(message_id) in sent_ids:
            idx = sent_ids.index(int(message_id))
            sent_ids.pop(idx)
            texts = self.sent_texts.get(int(channel_id), [])
            if idx < len(texts):
                texts.pop(idx)

    def register_channel(self, channel_id, access_hash):
        self.registered[int(channel_id)] = int(access_hash)

    async def find_channel_access_hash(self, channel_id):
        if self.fail_hash_lookup_with is not None:
            raise self.fail_hash_lookup_with
        return self.dialog_hashes.get(int(channel_id))

    async def enable_content_protection(self, channel_id):
        if self.fail_protection_with is not None:
            raise self.fail_protection_with
        self.channels.setdefault(channel_id, {})["protected"] = True

    async def create_invite_link(self, channel_id, label):
        if self.fail_invite_with is not None:
            raise self.fail_invite_with
        link = f"https://t.me/+fake{len(self.invites) + 1:04d}"
        self.invites[(channel_id, label)] = link
        return link

    async def revoke_invite_link(self, channel_id, link):
        self.revoked.append((channel_id, link))

    async def upload_video(self, channel_id, file_path, caption, progress=None):
        if self.fail_upload_with is not None:
            raise self.fail_upload_with
        if progress:
            progress(50, 100)
            progress(100, 100)
        mid = self.next_msg
        self.next_msg += 1
        self.messages.setdefault(channel_id, []).append(mid)
        return mid

    async def export_message_link(self, channel_id, message_id):
        if self.fail_export_with is not None:
            raise self.fail_export_with
        return f"https://t.me/c/{abs(channel_id) - 1000000000000}/{message_id}"

    async def remove_member(self, channel_id, user):
        self.removed.append((channel_id, user))

    async def unban_member(self, channel_id, user):
        pass

    async def rename_channel(self, channel_id, title):
        self.renamed.append((channel_id, title))
        self.channels[channel_id]["title"] = title

    async def set_channel_photo(self, channel_id, photo_path):
        if self.fail_photo_with is not None:
            raise self.fail_photo_with
        self.photos[channel_id] = photo_path
        self.channels[channel_id]["photo"] = photo_path

    async def send_message(self, channel_id, text):
        if self.fail_send_with is not None:
            raise self.fail_send_with
        mid = self.next_msg
        self.next_msg += 1
        self.sent_texts.setdefault(channel_id, []).append(text)
        self.sent_message_ids.setdefault(channel_id, []).append(mid)
        self.messages.setdefault(channel_id, []).append(mid)
        return mid

    async def find_message_id_with_text(self, channel_id, text, limit=20):
        texts = self.sent_texts.get(channel_id, [])[-limit:]
        ids = self.sent_message_ids.get(channel_id, [])[-limit:]
        for mid, body in zip(ids, texts):
            if body == text:
                return mid
        return None

    async def has_message_with_text(self, channel_id, text, limit=20):
        return await self.find_message_id_with_text(channel_id, text, limit=limit) is not None

    async def add_channel_to_folder(self, channel_id, folder_title):
        if self.fail_folder_with is not None:
            raise self.fail_folder_with
        folder = self.folders.get(folder_title)
        if folder is None:
            folder = {"id": len(self.folders) + 1, "peers": []}
            self.folders[folder_title] = folder
        if channel_id not in folder["peers"]:
            folder["peers"].append(channel_id)
        return True

    async def list_importers(self, channel_id):
        return list(self.importers.get(channel_id, []))


class FakeGrain:
    def __init__(self, recordings):
        self.recordings = recordings
        self.last_after = None

    def list_recordings(self, after_datetime):
        self.last_after = after_datetime
        return list(self.recordings)


class _DialogFiltersResult:
    """Stands in for Telethon's DialogFilters result (has .filters)."""

    def __init__(self, filters):
        self.filters = list(filters)


class FakeTelethonClient:
    """Stands in for a real Telethon client, for the real-gateway
    regression tests: answers GetDialogFiltersRequest with canned REAL
    DialogFilter objects, records UpdateDialogFilterRequest, resolves
    entities to REAL InputPeerChannel objects, and records every other
    request / client-method call so the tests can assert an InputChannel
    (not a bare int) reaches Telethon.

    strict_unresolved=True mimics a fresh process with an empty entity
    cache: get_input_entity on a bare int raises exactly like the live
    run #6 failure ('Could not find the input entity for
    PeerUser(...)'). An InputChannel always resolves — that is the fix."""

    def __init__(self, filters=None, dialogs=None, strict_unresolved=False):
        self.filters = list(filters or [])
        self.dialogs = list(dialogs or [])
        self.strict_unresolved = strict_unresolved
        self.updates = []  # UpdateDialogFilterRequest objects received
        self.requests = []  # every Telethon request received, in order
        self.peer = None
        self.peer_arg = None  # last peer passed to get_input_entity
        self.sent = []         # (peer, text) from send_message
        self.sent_files = []   # (peer, file_path) from send_file
        self.got_messages = []  # peers passed to get_messages
        self.messages = []      # canned get_messages results
        self.uploaded_files = []  # paths passed to upload_file

    async def __call__(self, request):
        name = type(request).__name__
        self.requests.append(request)
        if name == "GetDialogFiltersRequest":
            return _DialogFiltersResult(self.filters)
        if name == "UpdateDialogFilterRequest":
            self.updates.append(request)
            return None
        if name == "CreateChannelRequest":
            return SimpleNamespace(chats=[SimpleNamespace(
                id=5800427271, title=request.title, access_hash=999888777)])
        if name == "ExportChatInviteRequest":
            return SimpleNamespace(link="https://t.me/+fake0001")
        if name == "ExportMessageLinkRequest":
            return SimpleNamespace(link="https://t.me/c/5800427271/5")
        if name == "GetChatInviteImportersRequest":
            return SimpleNamespace(importers=[])
        return None

    async def get_input_entity(self, peer):
        self.peer_arg = peer
        if RealInputChannel is not None and isinstance(peer, RealInputChannel):
            # The real client short-circuits an InputChannel to its
            # InputPeerChannel directly, with no cache lookup.
            self.peer = RealInputPeerChannel(
                channel_id=peer.channel_id, access_hash=peer.access_hash)
            return self.peer
        if isinstance(peer, int):
            if self.strict_unresolved:
                raise ValueError(
                    "Could not find the input entity for "
                    f"PeerUser(user_id={peer}). Please read "
                    "https://docs.telethon.dev/en/stable/concepts/entities.html "
                    "to find out more details."
                )
            self.peer = RealInputPeerChannel(channel_id=peer, access_hash=0)
            return self.peer
        raise AssertionError(f"unexpected get_input_entity arg: {peer!r}")

    async def get_dialogs(self):
        return list(self.dialogs)

    async def send_file(self, peer, file_path, **kwargs):
        self.sent_files.append((peer, file_path))
        return SimpleNamespace(id=7)

    async def send_message(self, peer, text):
        self.sent.append((peer, text))
        return SimpleNamespace(id=8)

    async def get_messages(self, peer, limit=20):
        self.got_messages.append(peer)
        return list(self.messages[:limit])

    async def upload_file(self, path):
        self.uploaded_files.append(path)
        return SimpleNamespace(id=1)


def make_recording(rid, title, start, end, duration, zoom_id=""):
    return tm.Recording(
        id=rid, title=title, group_name=tm.parse_group_name_from_title(title),
        start_datetime=start, end_datetime=end, duration_seconds=duration,
        zoom_meeting_id=zoom_id,
    )


def nour_snapshots():
    """Snapshots for group 'Nour und Linda' (groupId g_nl): two students,
    Friday 15:00 slot — the same slot as the Grain titles below."""
    return [
        {
            "studentId": "s_nour", "groupId": "g_nl",
            "student": {"name": "Nour Mahmoud", "groupName": "Nour und Linda"},
            "nextLessons": [{"date": "2026-12-04", "time": "15:00", "type": "group", "title": "Lektion"}],
        },
        {
            "studentId": "s_linda", "groupId": "g_nl",
            "student": {"name": "Linda Mostafa", "groupName": "Nour und Linda"},
            "nextLessons": [{"date": "2026-12-04", "time": "15:00", "type": "group", "title": "Lektion"}],
        },
    ]


def nour_snapshots_with_report():
    """nour_snapshots() plus a saved lesson report for Friday 2026-12-04:
    taught (what was explained), openHomework (written text, dated the
    lesson day) and the recordings anchor. Payment/grades/feedback fields
    are present on purpose — the summary must NEVER carry them."""
    snaps = nour_snapshots()
    snaps[0]["taught"] = "الأفعال المنفصلة والأفعال غير المنفصلة"
    snaps[0]["openHomework"] = [{
        "assignmentId": None, "title": "Lektion",
        "writtenText": "اكتب جمل بالأفعال المنفصلة",
        "date": "2026-12-04", "deadline": None, "shortId": None, "done": False,
    }]
    snaps[0]["recordings"] = [{
        "date": "2026-12-04", "title": "Nour und Linda Lektion",
        "url": "https://grain.com/share/recording/g1/x",
    }]
    snaps[0]["payment"] = {"status": "pending", "amountDue": 800}
    snaps[0]["dictationGrades"] = [{"date": "2026-12-04", "grade": 9}]
    snaps[0]["feedback"] = {"text": "ممتاز 10/10"}
    return snaps


def make_logo_repo(tmp_path):
    """A fake repo root containing the teacher's logo at the real path."""
    logo = Path(tmp_path) / "public" / "assets" / "brand" / "teacher-crest-logo.png"
    logo.parent.mkdir(parents=True, exist_ok=True)
    logo.write_bytes(b"\x89PNG fake-logo-bytes")
    return Path(tmp_path)


def stub_download(monkeypatch_target):
    """Replace download_recording with a stub that writes a small file."""
    orig = tm.download_recording

    def fake(grain_id, dest_path, repo_root):
        Path(dest_path).parent.mkdir(parents=True, exist_ok=True)
        Path(dest_path).write_bytes(b"fake-mp4-bytes")
        return 14

    tm.download_recording = fake
    return orig


# ---------------------------------------------------------------------------
# Pure helpers
# ---------------------------------------------------------------------------

class TestPureHelpers(unittest.TestCase):
    def test_parse_group_name(self):
        self.assertEqual(tm.parse_group_name_from_title("Friday - 15:00 - Nour und Linda"), "Nour und Linda")
        self.assertEqual(tm.parse_group_name_from_title("Friday - 15:00 - A - B"), "A - B")
        self.assertEqual(tm.parse_group_name_from_title("test"), "")
        self.assertEqual(tm.parse_group_name_from_title("Friday - 15:00"), "")

    def test_parse_group_name_strips_date_part_suffix(self):
        # Dry-run #1 regression (2026-12-06): Grain titles carry a
        # " – {date} – {part}" suffix (en-dash separators). The suffix must
        # never become part of the group name, or lessons of one group
        # resolve to different channels (one per lesson date).
        p1 = "Thursday - 17:30 - Bana Arwa Lojain Fairoz und Iayan \u2013 2026-12-03 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"
        p2 = "Thursday - 17:30 - Bana Arwa Lojain Fairoz und Iayan \u2013 2026-12-03 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a"
        # (c) the exact dry-run title -> clean group name.
        self.assertEqual(tm.parse_group_name_from_title(p1), "Bana Arwa Lojain Fairoz und Iayan")
        # (a) full title with date+part suffix -> clean group name.
        self.assertEqual(
            tm.parse_group_name_from_title("Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"),
            "Nour und Linda")
        # (b) both parts of one lesson -> identical group name and key.
        g1 = tm.parse_group_name_from_title(p1)
        g2 = tm.parse_group_name_from_title(p2)
        self.assertEqual(g1, g2)
        self.assertEqual(tm.slugify_group_key(g1), tm.slugify_group_key(g2))
        r1 = tm.Recording(id="p1", title=p1, group_name=g1)
        r2 = tm.Recording(id="p2", title=p2, group_name=g2)
        self.assertEqual(tm.group_key_for(r1, {}), tm.group_key_for(r2, {}))
        # (d) title without the suffix still parses.
        self.assertEqual(
            tm.parse_group_name_from_title("Thursday - 17:30 - Bana Arwa Lojain Fairoz und Iayan"),
            "Bana Arwa Lojain Fairoz und Iayan")
        # (e) generic title still returns "".
        self.assertEqual(tm.parse_group_name_from_title("test"), "")
        self.assertEqual(tm.parse_group_name_from_title("Thursday \u2013 2026-12-03"), "")

    def test_bare_name_titles_are_ignored_not_resolved(self):
        # Abdo 2026-12-17: bare/nonstandard titles do not enter upload.
        for title in (
            "KLasse10",
            "Asser Samie",
            "rital ayman \u2013 2026-12-09 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
            "Friday - 25:00 - Nour und Linda",
            "Random - 15:00 - Nour und Linda",
            # FIX165-G (30 P3): parity with JS/client parsers.
            "Friday - 15:00 - G1 (Part 2)",
            "Friday - 15:00 - G1 (part 12)",
        ):
            self.assertEqual(tm.parse_group_name_from_title(title), "", title)
            self.assertFalse(tm.is_standardized_title(title), title)
        self.assertTrue(tm.is_standardized_title(
            "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"))
        # CROSS165-X4: hyphen-minus decorated suffix, JS/client parity.
        self.assertTrue(tm.is_standardized_title(
            "Friday - 15:00 - Nour und Linda - 2026-12-04 - \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"))
        self.assertFalse(tm.is_standardized_title("Klasse10 - 2026-12-04"))
        view = {
            tm.normalize_name("Klasse 10"): tm.GroupSchedule(group_id="g_k10", group_name="Klasse 10"),
            tm.normalize_name("Asser_Samy"): tm.GroupSchedule(group_id="g_as", group_name="Asser_Samy"),
        }
        self.assertEqual(tm.resolve_schedule_entry("Klasse 10", view).group_id, "g_k10")
        self.assertIsNone(tm.resolve_schedule_entry("Asser Samie", view),
                          "near-spelling guessing is removed")
        self.assertIsNone(tm.resolve_schedule_entry("Unknown Person", view))

    def test_slugify_group_key_arabic_names_distinct_stable(self):
        # F34: two Arabic-only distinct names must not collide on the old
        # constant "unnamed-group" — the fallback is a stable per-name hash.
        a = tm.slugify_group_key("مجموعة الصف الخامس")
        b = tm.slugify_group_key("مجموعة الصف السادس")
        self.assertNotEqual(a, b)
        self.assertTrue(a.startswith("unnamed-"))
        self.assertTrue(b.startswith("unnamed-"))
        self.assertEqual(a, tm.slugify_group_key("مجموعة الصف الخامس"))
        # Latin names still slug normally.
        self.assertEqual(tm.slugify_group_key("Nour und Linda"), "nour-und-linda")

    def test_cairo_weekday_time(self):
        # 2026-12-04 is a Friday; 05:30 UTC == 07:30 Cairo (EET, UTC+2).
        self.assertEqual(tm.cairo_weekday_time("2026-12-04T05:30:00Z"), ("Friday", "07:30"))
        self.assertEqual(tm.cairo_date_string("2026-12-04T05:30:00Z"), "2026-12-04")

    def test_slot_matches_tolerance(self):
        slots = {("Friday", "15:00")}
        # Exact and within ±15 min match; 16 min off does not.
        self.assertTrue(tm.slot_matches("Friday", "15:00", slots))
        self.assertTrue(tm.slot_matches("Friday", "14:45", slots))
        self.assertTrue(tm.slot_matches("Friday", "15:15", slots))
        self.assertFalse(tm.slot_matches("Friday", "14:44", slots))
        self.assertFalse(tm.slot_matches("Friday", "15:16", slots))
        # A different weekday never matches, even at the same time.
        self.assertFalse(tm.slot_matches("Saturday", "15:00", slots))
        self.assertFalse(tm.slot_matches("", "", slots))
        self.assertFalse(tm.slot_matches("Friday", "", slots))
        self.assertFalse(tm.slot_matches("Friday", "15:00", set()))

    def test_parse_mirror_since(self):
        self.assertIsNone(tm.parse_mirror_since(""))
        self.assertIsNone(tm.parse_mirror_since("   "))
        floor = tm.parse_mirror_since("2026-12-04T00:00:00+02:00")
        self.assertEqual(floor, datetime(2026, 12, 3, 22, 0, tzinfo=timezone.utc))
        self.assertEqual(tm.parse_mirror_since("2026-12-04T00:00:00Z"),
                         datetime(2026, 12, 4, 0, 0, tzinfo=timezone.utc))
        # Naive values are read as Cairo time.
        naive = tm.parse_mirror_since("2026-12-04T00:00:00")
        self.assertEqual(naive.utcoffset(), timedelta(hours=2))
        with self.assertRaises(ValueError):
            tm.parse_mirror_since("not-a-date")
        with self.assertRaises(ValueError):
            tm.parse_mirror_since("2026-13-40T99:99:99Z")

    def test_hold_detail(self):
        # Adam Ramy dry-run #1 case: recorded a few minutes off the slot.
        view = tm.build_schedule_view([
            {"groupId": "g_ar", "groupName": "Adam Ramy und Mohamed Osama",
             "studentId": "s_adam", "student": {"name": "Adam Ramy"},
             "nextLessons": [{"date": "2026-12-12", "time": "21:00"}]},
        ])
        rec = make_recording("da89a7db", "Saturday - 21:00 - Adam Ramy und Mohamed Osama",
                             "2026-12-05T19:02:00Z", "2026-12-05T20:00:00Z", 3600)
        detail = tm.hold_detail(rec, view, "schedule-unconfirmed")
        self.assertIn("Saturday 21:02", detail)
        self.assertIn("('Saturday', '21:00')", detail)
        rec2 = make_recording("x", "Random test meeting",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertIn("not standardized", tm.hold_detail(rec2, view, "nonstandard-title"))

    def test_detect_part(self):
        early = make_recording("a", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        late = make_recording("b", "Friday - 15:00 - G", "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200)
        self.assertEqual(tm.detect_part(early, [late]), 1)
        self.assertEqual(tm.detect_part(late, [early]), 2)
        lone_long = make_recording("c", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        lone_short = make_recording("d", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:12:00Z", 720)
        self.assertEqual(tm.detect_part(lone_long, []), 1)
        # S8-56: a lone SHORT lesson starting at its slot is part 1
        # (shared offset rule), never part 2 by duration.
        self.assertEqual(tm.detect_part(lone_short, []), 1)

    def test_detect_part_numbers_three_siblings(self):
        # N44: siblings are numbered 1..n by start order — the old code
        # labelled every non-earliest sibling part 2.
        first = make_recording("a", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        second = make_recording("b", "Friday - 15:00 - G", "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200)
        third = make_recording("c", "Friday - 15:00 - G", "2026-12-04T14:20:00Z", "2026-12-04T14:40:00Z", 1200)
        self.assertEqual(tm.detect_part(first, [second, third]), 1)
        self.assertEqual(tm.detect_part(second, [first, third]), 2)
        self.assertEqual(tm.detect_part(third, [first, second]), 3)
        # A third segment seeded from a video titled "— الجزء الثاني" by
        # the old 2-only rule must still number 3: the 1/2-only marker
        # cannot express part 3 and must not override start order.
        third_marked = make_recording("c", "Friday - 15:00 - G — 2026-12-04 — الجزء الثاني",
                                      "2026-12-04T14:20:00Z", "2026-12-04T14:40:00Z", 1200)
        self.assertEqual(tm.detect_part(third_marked, [first, second]), 3)
        # With exactly two siblings the marker stays authoritative.
        self.assertEqual(tm.detect_part(third_marked, [first]), 2)

    def test_sibling_time_gap_clustering(self):
        # army20 #4: same-day lesson hours later is not "part 2";
        # cross-midnight part 2 still pairs.
        morning = make_recording("a", "Friday - 07:30 - G", "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        afternoon = make_recording("b", "Friday - 07:30 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.find_siblings(afternoon, [morning, afternoon]), [])
        late = make_recording("n1", "Friday - 23:30 - G", "2026-12-04T21:30:00Z", "2026-12-04T22:10:00Z", 2400)
        after_midnight = make_recording("n2", "Friday - 23:30 - G", "2026-12-04T22:15:00Z", "2026-12-04T22:35:00Z", 1200)
        self.assertEqual(tm.detect_part(after_midnight, tm.find_siblings(after_midnight, [late, after_midnight])), 2)

    def test_caption(self):
        rec = make_recording("a", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2520)
        self.assertEqual(
            tm.build_caption(rec, 1),
            "📹 Deutsch · Nour und Linda\n🗓 2026-12-04 · 15:00\nTeil 1 von 2\n⏱ 42 Min",
        )
        rec0 = make_recording("b", "Friday - 15:00 - G", "2026-12-04T13:00:00Z",
                              "2026-12-04T13:05:00Z", 0)
        self.assertNotIn("⏱", tm.build_caption(rec0, 2))
        self.assertEqual(tm.build_channel_title("Nour und Linda"), "🎓 Deutsch · Nour und Linda")

    def test_sanitize_log(self):
        dirty = "see https://t.me/c/1234567890/5 and https://t.me/+abcdef and group Nour"
        clean = tm.sanitize_log_text(dirty)
        self.assertNotIn("t.me", clean)
        self.assertIn("Nour", clean)
        self.assertTrue(tm.is_telegram_message_link("https://t.me/c/1234567890/5"))
        self.assertFalse(tm.is_telegram_message_link("https://t.me/+abcdef"))
        self.assertFalse(tm.is_telegram_message_link("https://youtube.com/watch?v=x"))
        secret = "A" * 90
        dirty_secret = (
            f"session_string={secret} api_hash=deadbeefcafe "
            "channel -1001234567890 user 12345678901"
        )
        clean_secret = tm.sanitize_log_text(dirty_secret)
        self.assertNotIn(secret, clean_secret)
        self.assertNotIn("deadbeefcafe", clean_secret)
        self.assertNotIn("-1001234567890", clean_secret)
        self.assertNotIn("12345678901", clean_secret)

    def test_normalize_recording_duration_precedence(self):
        r = tm.normalize_recording({"id": "x", "duration_ms": 150000, "duration_seconds": 999})
        self.assertEqual(r.duration_seconds, 150)
        r2 = tm.normalize_recording({"id": "y"})
        self.assertEqual(r2.duration_seconds, 0)  # never invented


# ---------------------------------------------------------------------------
# Schedule view + session confirmation (calendar/Zoom-aware trigger)
# ---------------------------------------------------------------------------

class TestTrigger(unittest.TestCase):
    def setUp(self):
        self.view = tm.build_schedule_view(nour_snapshots())
        self.now = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)

    def test_schedule_view_slots_and_names(self):
        entry = self.view["nour und linda"]
        self.assertEqual(entry.group_id, "g_nl")
        self.assertIn(("Friday", "15:00"), entry.slots)
        self.assertEqual(entry.student_names["s_nour"], "Nour Mahmoud")

    def test_not_ready_live_session(self):
        rec = make_recording("x", "Friday - 15:00 - Nour und Linda",
                             "2026-12-05T10:00:00Z", "", 0)
        self.assertEqual(tm.confirm_session(rec, self.view, self.now)[0], "not-ready")

    def test_confirmed_by_zoom_id(self):
        rec = make_recording("x", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="123456789")
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("confirmed", "zoom-id"))

    def test_confirmed_by_schedule_slot(self):
        rec = make_recording("x", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("confirmed", "schedule-slot"))

    def test_confirmed_by_schedule_slot_within_tolerance(self):
        # Dry-run #1 regression (2026-12-06): Adam Ramy, Sat 21:00, was
        # HELD although the slot was published — the recording's actual
        # start is rarely exactly on the minute. 3 min off must confirm.
        # (13:00Z == 15:00 Cairo, the published Nour und Linda slot.)
        early = make_recording("x", "Friday - 15:00 - Nour und Linda",
                               "2026-12-04T12:57:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.confirm_session(early, self.view, self.now),
                         ("confirmed", "schedule-slot"))
        late = make_recording("x", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:03:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.confirm_session(late, self.view, self.now),
                         ("confirmed", "schedule-slot"))

    def test_confirmed_by_completed_date(self):
        # F31: one-off lesson, Wednesday 10:00 — no slot, no Zoom id —
        # but the group held a lesson that day per attendance.last
        # (which carries dates only, no times).
        view = tm.build_schedule_view([{
            "studentId": "s_nour", "groupId": "g_nl",
            "student": {"name": "Nour Mahmoud", "groupName": "Nour und Linda"},
            "nextLessons": [{"date": "2026-12-04", "time": "15:00"}],
            "attendance": {"last": [{"date": "2026-12-02", "title": "Lektion", "status": "present"}]},
        }])
        self.assertIn("2026-12-02", view["nour und linda"].completed_dates)
        rec = make_recording("x", "Wednesday - 10:00 - Nour und Linda",
                             "2026-12-02T08:00:00Z", "2026-12-02T08:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, view, self.now)
        self.assertEqual((decision, reason), ("confirmed", "schedule-completed-date"))

    def test_completed_date_other_day_stays_held(self):
        # Same completed date, but the recording is on a different day.
        view = tm.build_schedule_view([{
            "studentId": "s_nour", "groupId": "g_nl",
            "student": {"name": "Nour Mahmoud", "groupName": "Nour und Linda"},
            "nextLessons": [{"date": "2026-12-04", "time": "15:00"}],
            "attendance": {"last": [{"date": "2026-12-02", "title": "Lektion", "status": "present"}]},
        }])
        rec = make_recording("x", "Thursday - 10:00 - Nour und Linda",
                             "2026-12-03T08:00:00Z", "2026-12-03T08:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, view, self.now)
        self.assertEqual((decision, reason), ("held", "schedule-unconfirmed"))

    def test_held_schedule_30_minutes_off(self):
        # 30 min off the slot is a different lesson (or a stray meeting),
        # not start jitter — stays held.
        rec = make_recording("x", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:30:00Z", "2026-12-04T14:10:00Z", 2400)
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("held", "schedule-unconfirmed"))

    def test_held_schedule_different_weekday(self):
        # Same time, different weekday — never matches (guards a
        # minutes-only implementation of the tolerance). 2026-11-28 is a
        # Saturday; the session ended well before `now` (Dec 5, 12:00 UTC).
        rec = make_recording("x", "Saturday - 15:00 - Nour und Linda",
                             "2026-11-28T13:00:00Z", "2026-11-28T13:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("held", "schedule-unconfirmed"))

    def test_confirmed_new_group_title_authoritative(self):
        rec = make_recording("x", "Friday - 15:00 - Brand New Group",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("confirmed", "new-group-title-authoritative"))

    def test_held_schedule_unconfirmed(self):
        # Wednesday 10:00 is not a Nour und Linda slot, no Zoom id.
        rec = make_recording("x", "Wednesday - 10:00 - Nour und Linda",
                             "2026-12-02T08:00:00Z", "2026-12-02T08:40:00Z", 2400)
        decision, reason = tm.confirm_session(rec, self.view, self.now)
        self.assertEqual((decision, reason), ("held", "schedule-unconfirmed"))

    def test_ignored_nonstandard_title(self):
        for title in ("Random test meeting", "KLasse10", "Asser Samie"):
            rec = make_recording("x", title,
                                 "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                                 zoom_id="999")
            self.assertEqual(
                tm.confirm_session(rec, self.view, self.now),
                ("ignored", "nonstandard-title"), title)

    def test_group_key_prefers_group_id(self):
        rec = make_recording("x", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.group_key_for(rec, self.view), "g_nl")
        rec2 = make_recording("y", "Friday - 15:00 - Brand New Group",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.group_key_for(rec2, self.view), "name:brand-new-group")


# ---------------------------------------------------------------------------
# Runner (fake gateway + fake store + stubbed download)
# ---------------------------------------------------------------------------

class TestRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False, mirror_since=None,
                repo_root=None):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, repo_root or TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10, mirror_since=mirror_since,
        )

    async def test_full_flow_two_parts_then_idempotent(self):
        part1 = make_recording("g1", "Friday - 15:00 - Nour und Linda",
                               "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                               zoom_id="999")
        part2 = make_recording("g2", "Friday - 15:00 - Nour und Linda",
                               "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200,
                               zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        runner = self._runner(store, gateway, FakeGrain([part1, part2]))
        counts = await runner.run()
        self.assertEqual(counts["uploaded"], 2)
        self.assertEqual(counts["channels_created"], 1)
        self.assertEqual(counts["invites_created"], 2)
        # Channel is private + content-protected; one invite per family.
        cid = next(iter(gateway.channels))
        self.assertTrue(gateway.channels[cid]["protected"])
        self.assertEqual(gateway.channels[cid]["title"], "🎓 Deutsch · Nour und Linda")
        self.assertEqual(len(gateway.invites), 2)
        # Mirror docs complete with real t.me/c links.
        for gid in ("g1", "g2"):
            tg = store.mirrors[gid]["providers"]["telegram"]
            self.assertEqual(tg["status"], "complete")
            self.assertTrue(tm.is_telegram_message_link(tg["url"]))
        self.assertEqual(store.mirrors["g1"]["providers"]["telegram"]["part"], 1)
        self.assertEqual(store.mirrors["g2"]["providers"]["telegram"]["part"], 2)
        # Second run: idempotent — nothing re-uploaded, nothing re-created.
        counts2 = await runner.run()
        self.assertEqual(counts2["uploaded"], 0)
        self.assertEqual(counts2["skipped"], 2)
        self.assertEqual(len(gateway.messages[cid]), 2)

    async def test_invite_failure_does_not_block_upload(self):
        # F32: a per-family invite failure (e.g. Telethon FloodWaitError)
        # must not abort the video upload — the missing invite is
        # backfilled by _sync_channels.
        rec = make_recording("g1", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_invite_with = Exception("A wait of 60 seconds is required")
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        tg = store.mirrors["g1"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "complete")
        self.assertTrue(tm.is_telegram_message_link(tg["url"]))
        self.assertEqual(counts["invites_created"], 0)

    async def test_held_recording_creates_nothing(self):
        rec = make_recording("h1", "Wednesday - 10:00 - Nour und Linda",
                             "2026-12-02T08:00:00Z", "2026-12-02T08:40:00Z", 2400)
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.channels, {})
        self.assertEqual(store.mirrors["h1"]["providers"]["telegram"]["status"], "held")

    async def test_nonstandard_titles_ignored_once_and_queue_continues(self):
        bare = make_recording("bare", "KLasse10",
                              "2026-12-04T12:00:00Z", "2026-12-04T12:40:00Z", 2400,
                              zoom_id="999")
        std = make_recording("std", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        store.mirrors["bare"] = {
            "title": "KLasse10", "startDatetime": "2026-12-04T12:00:00Z",
            "providers": {"telegram": {"status": "held", "reason": "no-group-in-title"}},
        }
        gateway = FakeGateway()
        runner = self._runner(store, gateway, FakeGrain([bare, std]))
        counts = await runner.run()
        self.assertEqual(counts["ignored"], 1)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(counts["uploaded"], 1, "standardized recording behind it still uploads")
        self.assertEqual(store.mirrors["bare"]["providers"]["telegram"]["status"], "ignored")
        self.assertEqual(store.mirrors["bare"]["providers"]["telegram"]["reason"], "nonstandard-title")
        # Second run: Grain may list it again, but it is skipped as ignored;
        # with no Grain listing, the seed drops the ignored doc entirely.
        counts2 = await runner.run()
        self.assertEqual(counts2["ignored"], 1)
        self.assertEqual(counts2["uploaded"], 0)
        runner.grain = FakeGrain([])
        counts3 = await runner.run()
        self.assertEqual(counts3["listed"], 0)
        self.assertEqual(counts3["ignored"], 0)

    async def test_dry_run_writes_nothing(self):
        rec = make_recording("d1", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec]), dry_run=True).run()
        self.assertEqual(counts["confirmed"], 1)
        self.assertEqual(gateway.channels, {})
        self.assertEqual(store.mirrors, {})
        self.assertEqual(store.channels, {})

    async def test_flood_wait_blocks_and_stops_run(self):
        rec1 = make_recording("f1", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                              zoom_id="999")
        rec2 = make_recording("f2", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200,
                              zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_upload_with = tm.FloodWait(3600)
        counts = await self._runner(store, gateway, FakeGrain([rec1, rec2])).run()
        self.assertEqual(counts["uploaded"], 0)
        tg = store.mirrors["f1"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "blocked")
        self.assertIn("blockedUntil", tg)
        # rec2 was never attempted once the flood wait hit.
        self.assertNotIn("f2", store.mirrors)

    async def test_sync_new_student_rename_and_leave(self):
        # First run creates the channel + invites for Nour + Linda.
        rec = make_recording("s1", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([rec])).run()
        cid = next(iter(gateway.channels))
        # Linda's parent joined via her link (importer list).
        linda_link = store.channels["g_nl"]["families"]["s_linda"]["inviteLink"]
        gateway.importers[cid] = [{"user_id": 4242, "invite_link": linda_link}]
        # Next run: group renamed, Linda left, a new student joined.
        snaps = nour_snapshots()
        snaps[0]["student"]["groupName"] = "Nour und Linda NEU"
        snaps = [snaps[0]]  # only Nour remains
        snaps.append({
            "studentId": "s_new", "groupId": "g_nl",
            "student": {"name": "Sara Ali", "groupName": "Nour und Linda NEU"},
            "nextLessons": [{"date": "2026-12-04", "time": "15:00", "type": "group", "title": "Lektion"}],
        })
        store.snapshots = snaps
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(gateway.renamed, [(cid, "🎓 Deutsch · Nour und Linda NEU")])
        self.assertIn("s_new", store.channels["g_nl"]["families"])
        self.assertNotIn("s_linda", store.channels["g_nl"]["families"])
        self.assertIn((cid, linda_link), gateway.revoked)
        self.assertIn((cid, 4242), gateway.removed)
        self.assertGreaterEqual(counts["invites_created"], 1)

    async def test_channel_key_adoption_no_duplicate_channel(self):
        # Run 1: brand-new group, no snapshots — channel under 'name:' key.
        rec1 = make_recording("n1", "Friday - 15:00 - Brand New Group",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                              zoom_id="999")
        store = FakeStore([])
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec1])).run()
        self.assertEqual(counts["channels_created"], 1)
        self.assertIn("name:brand-new-group", store.channels)
        cid = next(iter(gateway.channels))
        # Run 2: snapshots now exist (groupId g_new) + a new recording.
        # The name-keyed doc must be ADOPTED, not duplicated.
        store.snapshots = [{
            "studentId": "s_new", "groupId": "g_new",
            "student": {"name": "Sara Ali", "groupName": "Brand New Group"},
            "nextLessons": [{"date": "2026-11-27", "time": "15:00", "type": "group", "title": "Lektion"}],
        }]
        rec2 = make_recording("n2", "Friday - 15:00 - Brand New Group",
                              "2026-11-27T13:00:00Z", "2026-11-27T13:40:00Z", 2400)
        counts2 = await self._runner(store, gateway, FakeGrain([rec2])).run()
        self.assertEqual(counts2["channels_created"], 0)
        self.assertEqual(len(gateway.channels), 1)
        self.assertIn("g_new", store.channels)
        self.assertNotIn("name:brand-new-group", store.channels)
        self.assertEqual(store.channels["g_new"]["channelId"], cid)
        self.assertEqual(counts2["uploaded"], 1)

    async def test_seed_from_mirror_docs(self):
        # A recording that aged out of the 48h Grain list: no Grain item,
        # but a mirror doc (from the YT run) within 7 days, no Telegram yet.
        store = FakeStore(nour_snapshots())
        store.mirrors["old1"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"youtube": {"status": "complete", "url": "https://www.youtube.com/watch?v=xxxxxxxxxxx"}},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        # Grain list is empty; the seed must still queue old1 — the
        # recording ended long ago (start + duration is past the 5-min
        # grace) and its Friday 15:00 slot matches the published schedule.
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(store.mirrors["old1"]["providers"]["telegram"]["status"], "complete")

    async def test_seed_from_mirror_docs_within_30_days(self):
        # N43: a non-complete mirror doc 17 days old (Friday 2026-11-20,
        # 15:00 Cairo — a published Friday 15:00 slot) must still seed.
        # The old 7-day window never re-queued it, freezing its
        # held/failed/uploading chip forever. Date-anchored like the
        # other seed tests: valid while "now" is within 30 days of
        # 2026-11-20 (and it fails under the old 7-day window once "now"
        # is past 2026-11-27).
        self.assertGreaterEqual(tm.SEED_WINDOW_DAYS, 30)
        # Relative Friday ~17 days ago (the fixed 2026-11-20 anchor
        # expired out of the 30-day window on 2026-12-20).
        friday = datetime.now(timezone.utc).date() - timedelta(days=17)
        friday -= timedelta(days=(friday.weekday() - 4) % 7)
        store = FakeStore(nour_snapshots())
        store.mirrors["old30"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": f"{friday.isoformat()}T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"youtube": {"status": "complete", "url": "https://www.youtube.com/watch?v=xxxxxxxxxxx"}},
            "updatedAt": f"{(friday + timedelta(days=1)).isoformat()}T10:00:00Z",
        }
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(store.mirrors["old30"]["providers"]["telegram"]["status"], "complete")

    def _thursday_store_with_dec3_seed(self):
        """A Dec-3 mirror doc (Thursday 17:30 lesson) that would upload
        without a floor: Thursday 17:30 is a published slot."""
        store = FakeStore([{
            "studentId": "s_thu", "groupId": "g_thu",
            "student": {"name": "Test Student", "groupName": "Thursday Group"},
            "nextLessons": [{"date": "2026-12-03", "time": "17:30", "type": "group", "title": "Lektion"}],
        }])
        store.mirrors["dec3"] = {
            "title": "Thursday - 17:30 - Thursday Group",
            "startDatetime": "2026-12-03T15:30:00Z",  # 17:30 Cairo
            "durationSeconds": 2400,
            "providers": {"youtube": {"status": "complete", "url": "https://www.youtube.com/watch?v=xxxxxxxxxxx"}},
            "updatedAt": "2026-12-04T10:00:00Z",
        }
        return store

    async def test_floor_excludes_dec3_seed_doc(self):
        # Pilot floor 2026-12-04: the Dec-3 seed doc never enters the queue.
        store = self._thursday_store_with_dec3_seed()
        gateway = FakeGateway()
        floor = tm.parse_mirror_since("2026-12-04T00:00:00+02:00")
        counts = await self._runner(store, gateway, FakeGrain([]), mirror_since=floor).run()
        self.assertEqual(counts["listed"], 0)
        self.assertEqual(counts["uploaded"], 0)
        self.assertNotIn("telegram", store.mirrors["dec3"]["providers"])

    async def test_no_floor_includes_dec3_seed_doc(self):
        # Same doc, no floor set: the seed queues it and it uploads.
        store = self._thursday_store_with_dec3_seed()
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(store.mirrors["dec3"]["providers"]["telegram"]["status"], "complete")

    async def test_floor_bounds_grain_list_after(self):
        # after = max(now - 48h, floor): a floor later than now-48h wins.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        grain = FakeGrain([])
        floor = datetime(2027, 1, 1, tzinfo=timezone.utc)
        await self._runner(store, gateway, grain, mirror_since=floor).run()
        self.assertEqual(grain.last_after, "2027-01-01T00:00:00+00:00")

    async def test_no_floor_grain_list_after_is_48h(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        grain = FakeGrain([])
        await self._runner(store, gateway, grain).run()
        after = datetime.fromisoformat(grain.last_after.replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        self.assertLess(abs((now - after).total_seconds() - 48 * 3600), 120)


# ---------------------------------------------------------------------------
# P9 (fifth-pass review 2026-12-07) — retraction of removed recordings
# ---------------------------------------------------------------------------

class TestRetraction(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10, mirror_since=None,
        )

    def _removed_doc(self, gid, channel_id=-1001000000001, message_id=7,
                     start="2026-12-04T13:00:00Z", with_message=True):
        doc = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": start,
            "durationSeconds": 2400,
            "removed": True,
            "providers": {},
        }
        if with_message:
            doc["providers"]["telegram"] = {
                "status": "complete",
                "channelId": channel_id,
                "messageId": message_id,
                "url": f"https://t.me/c/1000000001/{message_id}",
            }
        return doc

    async def test_removed_recording_in_grain_list_is_retracted_not_uploaded(self):
        # Still inside the 48h Grain list, mirror complete: the run must
        # DELETE the channel message and clear providers.telegram — never
        # re-upload — and the `removed` flag must stay so it never re-queues.
        rec = make_recording("r1", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        store.mirrors["r1"] = self._removed_doc("r1")
        gateway = FakeGateway()
        gateway.messages[-1001000000001] = [7]
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.deleted_messages, [(-1001000000001, 7)])
        self.assertNotIn(7, gateway.messages[-1001000000001])
        self.assertTrue(store.mirrors["r1"]["removed"], "removed flag stays")
        self.assertNotIn("telegram", store.mirrors["r1"].get("providers") or {})

    async def test_removed_recording_without_message_just_skips(self):
        rec = make_recording("r2", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        store.mirrors["r2"] = self._removed_doc("r2", with_message=False)
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.deleted_messages, [])

    async def test_seed_requeues_removed_with_message_but_not_without(self):
        # Outside the 48h Grain list (Dec 1, run "now" is Dec 7): the seed
        # must re-queue a removed doc that still holds a message — and the
        # 30-day retention cutoff must NOT apply to retraction (no Grain
        # download is involved). A removed doc with no message never
        # re-enters.
        store = FakeStore(nour_snapshots())
        store.mirrors["old-r"] = self._removed_doc(
            "old-r", start="2026-11-01T13:00:00Z")
        store.mirrors["old-clean"] = self._removed_doc(
            "old-clean", start="2026-12-01T13:00:00Z", with_message=False)
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["retracted"], 1, "only the 37-day-old removed doc with a message retracts")
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.deleted_messages, [(-1001000000001, 7)])
        self.assertNotIn("telegram", store.mirrors["old-r"].get("providers") or {})
        # The clean removed doc was never a candidate: no telegram entry
        # was created for it and nothing was deleted for it.
        self.assertEqual(store.mirrors["old-clean"].get("providers"), {})

    async def test_dry_run_retracts_nothing(self):
        rec = make_recording("r3", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        store.mirrors["r3"] = self._removed_doc("r3")
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec]), dry_run=True).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(gateway.deleted_messages, [])
        self.assertIn("telegram", store.mirrors["r3"].get("providers") or {})

    async def test_pending_summaries_skip_removed_docs(self):
        # A removed doc with a complete video but no summary yet must NOT
        # get a summary posted by the backfill pass.
        store = FakeStore(nour_snapshots_with_report())
        doc = self._removed_doc("r4")
        doc["providers"]["telegram"].pop("summaryPosted", None)
        store.mirrors["r4"] = doc
        gateway = FakeGateway()
        runner = self._runner(store, gateway, FakeGrain([]))
        await runner._post_pending_summaries(tm.build_report_view(store.snapshots), None)
        self.assertEqual(gateway.sent_texts, {})

    async def test_retraction_deletes_video_and_summary_messages(self):
        rec = make_recording("r5", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        doc = self._removed_doc("r5")
        doc["providers"]["telegram"].update(
            {"summaryPosted": True, "summaryMessageId": 8}
        )
        store.mirrors["r5"] = doc
        gateway = FakeGateway()
        gateway.messages[-1001000000001] = [7, 8]
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(
            gateway.deleted_messages,
            [(-1001000000001, 7), (-1001000000001, 8)],
        )
        self.assertNotIn("telegram", store.mirrors["r5"].get("providers") or {})

    async def test_retraction_keeps_summary_shared_with_live_part(self):
        # One summary serves both parts of a lesson and both docs store
        # its id. Removing part 1 must delete only part 1's video; the
        # summary stays for the still-live part 2.
        rec = make_recording("r6", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        removed = self._removed_doc("r6")
        removed["providers"]["telegram"].update(
            {"summaryPosted": True, "summaryMessageId": 8}
        )
        store.mirrors["r6"] = removed
        store.mirrors["r7"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:40:00Z",
            "durationSeconds": 1200,
            "providers": {"telegram": {
                "status": "complete",
                "channelId": -1001000000001,
                "messageId": 9,
                "summaryPosted": True,
                "summaryMessageId": 8,
                "url": "https://t.me/c/1000000001/9",
            }},
        }
        gateway = FakeGateway()
        gateway.messages[-1001000000001] = [7, 8, 9]
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(gateway.deleted_messages, [(-1001000000001, 7)])
        self.assertIn(8, gateway.messages[-1001000000001])

    async def test_seed_requeues_summary_only_removed_doc(self):
        store = FakeStore(nour_snapshots())
        doc = self._removed_doc("r8", start="2026-11-01T13:00:00Z")
        tg = doc["providers"]["telegram"]
        tg.pop("messageId")
        tg.update({"summaryPosted": True, "summaryMessageId": 8})
        store.mirrors["r8"] = doc
        gateway = FakeGateway()
        gateway.messages[-1001000000001] = [8]
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["retracted"], 1)
        self.assertEqual(gateway.deleted_messages, [(-1001000000001, 8)])


# ---------------------------------------------------------------------------
# FEATURE 1 — channel photo = the teacher's logo
# ---------------------------------------------------------------------------

class TestChannelPhoto(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)
        self.logo_root = make_logo_repo(TEST_TMP_ROOT / "telegram-mirror-test-logo")

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False, repo_root=None):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, repo_root or TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _nour_rec(self):
        return make_recording("g1", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                              zoom_id="999")

    async def test_photo_set_on_create(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["photos_set"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(gateway.photos[cid],
                         str(self.logo_root / "public/assets/brand/teacher-crest-logo.png"))
        self.assertTrue(store.channels["g_nl"]["photoSet"])

    async def test_photo_set_once_not_on_every_run(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        runner = self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                              repo_root=self.logo_root)
        await runner.run()
        counts2 = await self._runner(store, gateway, FakeGrain([]),
                                     repo_root=self.logo_root).run()
        self.assertEqual(len(gateway.photos), 1)
        self.assertEqual(counts2["photos_set"], 0)

    async def test_photo_failure_does_not_fail_upload(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_photo_with = RuntimeError("upload_file exploded")
        counts = await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        self.assertNotIn("photoSet", store.channels["g_nl"])
        # Next run retries the photo (flag still absent).
        gateway.fail_photo_with = None
        counts2 = await self._runner(store, gateway, FakeGrain([]),
                                     repo_root=self.logo_root).run()
        self.assertEqual(counts2["photos_set"], 1)
        self.assertTrue(store.channels["g_nl"]["photoSet"])

    async def test_photo_missing_file_skips_gracefully(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                                    repo_root=TEST_TMP_ROOT).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(gateway.photos, {})
        self.assertEqual(counts["photos_set"], 0)

    async def test_photo_backfills_existing_channel_via_sync(self):
        # Channel created by the pre-photo code (no photoSet flag): the
        # maintenance pass sets the logo even with no new recording.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_photo_with = RuntimeError("first run: no photo")
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           repo_root=self.logo_root).run()
        cid = next(iter(gateway.channels))
        self.assertNotIn(cid, gateway.photos)
        gateway.fail_photo_with = None
        await self._runner(store, gateway, FakeGrain([]),
                           repo_root=self.logo_root).run()
        self.assertIn(cid, gateway.photos)
        self.assertTrue(store.channels["g_nl"]["photoSet"])

    async def test_dry_run_sets_no_photo(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           dry_run=True, repo_root=self.logo_root).run()
        self.assertEqual(gateway.photos, {})
        self.assertEqual(store.channels, {})


# ---------------------------------------------------------------------------
# BUG 2 FIX — channel access hash (adopted channels, live run #6)
# ---------------------------------------------------------------------------

class TestAccessHashRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)
        self.logo_root = make_logo_repo(TEST_TMP_ROOT / "telegram-mirror-test-logo")

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False, repo_root=None):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, repo_root or TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _nour_rec(self):
        return make_recording("g1", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                              zoom_id="999")

    def _nour_rec_next_week(self):
        # A second, later lesson of the same group (confirms via Zoom
        # id) — used as the run-2 recording so the adopted-channel
        # upload is exercised instead of the idempotent skip. Past
        # date: the session must already have ended.
        return make_recording("g2", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T15:00:00Z", "2026-12-04T15:40:00Z", 2400,
                              zoom_id="1000")

    async def test_access_hash_stored_at_creation(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(store.channels["g_nl"]["accessHash"], gateway.channel_hashes[cid])
        self.assertEqual(gateway.registered[cid], gateway.channel_hashes[cid])

    async def test_adopted_channel_with_stored_hash_registers(self):
        # Second run, new gateway object (new process): the stored hash
        # is registered, so photo/folder/invite/upload calls address
        # the channel as InputChannel instead of a bare id.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           repo_root=self.logo_root).run()
        cid = next(iter(gateway.channels))
        saved_hash = store.channels["g_nl"]["accessHash"]
        gateway2 = FakeGateway()
        gateway2.channels[cid] = dict(gateway.channels[cid])
        counts = await self._runner(store, gateway2, FakeGrain([self._nour_rec_next_week()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        self.assertEqual(gateway2.registered[cid], saved_hash)

    async def test_backfill_recovers_hash_from_dialogs(self):
        # Channel doc from the pre-access-hash code (Adam Ramy live
        # case): no accessHash — recovered once from the dialogs and
        # stored; the adopted upload proceeds.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           repo_root=self.logo_root).run()
        cid = next(iter(gateway.channels))
        saved_hash = store.channels["g_nl"]["accessHash"]
        del store.channels["g_nl"]["accessHash"]
        gateway2 = FakeGateway()
        gateway2.channels[cid] = dict(gateway.channels[cid])
        gateway2.dialog_hashes[cid] = saved_hash
        counts = await self._runner(store, gateway2, FakeGrain([self._nour_rec_next_week()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        self.assertEqual(store.channels["g_nl"]["accessHash"], saved_hash)
        self.assertEqual(gateway2.registered[cid], saved_hash)

    async def test_backfill_missing_hash_does_not_fail_upload(self):
        # Channel is not in the account's dialogs at all: backfill
        # finds nothing, the run continues with the bare id.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           repo_root=self.logo_root).run()
        cid = next(iter(gateway.channels))
        del store.channels["g_nl"]["accessHash"]
        gateway2 = FakeGateway()
        gateway2.channels[cid] = dict(gateway.channels[cid])
        counts = await self._runner(store, gateway2, FakeGrain([self._nour_rec_next_week()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        self.assertNotIn("accessHash", store.channels["g_nl"])

    async def test_backfill_lookup_error_does_not_fail_upload(self):
        # The dialog lookup itself explodes: logged, upload continues.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._nour_rec()]),
                           repo_root=self.logo_root).run()
        cid = next(iter(gateway.channels))
        del store.channels["g_nl"]["accessHash"]
        gateway2 = FakeGateway()
        gateway2.channels[cid] = dict(gateway.channels[cid])
        gateway2.fail_hash_lookup_with = RuntimeError("get_dialogs exploded")
        counts = await self._runner(store, gateway2, FakeGrain([self._nour_rec_next_week()]),
                                    repo_root=self.logo_root).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)

    async def test_summary_retry_pass_registers_adopted_channel(self):
        # A video uploaded by the pre-summary code, report saved later:
        # the retry pass resolves the adopted channel's hash before
        # posting the summary (it has no upload of its own to do it).
        store = FakeStore(nour_snapshots_with_report())
        cid = -1001000000001
        store.mirrors["g1"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": cid, "messageId": 3,
                "url": "https://t.me/c/1000000001/3",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        store.channels["g_nl"] = {
            "channelId": cid, "groupName": "Nour und Linda", "families": {},
        }
        gateway = FakeGateway()
        gateway.channels[cid] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        gateway.dialog_hashes[cid] = 555666777
        runner = self._runner(store, gateway, FakeGrain([]), repo_root=self.logo_root)
        await runner._post_pending_summaries(
            tm.build_report_view(store.snapshots),
            tm.build_schedule_view(store.snapshots),
        )
        self.assertEqual(runner.counts["summaries_posted"], 1)
        self.assertEqual(gateway.registered[cid], 555666777)
        self.assertEqual(store.channels["g_nl"]["accessHash"], 555666777)
        self.assertTrue(gateway.sent_texts[cid])


# ---------------------------------------------------------------------------
# FEATURE 2 — auto lesson summary after each video upload
# ---------------------------------------------------------------------------

class TestLessonSummary(unittest.TestCase):
    def test_message_content_only_explained_plus_homework(self):
        snap = nour_snapshots_with_report()[0]
        found = tm.find_lesson_summary(snap, "2026-12-04")
        self.assertIsNotNone(found)
        taught, homework = found
        msg = tm.build_summary_message("Nour und Linda", "2026-12-04", taught, homework)
        self.assertIn("الأفعال المنفصلة", msg)
        self.assertIn("اكتب جمل بالأفعال المنفصلة", msg)
        # Payment / grades / evaluation must never leak in.
        self.assertNotIn("800", msg)
        self.assertNotIn("pending", msg)
        self.assertNotIn("ممتاز", msg)
        self.assertNotIn("10/10", msg)
        self.assertNotIn("dictation", msg)

    def test_find_summary_skips_missing_taught(self):
        snap = nour_snapshots_with_report()[0]
        snap["taught"] = ""
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04"))

    def test_find_summary_homework_must_match_recording_date(self):
        snap = nour_snapshots_with_report()[0]
        snap["openHomework"][0]["date"] = "2026-12-03"  # another lesson's homework
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04"))

    def test_find_summary_taught_anchor_must_match_date(self):
        # taught is the NEWEST reported lesson's topic: when the newest
        # lesson with a recording link is a different date, it may belong
        # to that newer lesson — skip rather than post a wrong summary.
        snap = nour_snapshots_with_report()[0]
        snap["recordings"][0]["date"] = "2026-12-05"
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04"))
        snap["recordings"] = []
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04"))


class TestLessonSummaryRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _two_parts(self):
        p1 = make_recording("g1", "Friday - 15:00 - Nour und Linda",
                            "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                            zoom_id="999")
        p2 = make_recording("g2", "Friday - 15:00 - Nour und Linda",
                            "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200,
                            zoom_id="999")
        return p1, p2

    async def test_summary_posted_once_for_two_part_lesson(self):
        p1, p2 = self._two_parts()
        store = FakeStore(nour_snapshots_with_report())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1, p2])).run()
        self.assertEqual(counts["uploaded"], 2)
        self.assertEqual(counts["summaries_posted"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(len(gateway.sent_texts[cid]), 1)
        msg = gateway.sent_texts[cid][0]
        self.assertIn("الأفعال المنفصلة", msg)
        self.assertIn("اكتب جمل بالأفعال المنفصلة", msg)
        self.assertTrue(store.mirrors["g1"]["providers"]["telegram"]["summaryPosted"])
        self.assertTrue(store.mirrors["g2"]["providers"]["telegram"]["summaryPosted"])
        summary_id = gateway.sent_message_ids[cid][0]
        self.assertEqual(
            store.mirrors["g1"]["providers"]["telegram"]["summaryMessageId"],
            summary_id,
        )
        self.assertEqual(
            store.mirrors["g2"]["providers"]["telegram"]["summaryMessageId"],
            summary_id,
        )

    async def test_summary_skipped_when_report_missing(self):
        p1, _ = self._two_parts()
        store = FakeStore(nour_snapshots())  # no taught / homework
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["summaries_posted"], 0)
        self.assertEqual(gateway.sent_texts, {})
        self.assertNotIn("summaryPosted", store.mirrors["g1"]["providers"]["telegram"])

    async def test_summary_exactly_once_and_crash_recovery(self):
        p1, _ = self._two_parts()
        store = FakeStore(nour_snapshots_with_report())
        gateway = FakeGateway()
        runner = self._runner(store, gateway, FakeGrain([p1]))
        await runner.run()
        cid = next(iter(gateway.channels))
        self.assertEqual(len(gateway.sent_texts[cid]), 1)
        # Second run: flag set — no duplicate.
        await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(len(gateway.sent_texts[cid]), 1)
        # Simulate a crash between send and flag write: flag/id lost,
        # text kept. Recovery must restore both without a duplicate.
        summary_id = store.mirrors["g1"]["providers"]["telegram"]["summaryMessageId"]
        del store.mirrors["g1"]["providers"]["telegram"]["summaryPosted"]
        del store.mirrors["g1"]["providers"]["telegram"]["summaryMessageId"]
        await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(len(gateway.sent_texts[cid]), 1)  # still one message
        self.assertTrue(store.mirrors["g1"]["providers"]["telegram"]["summaryPosted"])
        self.assertEqual(
            store.mirrors["g1"]["providers"]["telegram"]["summaryMessageId"],
            summary_id,
        )

    async def test_summary_retry_pass_backfills_old_upload(self):
        # Video uploaded by the pre-summary code: complete mirror, no flag.
        store = FakeStore(nour_snapshots_with_report())
        store.mirrors["old1"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": -1001000000001, "messageId": 7,
                "url": "https://t.me/c/1000000001/7",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        gateway.channels[-1001000000001] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["summaries_posted"], 1)
        self.assertEqual(len(gateway.sent_texts[-1001000000001]), 1)
        self.assertTrue(store.mirrors["old1"]["providers"]["telegram"]["summaryPosted"])

    async def test_flag_only_summary_backfills_message_id_without_duplicate(self):
        # Older summaries stored only summaryPosted. The backfill pass
        # must recover the existing message id from exact text so a later
        # retraction can delete it, without posting a second summary.
        store = FakeStore(nour_snapshots_with_report())
        store.mirrors["old2"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": -1001000000001,
                "messageId": 7, "summaryPosted": True,
                "url": "https://t.me/c/1000000001/7",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        snap = nour_snapshots_with_report()[0]
        taught, homework = tm.find_lesson_summary(snap, "2026-12-04")
        text = tm.build_summary_message(
            "Nour und Linda", "2026-12-04", taught, homework
        )
        gateway = FakeGateway()
        gateway.channels[-1001000000001] = {
            "title": "🎓 Deutsch · Nour und Linda", "protected": True,
        }
        gateway.sent_texts[-1001000000001] = [text]
        gateway.sent_message_ids[-1001000000001] = [8]
        gateway.messages[-1001000000001] = [7, 8]
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["summaries_posted"], 0)
        self.assertEqual(gateway.sent_texts[-1001000000001], [text])
        self.assertEqual(
            store.mirrors["old2"]["providers"]["telegram"]["summaryMessageId"],
            8,
        )

    async def test_pending_summary_backfill_pages_past_200(self):
        # F30: _post_pending_summaries must page past the old 200-doc cap
        # (the seed loop already uses 1000) — record every limit the run
        # asks list_recent_mirrors for and assert none is 200.
        class RecordingStore(FakeStore):
            def __init__(self, *a, **kw):
                super().__init__(*a, **kw)
                self.list_limits = []

            def list_recent_mirrors(self, limit=200):
                self.list_limits.append(limit)
                return super().list_recent_mirrors(limit=limit)

        store = RecordingStore(nour_snapshots_with_report())
        store.mirrors["old1"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": -1001000000001, "messageId": 7,
                "url": "https://t.me/c/1000000001/7",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        gateway.channels[-1001000000001] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["summaries_posted"], 1)
        # Seed loop + pending-summary backfill both page 1000; the
        # _recent_mirror_docs cache (sibling/phantom checks) still uses
        # 200, so count the 1000s instead of asserting no 200 anywhere.
        self.assertEqual(store.list_limits.count(1000), 2)

    async def test_summary_send_failure_retries_next_run(self):
        p1, _ = self._two_parts()
        store = FakeStore(nour_snapshots_with_report())
        gateway = FakeGateway()
        gateway.fail_send_with = RuntimeError("send failed")
        counts = await self._runner(store, gateway, FakeGrain([p1])).run()
        self.assertEqual(counts["uploaded"], 1)  # upload unaffected
        self.assertEqual(counts["summaries_posted"], 0)
        self.assertNotIn("summaryPosted", store.mirrors["g1"]["providers"]["telegram"])
        gateway.fail_send_with = None
        counts2 = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts2["summaries_posted"], 1)
        self.assertTrue(store.mirrors["g1"]["providers"]["telegram"]["summaryPosted"])

    async def test_dry_run_posts_no_summary(self):
        p1, _ = self._two_parts()
        store = FakeStore(nour_snapshots_with_report())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([p1]), dry_run=True).run()
        self.assertEqual(gateway.sent_texts, {})
        self.assertEqual(store.mirrors, {})


# ---------------------------------------------------------------------------
# FEATURE 3 — part-2 sibling confirmation
# ---------------------------------------------------------------------------

class TestPart2Sibling(unittest.TestCase):
    def test_parse_part_marker_and_base_title(self):
        self.assertEqual(tm.parse_part_marker(
            "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"), 1)
        self.assertEqual(tm.parse_part_marker(
            "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a"), 2)
        self.assertIsNone(tm.parse_part_marker("Saturday - 21:00 - Adam Ramy und Mohamed Osama"))
        self.assertIsNone(tm.parse_part_marker("Random test meeting"))
        self.assertEqual(tm.base_title(
            "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a"),
            "Friday - 15:00 - Nour und Linda")

    def test_detect_part_prefers_title_marker_over_duration(self):
        # A 40-min part 2 (longer than the 30-min fallback) is still part 2.
        p2 = make_recording("x", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T13:45:00Z", "2026-12-04T14:25:00Z", 2400)
        self.assertEqual(tm.detect_part(p2, []), 2)
        # A short part 1 is still part 1.
        p1 = make_recording("y", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T13:00:00Z", "2026-12-04T13:12:00Z", 720)
        self.assertEqual(tm.detect_part(p1, []), 1)

    def test_find_part_siblings_pairs_parts_despite_suffix(self):
        p1 = make_recording("a", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        p2 = make_recording("b", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T13:45:00Z", "2026-12-04T14:05:00Z", 1200)
        self.assertEqual([r.id for r in tm.find_part_siblings(p2, [p1, p2])], ["a"])
        # Full-title find_siblings does NOT pair them (titles differ) —
        # that is why part siblings need the group+date match.
        self.assertEqual(tm.find_siblings(p2, [p1, p2]), [])


class TestSiblingKeyFix(unittest.TestCase):
    def test_find_part_siblings_pairs_parts_with_own_start_times(self):
        # Live run #6 regression: part 2's title carries its OWN start
        # time (08:15), part 1's carries 07:30 — the old base-title
        # match never fired and all 7 part 2s stayed held.
        p1 = make_recording("a", "Friday - 07:30 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        p2 = make_recording("b", "Friday - 08:15 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        self.assertEqual([r.id for r in tm.find_part_siblings(p2, [p1, p2])], ["a"])
        self.assertEqual([r.id for r in tm.find_part_siblings(p1, [p1, p2])], ["b"])
        # base_title still differs across the parts — that is the trap.
        self.assertNotEqual(tm.base_title(p1.title), tm.base_title(p2.title))
        # Same-time titles (the old tests' case) still pair.
        p1_same = make_recording("c", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                                 "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        p2_same = make_recording("d", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                                 "2026-12-04T13:45:00Z", "2026-12-04T14:05:00Z", 1200)
        self.assertEqual([r.id for r in tm.find_part_siblings(p2_same, [p1_same, p2_same])], ["c"])

    def test_find_part_siblings_rejects_other_group_and_date(self):
        p1 = make_recording("a", "Friday - 07:30 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        p2 = make_recording("b", "Friday - 08:15 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        other_group = make_recording("x", "Friday - 07:30 - Other Group \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                                     "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        other_date = make_recording("y", "Friday - 07:30 - Abdullah Ahmed \u2013 2026-11-27 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                                    "2026-11-27T05:30:00Z", "2026-11-27T06:10:00Z", 2400)
        self.assertEqual(tm.find_part_siblings(p2, [other_group, other_date, p2]), [])
        self.assertEqual([r.id for r in tm.find_part_siblings(p2, [p1, other_group, other_date])], ["a"])

    def test_sibling_key_needs_group_and_date(self):
        self.assertIsNone(tm.sibling_key("", "2026-12-04T05:30:00Z"))
        self.assertIsNone(tm.sibling_key("Nour und Linda", ""))
        self.assertIsNone(tm.sibling_key("", ""))
        self.assertEqual(tm.sibling_key("  Nour   und Linda ", "2026-12-04T13:00:00Z"),
                         ("nour und linda", "2026-12-04"))


class TestPart2SiblingRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _nour_parts(self):
        p1 = make_recording("p1", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        p2 = make_recording("p2", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T13:45:00Z", "2026-12-04T14:05:00Z", 1200)
        return p1, p2

    async def test_part2_at_slot_plus_45_confirms_via_sibling(self):
        # Dry-run #5 case: part 2 starts 45 min after the 15:00 slot —
        # the ±15 min tolerance can never confirm it, but its part-1
        # sibling confirms via the published slot.
        p1, p2 = self._nour_parts()
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1, p2])).run()
        self.assertEqual(counts["uploaded"], 2)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(store.mirrors["p2"]["providers"]["telegram"]["part"], 2)
        self.assertEqual(store.mirrors["p1"]["providers"]["telegram"]["part"], 1)

    async def test_part2_confirms_in_dry_run_via_sibling_decision(self):
        # Dry run: nothing is uploaded, so the sibling is not complete —
        # the sibling must confirm by the trigger decision itself.
        p1, p2 = self._nour_parts()
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1, p2]), dry_run=True).run()
        self.assertEqual(counts["confirmed"], 2)
        self.assertEqual(counts["held"], 0)

    async def test_part2_without_confirmed_sibling_stays_held(self):
        _, p2 = self._nour_parts()
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p2])).run()
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(store.mirrors["p2"]["providers"]["telegram"]["status"], "held")

    async def test_part2_held_when_sibling_held(self):
        # Part 1 starts 60 min AFTER its slot (no Zoom id) — held itself,
        # so it cannot vouch for part 2 (which starts 45 min after it).
        p1 = make_recording("h1", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T14:00:00Z", "2026-12-04T14:40:00Z", 2400)
        p2 = make_recording("h2", "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T14:45:00Z", "2026-12-04T15:05:00Z", 1200)
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1, p2])).run()
        self.assertEqual(counts["held"], 2)
        self.assertEqual(counts["uploaded"], 0)

    async def test_part2_does_not_confirm_via_other_group_part1(self):
        # Group A's part 1 confirms — group B's part 2 (same time, other
        # group with its own published 10:00 slot) must stay held.
        p1_a, _ = self._nour_parts()
        p2_b = make_recording("b2", "Friday - 15:00 - Other Group \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                              "2026-12-04T13:45:00Z", "2026-12-04T14:05:00Z", 1200)
        snaps = nour_snapshots()
        snaps.append({
            "studentId": "s_other", "groupId": "g_other",
            "student": {"name": "Omar Test", "groupName": "Other Group"},
            "nextLessons": [{"date": "2026-12-04", "time": "10:00", "type": "group", "title": "Lektion"}],
        })
        store = FakeStore(snaps)
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1_a, p2_b])).run()
        self.assertEqual(counts["uploaded"], 1)  # only group A's part 1
        self.assertEqual(counts["held"], 1)      # group B's part 2
        self.assertEqual(store.mirrors["b2"]["providers"]["telegram"]["status"], "held")

    async def test_part2_does_not_confirm_via_other_date_part1(self):
        # Same group, part 1 from a different date — not this lesson.
        p1_old = make_recording("o1", "Friday - 15:00 - Nour und Linda \u2013 2026-11-27 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                                "2026-11-27T13:00:00Z", "2026-11-27T13:40:00Z", 2400)
        _, p2 = self._nour_parts()
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1_old, p2])).run()
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["uploaded"], 1)  # only the old part 1

    async def test_part2_confirms_via_already_mirrored_sibling(self):
        # Adam Ramy case: part 1 was uploaded by an earlier run (complete
        # mirror) and is NOT in the Grain list anymore — the fallback scan
        # of recent mirror docs finds it.
        _, p2 = self._nour_parts()
        store = FakeStore(nour_snapshots())
        store.mirrors["p1"] = {
            "title": "Friday - 15:00 - Nour und Linda \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
            "startDatetime": "2026-12-04T13:00:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": -1001000000001, "messageId": 3,
                "url": "https://t.me/c/1000000001/3",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p2])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(store.mirrors["p2"]["providers"]["telegram"]["part"], 2)


def abdullah_snapshots():
    """Snapshots for group 'Abdullah Ahmed' (groupId g_abd): one student,
    Friday 07:30 slot — the live run #6 case."""
    return [{
        "studentId": "s_abdullah", "groupId": "g_abd",
        "student": {"name": "Abdullah Ahmed", "groupName": "Abdullah Ahmed"},
        "nextLessons": [{"date": "2026-12-04", "time": "07:30", "type": "group", "title": "Lektion"}],
    }]


class TestPart2OwnStartTimeRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _abdullah_parts(self):
        # Live run #6 titles: part 2 carries its OWN start time (08:15),
        # part 1 carries the slot time (07:30).
        p1 = make_recording("a1", "Friday - 07:30 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
                            "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        p2 = make_recording("a2", "Friday - 08:15 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        return p1, p2

    async def test_part2_with_own_start_time_uploads_via_sibling(self):
        # The test that would have caught live run #6: with the old
        # base-title match, part 2 stayed held (base titles differ).
        p1, p2 = self._abdullah_parts()
        store = FakeStore(abdullah_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p1, p2])).run()
        self.assertEqual(counts["uploaded"], 2)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(store.mirrors["a2"]["providers"]["telegram"]["part"], 2)
        self.assertEqual(store.mirrors["a1"]["providers"]["telegram"]["part"], 1)

    async def test_part2_with_own_start_time_confirms_in_dry_run_with_evidence(self):
        # The sibling evidence string must appear in the log line, so
        # the next dry-run shows WHY part 2 confirmed.
        p1, p2 = self._abdullah_parts()
        store = FakeStore(abdullah_snapshots())
        gateway = FakeGateway()
        buf = io.StringIO()
        with redirect_stdout(buf):
            counts = await self._runner(store, gateway, FakeGrain([p1, p2]), dry_run=True).run()
        self.assertEqual(counts["confirmed"], 2)
        self.assertEqual(counts["held"], 0)
        out = buf.getvalue()
        self.assertIn(
            "Confirmed a2 (\"Friday - 08:15 - Abdullah Ahmed",
            out,
        )
        self.assertIn(
            "sibling-part-1 (part-1 sibling a1 confirmed (schedule-slot))",
            out,
        )

    async def test_part2_with_own_start_time_via_mirrored_sibling(self):
        # Path (b): part 1 uploaded by an earlier run; its mirror doc
        # carries the own-start-time title too.
        _, p2 = self._abdullah_parts()
        store = FakeStore(abdullah_snapshots())
        store.mirrors["a1"] = {
            "title": "Friday - 07:30 - Abdullah Ahmed \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644",
            "startDatetime": "2026-12-04T05:30:00Z",
            "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "complete", "channelId": -1001000000001, "messageId": 3,
                "url": "https://t.me/c/1000000001/3",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p2])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(store.mirrors["a2"]["providers"]["telegram"]["part"], 2)

    async def test_part2_with_own_start_time_other_group_stays_held(self):
        # Same day, same times, other group — the group name is the identity.
        p2_other = make_recording("x2", "Friday - 08:15 - Other Group \u2013 2026-12-04 \u2013 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
                                  "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        snaps = abdullah_snapshots()
        snaps.append({
            "studentId": "s_other", "groupId": "g_other",
            "student": {"name": "Omar Test", "groupName": "Other Group"},
            "nextLessons": [{"date": "2026-12-04", "time": "07:30", "type": "group", "title": "Lektion"}],
        })
        store = FakeStore(snaps)
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([p2_other])).run()
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(store.mirrors["x2"]["providers"]["telegram"]["status"], "held")


# ---------------------------------------------------------------------------
# FEATURE 4 — weekday folders (Arabic titles, teacher's Telegram only)
# ---------------------------------------------------------------------------

class TestWeekdayFolders(unittest.TestCase):
    def test_weekday_folder_titles(self):
        self.assertEqual(tm.weekday_folder_title("Friday"), "الجمعة")
        self.assertEqual(tm.weekday_folder_title("Saturday"), "السبت")
        self.assertEqual(tm.weekday_folder_title("Sunday"), "الأحد")
        self.assertEqual(tm.weekday_folder_title("Monday"), "الاثنين")
        self.assertEqual(tm.weekday_folder_title("Tuesday"), "الثلاثاء")
        self.assertEqual(tm.weekday_folder_title("Wednesday"), "الأربعاء")
        self.assertEqual(tm.weekday_folder_title("Thursday"), "الخميس")
        self.assertIsNone(tm.weekday_folder_title("Funday"))
        self.assertIsNone(tm.weekday_folder_title(""))


class TestWeekdayFoldersRunner(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def _friday_rec(self):
        return make_recording("g1", "Friday - 15:00 - Nour und Linda",
                              "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                              zoom_id="999")

    async def test_folder_created_on_channel_create(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["folders_set"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(gateway.folders["الجمعة"]["peers"], [cid])
        self.assertEqual(store.channels["g_nl"]["folderSet"], "Friday")

    async def test_folder_existing_adds_peer_and_other_folders_untouched(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        # Pre-existing folders on the teacher's account: Friday already
        # holds another channel, and a "Family" folder exists.
        gateway.folders["الجمعة"] = {"id": 3, "peers": [-1001000000099]}
        gateway.folders["Family"] = {"id": 1, "peers": [-1001000000055]}
        counts = await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        self.assertEqual(counts["folders_set"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(gateway.folders["الجمعة"]["id"], 3)  # same folder, not recreated
        self.assertEqual(gateway.folders["الجمعة"]["peers"], [-1001000000099, cid])
        self.assertEqual(gateway.folders["Family"], {"id": 1, "peers": [-1001000000055]})

    async def test_folder_never_moves_channel_to_another_weekday(self):
        # Run 1: Friday lesson files the channel under Friday.
        snaps = nour_snapshots()
        snaps[0]["nextLessons"].append(
            {"date": "2026-12-05", "time": "15:00", "type": "group", "title": "Lektion"})
        snaps[1]["nextLessons"].append(
            {"date": "2026-12-05", "time": "15:00", "type": "group", "title": "Lektion"})
        store = FakeStore(snaps)
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        cid = next(iter(gateway.channels))
        self.assertEqual(store.channels["g_nl"]["folderSet"], "Friday")
        # Run 2: a Saturday lesson of the SAME group confirms — the channel
        # must stay in Friday, never move to Saturday.
        sat = make_recording("g2", "Saturday - 15:00 - Nour und Linda",
                             "2026-12-05T13:00:00Z", "2026-12-05T13:40:00Z", 2400,
                             zoom_id="998")
        counts2 = await self._runner(store, gateway, FakeGrain([sat])).run()
        self.assertEqual(counts2["uploaded"], 1)
        self.assertEqual(counts2["folders_set"], 0)
        self.assertEqual(store.channels["g_nl"]["folderSet"], "Friday")
        self.assertNotIn(cid, gateway.folders.get("السبت", {}).get("peers", []))

    async def test_folder_backfills_existing_channel_from_mirror_weekday(self):
        # Channel created by the pre-folder code (no folderSet): the sync
        # pass files it by the weekday of its earliest complete mirror.
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_folder_with = RuntimeError("folders not implemented yet")
        await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        cid = next(iter(gateway.channels))
        self.assertNotIn("folderSet", store.channels["g_nl"])
        gateway.fail_folder_with = None
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["folders_set"], 1)
        self.assertEqual(gateway.folders["الجمعة"]["peers"], [cid])
        self.assertEqual(store.channels["g_nl"]["folderSet"], "Friday")

    async def test_folder_limit_marked_once_upload_continues(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_folder_with = RuntimeError(
            "RPCError 400: DIALOG_FILTERS_TOO_MUCH (caused by UpdateDialogFilterRequest)")
        counts = await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["folders_set"], 0)
        self.assertEqual(store.channels["g_nl"]["folderSet"], "limit")

    async def test_folder_backfill_falls_back_to_single_weekday_slot(self):
        # No mirror docs at all (channel adopted from elsewhere): a group
        # whose slots all fall on one weekday files under that weekday.
        cid = -1001000000001
        gateway = FakeGateway()
        gateway.channels[cid] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        store = FakeStore(nour_snapshots())
        store.channels["g_nl"] = {
            "ownerUid": "oGDnAuh9HMYRklNcfTmlGpkyT3r1", "groupId": "g_nl",
            "groupName": "Nour und Linda", "channelId": cid, "families": {},
        }
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["folders_set"], 1)
        self.assertEqual(gateway.folders["الجمعة"]["peers"], [cid])

    async def test_folder_failure_does_not_fail_upload(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_folder_with = RuntimeError("dialog filters down")
        counts = await self._runner(store, gateway, FakeGrain([self._friday_rec()])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 0)
        self.assertNotIn("folderSet", store.channels["g_nl"])
        # Next run retries the folder.
        gateway.fail_folder_with = None
        counts2 = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts2["folders_set"], 1)

    async def test_saturday_recording_files_saturday_folder(self):
        snaps = [{
            "studentId": "s_adam", "groupId": "g_ar",
            "student": {"name": "Adam Ramy", "groupName": "Adam Ramy und Mohamed Osama"},
            "nextLessons": [{"date": "2026-12-05", "time": "21:00", "type": "group", "title": "Lektion"}],
        }]
        rec = make_recording("da89", "Saturday - 21:00 - Adam Ramy und Mohamed Osama",
                             "2026-12-05T19:00:00Z", "2026-12-05T20:00:00Z", 3600)
        store = FakeStore(snaps)
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["uploaded"], 1)
        cid = next(iter(gateway.channels))
        self.assertEqual(gateway.folders["السبت"]["peers"], [cid])
        self.assertEqual(store.channels["g_ar"]["folderSet"], "Saturday")

    async def test_dry_run_creates_no_folder(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        await self._runner(store, gateway, FakeGrain([self._friday_rec()]), dry_run=True).run()
        self.assertEqual(gateway.folders, {})
        self.assertEqual(store.channels, {})


# FEATURE 4 — real DialogFilter regression (live run #6, 2026-12-06 23:12)
# ---------------------------------------------------------------------------
# Every folder operation failed with "DialogFilter.__init__() missing 2
# required positional arguments: 'pinned_peers' and 'exclude_peers'" —
# folders_set 0, uploads unaffected. The mocked FakeGateway never
# validated the real Telethon constructor signature, so the bug shipped.
# These tests drive the REAL TelegramGateway.add_channel_to_folder with
# the REAL telethon.tl.types.DialogFilter class and prove the exact
# request it would send serializes. Skipped when telethon is absent.

@unittest.skipUnless(REAL_TELETHON, "telethon not installed")
class TestRealDialogFilterConstruction(unittest.IsolatedAsyncioTestCase):
    def _gateway(self, filters):
        client = FakeTelethonClient(filters)
        return tm.TelegramGateway(client), client

    def _real_folder(self, fid, title, peers=None, **kw):
        return RealDialogFilter(
            id=fid,
            title=RealTextWithEntities(text=title, entities=[]),
            pinned_peers=[],
            include_peers=list(peers or []),
            exclude_peers=[],
            **kw,
        )

    async def test_new_folder_constructs_real_serializable_filter(self):
        # No folders on the account: the create path is the exact live
        # failure — the old code raised TypeError here, before any send.
        gateway, client = self._gateway([])
        self.assertTrue(await gateway.add_channel_to_folder(-1001000000001, "الجمعة"))
        self.assertEqual(len(client.updates), 1)
        req = client.updates[0]
        self.assertEqual(req.id, 1)  # max_id 0 + 1
        f = req.filter
        self.assertIsInstance(f, RealDialogFilter)
        self.assertEqual(f.title.text, "الجمعة")
        self.assertIsInstance(f.title, RealTextWithEntities)
        self.assertEqual(f.pinned_peers, [])
        self.assertEqual(f.exclude_peers, [])
        self.assertEqual(len(f.include_peers), 1)
        self.assertEqual(f.include_peers[0].channel_id, -1001000000001)
        # The exact request the client would send must serialize: a
        # bare-str title has no _bytes() and fails at send time.
        self.assertIsInstance(req._bytes(), bytes)

    async def test_existing_folder_found_by_text_with_entities_title(self):
        # The server returns titles as TextWithEntities — a direct ==
        # against a str is always False, so without the .text extraction
        # the folder would never be found and would be recreated.
        existing = self._real_folder(
            3, "الجمعة",
            peers=[RealInputPeerChannel(channel_id=-1001000000099, access_hash=0)],
        )
        gateway, client = self._gateway([existing])
        self.assertTrue(await gateway.add_channel_to_folder(-1001000000001, "الجمعة"))
        self.assertEqual(len(client.updates), 1)
        req = client.updates[0]
        self.assertEqual(req.id, 3)  # same folder, not recreated
        self.assertEqual(len(req.filter.include_peers), 2)
        self.assertEqual(
            {p.channel_id for p in req.filter.include_peers},
            {-1001000000099, -1001000000001},
        )
        self.assertIsInstance(req._bytes(), bytes)

    async def test_channel_already_in_folder_sends_no_update(self):
        existing = self._real_folder(
            3, "الجمعة",
            peers=[RealInputPeerChannel(channel_id=-1001000000001, access_hash=0)],
        )
        gateway, client = self._gateway([existing])
        self.assertTrue(await gateway.add_channel_to_folder(-1001000000001, "الجمعة"))
        self.assertEqual(client.updates, [])

    async def test_other_folders_never_touched(self):
        friday = self._real_folder(3, "الجمعة")
        family = self._real_folder(
            1, "Family",
            peers=[RealInputPeerChannel(channel_id=-1001000000055, access_hash=0)],
        )
        gateway, client = self._gateway([friday, family])
        await gateway.add_channel_to_folder(-1001000000001, "الجمعة")
        self.assertEqual(len(client.updates), 1)
        self.assertEqual(client.updates[0].id, 3)

    def test_old_construction_raises_type_error(self):
        # Documents the live run #6 failure verbatim: the pre-fix call
        # omitted the required pinned/exclude_peers arguments.
        with self.assertRaises(TypeError):
            RealDialogFilter(id=1, title="الجمعة", include_peers=[])

    def test_plain_str_title_fails_to_serialize(self):
        # Documents the second latent bug: even with the peer lists
        # supplied, a bare-str title has no _bytes() and fails at send.
        f = RealDialogFilter(
            id=1, title="الجمعة", pinned_peers=[],
            include_peers=[], exclude_peers=[],
        )
        with self.assertRaises(AttributeError):
            f._bytes()

    def test_filter_title_text_extracts_text_with_entities(self):
        self.assertEqual(
            tm._filter_title_text(RealTextWithEntities(text="الجمعة", entities=[])),
            "الجمعة",
        )
        self.assertEqual(tm._filter_title_text("الجمعة"), "الجمعة")
        self.assertEqual(tm._filter_title_text(None), "")

    def test_copy_dialog_filter_preserves_real_filter(self):
        original = self._real_folder(
            3, "الجمعة",
            peers=[],
            exclude_muted=True, emoticon="📚",
        )
        original.pinned_peers = [
            RealInputPeerChannel(channel_id=-1001000000099, access_hash=0)
        ]
        original.exclude_peers = [
            RealInputPeerChannel(channel_id=-1001000000055, access_hash=0)
        ]
        copied = tm._copy_dialog_filter(
            original,
            [RealInputPeerChannel(channel_id=-1001000000001, access_hash=0)],
        )
        self.assertIsInstance(copied, RealDialogFilter)
        self.assertEqual(copied.id, 3)
        self.assertEqual(copied.title.text, "الجمعة")
        self.assertEqual(len(copied.include_peers), 1)
        self.assertEqual(len(copied.pinned_peers), 1)
        self.assertEqual(len(copied.exclude_peers), 1)
        self.assertTrue(copied.exclude_muted)
        self.assertEqual(copied.emoticon, "📚")
        self.assertIsInstance(copied._bytes(), bytes)


# ---------------------------------------------------------------------------
# BUG 2 FIX — adopted channels addressed as InputChannel (live run #6)
# ---------------------------------------------------------------------------

@unittest.skipUnless(REAL_TELETHON, "telethon not installed")
class TestChannelAccessHash(unittest.IsolatedAsyncioTestCase):
    """The REAL TelegramGateway against the fake client: assert an
    InputChannel (not a bare int) reaches every Telethon call for an
    adopted channel. The channel id below is the live Adam Ramy id
    from run #6's error line."""

    CHANNEL_ID = 5800427271
    ACCESS_HASH = 999888777

    def _gateway(self, dialogs=None, strict_unresolved=False):
        client = FakeTelethonClient(
            dialogs=dialogs, strict_unresolved=strict_unresolved)
        return tm.TelegramGateway(client), client

    async def test_create_channel_returns_access_hash(self):
        gateway, client = self._gateway()
        created = await gateway.create_channel("🎓 Deutsch · Test", "about")
        self.assertEqual(created["id"], self.CHANNEL_ID)
        self.assertEqual(created["access_hash"], self.ACCESS_HASH)
        self.assertEqual(created["title"], "🎓 Deutsch · Test")

    async def test_adopted_channel_photo_uses_input_channel(self):
        gateway, client = self._gateway()
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        await gateway.set_channel_photo(self.CHANNEL_ID, str(TEST_TMP_ROOT / "fake-logo.png"))
        reqs = [r for r in client.requests
                if type(r).__name__ == "EditPhotoRequest"]
        self.assertEqual(len(reqs), 1)
        peer = reqs[0].channel
        self.assertIsInstance(peer, RealInputChannel)
        self.assertEqual(peer.channel_id, self.CHANNEL_ID)
        self.assertEqual(peer.access_hash, self.ACCESS_HASH)

    async def test_adopted_channel_folder_uses_input_channel(self):
        gateway, client = self._gateway()
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        self.assertTrue(await gateway.add_channel_to_folder(self.CHANNEL_ID, "السبت"))
        self.assertIsInstance(client.peer_arg, RealInputChannel)
        self.assertEqual(client.peer_arg.channel_id, self.CHANNEL_ID)
        self.assertEqual(client.peer_arg.access_hash, self.ACCESS_HASH)
        # The folder update itself carries the resolved peer too.
        self.assertEqual(len(client.updates), 1)
        self.assertEqual(client.updates[0].filter.include_peers[0].channel_id, self.CHANNEL_ID)
        self.assertEqual(client.updates[0].filter.include_peers[0].access_hash, self.ACCESS_HASH)

    async def test_adopted_channel_message_uses_input_channel(self):
        gateway, client = self._gateway()
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        await gateway.send_message(self.CHANNEL_ID, "hello")
        self.assertIsInstance(client.sent[0][0], RealInputChannel)
        self.assertEqual(client.sent[0][0].channel_id, self.CHANNEL_ID)
        self.assertEqual(client.sent[0][0].access_hash, self.ACCESS_HASH)
        await gateway.has_message_with_text(self.CHANNEL_ID, "hello")
        self.assertIsInstance(client.got_messages[0], RealInputChannel)
        self.assertEqual(client.got_messages[0].channel_id, self.CHANNEL_ID)
        client.messages = [
            SimpleNamespace(id=41, text="other"),
            SimpleNamespace(id=42, text="hello"),
        ]
        self.assertEqual(
            await gateway.find_message_id_with_text(self.CHANNEL_ID, "hello"),
            42,
        )
        self.assertIsNone(
            await gateway.find_message_id_with_text(self.CHANNEL_ID, "missing")
        )

    async def test_adopted_channel_invite_and_protection_use_input_channel(self):
        gateway, client = self._gateway()
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        await gateway.enable_content_protection(self.CHANNEL_ID)
        link = await gateway.create_invite_link(self.CHANNEL_ID, "Family: Adam")
        self.assertEqual(link, "https://t.me/+fake0001")
        reqs = {type(r).__name__: r for r in client.requests}
        self.assertIsInstance(reqs["ToggleNoForwardsRequest"].peer, RealInputChannel)
        self.assertEqual(reqs["ToggleNoForwardsRequest"].peer.access_hash, self.ACCESS_HASH)
        self.assertIsInstance(reqs["ExportChatInviteRequest"].peer, RealInputChannel)
        self.assertEqual(reqs["ExportChatInviteRequest"].peer.channel_id, self.CHANNEL_ID)

    async def test_delete_channel_uses_input_channel(self):
        # Phantom-channel repair: the delete must address the adopted
        # channel as InputChannel, never a bare id (same run-#6 trap).
        gateway, client = self._gateway()
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        await gateway.delete_channel(self.CHANNEL_ID)
        reqs = [r for r in client.requests
                if type(r).__name__ == "DeleteChannelRequest"]
        self.assertEqual(len(reqs), 1)
        self.assertIsInstance(reqs[0].channel, RealInputChannel)
        self.assertEqual(reqs[0].channel.channel_id, self.CHANNEL_ID)
        self.assertEqual(reqs[0].channel.access_hash, self.ACCESS_HASH)

    async def test_bare_int_without_registration_fails_like_live(self):
        # Documents the live run #6 failure verbatim: with an empty
        # entity cache, Telethon reads a positive bare int as a USER id
        # and cannot find the channel. With the hash registered, the
        # same call succeeds.
        gateway, client = self._gateway(strict_unresolved=True)
        with self.assertRaises(ValueError) as ctx:
            await gateway.add_channel_to_folder(self.CHANNEL_ID, "السبت")
        self.assertIn(
            "Could not find the input entity for "
            f"PeerUser(user_id={self.CHANNEL_ID})",
            str(ctx.exception),
        )
        gateway.register_channel(self.CHANNEL_ID, self.ACCESS_HASH)
        self.assertTrue(await gateway.add_channel_to_folder(self.CHANNEL_ID, "السبت"))

    async def test_find_channel_access_hash_recovers_from_dialogs(self):
        dialogs = [
            SimpleNamespace(
                entity=SimpleNamespace(id=self.CHANNEL_ID, access_hash=self.ACCESS_HASH),
                id=self.CHANNEL_ID),
            SimpleNamespace(
                entity=SimpleNamespace(id=111, access_hash=222), id=111),
        ]
        gateway, client = self._gateway(dialogs=dialogs)
        self.assertEqual(
            await gateway.find_channel_access_hash(self.CHANNEL_ID), self.ACCESS_HASH)
        self.assertIsNone(await gateway.find_channel_access_hash(123456789))
        gateway2, _ = self._gateway(dialogs=[])
        self.assertIsNone(await gateway2.find_channel_access_hash(self.CHANNEL_ID))


# ---------------------------------------------------------------------------
# RUN #7 FIX — real title shapes (bare Grain titles + em-dash YT seed titles)
# ---------------------------------------------------------------------------
# Ground truth (diagnosis 2026-12-07): Grain titles are BARE —
# "{Weekday} - {HH:mm} - {Group}" with HH:mm the SCHEDULED slot time, no
# date, no part marker. Part 1 and part 2 share the IDENTICAL title and
# differ only in startDatetime. The " – {date} – {part}" suffix (EN dash
# in the old tests) never existed on a Grain title; the suffixed titles
# are the video titles the YouTube/Dailymotion mirrors build
# ("{Grain title} — {date} — {part}", EM dash), which surface again in
# seeded mirror docs. Every fixture below uses one of those two real
# shapes — no fictional suffixes.

EM_DASH = "\u2014"
PART_1_AR = "\u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0623\u0648\u0644"
PART_2_AR = "\u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a"


def yt_seed_title(bare_title, date, part):
    """Video title as the YouTube mirror builds it (grainMirrorCommon
    buildVideoTitle): bare Grain title + em-dash date + em-dash part."""
    suffix = PART_1_AR if part == 1 else PART_2_AR
    return f"{bare_title} {EM_DASH} {date} {EM_DASH} {suffix}"


class TestRealTitleShapes(unittest.TestCase):
    def test_em_dash_seed_title_parses_to_clean_group(self):
        # Run #7 phantom: the seed fed this exact title shape into a
        # parser that only stripped en-dash suffixes.
        title = yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 2)
        self.assertEqual(tm.parse_group_name_from_title(title), "Nour und Linda")
        title1 = yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 1)
        self.assertEqual(tm.parse_group_name_from_title(title1), "Nour und Linda")

    def test_em_dash_part_marker_and_base_title(self):
        title = yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 2)
        self.assertEqual(tm.parse_part_marker(title), 2)
        title1 = yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 1)
        self.assertEqual(tm.parse_part_marker(title1), 1)
        self.assertEqual(tm.base_title(title), "Friday - 15:00 - Nour und Linda")

    def test_bare_titles_have_no_marker(self):
        self.assertIsNone(tm.parse_part_marker("Friday - 07:30 - Abdullah Ahmed"))
        self.assertIsNone(tm.parse_part_marker("Saturday - 21:00 - Adam Ramy und Mohamed Osama"))
        self.assertEqual(
            tm.parse_group_name_from_title("Friday - 07:30 - Abdullah Ahmed"),
            "Abdullah Ahmed")

    def test_part_by_marker_or_offset_bare_titles(self):
        # Part 1 and part 2 share the IDENTICAL bare title; only the
        # start differs (Cairo = UTC+2 in December).
        p1 = make_recording("a", "Friday - 07:30 - Abdullah Ahmed",
                            "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400)
        p2 = make_recording("b", "Friday - 07:30 - Abdullah Ahmed",
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        self.assertEqual(tm.part_by_marker_or_offset(p1), 1)
        self.assertEqual(tm.part_by_marker_or_offset(p2), 2)
        # Boundary: exactly 25 min after the slot is still part 1 (>25).
        edge1 = make_recording("c", "Friday - 07:30 - Abdullah Ahmed",
                               "2026-12-04T05:55:00Z", "2026-12-04T06:15:00Z", 1200)
        edge2 = make_recording("d", "Friday - 07:30 - Abdullah Ahmed",
                               "2026-12-04T05:56:00Z", "2026-12-04T06:16:00Z", 1200)
        self.assertEqual(tm.part_by_marker_or_offset(edge1), 1)
        self.assertEqual(tm.part_by_marker_or_offset(edge2), 2)

    def test_part_by_marker_or_offset_no_usable_title_time_is_part1(self):
        rec = make_recording("x", "Random test meeting",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.part_by_marker_or_offset(rec), 1)
        rec2 = make_recording("y", "Friday - 07:30 - Abdullah Ahmed",
                              "", "", 1200)
        self.assertEqual(tm.part_by_marker_or_offset(rec2), 1)

    def test_part_marker_is_authoritative_when_present(self):
        # A seeded YT title carries the mirror's own part decision; the
        # marker wins even when the offset rule would say otherwise.
        p2 = make_recording("x", yt_seed_title("Friday - 08:15 - X", "2026-12-04", 2),
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        self.assertEqual(tm.part_by_marker_or_offset(p2), 2)
        p1 = make_recording("y", yt_seed_title("Friday - 07:30 - X", "2026-12-04", 1),
                            "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)
        self.assertEqual(tm.part_by_marker_or_offset(p1), 1)

    def test_bad_group_parse_held(self):
        # Defense in depth: a group name that still carries a date/part
        # suffix is held, never confirmed (the run-#7 phantom channel).
        view = tm.build_schedule_view(nour_snapshots())
        now = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)
        rec = tm.Recording(
            id="bad1",
            title="Friday - 15:00 - Nour und Linda — 2026-12-04 — الجزء الثاني",
            group_name="Nour und Linda — 2026-12-04 — الجزء الثاني",
            start_datetime="2026-12-04T13:46:00Z",
            end_datetime="2026-12-04T14:06:00Z", duration_seconds=1200)
        decision, reason = tm.confirm_session(rec, view, now)
        self.assertEqual((decision, reason), ("ignored", "nonstandard-title"))
        self.assertTrue(tm._is_bad_group_name("Nour und Linda — 2026-12-04 — الجزء الثاني"))
        self.assertTrue(tm._is_bad_group_name("nour-und-linda-2026-12-04"))
        self.assertFalse(tm._is_bad_group_name("Nour und Linda"))
        self.assertFalse(tm._is_bad_group_name("Adam Ramy und Mohamed Osama"))


def dec4_snapshots():
    """Snapshots for the four Dec-4 groups with a held part 2 each:
    Friday 07:30 Abdullah Ahmed, 09:00 Adam/Saif/Jahia/Farida,
    10:00 Jungen 5C, 22:00 Judy Mahmoud."""
    return [
        {"studentId": "s_abd", "groupId": "g_abd",
         "student": {"name": "Abdullah Ahmed", "groupName": "Abdullah Ahmed"},
         "nextLessons": [{"date": "2026-12-04", "time": "07:30", "type": "group", "title": "Lektion"}]},
        {"studentId": "s_adam", "groupId": "g_asjf",
         "student": {"name": "Adam Khaled", "groupName": "Adam, Saif, Jahia und Farida"},
         "nextLessons": [{"date": "2026-12-04", "time": "09:00", "type": "group", "title": "Lektion"}]},
        {"studentId": "s_j5", "groupId": "g_j5c",
         "student": {"name": "Anas Khaled", "groupName": "Jungen 5C"},
         "nextLessons": [{"date": "2026-12-04", "time": "10:00", "type": "group", "title": "Lektion"}]},
        {"studentId": "s_judy", "groupId": "g_jm",
         "student": {"name": "Judy Mahmoud", "groupName": "Judy Mahmoud"},
         "nextLessons": [{"date": "2026-12-04", "time": "22:00", "type": "group", "title": "Lektion"}]},
    ]


def dec4_parts():
    """The four live Dec-4 part 2s (run #6 hold lines) with their part 1s.
    Both parts share the IDENTICAL bare Grain title; only startDatetime
    differs. Cairo = UTC+2."""
    return [
        (make_recording("6329e2a6-p1", "Friday - 07:30 - Abdullah Ahmed",
                        "2026-12-04T05:30:00Z", "2026-12-04T06:10:00Z", 2400),
         make_recording("6329e2a6", "Friday - 07:30 - Abdullah Ahmed",
                        "2026-12-04T06:15:00Z", "2026-12-04T06:35:00Z", 1200)),
        (make_recording("3e6055e7-p1", "Friday - 09:00 - Adam, Saif, Jahia und Farida",
                        "2026-12-04T07:00:00Z", "2026-12-04T07:40:00Z", 2400),
         make_recording("3e6055e7", "Friday - 09:00 - Adam, Saif, Jahia und Farida",
                        "2026-12-04T07:42:00Z", "2026-12-04T08:02:00Z", 1200)),
        (make_recording("36295dc6-p1", "Friday - 10:00 - Jungen 5C",
                        "2026-12-04T08:00:00Z", "2026-12-04T08:40:00Z", 2400),
         make_recording("36295dc6", "Friday - 10:00 - Jungen 5C",
                        "2026-12-04T08:43:00Z", "2026-12-04T09:03:00Z", 1200)),
        (make_recording("74f20bf1-p1", "Friday - 22:00 - Judy Mahmoud",
                        "2026-12-04T20:00:00Z", "2026-12-04T20:40:00Z", 2400),
         make_recording("74f20bf1", "Friday - 22:00 - Judy Mahmoud",
                        "2026-12-04T20:42:00Z", "2026-12-04T21:02:00Z", 1200)),
    ]


class TestSiblingConfirmationRealTitles(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    async def test_bad_group_title_creates_no_channel(self):
        # R129 (JS parity): a bare "الجزء الثاني" suffix (no dash
        # separators) is now stripped, so this title parses as the
        # standardized "Friday - 15:00 - Nour und Linda". It must
        # still never create a channel on its own: with no sibling /
        # slot proof (recorded 15:46 Cairo vs the 15:00 slot) it is
        # held, not uploaded. A truly bare/nonstandard title stays
        # terminally ignored.
        rec = make_recording("bad2", "Friday - 15:00 - Nour und Linda الجزء الثاني",
                             "2026-12-04T13:46:00Z", "2026-12-04T14:06:00Z", 1200)
        bare = make_recording("bad3", "Nour und Linda الجزء الثاني",
                              "2026-12-04T13:46:00Z", "2026-12-04T14:06:00Z", 1200)
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec, bare])).run()
        self.assertEqual(counts["ignored"], 1)
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.channels, {})
        self.assertEqual(store.mirrors["bad2"]["providers"]["telegram"]["status"], "held")
        self.assertEqual(
            store.mirrors["bad2"]["providers"]["telegram"]["reason"],
            "schedule-unconfirmed")
        self.assertEqual(store.mirrors["bad3"]["providers"]["telegram"]["status"], "ignored")
        self.assertEqual(
            store.mirrors["bad3"]["providers"]["telegram"]["reason"], "nonstandard-title")

    async def test_dec4_part2s_confirm_via_sibling_path_a(self):
        # Live run #6 regression: all four Dec-4 part 2s stayed held
        # because the sibling check required a part marker Grain titles
        # never carry. With bare titles + the offset rule, each part 2
        # confirms via its part-1 sibling in the same run.
        recs = [r for pair in dec4_parts() for r in pair]
        store = FakeStore(dec4_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain(recs)).run()
        self.assertEqual(counts["uploaded"], 8)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(counts["channels_created"], 4)
        for p1, p2 in dec4_parts():
            self.assertEqual(store.mirrors[p2.id]["providers"]["telegram"]["part"], 2)
            self.assertEqual(store.mirrors[p1.id]["providers"]["telegram"]["part"], 1)

    async def test_cila_and_adam_part2s_confirm_via_mirrored_sibling_path_b(self):
        # Live run #7 regression: Cila Sat 11:43 + Adam Sat 21:43 came
        # from the Grain list with bare titles, so the marker gate
        # returned before any sibling lookup. Their part 1s are already
        # mirrored (complete docs) — path (b) must find them.
        cases = [
            ("8db43e9a", "bc849f17", "Saturday - 11:00 - Cila und Hannah",
             "2026-12-05T09:43:00Z", "2026-12-05T09:00:00Z",
             "g_ch", "Cila und Hannah", "s_cila", "Cila", "11:00"),
            ("5bff887c", "da89a7db", "Saturday - 21:00 - Adam Ramy und Mohamed Osama",
             "2026-12-05T19:43:00Z", "2026-12-05T19:00:00Z",
             "g_ar", "Adam Ramy und Mohamed Osama", "s_adam", "Adam Ramy", "21:00"),
        ]
        for p2_id, p1_id, title, p2_start, p1_start, gid, gname, sid, sname, slot in cases:
            with self.subTest(group=gname):
                snaps = [{
                    "studentId": sid, "groupId": gid,
                    "student": {"name": sname, "groupName": gname},
                    "nextLessons": [{"date": "2026-12-05", "time": slot, "type": "group", "title": "Lektion"}],
                }]
                store = FakeStore(snaps)
                cid = -1001000000001
                store.channels[gid] = {
                    "groupId": gid, "groupName": gname, "channelId": cid, "families": {},
                }
                store.mirrors[p1_id] = {
                    "title": yt_seed_title(title, "2026-12-05", 1),
                    "startDatetime": p1_start, "durationSeconds": 2400, "part": 1,
                    "providers": {"telegram": {
                        "status": "complete", "channelId": cid, "messageId": 3,
                        "url": "https://t.me/c/1000000001/3",
                    }},
                    "updatedAt": "2026-12-06T10:00:00Z",
                }
                gateway = FakeGateway()
                gateway.channels[cid] = {"title": f"🎓 Deutsch · {gname}", "protected": True}
                p2 = make_recording(p2_id, title, p2_start,
                                    "2026-12-05T10:03:00Z", 1200)
                counts = await self._runner(store, gateway, FakeGrain([p2])).run()
                self.assertEqual(counts["uploaded"], 1)
                self.assertEqual(counts["held"], 0)
                self.assertEqual(counts["channels_created"], 0)
                self.assertEqual(store.mirrors[p2_id]["providers"]["telegram"]["part"], 2)
                self.assertIn(cid, gateway.messages)

    async def test_nour_part2_via_seed_group_parse_and_sibling(self):
        # Run #7 phantom regression: Nour part 2 entered via the seed
        # with the YT-built title, parsed as group
        # "Nour und Linda — 2026-12-04 — الجزء الثاني", and got its own
        # channel. The corrected parse + sibling rule must upload it
        # into the REAL "Nour und Linda" channel (part 1's channel).
        store = FakeStore(nour_snapshots())
        cid = -1001000000001
        store.channels["g_nl"] = {
            "groupId": "g_nl", "groupName": "Nour und Linda",
            "channelId": cid, "families": {},
        }
        store.mirrors["274d66cc"] = {
            "title": yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 1),
            "startDatetime": "2026-12-04T13:00:00Z", "durationSeconds": 2400, "part": 1,
            "providers": {"telegram": {
                "status": "complete", "channelId": cid, "messageId": 3,
                "url": "https://t.me/c/1000000001/3",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        store.mirrors["aada4f2d"] = {
            "title": yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 2),
            "startDatetime": "2026-12-04T13:46:00Z", "durationSeconds": 1200, "part": 2,
            "providers": {"youtube": {
                "status": "complete", "url": "https://www.youtube.com/watch?v=xxxxxxxxxxx",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        gateway = FakeGateway()
        gateway.channels[cid] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        # Grain list is empty (Dec 4 is outside 48h) — the seed alone
        # must queue part 2.
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(counts["channels_created"], 0)
        self.assertEqual(len(gateway.channels), 1)
        self.assertEqual(gateway.channels[cid]["title"], "🎓 Deutsch · Nour und Linda")
        self.assertIn(cid, gateway.messages)
        tg = store.mirrors["aada4f2d"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "complete")
        self.assertEqual(tg["part"], 2)
        for key, doc in store.channels.items():
            self.assertNotIn("2026", key)
            self.assertNotIn("الجزء", str(doc.get("groupName") or ""))


class TestSeedFields(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    async def test_held_write_carries_seed_fields_and_requeues(self):
        # Bug C: a held recording's mirror doc had no title/startDatetime,
        # so it could never re-enter a later run's queue through the seed.
        rec = make_recording("h1", "Wednesday - 10:00 - Nour und Linda",
                             "2026-12-02T08:00:00Z", "2026-12-02T08:40:00Z", 2400)
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        self.assertEqual(counts["held"], 1)
        doc = store.mirrors["h1"]
        self.assertEqual(doc["title"], "Wednesday - 10:00 - Nour und Linda")
        self.assertEqual(doc["startDatetime"], "2026-12-02T08:00:00Z")
        self.assertEqual(doc["part"], 1)
        # Next run, empty Grain list: the seed re-queues it (and holds it
        # again — still unconfirmed — proving the seed saw it).
        counts2 = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(counts2["listed"], 1)
        self.assertEqual(counts2["held"], 1)

    async def test_failed_write_carries_seed_fields(self):
        rec = make_recording("f1", "Friday - 15:00 - Nour und Linda",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
                             zoom_id="999")
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        orig = tm.download_recording

        def boom(grain_id, dest_path, repo_root):
            raise RuntimeError("download exploded")

        tm.download_recording = boom
        try:
            counts = await self._runner(store, gateway, FakeGrain([rec])).run()
        finally:
            tm.download_recording = orig
        self.assertEqual(counts["failed"], 1)
        doc = store.mirrors["f1"]
        self.assertEqual(doc["title"], "Friday - 15:00 - Nour und Linda")
        self.assertEqual(doc["startDatetime"], "2026-12-04T13:00:00Z")
        self.assertEqual(doc["providers"]["telegram"]["status"], "failed")


class TestPhantomCleanup(unittest.IsolatedAsyncioTestCase):
    """One-time repair of the run-#7 Nour phantom channel (teacher-approved
    2026-12-07): delete the wrong channel + its doc, clear the part-2
    mirror's Telegram entry, and let the same run re-upload part 2 into
    the real "Nour und Linda" channel."""

    PHANTOM_KEY = "nour-und-linda-2026-12-04"
    PHANTOM_CID = -1001000000002
    REAL_CID = -1001000000001

    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp,
            dry_run=dry_run, limit=10,
        )

    def test_phantom_signature_gate(self):
        self.assertTrue(tm._is_phantom_channel_signature(
            self.PHANTOM_KEY, "Nour und Linda — 2026-12-04 — الجزء الثاني"))
        self.assertTrue(tm._is_phantom_channel_signature(
            "name:nour-und-linda-2026-12-04", "Nour und Linda"))
        self.assertFalse(tm._is_phantom_channel_signature("g_nl", "Nour und Linda"))
        self.assertFalse(tm._is_phantom_channel_signature(
            "g_ar", "Adam Ramy und Mohamed Osama"))
        self.assertFalse(tm._is_phantom_channel_signature("name:jungen-5c", "Jungen 5C"))
        self.assertFalse(tm._is_phantom_channel_signature("g_x", "Freitag um 3 Uhr"))
        self.assertFalse(tm._is_phantom_channel_signature("g_y", "مجموعة الأهل"))
        self.assertFalse(tm._is_phantom_channel_signature(
            "name:adam-ramy-und-mohamed-osama", "Adam Ramy und Mohamed Osama"))

    def _phantom_store(self, with_invites=False):
        store = FakeStore(nour_snapshots())
        store.channels["g_nl"] = {
            "groupId": "g_nl", "groupName": "Nour und Linda",
            "channelId": self.REAL_CID, "families": {},
        }
        store.mirrors["274d66cc"] = {
            "title": yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 1),
            "startDatetime": "2026-12-04T13:00:00Z", "durationSeconds": 2400, "part": 1,
            "providers": {"telegram": {
                "status": "complete", "channelId": self.REAL_CID, "messageId": 3,
                "url": "https://t.me/c/1000000001/3",
            }},
            "updatedAt": "2026-12-05T10:00:00Z",
        }
        store.mirrors["aada4f2d"] = {
            "title": yt_seed_title("Friday - 15:00 - Nour und Linda", "2026-12-04", 2),
            "startDatetime": "2026-12-04T13:46:00Z", "durationSeconds": 1200, "part": 2,
            "providers": {
                "youtube": {"status": "complete",
                            "url": "https://www.youtube.com/watch?v=xxxxxxxxxxx"},
                "telegram": {"status": "complete", "channelId": self.PHANTOM_CID,
                             "messageId": 9, "url": "https://t.me/c/1000000002/9"},
            },
            "updatedAt": "2026-12-06T10:00:00Z",
        }
        families = {}
        if with_invites:
            families = {"s_x": {"inviteLink": "https://t.me/+fake0001"}}
        store.channels[self.PHANTOM_KEY] = {
            "groupName": "Nour und Linda — 2026-12-04 — الجزء الثاني",
            "channelId": self.PHANTOM_CID, "families": families,
        }
        gateway = FakeGateway()
        gateway.channels[self.REAL_CID] = {"title": "🎓 Deutsch · Nour und Linda", "protected": True}
        gateway.channels[self.PHANTOM_CID] = {
            "title": "🎓 Deutsch · Nour und Linda — 2026-12-04 — الجزء الثاني",
            "protected": True}
        return store, gateway

    async def test_cleanup_deletes_phantom_and_reuploads_part2_to_real_channel(self):
        store, gateway = self._phantom_store()
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(gateway.deleted_channels, [self.PHANTOM_CID])
        self.assertNotIn(self.PHANTOM_KEY, store.channels)
        self.assertNotIn(self.PHANTOM_CID, gateway.channels)
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["held"], 0)
        self.assertEqual(counts["channels_created"], 0)
        self.assertIn(self.REAL_CID, gateway.messages)
        self.assertNotIn(self.PHANTOM_CID, gateway.messages)
        tg = store.mirrors["aada4f2d"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "complete")
        self.assertEqual(tg["channelId"], self.REAL_CID)
        self.assertEqual(tg["part"], 2)

    async def test_cleanup_is_idempotent_second_run(self):
        store, gateway = self._phantom_store()
        await self._runner(store, gateway, FakeGrain([])).run()
        gateway.deleted_channels.clear()
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(gateway.deleted_channels, [])
        self.assertEqual(counts["uploaded"], 0)  # part 2 already mirrored now
        self.assertEqual(counts["listed"], 0)  # both mirrors complete: nothing re-queues

    async def test_cleanup_skips_doc_with_invites(self):
        store, gateway = self._phantom_store(with_invites=True)
        counts = await self._runner(store, gateway, FakeGrain([])).run()
        self.assertEqual(gateway.deleted_channels, [])
        self.assertIn(self.PHANTOM_KEY, store.channels)
        self.assertEqual(counts["uploaded"], 0)  # part 2 stays in the phantom channel

    async def test_cleanup_skipped_in_dry_run(self):
        store, gateway = self._phantom_store()
        await self._runner(store, gateway, FakeGrain([]), dry_run=True).run()
        self.assertEqual(gateway.deleted_channels, [])
        self.assertIn(self.PHANTOM_KEY, store.channels)


class TestUploadCrashWindows(unittest.IsolatedAsyncioTestCase):
    """Video-upload path defects (2026-12-08): failures AFTER send_file
    succeeds must never cause a duplicate re-upload; empty downloads
    must never reach send_file; non-essential side effects must not
    abort or orphan."""

    def setUp(self):
        self.orig_download = stub_download(tm)
        self.tmp = TEST_TMP_ROOT / "telegram-mirror-test"
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, TEST_TMP_ROOT, self.tmp, limit=10,
        )

    def _rec(self, rid="g1"):
        return make_recording(
            rid, "Friday - 15:00 - Nour und Linda",
            "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400,
            zoom_id="999")

    async def test_export_failure_after_send_finalizes_without_reupload(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_export_with = RuntimeError("export boom")
        counts = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        cid = next(iter(gateway.channels))
        self.assertEqual(len(gateway.messages[cid]), 1)
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(counts["failed"], 1)
        tg = store.mirrors["g1"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "uploaded")
        self.assertEqual(tg["channelId"], cid)
        self.assertEqual(tg["messageId"], gateway.messages[cid][0])
        # Next run: export works — finalize only, NO second video.
        gateway.fail_export_with = None
        counts2 = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts2["uploaded"], 0)
        self.assertEqual(len(gateway.messages[cid]), 1)
        tg2 = store.mirrors["g1"]["providers"]["telegram"]
        self.assertEqual(tg2["status"], "complete")
        self.assertTrue(tm.is_telegram_message_link(tg2["url"]))

    async def test_uploaded_doc_finalizes_without_download(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        cid = -1001000000001
        gateway.channels[cid] = {"title": "x", "protected": True}
        gateway.messages[cid] = [7]
        store.channels["g_nl"] = {
            "groupName": "Nour und Linda", "channelId": cid, "families": {},
            "contentProtectionSet": True,
        }
        store.mirrors["g1"] = {
            "title": "Friday - 15:00 - Nour und Linda",
            "startDatetime": "2026-12-04T13:00:00Z", "durationSeconds": 2400,
            "providers": {"telegram": {
                "status": "uploaded", "channelId": cid, "messageId": 7,
                "part": 1}},
        }
        def boom(grain_id, dest_path, repo_root):
            raise AssertionError("must not download an already-sent video")
        tm.download_recording = boom
        counts = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(gateway.messages[cid], [7])
        self.assertEqual(
            store.mirrors["g1"]["providers"]["telegram"]["status"], "complete")

    async def test_empty_download_never_reaches_upload(self):
        def empty(grain_id, dest_path, repo_root):
            Path(dest_path).parent.mkdir(parents=True, exist_ok=True)
            Path(dest_path).write_bytes(b"")
            return 0
        tm.download_recording = empty
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(counts["failed"], 1)
        cid = next(iter(gateway.channels))
        self.assertNotIn(cid, gateway.messages)
        tg = store.mirrors["g1"]["providers"]["telegram"]
        self.assertEqual(tg["status"], "failed")
        self.assertEqual(tg["channelId"], cid)
        self.assertEqual(tg["part"], 1)

    def test_download_recording_rejects_empty_and_missing(self):
        orig_run = tm.subprocess.run
        dest = self.tmp / "dl-test.mp4"
        try:
            def fake_run(cmd, **kwargs):
                Path(cmd[cmd.index("--out") + 1]).write_bytes(b"")
                return SimpleNamespace(
                    returncode=0, stdout='{"bytes": 0}', stderr="")
            tm.subprocess.run = fake_run
            with self.assertRaises(RuntimeError):
                self.orig_download("g1", str(dest), TEST_TMP_ROOT)
            def fake_run_missing(cmd, **kwargs):
                return SimpleNamespace(
                    returncode=0, stdout='{"bytes": 123}', stderr="")
            tm.subprocess.run = fake_run_missing
            dest.unlink(missing_ok=True)
            with self.assertRaises(RuntimeError):
                self.orig_download("g1", str(dest), TEST_TMP_ROOT)
            def fake_run_ok(cmd, **kwargs):
                Path(cmd[cmd.index("--out") + 1]).write_bytes(b"12345")
                return SimpleNamespace(
                    returncode=0, stdout='{"bytes": 999}', stderr="")
            tm.subprocess.run = fake_run_ok
            # Actual file size wins over the driver's report.
            self.assertEqual(self.orig_download("g1", str(dest), TEST_TMP_ROOT), 5)
        finally:
            tm.subprocess.run = orig_run
            dest.unlink(missing_ok=True)

    async def test_protection_failure_reuses_same_channel_next_run(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        gateway.fail_protection_with = RuntimeError("protection boom")
        counts = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts["uploaded"], 0)
        self.assertEqual(counts["failed"], 1)
        self.assertEqual(len(gateway.channels), 1)
        # Channel doc persisted despite the failure — no orphan.
        self.assertIn("g_nl", store.channels)
        cid = next(iter(gateway.channels))
        self.assertEqual(store.channels["g_nl"]["channelId"], cid)
        gateway.fail_protection_with = None
        counts2 = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts2["uploaded"], 1)
        self.assertEqual(len(gateway.channels), 1)  # no duplicate channel
        self.assertTrue(gateway.channels[cid]["protected"])

    async def test_invite_persist_failure_does_not_block_upload(self):
        class InvitePersistFailStore(FakeStore):
            def write_channel(self, group_key, doc):
                if doc.get("families"):
                    raise RuntimeError("firestore boom")
                return super().write_channel(group_key, doc)
        store = InvitePersistFailStore(nour_snapshots())
        gateway = FakeGateway()
        counts = await self._runner(store, gateway, FakeGrain([self._rec()])).run()
        self.assertEqual(counts["uploaded"], 1)
        self.assertEqual(
            store.mirrors["g1"]["providers"]["telegram"]["status"], "complete")

    async def test_photo_and_hash_flag_persist_failures_do_not_raise(self):
        class WriteFailStore(FakeStore):
            def write_channel(self, group_key, doc):
                raise RuntimeError("firestore boom")
        store = WriteFailStore(nour_snapshots())
        gateway = FakeGateway()
        cid = -1001000000001
        gateway.channels[cid] = {"title": "x", "protected": True}
        gateway.dialog_hashes[cid] = 123456789
        runner = tm.TelegramMirrorRunner(
            store, gateway, FakeGrain([]), make_logo_repo(self.tmp),
            self.tmp, limit=10)
        self.assertEqual(
            await runner._ensure_channel_access_hash("g_nl", cid, {}),
            123456789)
        self.assertTrue(await runner._ensure_channel_photo(
            "g_nl", cid, {}, "Nour und Linda"))
        self.assertTrue(await runner._ensure_channel_folder(
            "g_nl", cid, {}, "Nour und Linda", "Friday"))

    async def test_flood_wait_from_channel_create_stops_run(self):
        class FakeFlood(Exception):
            seconds = 3600
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        async def boom(title, about):
            raise FakeFlood("wait")
        gateway.create_channel = boom
        rec2 = make_recording(
            "g2", "Friday - 15:00 - Nour und Linda",
            "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200,
            zoom_id="999")
        counts = await self._runner(
            store, gateway, FakeGrain([self._rec(), rec2])).run()
        self.assertEqual(counts["failed"], 1)
        self.assertEqual(counts["uploaded"], 0)
        self.assertNotIn("g2", store.mirrors)  # never attempted
        self.assertEqual(
            store.mirrors["g1"]["providers"]["telegram"]["status"], "blocked")

    async def test_part2_confirmed_by_uploaded_part1_sibling(self):
        store = FakeStore(nour_snapshots())
        gateway = FakeGateway()
        part1 = self._rec("g1")
        part2 = make_recording(
            "g2", "Friday - 15:00 - Nour und Linda",
            "2026-12-04T13:46:00Z", "2026-12-04T14:06:00Z", 1200)
        store.mirrors["g1"] = {
            "title": part1.title, "startDatetime": part1.start_datetime,
            "durationSeconds": 2400, "part": 1,
            "providers": {"telegram": {
                "status": "uploaded", "channelId": -1001000000001,
                "messageId": 3, "part": 1}},
        }
        runner = self._runner(store, gateway, FakeGrain([part1, part2]))
        ok, evidence = runner._sibling_part1_confirmed(
            part2, tm.build_schedule_view(nour_snapshots()),
            datetime.now(timezone.utc), [part1, part2])
        self.assertTrue(ok, evidence)


class TestEighthW9(unittest.TestCase):
    """Eighth-review W9 Telegram items S8-55/56/127/129/130."""

    def test_s8_55_seed_fields_carry_owner(self):
        rec = make_recording("h1", "Friday - 15:00 - G",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        fields = tm._mirror_seed_fields(rec, 1)
        self.assertEqual(fields["ownerUid"], tm.OWNER_UID)
        self.assertEqual(fields["grainRecordingId"], "h1")

    def test_s8_56_lone_short_at_slot_is_part1_late_is_part2(self):
        short = make_recording("a", "Friday - 15:00 - G",
                               "2026-12-04T13:00:00Z", "2026-12-04T13:12:00Z", 720)
        self.assertEqual(tm.detect_part(short, []), 1)
        late = make_recording("b", "Friday - 15:00 - G",
                              "2026-12-04T13:45:00Z", "2026-12-04T14:05:00Z", 1200)
        self.assertEqual(tm.detect_part(late, []), 2)

    def test_s8_129_part_four_survives(self):
        title = "Friday - 15:00 - G \u2014 2026-12-04 \u2014 \u0627\u0644\u062c\u0632\u0621 4"
        self.assertEqual(tm.parse_part_marker(title), 4)
        rec = make_recording("a", title, "2026-12-04T14:20:00Z",
                             "2026-12-04T14:40:00Z", 1200)
        self.assertEqual(tm.detect_part(rec, []), 4)
        self.assertIn("Teil 4", tm.build_caption(rec, 4))
        self.assertNotIn("von 2", tm.build_caption(rec, 4))
        self.assertEqual(tm.telegram_provider_doc("held", part=4)["part"], 4)
        self.assertEqual(tm._mirror_doc_part({"part": "4"}), 4)
        self.assertEqual(tm._mirror_seed_fields(rec, 4)["part"], 4)

    def _two_lessons_snapshot(self):
        snap = nour_snapshots_with_report()[0]
        snap["taughtHistory"] = [
            {"date": "2026-12-04", "title": "newer", "text": snap["taught"]},
            {"date": "2026-12-04", "title": "older", "text": "older topic"},
        ]
        snap["openHomework"] = [
            dict(snap["openHomework"][0]),
            dict(snap["openHomework"][0], writtenText="older homework"),
        ]
        snap["recordings"] = [
            {"date": "2026-12-04", "title": "Lektion",
             "url": "https://grain.com/share/recording/new1/x",
             "grainRecordingId": "new1"},
            {"date": "2026-12-04", "title": "Lektion \u2014 \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u062b\u0627\u0646\u064a",
             "url": "https://grain.com/share/recording/new2/x",
             "grainRecordingId": "new2"},
            {"date": "2026-12-04", "title": "Lektion",
             "url": "https://grain.com/share/recording/old1/x",
             "grainRecordingId": "old1"},
        ]
        return snap

    def test_s8_130_summary_bound_to_newest_lesson(self):
        snap = self._two_lessons_snapshot()
        self.assertIsNotNone(tm.find_lesson_summary(snap, "2026-12-04", "new1"))
        self.assertIsNotNone(tm.find_lesson_summary(snap, "2026-12-04", "new2"))
        # Older same-day lesson must not get the newer summary.
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04", "old1"))
        # Unbound id + same-day ambiguity: refuse rather than guess.
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04", "unknown"))
        self.assertIsNone(tm.find_lesson_summary(snap, "2026-12-04"))


class Review21TelegramTests(unittest.TestCase):
    def test_summary_truncation_preserves_homework(self):
        msg = tm.build_summary_message("G", "2026-12-04", "شرح " * 2000, "حل صفحة 12")
        self.assertLessEqual(len(msg), tm.SUMMARY_MESSAGE_MAX_CHARS)
        self.assertIn("الواجب: حل صفحة 12", msg)

    def test_summary_long_group_name_preserves_homework(self):
        # CrossC: uncapped header ate the budget and cut homework off.
        msg = tm.build_summary_message("مجموعة " * 1000, "2026-12-04", "شرح الدرس", "حل صفحة 12")
        self.assertLessEqual(len(msg), tm.SUMMARY_MESSAGE_MAX_CHARS)
        self.assertIn("الواجب: حل صفحة 12", msg)

    def test_slug_long_names_do_not_collide(self):
        base = "a" * 70
        self.assertNotEqual(
            tm.slugify_group_key(base + " one"),
            tm.slugify_group_key(base + " two"),
        )
        self.assertLessEqual(len(tm.slugify_group_key(base + " one")), 64)


class Team27TelegramTests(unittest.TestCase):
    def test_sanitize_strips_grain_token_and_access_links(self):
        dirty = (
            "tok grain_pat_abc123SECRET Bearer xyzSECRET "
            "https://telegram.me/+inviteSECRET https://grain.com/share/abc "
            "https://zoom.us/s/123?zak=HOSTSECRET"
        )
        clean = tm.sanitize_log_text(dirty)
        for leak in ("abc123SECRET", "xyzSECRET", "inviteSECRET", "grain.com/share", "HOSTSECRET"):
            self.assertNotIn(leak, clean)

    def test_slot_matches_cross_midnight_and_rejects_bad_time(self):
        self.assertTrue(tm.slot_matches("Saturday", "00:05", {("Friday", "23:55")}))
        self.assertTrue(tm.slot_matches("Friday", "23:55", {("Saturday", "00:05")}))
        self.assertFalse(tm.slot_matches("Friday", "23:55", {("Saturday", "01:00")}))
        self.assertIsNone(tm._minutes_since_midnight("25:99"))

    def test_standardized_title_rejects_punctuation_group(self):
        self.assertFalse(tm.is_standardized_title("Friday - 07:30 - -"))
        self.assertTrue(tm.is_standardized_title("Friday - 07:30 - Group A"))

    def test_session_ended_seeded_no_duration_and_bad_end(self):
        from datetime import datetime, timedelta, timezone
        now = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
        seeded = tm.Recording(id="a", title="Friday - 07:30 - G",
                              start_datetime="2026-12-21T09:00:00+00:00")
        self.assertTrue(tm.session_ended(seeded, now))
        bad_end = tm.Recording(id="b", title="Friday - 07:30 - G",
                               start_datetime="2026-12-21T09:00:00+00:00",
                               end_datetime="garbage", duration_seconds=2400)
        self.assertTrue(tm.session_ended(bad_end, now))
        live = tm.Recording(id="c", title="Friday - 07:30 - G",
                            start_datetime="2026-12-21T11:30:00+00:00")
        self.assertFalse(tm.session_ended(live, now))

    def test_safe_duration_and_normalize_scalars(self):
        self.assertEqual(tm._safe_duration_seconds("abc"), 0)
        self.assertEqual(tm._safe_duration_seconds(float("nan")), 0)
        self.assertEqual(tm._safe_duration_seconds("2400"), 2400)
        rec = tm.normalize_recording({"id": {"x": 1}, "title": {"y": 2},
                                      "duration_seconds": 10**12})
        self.assertEqual(rec.id, "")
        self.assertEqual(rec.title, "")
        self.assertEqual(rec.duration_seconds, 48 * 3600)

    def test_cluster_dedupes_duplicate_ids(self):
        a = tm.Recording(id="a", title="Friday - 07:30 - G", start_datetime="2026-12-18T05:30:00+00:00")
        b = tm.Recording(id="b", title="Friday - 07:30 - G", start_datetime="2026-12-18T06:15:00+00:00")
        self.assertEqual(tm.detect_part(b, [a, a, b]), 2)


class Review23Round39TelegramTests(unittest.TestCase):
    """R39: blockedUntil/uploading stamp shapes (epoch/{seconds}/
    fullwidth/Arabic) raised ValueError -> retry while blocked /
    duplicate live upload."""

    def test_mirror_stamp_ms_shapes(self):
        now_ms = 1_767_225_600_000  # 2026-01-01T00:00:00Z-ish
        sec = now_ms // 1000
        for raw in (now_ms, sec, str(now_ms), str(sec), {"seconds": sec},
                    {"_seconds": str(sec)}, "2026-01-01T00:00:00Z",
                    "２０２６-０１-０１Ｔ００：００：００Ｚ"):
            self.assertAlmostEqual(tm._mirror_stamp_ms(raw), now_ms, delta=1000, msg=repr(raw))
        arabic = str(now_ms).translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))
        self.assertEqual(tm._mirror_stamp_ms(arabic), now_ms)
        for raw in (None, True, "junk", 0, -5, {"seconds": "x"}):
            self.assertEqual(tm._mirror_stamp_ms(raw), 0.0, repr(raw))


class Review23Round40TelegramTests(unittest.TestCase):
    """R40: mirror-since Arabic/fullwidth/epoch floor; tg whitespace/
    zero ids counted sent (never uploaded)."""

    def test_mirror_since_shapes(self):
        from datetime import datetime, timezone
        expected = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.assertEqual(tm.parse_mirror_since("2026-01-01T00:00:00Z"), expected)
        self.assertEqual(tm.parse_mirror_since("٢٠٢٦-٠١-٠١T٠٠:٠٠:٠٠Z"), expected)
        self.assertEqual(tm.parse_mirror_since("２０２６-０１-０１Ｔ００：００：００Ｚ"), expected)
        sec = int(expected.timestamp())
        self.assertEqual(tm.parse_mirror_since(str(sec)), expected)
        self.assertEqual(tm.parse_mirror_since(str(sec * 1000)), expected)
        self.assertIsNone(tm.parse_mirror_since(""))
        with self.assertRaises(ValueError):
            tm.parse_mirror_since("garbage")

    def test_tg_video_already_sent_id_shapes(self):
        self.assertTrue(tm._tg_video_already_sent({"channelId": -100123, "messageId": 45}))
        self.assertTrue(tm._tg_video_already_sent({"channelId": "-100123", "messageId": "٤٥"}))
        for tg in ({"channelId": "  ", "messageId": 45},
                   {"channelId": -100123, "messageId": "0"},
                   {"channelId": "false", "messageId": 45},
                   {"channelId": 0, "messageId": 45}, {}):
            self.assertFalse(tm._tg_video_already_sent(tg), repr(tg))


class Review23Round41TelegramTests(unittest.TestCase):
    """R41: summary/channel id junk counted posted / crashed int();
    part float/fullwidth; slot weekday/time variants held."""

    def test_usable_tg_id_shapes(self):
        self.assertEqual(tm._tg_id_int41("-100123"), -100123)
        self.assertEqual(tm._tg_id_int41("−١٠٠١٢٣"), -100123)
        self.assertEqual(tm._tg_id_int41(" ٤٥ "), 45)
        self.assertEqual(tm._tg_id_int41(45.0), 45)
        for raw in ("0", "false", "لا", "", "  ", True, 0, None, "junk", 4.5):
            self.assertIsNone(tm._tg_id_int41(raw), repr(raw))
            self.assertFalse(tm._usable_tg_id41(raw), repr(raw))

    def test_positive_part_shapes(self):
        self.assertEqual(tm._positive_part(2.0), 2)
        self.assertEqual(tm._positive_part("２"), 2)
        self.assertEqual(tm._positive_part("٢.٠"), 2)
        self.assertIsNone(tm._positive_part(True))
        self.assertIsNone(tm._positive_part(0))

    def test_slot_weekday_time_variants(self):
        self.assertTrue(tm.slot_matches(" monday ", "１８：００", {("Monday", "18:00")}))
        self.assertTrue(tm.slot_matches("Mon", "18:00", {("الاثنين", "١٨:٠٠")}))
        self.assertFalse(tm.slot_matches("Tuesday", "18:00", {("Monday", "18:00")}))


class Review23Round42TelegramTests(unittest.TestCase):
    """R42: accessHash bool/'false' bogus hash; dialog string id."""

    def test_access_hash_shapes(self):
        self.assertEqual(tm._access_hash42("٩٩٩٨٨٨٧٧٧"), 999888777)
        self.assertEqual(tm._access_hash42("-12345"), -12345)
        self.assertEqual(tm._access_hash42(12345.0), 12345)
        for raw in (True, "false", "لا", "0", 0, None, "", "junk", 1.5):
            self.assertIsNone(tm._access_hash42(raw), repr(raw))


class Review23Round43TelegramTests(unittest.TestCase):
    """R43: flood seconds shapes; t.me link variants; peer ids."""

    def test_flood_seconds_shapes(self):
        self.assertEqual(tm._flood_seconds43(3600), 3600)
        self.assertEqual(tm._flood_seconds43("٣٦٠٠"), 3600)
        self.assertEqual(tm._flood_seconds43(" 60 "), 60)
        for raw in (True, False, 0, -5, "false", "", None, float("inf")):
            self.assertIsNone(tm._flood_seconds43(raw), repr(raw))

    def test_message_link_variants(self):
        for url in ("https://t.me/c/123/45", "https://t.me/c/123/45/",
                    "https://t.me/c/123/45?single", "http://T.ME/c/123/45",
                    "https://www.t.me/c/١٢٣/٤٥", " https://t.me/c/123/45#x "):
            self.assertTrue(tm.is_telegram_message_link(url), url)
        for url in ("https://t.me/c/123", "https://evil.example/c/123/45",
                    "https://t.me/c/abc/45", ""):
            self.assertFalse(tm.is_telegram_message_link(url), url)

    def test_peer_id_shapes(self):
        self.assertEqual(tm._same_peer_id43("٥"), 5)
        self.assertEqual(tm._same_peer_id43(5.0), 5)
        for raw in (True, 0, "0", 4.5, "false", None):
            self.assertIsNone(tm._same_peer_id43(raw), repr(raw))
        a = type("P", (), {"channel_id": "١٢٣"})()
        b = type("P", (), {"channel_id": 123})()
        self.assertTrue(tm._same_peer(a, b))
        c = type("P", (), {"channel_id": True})()
        d = type("P", (), {"channel_id": 1})()
        self.assertFalse(tm._same_peer(c, d))


class Review23Round44TelegramTests(unittest.TestCase):
    """R44: gateway/summary ids Arabic/string crashed int()."""

    def test_gateway_id_shapes(self):
        # The R44 sites route through _tg_id_int41; pin its contract
        # for the exact shapes int() crashed on.
        self.assertEqual(tm._tg_id_int41("٤٥"), 45)
        self.assertEqual(tm._tg_id_int41(" 45 "), 45)
        self.assertEqual(tm._tg_id_int41(45.0), 45)
        for raw in (True, "false", "0", 0, None, "", 4.5):
            self.assertIsNone(tm._tg_id_int41(raw), repr(raw))

    def test_no_raw_int_id_sites(self):
        import pathlib
        src = pathlib.Path(tm.__file__).read_text(encoding="utf-8")
        self.assertNotIn('tg["summaryMessageId"] = int(', src)
        self.assertNotIn("return int(msg.id)", src)
        self.assertNotIn('"id": int(channel.id)', src)


class Review23Round45TelegramTests(unittest.TestCase):
    """R45: slug digit collision, German/PM slot, caption shapes."""

    def test_slug_arabic_digits_distinct(self):
        self.assertNotEqual(tm.slugify_group_key("Grade ٨"),
                            tm.slugify_group_key("Grade ٩"))
        self.assertEqual(tm.slugify_group_key("Grade ٨"),
                         tm.slugify_group_key("Grade 8"))
        self.assertEqual(tm.normalize_name("Ｇｒａｄｅ\u200b ٨"), "grade 8")

    def test_slot_german_pm_arabic(self):
        self.assertTrue(tm.slot_matches("Montag", "7:00 PM", {("Monday", "19:00")}))
        self.assertTrue(tm.slot_matches("Monday", "٧:٠٠ م", {("Monday", "19:00")}))
        self.assertTrue(tm.slot_matches(1, "19:00:00", [( "Monday", "19:00")]))
        self.assertFalse(tm.slot_matches(True, "19:00", {("Monday", "19:00")}))

    def test_caption_and_part_shapes(self):
        rec = tm.Recording(title="Monday - ١٩:٠٠ - G",
                           start_datetime="2026-12-21T17:40:00Z",
                           duration_seconds="٢٧٠٠", group_name="G")
        caption = tm.build_caption(rec, "٢")
        self.assertIn("Teil 2 von 2", caption)
        self.assertIn("45 Min", caption)
        self.assertEqual(tm.part_by_marker_or_offset(rec), 2)
        self.assertEqual(tm._mirror_doc_part({"providers": [{"part": "٢"}]}), 2)
        self.assertIsNone(tm._mirror_doc_part({"providers": "junk"}))

    def test_sanitize_colon_json_secrets(self):
        out = tm.sanitize_log_text(
            'password: hunter2 api key: xyz123 {"token":"tok12345"} Bearer: bear12345')
        for secret in ("hunter2", "xyz123", "tok12345", "bear12345"):
            self.assertNotIn(secret, out)

    def test_standardized_title_arabic_digits(self):
        parsed = tm.parse_standardized_title("Monday - ١٩:٠٠ - Grade ٨")
        self.assertEqual(parsed, ("Monday", "19:00", "Grade 8"))


class Review23Round46TelegramTests(unittest.TestCase):
    """R46: Basic sanitize, telegram.me link, Arabic weekday/part."""

    def test_sanitize_basic_passcode(self):
        out = tm.sanitize_log_text(
            "Authorization: Basic dXNlcjpwYXNz passcode: 654321")
        self.assertNotIn("dXNlcjpwYXNz", out)
        self.assertNotIn("654321", out)

    def test_telegram_me_arabic_link(self):
        self.assertTrue(tm.is_telegram_message_link(
            "https://telegram.me/c/١٢٣/٤٥٦"))
        self.assertTrue(tm.is_telegram_message_link(
            "https://telegram.dog/c/123/456"))

    def test_weekday_folder_arabic_german(self):
        self.assertEqual(tm.weekday_folder_title("الاثنين"),
                         tm.weekday_folder_title("Monday"))
        self.assertEqual(tm.weekday_folder_title(" montag "),
                         tm.weekday_folder_title("Monday"))

    def test_part_marker_arabic_digit(self):
        self.assertEqual(tm.parse_part_marker("x — part ٢"), 2)
        self.assertEqual(tm.parse_part_marker("x — الجزء ٢"), 2)


class Review23Round47TelegramTests(unittest.TestCase):
    """R47: Arabic-weekday/dash/dot-time titles, secret sanitize."""

    def test_standardized_title_variants47(self):
        self.assertEqual(tm.parse_standardized_title(
            "الاثنين - 19:00 - Grade 8"), ("Monday", "19:00", "Grade 8"))
        self.assertEqual(tm.parse_standardized_title(
            "Monday – 19:00 – Grade 8"), ("Monday", "19:00", "Grade 8"))
        self.assertEqual(tm.parse_standardized_title(
            "Monday - 19.00 - Grade 8"), ("Monday", "19:00", "Grade 8"))
        self.assertEqual(tm.parse_standardized_title(
            "Monday - 19:00:30 - Grade 8"), ("Monday", "19:00", "Grade 8"))
        self.assertIsNone(tm.parse_standardized_title(
            "Monday - 19:00:99 - Grade 8"))

    def test_sanitize_refresh_client_secrets47(self):
        out = tm.sanitize_log_text(
            "refresh_token=rrr111 client_secret=sss222 endmarker")
        self.assertNotIn("rrr111", out)
        self.assertNotIn("sss222", out)
        self.assertIn("endmarker", out)

    def test_sanitize_zak_colon48(self):
        out = tm.sanitize_log_text("zak: zzz333 endmarker")
        self.assertNotIn("zzz333", out)
        self.assertIn("endmarker", out)

    def test_sanitize_host_key_passwort49(self):
        out = tm.sanitize_log_text("host_key: hhh444 passwort: ppp555 endmarker")
        self.assertNotIn("hhh444", out)
        self.assertNotIn("ppp555", out)
        self.assertIn("endmarker", out)

    def test_sanitize_meeting_host_labels58(self):
        out = tm.sanitize_log_text(
            "Host ID: hhh581 Meeting key: mmm582 "
            "Sitzungskenncode: sss583 Besprechungskennwort: bbb584 "
            "Besprechungscode: bbb585 Gastgebercode: ggg586 "
            "Hostcode: hhh587 Besprechungslink: bbb588 "
            "Gastgeberlink: ggg589 Moderatorpasswort: mmm590 endmarker")
        for secret in ("hhh581", "mmm582", "sss583", "bbb584", "bbb585",
                       "ggg586", "hhh587", "bbb588", "ggg589", "mmm590"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix58(self):
        for suffix in ("[Part 2]", "(Teil 2)", "| Part 2", ": Part 2",
                       "· Part 2", "Video Part 2", "Recording Part 2",
                       "Session Part 2", "first part", "second part",
                       "third part", "تسجيل 2", "مقطع 2", "قسم 2",
                       "فيديو 2", "حلقة 2", "جلسة 2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part 2)"))

    def test_weekday_folder_abbrev47(self):
        self.assertEqual(tm.weekday_folder_title("Mon"),
                         tm.weekday_folder_title("Monday"))
        self.assertEqual(tm.weekday_folder_title("do"),
                         tm.weekday_folder_title("Thursday"))


class Review23Round61TelegramTests(unittest.TestCase):
    """R61: Zoom-link/Teilnehmercode sanitize, mirror suffix parity."""

    def test_sanitize_zoom_link_labels61(self):
        out = tm.sanitize_log_text(
            "Zoom link: zzz611 Join URL: jjj612 "
            "Teilnehmercode: ttt613 كلمة مرور الزوم: kkk614 endmarker")
        for secret in ("zzz611", "jjj612", "ttt613", "kkk614"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix61(self):
        for suffix in ("Part 2.", "Part 2!", "Part 2?", "Part 2…",
                       "Part 2)", "(Part 2", "Part 2]", "Part2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part 2)"))



class Review23Round62TelegramTests(unittest.TestCase):
    """R62: Teilnehmerpasswort/Arabic-label sanitize, mirror suffix parity."""

    def test_sanitize_labels62(self):
        out = tm.sanitize_log_text(
            "Teilnehmerpasswort: zzz621 Gastpasswort: jjj622 "
            "Passwort des Meetings: ttt623 كلمة مرور اللقاء: kkk624 "
            "رابط المشاركة: mmm625 كود الزوم: nnn626 endmarker")
        for secret in ("zzz621", "jjj622", "ttt623", "kkk624",
                       "mmm625", "nnn626"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix62(self):
        for suffix in ("Part 2:", "Part-2", "Part_2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part 2)"))


class Review23Round65TelegramTests(unittest.TestCase):
    """R65: room/meeting-passwort sanitize, mirror suffix parity."""

    def test_sanitize_labels65(self):
        out = tm.sanitize_log_text(
            "Zugangspasswort: zzz651 Raumpasswort: jjj652 "
            "Meetingpasswort: ttt653 كلمة دخول الاجتماع: kkk654 "
            "كلمة سر الغرفة: mmm655 كود الغرفة: nnn656 endmarker")
        for secret in ("zzz651", "jjj652", "ttt653", "kkk654",
                       "mmm655", "nnn656"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix65(self):
        for suffix in ("Part~2", "Part|2", "Part/2", "Teil/2",
                       "Part+2", "Part:2/2", "الجزء-2", "الجزء: 2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part-2)"))

class Review23Round70TelegramTests(unittest.TestCase):
    """R70: Lektion/Kurs-label sanitize, mirror suffix parity."""

    def test_sanitize_labels70(self):
        out = tm.sanitize_log_text(
            "Kennwort für die Lektion: zzz701 Passwort für den Kurs: jjj702 "
            "كلمة سر الكورس: ttt703 رمز دخول الكورس: kkk704 "
            "كود دخول الكورس: mmm705 كلمة مرور الكورس: nnn706 endmarker")
        for secret in ("zzz701", "jjj702", "ttt703", "kkk704",
                       "mmm705", "nnn706"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix70(self):
        for suffix in ("Part«2", "Part»2", "Part‹2", "Part›2",
                       "Part“2", "Part”2", "Part‘2", "Part’2",
                       "Part„2", "Part؛2", "Part،2", "Teil«2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part-2)"))

class Review23Round71TelegramTests(unittest.TestCase):
    """R71: Klasse/Fصل-label sanitize, mirror suffix parity."""

    def test_sanitize_labels71(self):
        out = tm.sanitize_log_text(
            "Kennwort für die Klasse: zzz711 Passwort für die Klasse: jjj712 "
            "Kennwort für die Schulklasse: ttt713 "
            "Passwort für die Schulklasse: kkk714 "
            "كلمة سر الفصل: mmm715 رمز دخول الفصل: nnn716 "
            "كود دخول الفصل: ppp717 كلمة مرور الفصل: qqq718 endmarker")
        for secret in ("zzz711", "jjj712", "ttt713", "kkk714",
                       "mmm715", "nnn716", "ppp717", "qqq718"):
            self.assertNotIn(secret, out)
        self.assertIn("endmarker", out)

    def test_mirror_suffix71(self):
        for suffix in ("Part•2", "Part·2", "Part◦2", "Part●2",
                       "Part○2", "Part▪2", "Part▫2", "Part‣2",
                       "Part⁃2", "Part–2", "Part—2", "Teil•2"):
            parsed = tm.parse_standardized_title(
                "Friday - 19:00 - Gruppe A - " + suffix)
            self.assertIsNotNone(parsed, suffix)
            self.assertEqual(parsed[2], "Gruppe A", suffix)
        self.assertIsNone(tm.parse_standardized_title(
            "Friday - 19:00 - Gruppe A (Part-2)"))

if __name__ == "__main__":
    unittest.main(verbosity=2)
