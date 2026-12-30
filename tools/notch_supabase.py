"""Authenticated Supabase RPC transport for user-approved progress memory only."""
import http.client
import json
import os
import re
import tempfile
import threading
import time
from uuid import UUID

from notch_workflow import digest

MAX_RESULT = 2 * 1024 * 1024


class Unavailable(OSError):
    """Never include the upstream response, a request, credentials or task data in errors."""


def settings(folder, env):
    url = env.get("TODA_SUPABASE_URL")
    key = env.get("TODA_SUPABASE_PUBLISHABLE_KEY")
    if url is None and key is None:
        try:
            data = json.loads((folder/"supabase.json").read_text(encoding="utf-8"))
            url, key = data["url"], data["publishable_key"]
        except (OSError, ValueError, TypeError, KeyError, RecursionError):
            return None
    if (isinstance(url,str) and re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co/?",url)
            and isinstance(key,str) and re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{12,160}",key)):
        return url.rstrip("/").split("//")[1], key
    return None


def save_private(path, data):
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd,temp = tempfile.mkstemp(dir=path.parent,prefix=".toda-cloud-")
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as stream:
            json.dump(data,stream)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp,path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def post(host,path,headers,body):
    conn = http.client.HTTPSConnection(host,timeout=6)
    try:
        conn.request("POST",path,body=json.dumps(body,ensure_ascii=False).encode("utf-8"),
                     headers={**headers,"Content-Type":"application/json"})
        res = conn.getresponse()
        if res.status!=200:
            return res.status,None
        data = res.read(MAX_RESULT+1)
        if len(data)>MAX_RESULT:
            raise Unavailable()
        return res.status,json.loads(data)
    except (OSError,ValueError,http.client.HTTPException,RecursionError):
        raise Unavailable() from None
    finally:
        conn.close()


class Supabase:
    """Each local profile gets a project-specific Auth identity after consent."""
    def __init__(self,folder,config):
        self.host,self.public = config
        self.project = digest(self.host)
        self.folder = folder/"memory-auth"/self.project
        self.session = self.folder/"session.json"
        self.guard = threading.Lock()
        self.delete_lock = threading.Lock()
        self.next_retry = 0
        self.access = None
        self.expiry = 0

    def authenticate(self,force=False):
        if not force and self.access and time.monotonic()<self.expiry:
            return
        try:
            previous = None
            if self.session.exists():
                old = json.loads(self.session.read_text(encoding="utf-8"))
                previous = old["user"]
                path = "/auth/v1/token?grant_type=refresh_token"
                body = {"refresh_token":old["refresh"]}
            else:
                path = "/auth/v1/signup"
                body = {"data":{}}
            status,result = post(self.host,path,{"apikey":self.public},body)
            if status!=200:
                raise Unavailable()
            user = str(UUID(result["user"]["id"]))
            if previous and previous!=user:
                raise Unavailable()
            access,refresh = result["access_token"],result["refresh_token"]
            if not all(isinstance(x,str) and x and not any(c.isspace() for c in x) for x in (access,refresh)):
                raise Unavailable()
            expires = max(1,int(result["expires_in"])-60)
            save_private(self.session,dict(refresh=refresh,user=user))
            self.access,self.expiry = access,time.monotonic()+expires
        except (AttributeError,ValueError,TypeError,KeyError,RecursionError,OverflowError):
            raise Unavailable() from None

    def rpc(self,op,**payload):
        with self.guard:
            for retry in (False,True):
                self.authenticate(force=retry)
                headers = {"apikey":self.public,"Authorization":"Bearer "+self.access}
                status,data = post(self.host,"/rest/v1/rpc/toda_progress_memory",headers,
                                   dict(op=op,payload=payload))
                if status==200:
                    return data
                if status!=401:
                    break
            raise Unavailable()

    def schedule_delete(self,grants):
        for grant in grants:
            save_private(self.folder/("delete-"+digest(grant)),{})
        self.next_retry = 0
        self.retry_deletes()

    def retry_deletes(self):
        # Only a grant digest is queued. No message, state or query is written locally.
        if (not self.folder.is_dir() or time.monotonic()<self.next_retry
                or not any(self.folder.glob("delete-*"))):
            return
        if not self.delete_lock.acquire(False):
            return
        def drain():
            try:
                for path in self.folder.glob("delete-*"):
                    # A grant revoked before first use has no remote rows.
                    with self.guard:
                        if not self.session.exists():
                            path.unlink(missing_ok=True)
                            continue
                    key = path.name[7:]
                    if re.fullmatch("[0-9a-f]{64}",key):
                        if self.rpc("forget",grant=key) is True:
                            path.unlink(missing_ok=True)
            except OSError:
                self.next_retry = time.monotonic()+30
            finally:
                self.delete_lock.release()
        threading.Thread(target=drain,daemon=True).start()
