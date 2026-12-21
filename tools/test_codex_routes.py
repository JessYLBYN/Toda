"""Isolated Codex route tests. No log, account, CLI or server from the user's profile."""
from pathlib import Path
from queue import Queue
from tempfile import TemporaryDirectory
import json
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from notch_chat_store import ChatError, ChatStore
from notch_codex_routes import CodexRoutes
from notch_connections import Connections


class Server:
    def __init__(self, session, loaded=True):
        self.session = session
        self.loaded = loaded
        self.writes = []
        self.incoming = Queue()

    def __iter__(self):
        return iter(self.incoming.get, None)

    def close(self):
        self.incoming.put(None)

    def send(self, msg):
        self.writes.append(msg)
        if 'method' not in msg or 'id' not in msg:
            return
        method = msg['method']
        params = msg['params']
        result = {}
        if method == 'thread/loaded/list':
            result = dict(data=[self.session] if self.loaded else [])
        if method == 'thread/resume':
            result = dict(thread=dict(id=self.session, status=dict(type='active')))
        if method == 'thread/turns/list':
            result = dict(data=[dict(id='turn',status='inProgress')])
        if method == 'thread/queue/add':
            result = dict(queuedSubmission=dict(id='receipt',clientUserMessageId=params['clientUserMessageId']))
        self.incoming.put(dict(id=msg['id'], result=result))

    def event(self, method, **fields):
        self.incoming.put(dict(method=method, id=7, params=dict(threadId=self.session, **fields)))


class RouteTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cfg = Connections(self.root, {}, 'linux', 'test')
        self.grant(True)
        self.store = ChatStore(self.root/'inbox.db')
        self.routes = CodexRoutes(self.cfg)
        self.addCleanup(self.routes.close)
        self.session = str(uuid4())
        self.log = self.root/'rollout.jsonl'
        self.log.write_text(self.line('old reply'))
        self.tasks = [dict(agentId='codex', captainId='01-curious', sessionId=self.session)]
        self.server = Server(self.session)
        self.tag = 'Captain-1'
        self.client = dict(threadId=self.tag, clientId='draft', author='You', text='hello')
        self.mock('notch_codex_routes.cli', self.root/'cli')
        self.socket = self.mock('notch_codex_routes.control_socket', None)
        self.mock('notch_codex.LocalSocket', self.server)
        self.mock('notch_codex_routes.Stdio', self.server)

    def mock(self, name, value):
        hook = patch(name, return_value=value)
        self.addCleanup(hook.stop)
        return hook.start()

    def grant(self, enabled):
        self.cfg.save(dict(revision=self.cfg.read()['revision'],version='test',language='zh',
                           usage=[],progress=[],codexTasks=True,codexChat=enabled))

    def sync(self, recent=None):
        return self.routes.sync(self.store, self.tasks, recent or [],
                                {self.session:self.log}, self.cfg.allowed())

    def line(self, text, role='assistant'):
        return json.dumps(dict(type='response_item',payload=dict(type='message',role=role,
             content=[dict(type='output_text',text=text)])))+'\n'

    def wait(self, check):
        for _ in range(200):
            if check():
                return
            time.sleep(.005)
        self.fail('route timeout')

    def test_grant_and_revoke(self):
        self.grant(False)
        self.assertEqual(self.sync(), ({}, {}))
        self.grant(True)
        binding = self.sync()[0][self.tag]['binding']
        self.grant(False)
        with self.assertRaises(ChatError):
            self.routes.send(dict(self.client, binding=binding, route='queue'))
        self.assertFalse(self.server.writes)
        self.assertFalse(self.sync()[0])
        self.grant(True)
        self.assertNotEqual(self.sync()[0][self.tag]['binding'], binding)

    def test_ambiguous_or_reassigned(self):
        binding = self.sync()[0][self.tag]['binding']
        self.tasks.append(dict(self.tasks[0],sessionId=str(uuid4())))
        self.assertFalse(self.sync()[0])
        self.tasks.pop()
        self.sync()
        with self.assertRaises(ChatError):
            self.routes.send(dict(self.client, binding=binding, route='queue'))
        self.assertFalse(self.server.writes)

    def test_queue_target_dedup_and_new_replies(self):
        route = self.sync()[0][self.tag]
        msg = dict(self.client, binding=route['binding'], route='queue')
        first = self.routes.send(msg)
        self.assertEqual(first[1], 'queued')
        self.assertEqual(first, self.routes.send(msg))
        calls = [m for m in self.server.writes if m.get('method') == 'thread/queue/add']
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]['params']['threadId'], self.session)
        with self.log.open('a') as stream:
            stream.write(self.line('private','user') + self.line('answer').rstrip())
        self.sync()
        self.assertEqual(len(self.store.read(0)['messages']),1)
        with self.log.open('a') as stream:
            stream.write('\n')
        completed, self.tasks = self.tasks, []
        self.sync(completed)
        self.sync(completed)
        self.assertEqual([m['text'] for m in self.store.read(0)['messages']], ['hello','answer'])

    def test_original_queue_text_question_and_multiselect(self):
        self.sync()
        with self.log.open("a") as stream:
            stream.write(self.line("请选择（可多选）：\n1. 任务\n2. 用量"))
        key = next(iter(self.sync()[1]))
        data = dict(key=key, threadId=self.tag, selected=[[0, 1]])
        for invalid in (dict(data,threadId="Captain-2"), dict(data, selected=[[1, 1]]),
                        dict(data, selected=[[True]]), dict(data, selected=[[3]])):
            with self.assertRaises(ChatError):
                self.routes.answer(invalid)
        self.assertEqual(self.routes.answer(data), "queued")
        with self.assertRaises(ChatError):
            self.routes.answer(data)
        calls = [m["params"] for m in self.server.writes if m.get("method") == "thread/queue/add"]
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["threadId"], self.session)
        self.assertEqual(calls[0]["input"][0]["text"], "任务\n用量")
        self.assertFalse(self.sync()[1])

    def test_queue_public_plan_and_new_turn(self):
        self.tasks[0]["id"] = "task-one"
        route = self.sync()[0][self.tag]
        args = dict(plan=[dict(step="next",status="pending"), dict(step="now",status="in_progress"),
                          dict(step="before",status="completed")], explanation="never forward")
        with self.log.open("a") as stream:
            stream.write(json.dumps(dict(type="response_item", payload=dict(type="function_call",
                name="update_plan", arguments=json.dumps(args))))+"\n")
        self.sync()
        self.assertEqual(self.tasks[0]["progress"], dict(step=2, steps=["before","now","next"]))
        self.assertNotIn("never forward", str(self.store.read(0)))
        self.tasks = [dict(agentId="codex", id="task-two", captainId="01-curious", sessionId=self.session)]
        new = self.sync()[0][self.tag]
        self.assertEqual(new["binding"], route["binding"])
        self.assertNotEqual(new["scope"], route["scope"])
        self.assertNotIn("progress", self.tasks[0])

    def test_private_question_cannot_be_answered_with_ordinary_text_rpc(self):
        self.sync()
        args = dict(questions=[dict(id="color",question="Color?",options=[dict(label="Pink")])])
        with self.log.open("a") as stream:
            stream.write(json.dumps(dict(type="response_item", payload=dict(type="function_call",
                name="request_user_input", arguments=json.dumps(args))))+"\n")
        self.assertFalse(self.sync()[1])
        choice = self.store.read(0)["messages"][0]["choice"]
        self.assertTrue(choice["external"])
        with self.assertRaises(ChatError):
            self.routes.answer(dict(key=choice["key"], threadId=self.tag, selected=[0]))
        self.assertFalse(self.server.writes)

    def test_live_steer_choice_and_revoke(self):
        self.socket.return_value = self.root/'socket'
        self.wait(lambda: self.sync()[0][self.tag]['mode']=='live')
        route = self.sync()[0][self.tag]
        msg = dict(self.client,binding=route['binding'],route='live')
        self.assertEqual(self.routes.send(msg)[1], 'live')
        sent = self.server.writes[-1]
        self.assertEqual(sent['method'], 'turn/steer')
        self.assertEqual(sent['params']['expectedTurnId'], 'turn')
        self.assertEqual(sent['params']['threadId'],self.session)
        self.server.event('item/tool/requestUserInput', turnId='turn',
            questions=[dict(id='color', question='Color?', options=[dict(label='Blue')])])
        self.wait(lambda: self.sync()[1])
        key = next(iter(self.sync()[1]))
        self.routes.answer(dict(key=key,threadId=self.tag,selected=[0]))
        self.assertEqual(self.server.writes[-1]['result']['answers']['color']['answers'], ['Blue'])
        self.grant(False)
        self.assertEqual(self.sync(), ({}, {}))
        with self.assertRaises(ChatError):
            self.routes.answer(dict(key=key,threadId=self.tag,selected=[0]))

    def test_no_resume_in_other_server(self):
        self.server.loaded = False
        self.socket.return_value = self.root/'socket'
        self.sync()
        self.wait(lambda: not self.routes.links[self.tag].checking)
        self.assertEqual(self.sync()[0][self.tag]['mode'],'queue')
        self.assertNotIn('thread/resume', [w.get('method') for w in self.server.writes])
