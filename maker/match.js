// Finds a song by title, artist and length, for songs that come without a Spotify id (Apple Music) or that
// ReccoBeats doesn't know by theirs. Deezer's public search needs no key and gives each recording's ISRC, which
// ReccoBeats understands. Deezer only answers web pages through a script tag (JSONP).
const Match = (() => {
  const VERSION = /\b(remaster(ed)?|remix(ed)?|mix|version|edit|live|mono|stereo|demo|session|recording|soundtrack|series|master)\b/i;
  const TAKE = /\b(live|remix|demo|acoustic|instrumental|karaoke|cover|tribute|session)\b/gi;
  // "Song (feat. X) - Remastered 2010" -> "Song", as in the diary's lyrics lookup
  function plain(title) {
    const short = title
      .replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inside) => /^(feat|ft|featuring|with|from)\b/i.test(inside) || VERSION.test(inside) ? "" : all)
      .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, "").replace(/\s+-\s.*$/, "").trim();
    return short || title;
  }
  const same = s => { const t = String(s || "").normalize("NFKD").toLowerCase().replace(/&/g, "and").replace(/\p{M}/gu, ""); return t.replace(/[^\p{L}\p{N}]/gu, "") || t.trim(); };
  const name = s => same(String(s || "").replace(/^the\s+/i, ""));
  const takes = s => [...new Set(s.toLowerCase().match(TAKE) || [])].sort().join();
  const wait = ms => new Promise(r => setTimeout(r, ms));

  let count = 0;
  function jsonp(q) {
    return new Promise((done, fail) => {
      const fn = "deezerAnswer" + count++, el = document.createElement("script");
      const end = (f, v) => { clearTimeout(timer); el.remove(); window[fn] = () => {}; f(v); };
      const timer = setTimeout(() => end(fail, new Error("Deezer didn't answer")), 10000);
      window[fn] = v => end(done, v);
      el.onerror = () => end(fail, new Error("Deezer didn't answer"));
      el.src = "https://api.deezer.com/search?" + new URLSearchParams({ q, limit: 25, output: "jsonp", callback: fn });
      document.head.append(el);
    });
  }
  let next = 0; // Deezer allows 50 questions in 5 seconds
  async function search(q) {
    for (let tries = 0; ; tries++) {
      const at = Math.max(Date.now(), next); next = at + 110;
      await wait(at - Date.now());
      try { const r = await jsonp(q); if (r.data) return r.data; } catch (e) { if (tries === 3) throw e; }
      if (tries === 3) throw new Error("Deezer is busy");
      await wait(2000);
    }
  }

  // The same recording, closest in length first: { codes, cover, album }, or null.
  async function find(s) {
    const title = plain(s.track), want = same(title), who = name(s.lead), seconds = s.ms / 1000, off = d => Math.abs(d.duration - seconds);
    const lead = who && s.lead.replace(/"/g, "");
    if (!want || !who) return null;
    for (const q of [`artist:"${lead}" track:"${title.replace(/"/g, "")}"`, `${lead} ${title}`]) {
      const hits = (await search(q)).filter(d => {
        const theirs = name(d.artist.name);
        return d.isrc && same(plain(d.title)) === want && theirs && (theirs.includes(who) || who.includes(theirs)) && takes(d.title) === takes(s.track) && (!seconds || off(d) <= 4);
      }).sort((a, b) => off(a) - off(b));
      if (hits.length) return { codes: [...new Set(hits.map(d => d.isrc.toUpperCase()))].slice(0, 4), cover: hits[0].album.cover_big, album: hits[0].album.title };
    }
    return null;
  }
  return { find, same, plain };
})();
