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

  // The same recording, closest in length first: { codes, clip, cover, album }, or null. The clip is Deezer's 30-second preview.
  // If Deezer doesn't have the recording, another version by the same artist will do, and says so: { other: its title }.
  async function find(s) {
    const title = plain(s.track), want = same(title), who = name(s.lead), seconds = s.ms / 1000, off = d => Math.abs(d.duration - seconds);
    const lead = who && s.lead.replace(/"/g, "");
    if (!want || !who) return null;
    const seen = new Map();
    const answer = (hits, other) => ({ codes: [...new Set(hits.map(d => d.isrc.toUpperCase()))].slice(0, 4), clip: (hits.find(d => d.preview) || {}).preview || "",
      cover: hits[0].album.cover_big, album: hits[0].album.title, ...(other ? { other: hits[0].title } : {}) });
    for (const q of [`artist:"${lead}" track:"${title.replace(/"/g, "")}"`, `${lead} ${title}`]) {
      const theirs = (await search(q)).filter(d => { const n = name(d.artist.name); return d.isrc && n && (n.includes(who) || who.includes(n)); });
      theirs.forEach(d => seen.set(d.id, d));
      const hits = theirs.filter(d => same(plain(d.title)) === want && takes(d.title) === takes(s.track) && (!seconds || off(d) <= 4)).sort((a, b) => off(a) - off(b));
      if (hits.length) return answer(hits);
    }
    // Titles that only partly agree, such as "Song / Other Song", must share a good part of their length.
    const like = d => { const t = same(plain(d.title)), [short, long] = t.length < want.length ? [t, want] : [want, t]; return t === want ? 2 : short.length >= 4 && long.includes(short) && short.length * 2 >= long.length ? 1 : 0; };
    const others = [...seen.values()].filter(like).sort((a, b) => like(b) - like(a) || (takes(b.title) === takes(s.track)) - (takes(a.title) === takes(s.track)) || off(a) - off(b));
    return others.length ? answer(others.slice(0, 4), true) : null;
  }
  // ReccoBeats sometimes has a recording under another number. Its list of the artist's songs shows it.
  // Gives a map: song -> ReccoBeats' ids for that recording.
  const CATALOG = "https://api.reccobeats.com/v1/artist/", PAGES = 6;
  async function catalog(songs, progress) {
    const found = new Map(), artists = new Map();
    songs.forEach(s => { const who = name(s.lead); if (who) artists.set(who, [...(artists.get(who) || []), s]); });
    const get = async url => {
      for (let tries = 0; tries < 4; tries++) {
        try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status !== 429) return null; await wait((Number(r.headers.get("Retry-After")) || 3) * 1000); } catch (e) { await wait(1000); }
      }
      return null;
    };
    const queue = [...artists.entries()];
    let done = 0;
    const worker = async () => {
      while (queue.length) {
        const [who, theirs] = queue.shift(), hits = await get(CATALOG + "search?" + new URLSearchParams({ size: 5, searchText: theirs[0].lead }));
        const artist = ((hits && hits.content) || []).find(a => name(a.name) === who);
        for (let page = 0, pages = artist ? 1 : 0; page < Math.min(pages, PAGES) && theirs.some(s => !found.has(s)); page++) {
          const list = await get(`${CATALOG}${artist.id}/track?size=50&page=${page}`);
          if (!list) break;
          pages = list.totalPages;
          theirs.forEach(s => list.content.forEach(d => {
            if (s.ms && Math.abs(d.durationMs - s.ms) <= 4000 && same(plain(d.trackTitle)) === same(plain(s.track)) && takes(d.trackTitle) === takes(s.track)) found.set(s, [...(found.get(s) || []), d.id]);
          }));
        }
        progress(++done / artists.size);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return found;
  }
  return { find, catalog, same, plain };
})();
