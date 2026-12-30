"""Codex's local JSON-RPC transports. No Node, user site packages or TCP listener."""
import base64
import hashlib
import json
import os
from pathlib import Path
import socket
import stat
import struct
import subprocess
import threading

from notch_connections import command_path
from notch_usage_paths import location

LIMIT = 16 * 1024 * 1024


def cli(home, env, platform):
    path = command_path("codex", home, env, platform)
    if path and (platform != "win32" or path.suffix.lower() == ".exe"):
        return path
    if platform == "darwin" and home == Path.home():
        for root in (home / "Applications", Path("/Applications")):
            for rel in ("ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
                        "Codex.app/Contents/Resources/codex"):
                candidate = root / rel
                if candidate.is_file() and os.access(candidate, os.X_OK):
                    return candidate
    return None


def control_socket(home, env):
    root = location(env, "CODEX_HOME", home / ".codex", home)
    path = root / "app-server-control" / "app-server-control.sock"
    try:
        if not hasattr(socket, "AF_UNIX") or not path.is_socket():
            return None
        if path.is_symlink():
            # Codex shortens long AF_UNIX paths via a private temporary directory.
            # Resolve the endpoint once. Never connect through a replaceable link.
            uid = os.getuid()
            if path.lstat().st_uid != uid or path.parent.is_symlink():
                return None
            target = path.resolve(strict=True)
            for folder in (path.parent, target.parent):
                info = folder.stat()
                if info.st_uid != uid or info.st_mode & 0o077:
                    return None
            info = target.stat()
            if stat.S_ISSOCK(info.st_mode) and info.st_uid == uid and not info.st_mode & 0o077:
                return target
        elif not hasattr(os, "getuid") or path.stat().st_uid == os.getuid():
            return path
    except (OSError, RuntimeError, AttributeError):
        pass
    return None


class LocalSocket:
    """One RFC 6455 connection to the local Codex Unix socket."""
    def __init__(self, path):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.lock = threading.Lock()
        self.stream = self.sock.makefile("rb")
        try:
            self.sock.settimeout(4)
            self.sock.connect(str(path))
            key = base64.b64encode(os.urandom(16))
            self.sock.sendall(b"GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\n"
                              b"Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\n"
                              b"Sec-WebSocket-Key: " + key + b"\r\n\r\n")
            if self.stream.readline(512).split()[1:2] != [b"101"]:
                raise OSError("Codex handshake failed")
            headers = {}
            for _ in range(64):
                line = self.stream.readline(4096)
                if line == b"\r\n":
                    break
                name, _, value = line.partition(b":")
                headers[name.lower()] = value.strip()
            else:
                raise OSError("Invalid response headers")
            accept = hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest()
            if (headers.get(b"sec-websocket-accept") != base64.b64encode(accept)
                    or headers.get(b"upgrade", b"").lower() != b"websocket"):
                raise OSError("Invalid upgrade")
            self.sock.settimeout(None)
        except BaseException:
            self.close()
            raise

    def frame(self, opcode, data):
        size = len(data)
        if size > LIMIT:
            raise OSError("Frame too large")
        length = bytes([size]) if size < 126 else (
            b"\x7e" + struct.pack(">H", size) if size < 65536 else b"\x7f" + struct.pack(">Q", size))
        mask = os.urandom(4)
        body = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        with self.lock:
            self.sock.sendall(bytes([128 | opcode, 128 | length[0]]) + length[1:] + mask + body)

    def send(self, data):
        self.frame(1, json.dumps(data, allow_nan=False).encode())

    def read(self, n):
        part = self.stream.read(n)
        if len(part) != n:
            raise OSError("Codex disconnected")
        return part

    def __iter__(self):
        parts = None
        while True:
            flags, size = self.read(2)
            opcode = flags & 15
            if flags & 112 or size & 128 or (opcode >= 8 and (size > 125 or not flags & 128)):
                raise OSError("Invalid frame")
            if size >= 126:
                size = int.from_bytes(self.read(2 if size == 126 else 8), "big")
            if size > LIMIT - len(parts or b""):
                raise OSError("Frame too large")
            data = self.read(size)
            if opcode == 8:
                return
            if opcode == 9:
                self.frame(10, data)
                continue
            if opcode == 10:
                continue
            if opcode == 1 and parts is None:
                parts = bytearray()
            elif opcode != 0 or parts is None:
                raise OSError("Invalid fragment")
            parts.extend(data)
            if flags & 128:
                yield json.loads(parts)
                parts = None

    def close(self):
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.sock.close()
        self.stream.close()


class Stdio:
    """Private CLI pipe for queue access or an explicit follow-up to a finished turn."""
    private_pipe = True

    def __init__(self, binary, home, env):
        child = {k:v for k,v in env.items() if not k.startswith(("TODA_", "PYTHON"))}
        child["PATH"] = str(binary.parent) + os.pathsep + child.get("PATH", os.defpath)
        self.proc = subprocess.Popen([str(binary), "app-server", "--listen", "stdio://"],
            cwd=home, env=child, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

    def send(self, data):
        self.proc.stdin.write(json.dumps(data, allow_nan=False).encode() + b"\n")
        self.proc.stdin.flush()

    def __iter__(self):
        while True:
            line = self.proc.stdout.readline(LIMIT + 1)
            if not line:
                return
            if len(line) > LIMIT:
                raise OSError("Message too large")
            yield json.loads(line)

    def close(self):
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
        self.proc.stdin.close()
        self.proc.stdout.close()
