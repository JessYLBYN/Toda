// Exercise the production handler against an isolated, in-memory Storage and REST API.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
const originalServe = Deno.serve;
Deno.serve = (() => {}) as unknown as typeof Deno.serve;
const { handle, authorized } = await import("../supabase/functions/toda-updates/index.ts");
Deno.serve = originalServe;
const origin = "https://vkisnrblwxfbebnzqzwy.supabase.co";
const claims = {
  repository: "JessYLBYN/Toda", repository_owner_id: "157595064",
  event_name: "release", ref: "refs/tags/v1.0.2",
  workflow_ref: "JessYLBYN/Toda/.github/workflows/toda-release.yml@refs/tags/v1.0.2",
};
Deno.test("only the expected workflow and stable tag may write", () => {
  assert(authorized(claims, "1.0.2"));
  for (const field of Object.keys(claims)) assert(!authorized({ ...claims, [field]: "other" }, "1.0.2"));
  assert(!authorized(claims, "1.0.3"));
  const probe = { ...claims, event_name:"workflow_dispatch", ref:"refs/heads/main",
    workflow_ref:"JessYLBYN/Toda/.github/workflows/toda-release.yml@refs/heads/main" };
  assert(authorized(probe, null));
  assert(!authorized(probe, "1.0.2"));
});
Deno.test("stage, verify, publish and download a two-part archive without a live project", async () => {
  const originalFetch = globalThis.fetch, env = Deno.env.get;
  const parts = new Map<string,ArrayBuffer>();
  const rows: Record<string,string>[] = [];
  Deno.env.get = key => key === "SUPABASE_URL" ? origin : "test-only";
  globalThis.fetch = async (path, init) => {
    const url = new URL(String(path));
    assert.equal(url.origin, origin);
    if (url.pathname === "/rest/v1/toda_releases") {
      if (init?.method === "POST") rows.push(JSON.parse(String(init.body)));
      return Response.json(rows);
    }
    assert(url.pathname.startsWith("/storage/v1/object/toda-releases/"));
    const key = url.pathname.split("/").pop()!;
    if (init?.method === "POST" && !parts.has(key)) parts.set(key,init.body as ArrayBuffer);
    const part = parts.get(key);
    if (!part) return new Response(null,{status:404});
    return new Response(init?.method === "HEAD" ? null : part,{headers:{"content-length":String(part.byteLength)}});
  };
  try {
    const ask = (path="", body?:Uint8Array<ArrayBuffer>|string, auth=true) =>
      handle(new Request(origin + "/toda-updates" + path, body ? { method:"POST",body,
        headers:{ "content-length":String(typeof body === "string"?new TextEncoder().encode(body).length:body.length) } } : {}),
        auth ? async () => true : undefined);
    const version="1.0.2", publish="/publish/"+version, get="/download/Toda-v1.0.2.zip";
    assert.equal((await ask(publish,"{}",false)).status,403);
    assert.equal((await ask("/publish/1.0.2-beta","{}")).status,403);
    assert.equal((await ask(get)).status,404);
    const hash=(part:Uint8Array)=>createHash("sha256").update(part).digest("hex");
    const a=new Uint8Array(5242880).fill(8), b=new Uint8Array([2,3,4]);
    const pkg=new Uint8Array(a.length+b.length);pkg.set(a);pkg.set(b,a.length);
    const data={notes:"测试",bytes:pkg.length,parts:[hash(a),hash(b)],sha256:hash(pkg)};
    const stage="/stage/"+version+"/";
    assert.equal((await ask(stage+hash(a),b)).status,400);
    assert.equal((await ask(stage+hash(a),a)).status,200);
    assert.equal((await ask(publish,JSON.stringify(data))).status,422);
    assert.deepEqual(await (await ask()).json(),{release:null});
    assert.equal((await ask(stage+hash(b),b)).status,200);
    assert.equal((await ask(publish,JSON.stringify(data))).status,201);
    assert.equal((await ask(publish,JSON.stringify(data))).status,200);
    assert.equal((await ask(publish,JSON.stringify({...data,notes:"changed"}))).status,409);
    const latest=await (await ask()).json();
    assert.equal(latest.release.version,version);
    assert.equal(latest.release.parts,undefined);
    assert.equal(latest.release.download_url,origin+"/functions/v1/toda-updates"+get);
    const bytes=await (await ask(get)).arrayBuffer();
    assert.equal(hash(new Uint8Array(bytes)),data.sha256);
    assert.equal(rows.length,1);
  } finally {
    globalThis.fetch=originalFetch;
    Deno.env.get=env;
  }
});
