#!/usr/bin/env python3
"""Unit tests for scripts/telegram-mirror.py.

Stdlib only — no Telethon, no google-cloud-firestore, no network. The
runner is tested through fakes: FakeStore (in-memory Firestore),
FakeGateway (in-memory TelegramGateway), FakeGrain (canned recordings),
and a stubbed download_recording (no node, no Grain).

Run:  python3 scripts/test_telegram_mirror.py
"""

import asyncio
import importlib.util
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("telegram_mirror", HERE / "telegram-mirror.py")
tm = importlib.util.module_from_spec(SPEC)
sys.modules["telegram_mirror"] = tm  # dataclasses resolve types via sys.modules
SPEC.loader.exec_module(tm)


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

    def server_timestamp(self):
        return datetime.now(timezone.utc)


class FakeGateway:
    """In-memory TelegramGateway: same method names, no Telethon."""

    def __init__(self):
        self.channels = {}          # channel_id -> {"title":, "protected": bool}
        self.invites = {}           # (channel_id, label) -> link
        self.messages = {}          # channel_id -> [message_id]
        self.removed = []           # (channel_id, user_id)
        self.revoked = []           # (channel_id, link)
        self.renamed = []           # (channel_id, title)
        self.importers = {}         # channel_id -> [{user_id, invite_link}]
        self.next_channel = -1001000000001
        self.next_msg = 1
        self.fail_upload_with = None

    async def create_channel(self, title, about):
        cid = self.next_channel
        self.next_channel -= 1
        self.channels[cid] = {"title": title, "about": about, "protected": False}
        return {"id": cid, "title": title}

    async def enable_content_protection(self, channel_id):
        self.channels[channel_id]["protected"] = True

    async def create_invite_link(self, channel_id, label):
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
        return f"https://t.me/c/{abs(channel_id) - 1000000000000}/{message_id}"

    async def remove_member(self, channel_id, user):
        self.removed.append((channel_id, user))

    async def unban_member(self, channel_id, user):
        pass

    async def rename_channel(self, channel_id, title):
        self.renamed.append((channel_id, title))
        self.channels[channel_id]["title"] = title

    async def list_importers(self, channel_id):
        return list(self.importers.get(channel_id, []))


class FakeGrain:
    def __init__(self, recordings):
        self.recordings = recordings

    def list_recordings(self, after_datetime):
        return list(self.recordings)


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
        self.assertEqual(tm.parse_group_name_from_title("No pattern here"), "")
        self.assertEqual(tm.parse_group_name_from_title("Friday - 15:00"), "")

    def test_cairo_weekday_time(self):
        # 2026-12-04 is a Friday; 05:30 UTC == 07:30 Cairo (EET, UTC+2).
        self.assertEqual(tm.cairo_weekday_time("2026-12-04T05:30:00Z"), ("Friday", "07:30"))
        self.assertEqual(tm.cairo_date_string("2026-12-04T05:30:00Z"), "2026-12-04")

    def test_detect_part(self):
        early = make_recording("a", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        late = make_recording("b", "Friday - 15:00 - G", "2026-12-04T13:40:00Z", "2026-12-04T14:00:00Z", 1200)
        self.assertEqual(tm.detect_part(early, [late]), 1)
        self.assertEqual(tm.detect_part(late, [early]), 2)
        lone_long = make_recording("c", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        lone_short = make_recording("d", "Friday - 15:00 - G", "2026-12-04T13:00:00Z", "2026-12-04T13:12:00Z", 720)
        self.assertEqual(tm.detect_part(lone_long, []), 1)
        self.assertEqual(tm.detect_part(lone_short, []), 2)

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

    def test_held_no_group_in_title(self):
        rec = make_recording("x", "Random test meeting",
                             "2026-12-04T13:00:00Z", "2026-12-04T13:40:00Z", 2400)
        self.assertEqual(tm.confirm_session(rec, self.view, self.now)[0], "held")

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
        self.tmp = Path("/tmp/telegram-mirror-test")
        self.tmp.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        tm.download_recording = self.orig_download

    def _runner(self, store, gateway, grain, dry_run=False):
        return tm.TelegramMirrorRunner(
            store, gateway, grain, Path("/tmp"), self.tmp,
            dry_run=dry_run, limit=10,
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
