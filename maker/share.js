// Talks to the service that keeps shared diaries (store/). A diary's link holds its id. Its editing key stays in the maker's browser.
const Shared = (() => {
  const STORE = "https://music-mood-diary.ccatalog.fun"; // the service in store/; without an address, sharing isn't offered
  const random = bytes => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const through = (body, stream) => new Response(new Blob([body]).stream().pipeThrough(stream));
  async function call(id, options, patience = 20000) {
    const answer = await fetch(`${STORE}/${id}`, { cache: "no-store", signal: AbortSignal.timeout(patience), ...options });
    if (!answer.ok) throw Object.assign(new Error(`the diary service answered ${answer.status}`), { status: answer.status });
    return answer;
  }
  const signed = (share, more) => ({ Authorization: `Bearer ${share.key}`, ...more });
  return {
    on: !!STORE,
    create: () => ({ id: random(12), key: random(32), version: 0 }), // 16 and 43 characters
    async pull(id, patience) { // { version, data }, or null if there's no such diary
      try {
        const answer = await call(id, {}, patience);
        return { version: Number(answer.headers.get("X-Version")), data: await through(await answer.blob(), new DecompressionStream("gzip")).json() };
      } catch (e) { if (e.status === 404) return null; throw e; }
    },
    async push(share, data) { // the new version
      const body = await through(JSON.stringify(data), new CompressionStream("gzip")).blob();
      const answer = await call(share.id, { method: "PUT", headers: signed(share, { "X-Version": String(share.version) }), body });
      return Number(answer.headers.get("X-Version"));
    },
    async remove(share) {
      try { await call(share.id, { method: "DELETE", headers: signed(share) }); } catch (e) { if (e.status !== 404) throw e; }
    },
  };
})();
