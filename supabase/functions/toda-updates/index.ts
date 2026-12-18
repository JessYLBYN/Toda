import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "npm:jose@6.2.2";

const origin = "https://vkisnrblwxfbebnzqzwy.supabase.co";
const endpoint = origin + "/functions/v1/toda-updates";
const repo = "JessYLBYN/Toda";
const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const version = /^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/;
const hash = /^[a-f0-9]{64}$/;
const partSize = 5 * 1024 * 1024;
const bucket = "/storage/v1/object/toda-releases/";
const table = "/rest/v1/toda_releases";
const headers = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const error = (status: number) => json({ error: status }, status);
const filename = (v: string) => "Toda-v" + v + ".zip";
type Release = { version:string; notes:string; sha256:string; parts:string[]; bytes:number; download_url:string };

// The read-only Actions check can never publish. Release tokens are bound to one tag.
export function authorized(p: JWTPayload, v: string | null) {
  const ref = v === null ? "refs/heads/main" : "refs/tags/v" + v;
  return p.repository === repo && p.repository_owner_id === "157595064" &&
    p.event_name === (v === null ? "workflow_dispatch" : "release") &&
    p.ref === ref && p.workflow_ref === repo + "/.github/workflows/toda-release.yml@" + ref;
}

async function verify(req: Request, v: string | null) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ") || auth.length > 12000) return false;
  try {
    const { payload } = await jwtVerify(auth.slice(7), keys, {
      issuer, audience: endpoint, algorithms: ["RS256"], maxTokenAge: "6m", requiredClaims: ["exp", "iat"],
    });
    return authorized(payload, v);
  } catch {
    return false;
  }
}

function api(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || Deno.env.get("SUPABASE_URL") !== origin) throw Error("Missing server configuration");
  const h = new Headers(init.headers);
  h.set("apikey", key);
  h.set("authorization", "Bearer " + key);
  return fetch(origin + path, { ...init, headers: h, redirect: "error" });
}

async function read(v?: string): Promise<Release | null> {
  const filter = v ? "version=eq." + v : "order=version_parts.desc";
  const res = await api(table + "?" + filter + "&limit=1&select=version,notes,sha256,bytes,parts,download_url");
  if (!res.ok) throw Error("Release read failed");
  const rows = await res.json();
  if (!Array.isArray(rows)) throw Error("Invalid result");
  return rows[0] ?? null;
}

async function digest(data: ArrayBuffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

// Immutable content addresses allow reusing identical parts after a failed upload.
async function stage(req: Request, id: string) {
  const size = Number(req.headers.get("content-length"));
  if (!hash.test(id) || !Number.isInteger(size) || size < 1 || size > partSize) return error(400);
  const data = await req.arrayBuffer();
  if (data.byteLength !== size || await digest(data) !== id) return error(400);
  const saved = await api(bucket + id, { method: "POST", body: data,
    headers: { "content-type": "application/octet-stream", "x-upsert": "false" } });
  await saved.body?.cancel();
  // Also verifies duplicates and retries. Never trust a failed upload on its own.
  const check = await api(bucket + id);
  if (!check.ok || await digest(await check.arrayBuffer()) !== id) return error(502);
  return json({ sha256: id });
}

async function publish(req: Request, v: string) {
  const size = Number(req.headers.get("content-length"));
  if (!(size > 0 && size <= 32768)) return error(400);
  const data = await req.json().catch(() => null);
  if (!data || typeof data.notes !== "string" || !data.notes.trim() || data.notes.length > 4000 ||
    typeof data.sha256 !== "string" || !hash.test(data.sha256) ||
    !Number.isSafeInteger(data.bytes) || data.bytes < 1 || data.bytes > 512 * 1024 * 1024 ||
    !Array.isArray(data.parts) || data.parts.length !== Math.ceil(data.bytes / partSize) ||
    !data.parts.every((id: unknown) => typeof id === "string" && hash.test(id))) return error(400);
  const row: Release = { version: v, notes: data.notes, sha256: data.sha256, bytes: data.bytes,
    parts: data.parts, download_url: endpoint + "/download/" + filename(v) };
  const existing = await read(v);
  if (existing) return existing.sha256 === row.sha256 && existing.notes === row.notes
    ? json({ version: v }) : error(409);
  // Only complete packages can become visible. No retries can overwrite an existing version.
  for (let i = 0; i < row.parts.length; i += 6) {
    const ok = await Promise.all(row.parts.slice(i, i + 6).map(async (id, j) => {
      const res = await api(bucket + id, { method: "HEAD" });
      return res.ok && Number(res.headers.get("content-length")) === Math.min(partSize, row.bytes - (i + j) * partSize);
    }));
    if (!ok.every(Boolean)) return error(422);
  }
  const res = await api(table, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(row) });
  await res.body?.cancel();
  return res.ok ? json({ version: v }, 201) : error(res.status === 409 ? 409 : 502);
}

async function download(v: string) {
  const row = await read(v);
  if (!row) return error(404);
  let next = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const id = row.parts[next++];
      if (!hash.test(id)) throw Error("Invalid asset");
      const part = await api(bucket + id);
      if (!part.ok) throw Error("Missing asset");
      const data = await part.arrayBuffer();
      if (await digest(data) !== id) throw Error("Invalid asset");
      controller.enqueue(new Uint8Array(data));
      if (next === row.parts.length) controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "application/zip", "content-length": String(row.bytes),
    "content-disposition": 'attachment; filename="' + filename(v) + '"', "x-content-type-options": "nosniff" } });
}

export async function handle(req: Request, authenticate = verify): Promise<Response> {
  try {
    const [, name, action, arg, part, extra] = new URL(req.url).pathname.split("/");
    if (name !== "toda-updates" || extra !== undefined) return error(404);
    if (req.method === "GET") {
      if (!action && !arg) {
        const r = await read();
        return json({ release: r && { version: r.version, notes: r.notes, sha256: r.sha256, download_url: r.download_url } });
      }
      const v = arg?.slice(6, -4);
      if (action === "download" && !part && v && version.test(v) && arg === filename(v)) return await download(v);
      return error(404);
    }
    if (req.method !== "POST") return error(405);
    if (action === "verify" && !arg) {
      if (!await authenticate(req, null)) return error(403);
      await read();
      return json({ verified: true });
    }
    if (!arg || !version.test(arg) || !await authenticate(req, arg)) return error(403);
    if (action === "stage" && part) return await stage(req, part);
    if (action === "publish" && !part) return await publish(req, arg);
    return error(404);
  } catch {
    return error(503);
  }
}

Deno.serve(req => handle(req));
