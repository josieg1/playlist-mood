// Keeps shared diaries, one row each. Anyone with a diary's id can read it. Only its editing key can change or delete it,
// and only a hash of that key is kept.
//   GET /<id>     the diary, gzipped, with its version in X-Version
//   PUT /<id>     saves it. Authorization: Bearer <key>, X-Version: the version it was changed from (0 for a new diary)
//   DELETE /<id>  removes it
const LARGEST = 1_500_000; // bytes; a gzipped diary of 1,800 songs is about a sixth of this
const HEADERS = {
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, DELETE", "Access-Control-Allow-Headers": "Authorization, X-Version",
  "Access-Control-Expose-Headers": "X-Version", "Access-Control-Max-Age": "86400", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
};
const reply = (status, body = null, more = {}) => new Response(body, { status, headers: { ...HEADERS, ...more } });
const hash = async text => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");

let ready = null; // the table is made on the first request, so setup needs no extra step
const table = db => ready ??= db.prepare("CREATE TABLE IF NOT EXISTS diaries (id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, version INTEGER NOT NULL, saved TEXT NOT NULL, diary BLOB NOT NULL)").run().catch(e => { ready = null; throw e; });

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return reply(204);
    const id = (/^\/([\w-]{16})$/.exec(new URL(request.url).pathname) || [])[1];
    if (!id) return reply(404);
    await table(env.DB);

    if (request.method === "GET") {
      const row = await env.DB.prepare("SELECT version, diary FROM diaries WHERE id = ?").bind(id).first();
      return row ? reply(200, new Uint8Array(row.diary), { "Content-Type": "application/octet-stream", "X-Version": String(row.version) }) : reply(404);
    }
    if (request.method !== "PUT" && request.method !== "DELETE") return reply(405);

    const { success } = await env.WRITES.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
    if (!success) return reply(429);
    const key = (/^Bearer ([\w-]{43})$/.exec(request.headers.get("Authorization") || "") || [])[1];
    if (!key) return reply(401);
    const mine = await hash(key);
    if (request.method === "DELETE") {
      const { meta } = await env.DB.prepare("DELETE FROM diaries WHERE id = ? AND key_hash = ?").bind(id, mine).run();
      return reply(meta.changes ? 204 : 404);
    }

    if (Number(request.headers.get("Content-Length")) > LARGEST) return reply(413);
    const diary = new Uint8Array(await request.arrayBuffer());
    if (diary.length > LARGEST) return reply(413);
    if (diary[0] !== 0x1f || diary[1] !== 0x8b) return reply(400);
    const from = Number(request.headers.get("X-Version")) || 0, now = new Date().toISOString();
    const { meta } = from
      ? await env.DB.prepare("UPDATE diaries SET diary = ?, version = version + 1, saved = ? WHERE id = ? AND key_hash = ? AND version = ?").bind(diary, now, id, mine, from).run()
      : await env.DB.prepare("INSERT OR IGNORE INTO diaries (id, key_hash, version, saved, diary) VALUES (?, ?, 1, ?, ?)").bind(id, mine, now, diary).run();
    if (meta.changes) return reply(204, null, { "X-Version": String(from + 1) });
    const row = await env.DB.prepare("SELECT key_hash FROM diaries WHERE id = ?").bind(id).first();
    return reply(!row ? 404 : row.key_hash === mine ? 409 : 403); // 409: it was changed somewhere else in the meantime
  },
};
