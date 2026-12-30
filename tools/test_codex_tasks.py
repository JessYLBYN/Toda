"""Codex status fixtures contain no user messages from a real installation."""
from contextlib import closing
import json
from http.client import HTTPConnection
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import time
from unittest import TestCase
from unittest.mock import patch

from notch_connections import Connections
from notch_codex_tasks import CaptainRotation, CodexTasks
from notch_chat import captain_ids
from notch_usage import Preview, PreviewServer


class Quiet(Preview):
    def log_message(self, *args):
        pass


class RotationTest(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "rotation.json"
        self.roster = sorted(captain_ids)
        self.now = int(time.time()) - 90000

    def assign(self, rotation, ids, seconds=0, pinned=()):
        rows = [dict(id=f"codex-{i:024x}", sessionId=f"session-{i}") for i in ids]
        return [t["captainId"] for t in rotation.assign(rows, pinned, self.now + seconds)]

    def test_all_thirty_before_reuse_even_with_same_poll_time_and_restart(self):
        self.assertEqual(len(self.roster), 30)
        owners = []
        for n in range(61):
            rotation = CaptainRotation(self.path, self.roster)
            owners.extend(self.assign(rotation, [n]))
        self.assertEqual(owners, self.roster * 2 + self.roster[:1])
        self.assertEqual(len(json.loads(self.path.read_bytes())), 30)

    def test_rolling_day_from_assignment_not_last_poll_or_completion(self):
        rotation = CaptainRotation(self.path, self.roster)
        a, b, c = self.roster[:3]
        self.assertEqual(self.assign(rotation, [1]), [a])
        with patch("notch_codex_tasks.os.replace") as write:
            self.assertEqual(self.assign(rotation, [1], 86398), [a])
            write.assert_not_called()
        self.assertEqual(self.assign(rotation, [2], 86399), [b])
        self.assertEqual(self.assign(rotation, [3, 2, 4], 86400), [a, b, c])
        self.assertEqual(self.assign(rotation, [], 2*86400), [])
        self.assertEqual(json.loads(self.path.read_bytes()), [])

    def test_overflow_starts_at_first_captain_despite_prior_rotation(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, [a, b, c])
        self.assertEqual(self.assign(rotation, [1]), [a])
        self.assertEqual(self.assign(rotation, [2, 3, 4, 5, 6, 7, 8], 1), [b, c, a, a, b, c, a])

    def test_free_captain_after_overflow_takes_next_new_and_returning_jobs(self):
        rotation = CaptainRotation(self.path, self.roster)
        ids = list(range(31))
        self.assertEqual(self.assign(rotation, ids), self.roster + self.roster[:1])
        # Keep both of the first captain's jobs. Only the second captain is free.
        ids.remove(1)
        expected = self.roster[:1] + self.roster[2:] + self.roster[:1]
        self.assertEqual(self.assign(rotation, ids, 1), expected)
        self.assertEqual(self.assign(rotation, ids + [31], 2), expected + [self.roster[1]])
        # A previous owner is still busy when its old session returns.
        self.assign(rotation, ids[1:] + [32], 3)
        self.assertEqual(self.assign(rotation, ids[1:] + [0], 4)[-1], self.roster[1])

    def test_finished_turn_cannot_reserve_last_free_captain(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, [a, b, c])
        self.assertEqual(self.assign(rotation, [1, 2, 3]), [a, b, c])
        rows = [dict(id=f"codex-{i:024x}", sessionId=f"session-{i}") for i in (1, 2, 4, 5)]
        # Session 3 started and finished a new turn between discovery polls.
        rows[-1].update(sessionId="session-3", active=False, endedAt=1)
        result = rotation.assign(rows, [], self.now+1)
        self.assertEqual([t["captainId"] for t in result[:3]], [a, b, c])
        self.assertNotIn(rows[-1]["id"], rotation.running)

    def test_reserve_live_turns_and_use_oldest_available_then_balance_overflow(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, [a, b, c])
        self.assertEqual(self.assign(rotation, [1, 2, 3]), [a, b, c])
        self.assertEqual(self.assign(rotation, [4, 1], 1), [b, a])
        self.assertEqual(self.assign(rotation, [5, 1, 4, 6, 7], 2), [c, a, b, a, b])
        rotation = CaptainRotation(self.path, [a, b, c])
        self.assertEqual(self.assign(rotation, [7, 6, 4, 1, 5], 3), [b, a, b, a, c])
        self.assertEqual(self.assign(rotation, [1, 7, 8], 86401), [a, b, c])

    def test_returning_tasks_reserve_owners_before_new_tasks_even_after_expiry(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, self.roster)
        self.assertEqual(self.assign(rotation, [1, 2]), [a, b])
        self.assign(rotation, [], 86401)
        self.assertEqual(rotation.records, {})
        rotation = CaptainRotation(self.path, self.roster)
        self.assertEqual(self.assign(rotation, [3, 2, 1], 86402), [c, b, a])
        self.assertNotIn('session-', rotation.owners_path.read_text())

    def test_substitute_does_not_replace_owner_or_switch_during_a_turn(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, self.roster)
        def run(turn, pinned=()):
            row = dict(id=f"codex-{turn:024x}", sessionId='repeat')
            return rotation.assign([row], pinned, self.now+turn)[0]['captainId']
        self.assertEqual(run(1), a)
        self.assertEqual(run(2, [a]), b)
        self.assertEqual(run(2), b)
        self.assertEqual(run(3, [a]), b)
        self.assertEqual(run(4, [a, b]), c)
        rotation = CaptainRotation(self.path, self.roster)
        self.assertEqual(run(5), a)

    def test_multiple_tasks_can_remember_the_same_captain(self):
        a, b, c = self.roster[:3]
        rotation = CaptainRotation(self.path, [a,b,c])
        self.assertEqual(self.assign(rotation, [1]), [a])
        self.assertEqual(self.assign(rotation, [2], 1, [b,c]), [a])
        self.assertEqual(self.assign(rotation, [1,2], 2), [b,a])
        self.assertEqual(self.assign(rotation, [], 3), [])
        self.assertEqual(self.assign(rotation, [1], 4), [a])
        self.assertEqual(self.assign(rotation, [2], 5), [a])

    def test_corruption_and_unwritable_directory_do_not_stop_rotation(self):
        self.path.write_text("{")
        rotation = CaptainRotation(self.path, self.roster)
        with patch("notch_codex_tasks.os.replace", side_effect=PermissionError):
            self.assertEqual(self.assign(rotation, [1]), self.roster[:1])
            self.assertEqual(self.assign(rotation, [2]), self.roster[1:2])
        self.assertEqual(self.assign(rotation, [3]), self.roster[2:3])
        self.assertEqual(set(self.path.parent.iterdir()), {self.path,rotation.owners_path})


class TaskDiscovery(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.root = self.home / 'fake_codex'
        self.folder = self.root / 'sessions' / '2026' / '12' / '17'
        self.folder.mkdir(parents=True)
        self.cfg = Connections(self.home, {'CODEX_HOME':str(self.root)}, 'linux', 'test')
        self.server = PreviewServer(('127.0.0.1',0), Quiet, connections=self.cfg)
        self.server.chat_db = self.home / 'toda.sqlite'
        thread = threading.Thread(target=self.server.serve_forever, args=(.01,),daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.start = int(time.time()*1000)-40000

    def grant(self, enabled):
        self.cfg.save(dict(usage=['codex'],progress=[],codexTasks=enabled,version='test',
                           revision=self.cfg.read()['revision'], language='zh'))

    def event(self, n, kind, *, end=True, folder=None):
        path = (folder or self.folder) / f"rollout-{n}.jsonl"
        with path.open('ab') as stream:
            row = dict(timestamp=self.start+n, ordinal=n, type='event_msg',payload=dict(type=kind,turn_id=str(n)))
            stream.write(json.dumps(row).encode())
            if end:
                stream.write(b'\n')
        return path

    def inbox(self, *, tasks=None, history=None, thread=None):
        self.server.codex_tasks.deadline = 0
        conn = HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        try:
            headers = {'X-Notch-Chat':'1','Content-Type':'application/json'}
            if history is not None:
                headers['X-Toda-History'] = history
            if tasks is not None:
                conn.request('POST','/tasks/active',json.dumps(dict(tasks=tasks)),headers)
            else:
                query = '&threadId='+thread if thread else ''
                conn.request('GET','/chat/inbox?after=0'+query,headers=headers)
            result=conn.getresponse()
            self.assertEqual(result.status,200)
            return json.loads(result.read())
        finally:
            conn.close()

    def test_only_status_access_and_no_transcripts(self):
        file=self.event(1,'task_started')
        with file.open('ab') as f:
            f.write(b'{"type":"response_item","payload":{"role":"user","content":"DO_NOT_DISPLAY"}}\n')
            f.write(b'{"type":"response_item","payload":{"content":"' + (b'X' * 1100000) + b'"}}\n')
        with closing(sqlite3.connect(self.root/'state_5.sqlite')) as db, db:
            db.execute('create table threads(rollout_path,cwd,model,archived,title,first_user_message)')
            db.execute('insert into threads values(?,?,?,?,?,?)',
                       (str(file),'/private/customer/Example','gpt-test',0,'DO_NOT_DISPLAY','DO_NOT_DISPLAY'))
        with patch.object(self.server.codex_tasks,'scan',side_effect=AssertionError('ungranted scan')):
            self.assertEqual(self.inbox()['tasks'],[])
            self.grant(False)
            self.assertEqual(self.inbox()['tasks'],[])
        self.grant(True)
        data=self.inbox()
        self.assertEqual(data['messages'],[])
        task,=data['tasks']
        self.assertEqual((task['title'],task['model'],task['startedAt']),('Example','gpt-test',self.start+1))
        for private in ('DO_NOT_DISPLAY','/private/','rollout-1','sessionId','turn_id'):
            self.assertNotIn(private,json.dumps(data))
        self.assertEqual(self.inbox()['taskRevision'],data['taskRevision'])
        self.grant(False)
        revoked=self.inbox()
        self.assertEqual(revoked['tasks'],[])
        self.assertNotEqual(data['taskRevision'],revoked['taskRevision'])
        self.assertFalse(self.server.codex_tasks.cache)
        with self.assertRaises(ValueError):
            self.grant('yes')

    def test_backfill_last_day_overlapping_sessions_without_assigning_history(self):
        self.grant(True)
        start = self.start
        self.start -= 27*3600000
        for n in (1,2,3,4):
            self.event(n, 'task_started')
        self.start = start - 25*3600000
        self.event(1, 'task_complete')
        self.start = start - 23*3600000
        self.event(2, 'turn_completed')
        self.start = start
        self.event(3, 'turn_aborted')
        data = self.inbox(history='initial')
        active, = data['tasks']
        self.assertEqual(active['captainId'], sorted(captain_ids)[0])
        self.assertEqual([t['status'] for t in data['recentTasks']], ['Cancelled', 'Completed'])
        self.assertTrue(all(not t['active'] and not t['captainId'] for t in data['recentTasks']))
        self.assertNotIn('sessionId', json.dumps(data))
        self.assertEqual(len(self.server.codex_tasks.rotation.owners), 1)
        self.assertNotIn('recentTasks', self.inbox(history=data['recentRevision']))
        self.assertNotIn('recentTasks', self.inbox(history='initial', thread='Captain-1'))
        self.assertNotIn('recentTasks', self.inbox())
        self.grant(False)
        self.assertEqual(self.inbox(history=data['recentRevision'])['recentTasks'], [])

    def test_latest_project_state_keeps_parallel_jobs_and_distinct_same_named_folders(self):
        self.grant(True)
        with closing(sqlite3.connect(self.root/'state_5.sqlite')) as db, db:
            db.execute('create table threads(rollout_path,cwd,model,archived)')
            for n in range(1,5):
                path = self.event(n, 'task_started')
                cwd = '/private/a/Toda' if n != 4 else '/private/b/Toda'
                db.execute('insert into threads values(?,?,?,0)', (str(path),cwd,'model-'+str(n)))
        self.start += 1000
        self.event(1,'task_complete')
        self.event(4,'task_complete')
        data = self.inbox(history='initial')
        self.assertEqual([t['model'] for t in data['tasks']], ['model-2','model-3'])
        self.assertEqual([t['model'] for t in data['recentTasks']], ['model-4'])
        self.assertNotIn('/private/', json.dumps(data))
        self.start += 1000
        self.event(3,'task_complete')
        live = self.inbox(history='initial')
        self.assertEqual(live['tasks'],data['tasks'][:1])
        self.assertEqual(live['recentTasks'],data['recentTasks'])
        self.start += 1000
        self.event(2,'turn_aborted')
        self.server.codex_tasks = CodexTasks(self.cfg, captain_ids)
        done = self.inbox(history='initial')
        self.assertFalse(done['tasks'])
        self.assertEqual([(t['model'],t['status']) for t in done['recentTasks']],
                         [('model-2','Cancelled'), ('model-4','Completed')])
        self.start += 1000
        self.event(1,'task_started')
        resumed = self.inbox(history='initial')
        self.assertEqual([t['model'] for t in resumed['tasks']], ['model-1'])
        self.assertEqual(resumed['recentTasks'],data['recentTasks'])

    def test_duplicate_rollouts_cannot_revive_old_status_or_reserve_captains(self):
        self.grant(True)
        self.event(1,'task_started')
        other=self.folder/'copy'
        other.mkdir()
        self.start += 1000
        self.event(1,'task_started',folder=other)
        active, = self.inbox()['tasks']
        self.assertEqual(active['startedAt'], self.start+1)
        self.start += 1000
        self.event(1,'turn_completed',folder=other)
        data = self.inbox(history='initial')
        self.assertEqual(data['tasks'], [])
        row, = data['recentTasks']
        self.assertEqual((row['id'],row['status']), (active['id'],'Completed'))

    def test_history_expires_at_24h_by_end_time_even_without_new_task(self):
        self.grant(True)
        self.event(1,'task_started')
        self.start += 1000
        self.event(1,'task_complete')
        expiry = (self.start+1)/1000+86400
        with patch('notch_codex_tasks.time.time',return_value=expiry-.01):
            data = self.inbox(history='initial')
            self.assertEqual(len(data['recentTasks']), 1)
        with patch('notch_codex_tasks.time.time',return_value=expiry+.01):
            later = self.inbox(history=data['recentRevision'])
            self.assertEqual(later['recentTasks'], [])
            self.assertEqual(later['taskRevision'], data['taskRevision'])

    def test_latest_execution_stops_clock_keeps_captain_across_restart(self):
        self.grant(True)
        path = self.event(1,'task_started')
        live, = self.inbox()['tasks']
        with path.open('ab') as f:
            f.write(b'{"type":"response_item","payload":"' + b'a'*1100000 + b'"}\n')
        self.start += 5000
        self.event(1, 'task_complete',end=False)
        with path.open('ab') as f:
            f.write(b' '*2048)
        self.assertEqual(self.inbox(history='initial')['recentTasks'], [])
        with path.open('ab') as f:
            f.write(b'\n')
        completed, = self.inbox(history='initial')['recentTasks']
        self.assertEqual(completed['endedAt']-completed['startedAt'], 5000)
        self.assertEqual(completed['captainId'],live['captainId'])
        self.server.codex_tasks = CodexTasks(self.cfg, captain_ids)
        self.assertEqual(self.inbox(history='initial')['recentTasks'], [completed])
        self.start += 500
        self.event(1,'task_started')
        self.start += 2000
        self.event(1,'turn_failed')
        failed, = self.inbox(history='initial')['recentTasks']
        self.assertEqual(failed['status'], 'Failure')
        self.assertEqual(failed['endedAt']-failed['startedAt'], 2000)
        self.start += 1000
        self.event(1,'task_started')
        resumed = self.inbox(history='initial')
        self.assertEqual(resumed['recentTasks'], [])
        self.assertEqual(resumed['tasks'][0]['captainId'], live['captainId'])

    def test_stale_is_not_completed_and_recovers(self):
        self.grant(True)
        self.start -= 3600000
        path = self.event(1,'task_started')
        last = int(time.time())-2000
        os.utime(path,(last,last))
        data = self.inbox(history='initial')
        self.assertFalse(data['tasks'])
        old, = data['recentTasks']
        self.assertEqual((old['status'], old['endedAt']), ('Inactive', last*1000))
        os.utime(path,None)
        data = self.inbox(history='initial')
        self.assertEqual(len(data['tasks']), 1)
        self.assertFalse(data['recentTasks'])

    def test_manual_completion_between_polls_keeps_display_fields_only(self):
        task = dict(id="x", agentId="cli", captainId=sorted(captain_ids)[1], title="Example",
                    model="demo", sessionId="private-session", startedAt=self.start, status="Running",
                    description="private-description", confirmationText="private-prompt")
        self.inbox(tasks=[task])
        self.inbox(tasks=[])
        data = self.inbox(history='initial')
        self.assertFalse(data['tasks'])
        row, = data['recentTasks']
        self.assertEqual(row['status'], 'Ended')
        self.assertNotIn('private',json.dumps(row))
        self.inbox(tasks=[task])
        self.assertFalse(self.inbox(history='initial')['recentTasks'])
        self.inbox(tasks=[dict(task,status='Completed',endedAt=self.start+3000)])
        row, = self.inbox(history='initial')['recentTasks']
        self.assertEqual((row['status'],row['endedAt']),('Completed',self.start+3000))

    def test_parallel_stable_captains_and_new_turn(self):
        self.grant(True)
        for n in range(7):
            self.event(n,'task_started')
        data=self.inbox()['tasks']
        self.assertEqual(len({t['captainId'] for t in data}),7)
        self.event(0,'task_complete')
        self.event(2,'turn_aborted')
        self.assertEqual(self.inbox()['tasks'],[data[1],*data[3:]])
        self.event(1,'task_complete')
        self.start+=500
        self.event(1,'task_started')
        self.assertNotIn(data[1]['id'],{t['id'] for t in self.inbox()['tasks']})

    def test_new_turn_same_session_keeps_owner_and_current_turn_survives_restart(self):
        self.grant(True)
        self.event(1, "task_started")
        first, = self.inbox()["tasks"]
        self.event(1, "task_complete")
        self.assertEqual(self.inbox()["tasks"], [])
        self.start += 500
        self.event(1, "task_started")
        second, = self.inbox()["tasks"]
        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual(first["captainId"], second["captainId"])
        self.grant(False)
        self.assertEqual(self.inbox()["tasks"], [])
        self.grant(True)
        self.server.codex_tasks = CodexTasks(self.cfg, captain_ids)
        self.assertEqual(self.inbox()["tasks"], [second])
        self.event(2, "task_started")
        self.assertEqual([t["captainId"] for t in self.inbox()["tasks"]], sorted(captain_ids)[:2])

    def test_explicit_codex_session_owner_honored_on_auto_discovery(self):
        self.grant(True)
        assigned = sorted(captain_ids)[4]
        task = dict(id="external-id", agentId="codex", captainId=assigned, title="private-title",
                    model="private-model", sessionId="rollout-1", startedAt=self.start, status="Running")
        self.inbox(tasks=[task])
        self.inbox(tasks=[])
        self.server.codex_tasks = CodexTasks(self.cfg, captain_ids)
        self.event(1, "task_started")
        self.assertEqual(self.inbox()["tasks"][0]["captainId"], assigned)
        for private in ("external-id", "private-title", "private-model", "rollout-1"):
            self.assertNotIn(private, self.server.codex_tasks.rotation.owners_path.read_text())

    def test_pinned_task_between_polls_counts_once_without_saving_its_content(self):
        self.grant(True)
        a, b = sorted(captain_ids)[:2]
        task = dict(id="private-id", agentId="cli", captainId=a, title="private-title",
                    model="private-model", sessionId="private-session", startedAt=self.start, status="Running")
        self.inbox(tasks=[task])
        path = self.server.codex_tasks.rotation.path
        saved = path.read_bytes()
        self.assertNotIn(b"private", saved)
        self.inbox(tasks=[dict(task, status="Waiting")])
        self.assertEqual(path.read_bytes(), saved)
        self.inbox(tasks=[])
        self.event(1, "task_started")
        self.assertEqual(self.inbox()["tasks"][0]["captainId"], b)

    def test_stop_after_partial_event_and_ignore_stale_archives(self):
        self.grant(True)
        old=self.event(1,'task_started')
        os.utime(old,(1,1))
        self.event(2,'task_started',folder=self.root)
        self.event(3,'task_started')
        self.assertEqual(len(self.inbox()['tasks']),1)
        partial=self.event(3,'task_complete',end=False)
        self.assertEqual(len(self.inbox()['tasks']),1)
        with partial.open('ab') as f:
            f.write(b'\n')
        self.assertEqual(self.inbox()['tasks'],[])

    def test_manual_snapshot_priorities_and_no_duplicate_captains(self):
        self.grant(True)
        self.event(1,'task_started')
        automatic,=self.inbox()['tasks']
        other=dict(automatic,id="manual",agentId="claude")
        self.inbox(tasks=[other])
        joined=self.inbox()['tasks']
        self.assertEqual(len(joined),2)
        self.assertNotEqual(joined[0]['captainId'],joined[1]['captainId'])
        self.inbox(tasks=[dict(other,agentId="codex")])
        self.assertEqual(len(self.inbox()['tasks']),1)
        self.inbox(tasks=[])
        self.assertEqual([t['id'] for t in self.inbox()['tasks']],[automatic['id']])
