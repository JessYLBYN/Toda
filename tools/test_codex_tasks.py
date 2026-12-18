"""Codex status fixtures contain no user messages from a real installation."""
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
from notch_usage import Preview, PreviewServer


class Quiet(Preview):
    def log_message(self, *args):
        pass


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

    def inbox(self, *, tasks=None):
        self.server.codex_tasks.deadline = 0
        conn = HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        try:
            headers = {'X-Notch-Chat':'1','Content-Type':'application/json'}
            if tasks is not None:
                conn.request('POST','/tasks/active',json.dumps(dict(tasks=tasks)),headers)
            else:
                conn.request('GET','/chat/inbox?after=0',headers=headers)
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
        with sqlite3.connect(self.root/'state_5.sqlite') as db:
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
