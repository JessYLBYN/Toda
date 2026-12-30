"""Isolated Codex route tests. No log, account, CLI or server from the user's profile."""
from pathlib import Path
from queue import Queue
from tempfile import TemporaryDirectory
import json
import os
import socket
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from notch_chat_store import ChatError, ChatStore
from notch_codex_routes import CodexRoutes
from notch_codex_transport import control_socket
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

    @unittest.skipUnless(hasattr(os, "getuid") and hasattr(socket, "AF_UNIX"), "Unix socket")
    def test_private_control_socket_shortcut(self):
        folder = self.root/"app-server-control"
        folder.mkdir(mode=0o700)
        path = folder/"app-server-control.sock"
        with TemporaryDirectory(dir="/tmp") as tmp, socket.socket(socket.AF_UNIX) as server:
            target = Path(tmp)/"owner.sock"
            server.bind(str(target))
            target.chmod(0o600)
            path.symlink_to(target)
            env = {"CODEX_HOME":str(self.root)}
            self.assertEqual(control_socket(self.root,env),target.resolve())
            target.chmod(0o666)
            self.assertIsNone(control_socket(self.root,env))
            target.chmod(0o600)
            folder.chmod(0o755)
            self.assertIsNone(control_socket(self.root,env))

    def test_queue_uses_owner_before_probe_without_resuming(self):
        route = self.sync()[0][self.tag]
        self.socket.return_value = self.root/'socket'
        owner = Server(self.session)
        with patch("notch_codex_routes.LocalSocket",return_value=owner):
            msg = dict(self.client,binding=route["binding"],route="queue")
            self.assertEqual(self.routes.send(msg)[1],"queued")
        self.assertFalse(self.server.writes)
        methods = [m["method"] for m in owner.writes if m.get("method","").startswith("thread/")]
        self.assertEqual(methods, ["thread/loaded/list","thread/queue/add"])
        self.assertEqual(owner.writes[-1]["params"]["threadId"],self.session)

    def test_other_daemon_does_not_receive_the_prompt(self):
        route = self.sync()[0][self.tag]
        self.socket.return_value = self.root/'socket'
        other = Server(str(uuid4()))
        with patch("notch_codex_routes.LocalSocket",return_value=other):
            msg = dict(self.client,binding=route["binding"],route="queue")
            self.assertEqual(self.routes.send(msg)[1],"queued")
        self.assertFalse(any("input" in m.get("params",{}) for m in other.writes))
        self.assertEqual(self.server.writes[-1]["method"],"thread/queue/add")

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

    def test_idle_followup_rechecks_busy_status_on_the_original_server(self):
        active = self.sync()[0][self.tag]
        completed = dict(self.tasks[0],active=False,status="Completed",title="Project")
        self.tasks = []
        self.socket.return_value = self.root/"socket"
        route = self.sync([completed])[0][self.tag]
        self.assertEqual(route["binding"],active["binding"])
        self.assertEqual(route["mode"],"resume")
        self.assertFalse(self.server.writes)
        # The user started another turn in Codex just before Toda connected.
        with patch("notch_codex_routes.LocalSocket",return_value=self.server):
            receipt = self.routes.send(dict(self.client,binding=route["binding"],route="resume"))
        self.assertEqual(receipt[1],"queued")
        methods = [m.get("method") for m in self.server.writes]
        self.assertNotIn("turn/start",methods)
        self.assertEqual(methods.count("thread/queue/add"),1)
        self.assertEqual(self.server.writes[-1]["params"]["threadId"],self.session)

    def test_idle_resume_rejects_wrong_thread_without_sending_text(self):
        completed = dict(self.tasks[0],active=False,status="Completed",title="Project")
        self.tasks = []
        route = self.sync([completed])[0][self.tag]
        self.server.session = str(uuid4())
        with self.assertRaises(ChatError):
            self.routes.send(dict(self.client,binding=route["binding"],route="resume"))
        self.assertNotIn(self.client["text"],json.dumps(self.server.writes))
        self.assertFalse(self.store.read(0)["messages"])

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
        row = self.store.read(0)["messages"][0]
        self.assertTrue(row["requiresConfirmation"])
        choice = row["choice"]
        self.assertTrue(choice["external"])
        with self.assertRaises(ChatError):
            self.routes.answer(dict(key=choice["key"], threadId=self.tag, selected=[0]))
        self.assertFalse(self.server.writes)

    def desktop_call(self, name, call, questions):
        with self.log.open("a") as stream:
            stream.write(json.dumps(dict(type="response_item", payload=dict(type="function_call",
                name=name, call_id=call, arguments=json.dumps(dict(questions=questions)))))+"\n")

    def desktop_answer(self, call, index=0):
        key = json.dumps(["request_user_input_async", call, index])
        body = json.dumps([dict(questionItemId=key, answer="DO_NOT_MIRROR")])
        text = "<send_user_message_question_reply>\n"+body+"\n</send_user_message_question_reply>"
        with self.log.open("a") as stream:
            stream.write(json.dumps(dict(type="response_item", payload=dict(type="message",
                role="user",content=[dict(type="input_text", text=text)])))+"\n")

    def test_async_free_text_alert_and_external_answer(self):
        name = "request_user_input_async"
        self.desktop_call(name, "prior", [dict(title="Before takeover")])
        self.sync()
        self.desktop_call(name, "request-a", [dict(title="请补充测试范围")])
        with self.log.open("a") as stream:
            stream.write(json.dumps(dict(type="response_item",payload=dict(
                type="function_call_output",call_id="request-a",output="immediate receipt")))+"\n")
        self.assertFalse(self.sync()[1])
        self.sync()
        message, = self.store.read(0)["messages"]
        self.assertTrue(message["requiresConfirmation"])
        self.assertEqual(message["threadId"],self.tag)
        self.assertEqual(message["text"],"请补充测试范围")
        self.assertTrue(message["choice"]["external"])
        self.assertEqual(message["choice"]["questions"][0]["options"],[])
        self.assertEqual(self.store.claim_notification(message["id"]),message["text"])
        self.assertIsNone(self.store.claim_notification(message["id"]))
        self.desktop_answer("request-b")
        self.sync()
        self.assertTrue(self.store.read(0)["messages"][0]["requiresConfirmation"])
        self.desktop_answer("request-a")
        self.sync()
        self.assertFalse(self.store.read(0)["messages"][0]["requiresConfirmation"])
        answers = self.store.read(message["id"],include_choices=True)["choices"]
        self.assertEqual(answers[message["choice"]["key"]],[])
        self.assertNotIn("DO_NOT_MIRROR",json.dumps(self.store.read(0)))
        self.assertFalse(self.server.writes)

    def test_async_multi_question_is_one_alert_until_every_answer(self):
        name = "request_user_input_async"
        self.sync()
        self.desktop_call(name,"secret",[dict(title="Not for display",isSecret=True)])
        self.desktop_call(name,"invalid",[dict(title="Bad options",options="invalid")])
        self.desktop_call(name,"multi",[dict(title="Which platform?",options=["Mac","Windows"]),
                                       dict(title="Send to demo@example.org?")])
        self.desktop_answer("multi",1)
        self.sync()
        message, = self.store.read(0)["messages"]
        self.assertTrue(message["requiresConfirmation"])
        options = message["choice"]["questions"][0]["options"]
        self.assertEqual([o["label"] for o in options], ["Mac","Windows"])
        self.assertNotIn("demo@example.org",json.dumps(message))
        self.desktop_answer("multi",0)
        self.sync()
        self.assertFalse(self.store.read(0)["messages"][0]["requiresConfirmation"])
        self.assertIsNone(self.store.claim_notification(message["id"]))

    def test_live_queue_choice_and_revoke(self):
        self.socket.return_value = self.root/'socket'
        self.wait(lambda: self.sync()[0][self.tag]['mode']=='live')
        route = self.sync()[0][self.tag]
        msg = dict(self.client,binding=route['binding'],route='live')
        self.assertEqual(self.routes.send(msg)[1], 'queued')
        sent = self.server.writes[-1]
        self.assertEqual(sent['method'], 'thread/queue/add')
        self.assertEqual(sent['params']['clientUserMessageId'], 'draft')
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
