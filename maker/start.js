const PAGE = "<!DOCTYPE html>\n" + document.documentElement.outerHTML; // this page before anything changes it, to save a diary with
// A diary saved as a file is this page with the diary's data in it, under its own names in the browser's storage.
const IN_FILE = JSON.parse(document.getElementById("savedDiary")?.textContent || "null");
let VIEWING = false; // looking at someone else's diary through its link
// Reads playlist files, gets each song's measurements, scores them, and opens the diary with the result.
(() => {
  const $ = id => document.getElementById(id);
  const API = "https://api.reccobeats.com/v1/audio-features?ids=";
  const MAKER = "https://josieg1.github.io/playlist-mood/make/";
  const BATCH = 40; // the most songs ReccoBeats takes at once
  // A shared diary's link: #d=<id>, and &key=<key> to edit it on another device.
  const LINK = Shared.on ? /^#d=([\w-]{16})(?:&key=([\w-]{43}))?$/.exec(location.hash) : null;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
  // Diaries from a file or a link are kept apart from the browser's own one.
  let OWN = IN_FILE ? "-" + IN_FILE.stamp : "";
  if (LINK && (read("music-mood-share-v1") || {}).id !== LINK[1]) {
    if (!LINK[2] || read("music-mood-diary-v1")) OWN = "-" + LINK[1];
    VIEWING = !LINK[2] && !read("music-mood-share-v1" + OWN);
  }
  const SAVED = "music-mood-diary-v1" + OWN, MEASURED = "music-mood-measured-v1" + OWN, CHANGED = "music-mood-changed-v1" + OWN, SHARE = "music-mood-share-v1" + OWN;
  const load = (key, or) => VIEWING ? or : read(key) || or;
  const save = (key, value) => { if (VIEWING) return true; try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } };
  const plural = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

  // playlists: [{ name, songs: [{ id, isrc, track, artist, lead, album, cover, added, ms, m }] }], m being measurements from the file
  // zone: the time zone of whoever made the diary, so a song stays on the day they added it wherever the diary is opened
  const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const goodZone = z => { try { return typeof z === "string" && !!z && !!new Intl.DateTimeFormat("en-US", { timeZone: z }); } catch (e) { return false; } };
  let { playlists, owner, unmade, zone } = load(SAVED, IN_FILE || { playlists: [], owner: "" });
  if (!goodZone(zone)) zone = HERE;
  let clock = null; // formats in that zone, kept because making one is slow
  function local(iso) { // "2026-12-30T01:04:34Z" -> { date: "2026-12-29", time: "7:04 PM" } in Chicago
    if (!clock || clock.zone !== zone) clock = { zone, all: new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit" }) };
    const p = Object.fromEntries(clock.all.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute} ${p.dayPeriod}` };
  }
  // Spotify id, or an Apple Music song's own id below -> ReccoBeats' measurements
  const measured = load(MEASURED, IN_FILE ? IN_FILE.measured : {});
  // The same ids -> what looking a song up by name gave: { id (Spotify's), cover, album }, or 0 if nothing did
  const NAMED = "music-mood-named-v1" + OWN, named = load(NAMED, IN_FILE ? IN_FILE.named : {});
  const changed = load(CHANGED, IN_FILE ? IN_FILE.changed : {}); // the moods someone changed: song id -> mood
  // { id, key, version, edits: moods changed since the last save there, whole: true if the playlists changed too }
  let share = load(SHARE, null);
  if (LINK && LINK[2] && !(share && share.id === LINK[1])) { share = { id: LINK[1], key: LINK[2], version: 0, edits: {} }; save(SHARE, share); }
  if (LINK && LINK[2]) history.replaceState(null, "", `${location.pathname}#d=${LINK[1]}`); // so the key isn't copied with the address

  // ---- reading files ----
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (c !== "\r") cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length > 1);
  }

  const FEATURES = ["Danceability", "Energy", "Key", "Loudness", "Mode", "Valence", "Tempo"];
  // Both Exportify sites are understood: exportify.app and exportify.net name some columns differently.
  function readPlaylist(name, text) {
    const [head = [], ...rows] = parseCsv(text), at = {};
    head.forEach((h, i) => { at[h.trim().toLowerCase()] = i; });
    const col = (...names) => names.map(n => at[n.toLowerCase()]).find(i => i !== undefined);
    const uri = col("Track URI", "Spotify URI"), added = col("Added At"), track = col("Track Name"), artist = col("Artist Name(s)"), artists = col("Artist URI(s)");
    if ([uri, added, track, artist].includes(undefined)) return null;
    const isrc = col("ISRC"), album = col("Album Name"), cover = col("Album Image URL"), ms = col("Track Duration (ms)", "Duration (ms)");
    const features = FEATURES.map(f => col(f)), hasFeatures = !features.includes(undefined);
    const songs = [];
    let skipped = 0;
    rows.forEach(r => {
      const id = (/^spotify:track:([A-Za-z0-9]{22})$/.exec(r[uri]) || [])[1], when = new Date(r[added]);
      // Files on your own computer, podcasts, and songs with no real date can't go in a diary. Very old playlists give 1970.
      if (!id || isNaN(when) || when.getUTCFullYear() < 2006) { skipped++; return; }
      const s = { id, track: r[track], artist: r[artist].split(/;\s*/).filter(Boolean).join(", "), added: when.toISOString(), ms: Number(r[ms]) || 0 };
      const one = artists !== undefined && !r[artists].includes(",");
      s.lead = one ? s.artist : r[artist].includes(";") ? r[artist].split(";")[0].trim() : artists !== undefined ? r[artist].split(",")[0].trim() : s.artist;
      if (r[isrc]) s.isrc = r[isrc].toUpperCase();
      if (r[album]) s.album = r[album];
      if (/^https:\/\/i\.scdn\.co\/image\/[a-z0-9]+$/i.test(r[cover] || "")) s.cover = r[cover];
      if (hasFeatures && features.every(i => r[i] !== "" && isFinite(r[i]))) s.m = features.map(i => Number(r[i]));
      songs.push(s);
    });
    return { name, songs, skipped };
  }

  // A playlist or a whole library exported as XML by the Music app on a Mac, or by iTunes.
  function readApple(name, text) {
    const doc = new DOMParser().parseFromString(text, "text/xml"), root = doc.querySelector("plist > dict");
    if (!root) return null;
    const pairs = dict => { const o = {}; [...dict.children].forEach(el => { if (el.tagName === "key") o[el.textContent] = el.nextElementSibling; }); return o; };
    const top = pairs(root), songs = [];
    if (!top.Tracks) return null;
    let skipped = 0;
    [...top.Tracks.children].filter(el => el.tagName === "dict").forEach(el => {
      const t = pairs(el), get = k => t[k] ? t[k].textContent : "", when = new Date(get("Date Added"));
      if (!get("Name") || !get("Artist") || isNaN(when) || t.Podcast || t["Has Video"] || t.Audiobooks) { skipped++; return; }
      songs.push(appleSong({ track: get("Name"), artist: get("Artist"), added: when.toISOString(), ms: Number(get("Total Time")) || 0, album: get("Album") }));
    });
    const lists = top.Playlists ? [...top.Playlists.children].filter(el => el.tagName === "dict").map(pairs) : [];
    return { name: lists.length === 1 && lists[0].Name ? lists[0].Name.textContent : name, songs, skipped, from: "Apple Music" };
  }

  // What the shortcut copies: a line for each song, with title, artist, album, length, genre and date added between tabs.
  function readCopied(text) {
    const songs = [];
    let skipped = 0;
    text.split(/\r?\n/).filter(l => l.trim()).forEach(l => {
      const [track, artist, album, length, , added] = l.split("\t").map(c => c.trim()), day = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/.exec(added || "");
      const when = new Date(day ? `${day[1]}T${day[2]}:00` : NaN); // the phone's own time
      if (!track || !artist || isNaN(when)) { skipped++; return; }
      const seconds = length.split(":").reduce((sum, n) => sum * 60 + Number(n), 0) || 0; // 3:45, or 225
      songs.push(appleSong({ track, artist, album, added: when.toISOString(), ms: Math.round(seconds * 1000) }));
    });
    return { name: songs.length ? `${songs[0].track}${songs.length > 1 ? " and more" : ""}` : "", songs, skipped, from: "Apple Music" };
  }
  function appleSong(s) {
    // "A & B" can be a band or two artists. The lookup accepts either, so the first name is enough only before "feat." or a comma.
    s.lead = s.artist.split(/\s+(?:feat\.?|ft\.?|featuring)\s/i)[0].split(/,\s/)[0];
    s.id = "apple:" + [s.lead, s.track, Math.round(s.ms / 1000)].map(Match.same).join(":");
    return s;
  }

  // The CSV files inside a ZIP, from its table of contents at the end.
  async function unzip(file) {
    const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer), out = [];
    let end = b.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error("not a ZIP");
    let p = v.getUint32(end + 16, true);
    for (let n = v.getUint16(end + 10, true); n > 0; n--) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), start = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.(csv|xml)$/i.test(name) || name.startsWith("__MACOSX")) continue;
      const from = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true), data = b.slice(from, from + size);
      const text = method === 0 ? new TextDecoder().decode(data)
        : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      out.push([name, text]);
    }
    return out;
  }

  // ---- a diary saved as a file ----
  const FILE_DATA = /<script type="application\/json" id="savedDiary">([\s\S]*?)<\/script>/;
  const picture = url => /^https:\/\/[a-z0-9.-]+\/[\w\/.-]+$/i.test(url || "") ? url : "";
  const HOW = ["clip", "other"]; // an eighth value, for songs measured from a clip or from another version
  const numbers = m => Array.isArray(m) && (m.length === 7 || (m.length === 8 && HOW.includes(m[7]))) && [0, 1, 3, 5, 6].every(i => Number.isFinite(m[i])) ? m.map((n, i) => i === 7 || Number.isFinite(n) ? n : null) : undefined;
  const goodId = id => typeof id === "string" && /^([A-Za-z0-9]{22}|apple:[^"'<>&\s]*)$/.test(id);

  function readSaved(text) {
    try { return addSaved(JSON.parse(FILE_DATA.exec(text)[1])); } catch (e) { return false; }
  }
  // Adds a saved or shared diary to what's here. It could come from anyone, so only what a diary needs is taken from it.
  function addSaved(data) {
    if (!data || !Array.isArray(data.playlists)) return false;
    const word = s => typeof s === "string" ? s : "", lists = data.playlists.map(p => ({
      name: word(p.name), skipped: Number(p.skipped) || 0, ...(p.from === "Apple Music" ? { from: p.from } : {}),
      songs: (p.songs || []).filter(s => goodId(s.id) && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s.added) && !isNaN(new Date(s.added))).map(s => {
        const m = numbers(s.m), cover = picture(s.cover);
        return { id: s.id, track: word(s.track), artist: word(s.artist), lead: word(s.lead) || word(s.artist), added: s.added, ms: Number(s.ms) || 0,
          ...(s.isrc ? { isrc: word(s.isrc) } : {}), ...(s.album ? { album: word(s.album) } : {}), ...(cover ? { cover } : {}), ...(m ? { m } : {}) };
      }),
    })).filter(p => p.songs.length);
    if (!lists.length) return false;
    const first = !playlists.length;
    lists.forEach(put);
    Object.entries(data.measured || {}).forEach(([id, m]) => { if (goodId(id) && numbers(m)) measured[id] = numbers(m); });
    Object.entries(data.named || {}).forEach(([id, n]) => {
      if (goodId(id) && (n === 0 || goodId(n.id))) named[id] = n && { id: n.id, cover: picture(n.cover), album: word(n.album) };
    });
    Object.entries(data.changed || {}).forEach(([id, mood]) => { if (goodId(id) && Score.MOODS.includes(mood)) changed[id] = mood; });
    save(MEASURED, measured); save(NAMED, named); save(CHANGED, changed);
    if (first) { if (goodZone(data.zone)) zone = data.zone; owner = word(data.owner).slice(0, 40); $("ownerName").value = owner; }
    return first ? "alone" : "added";
  }

  function diaryData() {
    const ids = new Set(playlists.flatMap(p => p.songs.map(s => s.id))), only = o => Object.fromEntries(Object.entries(o).filter(([id]) => ids.has(id)));
    const shown = new Set(merged().map(spotifyId));
    return { owner, zone, playlists, measured: only(measured), named: only(named), changed: Object.fromEntries(Object.entries(changed).filter(([id]) => shown.has(id))) };
  }

  // The whole diary as a page of its own. It opens by itself on a computer, or here with Choose my files.
  function diaryFile() {
    const data = JSON.stringify({ stamp: Date.now().toString(36), ...diaryData() }).replace(/</g, "\\u003c");
    const page = (IN_FILE ? PAGE.replace(FILE_DATA, "").replace(/<noscript>[\s\S]*?<\/noscript>/, "") : PAGE)
      .replace("<title>Make a Music Mood Diary</title>", "<title>Music Mood Diary</title>")
      // Phones preview the file without running it, so it says where to open it.
      .replace(/<body[^>]*>/, () => `<body><noscript><style>#start { display: none; }</style><p style="padding: 24px 20px; font-size: 18px">This is your saved Music Mood Diary. To open it, go to <a href="${MAKER}">${MAKER.replace("https://", "")}</a>, press Choose my files, and pick this file.</p></noscript><script type="application/json" id="savedDiary">${data}</` + "script>");
    const by = owner.replace(/[\\/:*?"<>|]/g, "").trim();
    return new File([page], `Music Mood Diary${by ? " - " + by : ""}.html`, { type: "text/html" });
  }

  async function saveDiary() {
    const file = diaryFile(), said = $("savedNote");
    let shared = false;
    if (device === "phone" && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === "AbortError") return; }
    }
    if (!shared) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    said.querySelector("p").textContent = device === "phone" ? "To open your diary from the file, come back to this page, press Choose my files, and pick it. After changing a mood, save it again."
      : "To open your diary later, open the file. You can also pick it with Choose my files on this page. After changing a mood, save it again.";
    said.hidden = false;
  }

  // ---- a diary shared by link ----
  const linkTo = s => `${/^https?:$/.test(location.protocol) ? location.origin + location.pathname : MAKER}#d=${s.id}`;
  let sending = false, again = false, timer = 0, tries = 0;
  const say = text => { if ($("shareState")) $("shareState").textContent = text; };
  const later = ms => { clearTimeout(timer); timer = setTimeout(send, ms); };

  // The moods someone changes are saved right away in the browser, and a moment later in the shared diary.
  window.keepMood = (id, mood, scored) => {
    if (mood === scored) delete changed[id]; else changed[id] = mood;
    save(CHANGED, changed);
    if (share) { share.edits[id] = mood === scored ? null : mood; save(SHARE, share); say("Saving your changes"); later(800); }
  };
  async function send() {
    if (!share) return;
    if (sending) { again = true; return; }
    sending = true;
    const now = share, edits = { ...now.edits }, whole = now.whole, data = diaryData();
    now.whole = false;
    try {
      now.version = await Shared.push(now, data);
      Object.keys(edits).forEach(id => { if (now.edits[id] === edits[id]) delete now.edits[id]; });
      tries = 0; say("All changes are saved.");
    } catch (e) {
      now.whole = whole || now.whole;
      if (share === now) save(SHARE, share);
      if (e.status === 409) { location.reload(); return; } // changed on another device: start from that version, with these edits
      if (e.status === 404 || e.status === 403) { share = null; save(SHARE, null); shareBox("This link was turned off on another device. Your diary is still in this browser."); }
      else { say(e.status === 413 ? "This diary is too big to share. Your changes are only in this browser." : "Couldn't save to the link. Trying again soon."); if (e.status !== 413) later(Math.min(60, 3 * 2 ** tries++) * 1000); }
      return;
    } finally { sending = false; }
    if (share === now) save(SHARE, share);
    if (again) { again = false; send(); }
  }

  // Brings in the shared version, then the edits that hadn't reached it. Says what to tell someone if it can't.
  async function receive() {
    let there;
    try { there = await Shared.pull(share ? share.id : LINK[1], share && playlists.length ? 6000 : 30000); }
    catch (e) { return playlists.length ? "" : "The diary didn't load. Check your connection, then reload the page."; }
    if (!there) {
      if (share && playlists.length) { share = null; save(SHARE, null); return ""; }
      return "This diary isn't shared anymore, or the link is incomplete.";
    }
    if (share) share.version = there.version;
    if (!share || !share.whole) {
      const old = { playlists, measured: { ...measured }, named: { ...named }, changed: { ...changed } };
      const clear = o => Object.keys(o).forEach(k => delete o[k]);
      playlists = []; [measured, named, changed].forEach(clear);
      if (!addSaved(there.data)) {
        playlists = old.playlists; Object.assign(measured, old.measured); Object.assign(named, old.named); Object.assign(changed, old.changed);
        return playlists.length ? "" : "This diary couldn't be read.";
      }
      if (share) {
        Object.entries(share.edits).forEach(([id, mood]) => { if (mood) changed[id] = mood; else delete changed[id]; });
        save(CHANGED, changed); save(SAVED, { playlists, owner, zone });
      }
    }
    if (share) { save(SHARE, share); if (share.whole || Object.keys(share.edits).length) later(0); }
    return "";
  }

  // The box under the top bar, for making the link and everything about it.
  function shareBox(note = "") {
    const box = $("shareBox"), button = (id, label, act, main) => {
      const b = document.createElement("button");
      b.id = id; b.className = "btn" + (main ? " primary" : ""); b.textContent = label; b.addEventListener("click", () => act(b));
      return b;
    }, p = (text, id) => { const el = document.createElement("p"); el.textContent = text; if (id) { el.id = id; el.setAttribute("role", "status"); } return el; };
    const row = (...items) => { const d = document.createElement("div"); d.className = "start-go"; d.append(...items); return d; };
    const give = async (url, b) => {
      if (device === "phone" && navigator.share) { try { await navigator.share({ url }); return; } catch (e) { if (e.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(url); say("Link copied."); } catch (e) { $("shareLink").value = url; $("shareLink").select(); say("Copy the link above."); }
    };
    box.hidden = false;
    const close = button("shareClose", "Close", () => { box.hidden = true; $("shareDiary").focus(); });
    if (!share) {
      box.replaceChildren(p("Anyone with the link can see your songs, dates, moods and name. Only you can change them. The diary is kept online until you stop sharing it."),
        row(button("shareCreate", "Create a link", async b => {
          b.disabled = true; say("Creating the link");
          const made = { ...Shared.create(), edits: {} };
          try { made.version = await Shared.push(made, diaryData()); } catch (e) {
            b.disabled = false; say(e.status === 413 ? "This diary is too big to share." : "The link couldn't be created. Try again in a minute."); return;
          }
          share = made;
          const kept = save(SHARE, share);
          shareBox(kept ? "Your link is ready. Changes you make are saved to it." : "Your link is ready, but this browser can't remember that it's yours. Copy your editing link now.");
        }, true), close), p(note, "shareState"));
      return;
    }
    const field = document.createElement("input");
    field.id = "shareLink"; field.className = "field"; field.readOnly = true; field.value = linkTo(share); field.setAttribute("aria-label", "Link to your diary");
    field.addEventListener("focus", () => field.select());
    const more = document.createElement("details"), sum = document.createElement("summary");
    sum.textContent = "Edit on another device, or stop sharing";
    let sure = false;
    more.append(sum, p("Your editing link lets you change the diary anywhere. Keep it to yourself, because anyone who has it can change the diary too."),
      row(button("shareEdit", "Get my editing link", b => give(`${linkTo(share)}&key=${share.key}`, b)),
        button("shareStop", "Stop sharing", async b => {
          if (!sure) { sure = true; b.textContent = "Yes, turn the link off"; return; }
          b.disabled = true;
          const old = share;
          clearTimeout(timer);
          try { await Shared.remove(old); } catch (e) { b.disabled = false; say("The link couldn't be turned off. Try again in a minute."); return; }
          share = null; save(SHARE, null); shareBox("The link is off. Your diary is still in this browser.");
        })));
    box.replaceChildren(p("Anyone with this link can see your diary. Only you can change it."), row(field, button("shareCopy", device === "phone" && navigator.share ? "Send the link" : "Copy the link", b => give(linkTo(share), b), true), close),
      p(note || (tries ? "Couldn't save to the link. Trying again soon." : Object.keys(share.edits).length ? "Saving your changes" : "All changes are saved."), "shareState"), more);
  }

  function put(list) { // the same playlist again replaces the older one
    const same = playlists.findIndex(p => p.name === list.name && p.from === list.from);
    if (same >= 0) playlists[same] = list; else playlists.push(list);
  }
  // Kept from the first playlist on, because each trip through the shortcut comes back in a new tab.
  const keepList = () => { if (!playlists.length) zone = HERE; return save(SAVED, { playlists, owner, zone, unmade: true }); };

  async function addFiles(files) {
    const failed = [];
    let opened = false; // a saved diary by itself opens right away
    for (const file of files) {
      let texts = [];
      if (/\.(txt|m3u8?)$/i.test(file.name)) { failed.push(file.name + " (in the Music app, choose XML as the format)"); continue; }
      try { texts = /\.zip$/i.test(file.name) ? await unzip(file) : [[file.name, await file.text()]]; } catch (e) { /* reported below */ }
      if (texts.length === 1 && /\.html?$/i.test(file.name)) {
        const got = readSaved(texts[0][1]);
        if (!got) failed.push(file.name); else if (got === "alone" && files.length === 1) opened = true;
        continue;
      }
      if (!texts.length) failed.push(file.name);
      for (const [name, text] of texts) {
        const label = name.split("/").pop().replace(/\.(csv|xml)$/i, "").replace(/_/g, " ");
        const list = /^\uFEFF?\s*<(\?xml|!DOCTYPE plist|plist)/i.test(text) ? readApple(label, text) : readPlaylist(label, text);
        if (!list && texts.length > 1) continue; // Export All also has a list of saved albums
        if (!list || !list.songs.length) { failed.push(name); continue; }
        put(list);
      }
    }
    $("fileProblem").textContent = failed.length ? `Couldn't find any songs with dates in ${failed.join(", ")}. Playlist files from Exportify and XML files from Apple's Music app work, and so do diaries saved here.` : "";
    if (opened) { const songs = merged(), { tracks } = score(songs); if (tracks.length) { save(SAVED, { playlists, owner, zone }); open(songs, tracks); return; } }
    keepList(); show();
    if (!$("finish").hidden) $("make").scrollIntoView({ block: "center" });
  }

  // Every playlist together, in the order the songs were added. A song in several playlists counts once a day.
  function merged() {
    const seen = new Set();
    return playlists.flatMap(p => p.songs).sort((a, b) => a.added < b.added ? -1 : a.added > b.added ? 1 : 0)
      .filter(s => { const k = s.id + local(s.added).date; return !seen.has(k) && seen.add(k); });
  }

  function show() {
    $("playlists").replaceChildren(...playlists.map((p, i) => {
      const li = document.createElement("li"), name = document.createElement("b"), count = document.createElement("span"), remove = document.createElement("button");
      name.textContent = p.name; count.className = "mono"; count.textContent = (p.from ? p.from + ", " : "") + plural(p.songs.length, "song") + (p.skipped ? `, ${p.skipped} skipped` : "");
      if (p.skipped) count.title = "Skipped: podcasts, files from your computer, and songs without a date";
      remove.className = "btn"; remove.textContent = "Remove"; remove.setAttribute("aria-label", `Remove ${p.name}`);
      remove.addEventListener("click", () => { playlists.splice(i, 1); keepList(); show(); });
      li.append(name, count, remove);
      return li;
    }));
    const songs = merged();
    $("finish").hidden = !songs.length;
    $("choose").textContent = playlists.length ? "Add more files" : "Choose my files";
    if (songs.length) $("choose").classList.remove("primary");
    $("total").textContent = songs.length ? `${plural(songs.length, "song")} from ${plural(playlists.length, "playlist")}` : "";
    $("result").replaceChildren();
  }

  // ---- measurements ----
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function ask(ids) {
    for (let tries = 0; ; tries++) {
      let r = null;
      try { r = await fetch(API + ids.join(",")); } catch (e) { /* offline, or blocked for a moment */ }
      if (r && r.ok) return (await r.json()).content;
      if (tries === 4) throw new Error("ReccoBeats didn't answer");
      await wait((Number(r && r.headers.get("Retry-After")) || 2 ** tries * 2) * 1000);
    }
  }
  const keep = m => [m.danceability, m.energy, m.key, m.loudness, m.mode, m.valence, m.tempo];
  const usable = m => [m.danceability, m.energy, m.loudness, m.valence, m.tempo].every(Number.isFinite);
  async function measure(songs, progress) {
    const need = new Map();
    songs.forEach(s => { if (!s.m && !measured[s.id]) need.set(s.id, s); });
    const missing = () => [...need.values()].filter(s => !measured[s.id]), isApple = id => id.startsWith("apple:");
    const run = async (keys, use, from, share, size = BATCH) => { // a code can have several recordings, so those go in smaller groups
      const batches = [];
      for (let i = 0; i < keys.length; i += size) batches.push(keys.slice(i, i + size));
      let done = 0;
      const worker = async () => { while (batches.length) { const b = batches.shift(); (await ask(b)).filter(usable).forEach(use); done += b.length; progress(from + share * done / keys.length); } };
      await Promise.all([worker(), worker()]);
    };
    try {
      await run([...need.keys()].filter(id => !isApple(id)), m => { const id = m.href.split("/").pop(); if (need.has(id)) measured[id] = keep(m); }, 0, .2);
      // ReccoBeats may know the same recording under another Spotify id. The ISRC is the recording's own number.
      const byCode = new Map();
      need.forEach((s, id) => { if (!measured[id] && s.isrc) byCode.set(s.isrc, [...(byCode.get(s.isrc) || []), id]); });
      await run([...byCode.keys()], m => (byCode.get(m.isrc) || []).forEach(id => { measured[id] = measured[id] || keep(m); }), .2, .05);
      // The rest are looked up by title, artist and length.
      const rest = missing(), found = new Map();
      let next = 0, done = 0, lost = 0;
      const look = async () => {
        while (next < rest.length) {
          const s = rest[next++];
          try { const f = await Match.find(s); if (f) found.set(s.id, f); } catch (e) { if (++lost > 8) throw e; }
          progress(.25 + .35 * ++done / rest.length);
        }
      };
      await Promise.all(Array.from({ length: 8 }, look));
      const codes = [...new Set([...found.values()].flatMap(f => f.codes))], known = new Map();
      await run(codes, m => { if (m.isrc && !known.has(m.isrc)) known.set(m.isrc, m); }, .6, .05, 20);
      // `how` is "clip" or "other" for numbers that aren't this recording's own from ReccoBeats
      const settle = (id, m, how) => {
        const f = found.get(id) || {};
        measured[id] = how ? [...keep(m), how] : keep(m);
        named[id] = { id: m.href && (!how || isApple(id)) ? m.href.split("/").pop() : id, cover: f.cover || "", album: f.album || "" };
      };
      const coded = f => f.codes.map(c => known.get(c)).find(Boolean);
      found.forEach((f, id) => { if (!f.other && coded(f)) settle(id, coded(f)); });
      const listed = await Match.catalog(missing(), part => progress(.65 + .15 * part)), numbered = new Map();
      await run([...new Set([...listed.values()].flat())], m => numbered.set(m.id, m), .8, .02);
      listed.forEach((ids, s) => { const m = ids.map(id => numbered.get(id)).find(Boolean); if (m) settle(s.id, m); });
      found.forEach((f, id) => { if (!measured[id] && coded(f)) settle(id, coded(f), "other"); });
      // Nobody has numbers for the ones still missing, so their 30-second clips are measured here.
      const clips = missing().filter(s => found.has(s.id) && found.get(s.id).clip), all = clips.length;
      let measuredClips = 0;
      const listen = async () => { while (clips.length) {
        const s = clips.shift(), f = found.get(s.id);
        let m = null;
        try { m = await Clip.from(f.clip).catch(async () => Clip.from((await Match.find(s)).clip)); } catch (e) { /* listed as left out */ } // a clip's address stops working after 15 minutes
        if (m) settle(s.id, m, f.other ? "other" : "clip");
        progress(.82 + .18 * ++measuredClips / all);
        await wait(0); // lets the page show how far it is
      } };
      await Promise.all([listen(), listen(), listen(), listen()]);
      missing().forEach(s => { named[s.id] = 0; });
    } finally { save(MEASURED, measured); save(NAMED, named); } // so a second try only asks for the rest
  }

  // ---- making the diary ----
  const from = s => s.id.startsWith("apple:") ? "apple" : "spotify";
  const spotifyId = s => s.id.startsWith("apple:") && named[s.id] ? named[s.id].id : s.id;
  function score(songs) {
    const tracks = [], left = [], days = {};
    songs.forEach(s => {
      const m = s.m || measured[s.id];
      // The same song from Spotify and Apple Music on one day counts once, even if it's another release of it.
      const id = spotifyId(s), { date, time } = local(s.added), title = Match.same(Match.plain(s.track)), who = Match.same(s.lead);
      const day = days[date] = days[date] || [], twin = day.find(d => d.id === id || (d.from !== from(s) && d.title === title && (d.who.includes(who) || who.includes(d.who))));
      if (twin && (twin.track || !m)) return;
      if (twin) left.splice(left.indexOf(twin.song), 1); else day.push({ id, title, who, from: from(s), track: !!m, song: s });
      if (twin) Object.assign(twin, { id, track: true, song: s });
      if (!m) { left.push(s); return; }
      const [danceability, energy, key, loudness, mode, valence, tempo, how] = m;
      tracks.push(Score.song({ id, track: s.track, artist: s.artist, date, time, datetime: s.added,
        ...Score.measured({ danceability, energy, key, loudness, mode, valence, tempo }, Math.round(s.ms / 1000)), ...(how ? { how } : {}) }));
    });
    return { tracks, left };
  }

  function open(songs, tracks) {
    tracks.forEach(t => { if (Object.hasOwn(changed, t.id) && changed[t.id] !== t.mood) { t.scored_mood = t.mood; t.mood = changed[t.id]; } });
    const { daily, monthly } = Score.diary(tracks), covers = {}, lookup = {};
    songs.forEach(s => {
      const size = code => s.cover.replace(/^(.*\/ab67616d)0000[a-z0-9]{4}/i, `$1${code}`);
      const id = spotifyId(s), by = named[s.id];
      if (s.cover) covers[id] = { s: size("00001e02"), c: size("00001e02"), a: s.album };
      else if (by && by.cover && !covers[id]) covers[id] = { s: by.cover, c: by.cover, a: s.album || by.album };
      lookup[id] = [Math.round(s.ms / 1000), ...(s.lead !== s.artist ? [s.lead] : [])];
    });
    Object.assign(window, { TRACKS: tracks, DAILY: daily, MONTHLY: monthly, COVERS: covers, SONG_LOOKUP: lookup, STREAM_LINKS: { apple: {}, deezer: {} }, OWN_LYRICS: {}, COVER_OF: {} });
    $("start").remove();
    document.body.append($("diary").content);
    const tag = document.querySelector(".owner-tag");
    if (owner) tag.querySelector("b").textContent = owner; else tag.remove();
    if (VIEWING) {
      const own = document.createElement("a");
      own.className = "textlink"; own.id = "makeOwn"; own.href = location.pathname; own.textContent = "Make your own";
      document.querySelector(".diary-actions").replaceChildren(own);
      document.querySelectorAll(".owner-only").forEach(el => el.remove());
    } else if (Shared.on) $("shareDiary").addEventListener("click", () => { if ($("shareBox").hidden) shareBox(); else $("shareBox").hidden = true; });
    else $("shareDiary").remove();
    if (!VIEWING) $("saveDiary").addEventListener("click", saveDiary);
    $("savedNoteClose").addEventListener("click", () => { $("savedNote").hidden = true; $("saveDiary").focus(); });
    if (!VIEWING) $("changePlaylists").addEventListener("click", () => { sessionStorage.setItem("edit", "1"); location.reload(); });
    const script = document.createElement("script");
    script.textContent = $("diaryCode").textContent;
    document.body.append(script);
    scrollTo(0, 0);
  }

  // The day most songs were added on, if there is one: [date, songs]
  function lumped(tracks) {
    const days = {};
    tracks.forEach(t => { days[t.date] = (days[t.date] || 0) + 1; });
    const top = Object.entries(days).sort((a, b) => b[1] - a[1])[0];
    return tracks.length >= 20 && top[1] > tracks.length / 2 ? top : null;
  }

  function report(songs, { tracks, left }) {
    const box = $("result"), p = text => { const el = document.createElement("p"); el.textContent = text; return el; };
    box.replaceChildren();
    if (!tracks.length) { box.append(p("There are no measurements for any of these songs, so there's nothing to put in a diary.")); return; }
    box.append(p(`${plural(tracks.length, "song")} ${tracks.length === 1 ? "has" : "have"} a mood.`));
    const lump = lumped(tracks);
    if (lump) {
      const [day, most] = lump;
      box.append(p(`${plural(most, "song")} were added on ${new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}. A diary works best with playlists you add to over time.`));
    }
    const listing = (title, list) => {
      if (!list.length) return;
      const d = document.createElement("details"), sum = document.createElement("summary"), ul = document.createElement("ul");
      sum.textContent = title;
      ul.append(...[...new Set(list.map(s => `${s.track}, ${s.artist}`))].map(text => { const li = document.createElement("li"); li.textContent = text; return li; }));
      d.append(sum, ul); box.append(d);
    };
    const how = name => tracks.filter(t => t.how === name), clip = how("clip"), other = how("other");
    listing(`${plural(clip.length, "song")} measured from a 30-second clip, so ${clip.length === 1 ? "its mood is a rougher estimate" : "their moods are rougher estimates"}`, clip);
    listing(`${plural(other.length, "song")} measured from another version, such as a live one`, other);
    listing(`${plural(left.length, "song")} left out, because ${left.length === 1 ? "it" : "they"} couldn't be found or measured`, left);
    if (!saved) box.append(p("There's too much to save in this browser, so save the diary as a file once it's open."));
    const go = document.createElement("button");
    go.className = "btn big primary"; go.id = "open"; go.textContent = "Open my diary";
    go.addEventListener("click", () => open(songs, tracks));
    box.append(go); go.focus();
  }

  let saved = true;
  $("make").addEventListener("click", async () => {
    owner = $("ownerName").value.trim();
    const songs = merged();
    document.querySelectorAll("#start button, #start input").forEach(el => { el.disabled = true; });
    $("result").replaceChildren(); $("progress").hidden = false;
    const progress = part => { $("bar").style.width = part * 100 + "%"; $("progressText").textContent = `Looking up ${plural(songs.length, "song")}: ${Math.round(part * 100)}%`; };
    progress(0);
    let failed = false;
    try { await measure(songs, progress); } catch (e) { failed = true; }
    document.querySelectorAll("#start button, #start input").forEach(el => { el.disabled = false; });
    $("progress").hidden = true;
    if (failed) { $("result").textContent = "The song lookup stopped answering. What it found so far is kept, so choose Make my diary again in a minute."; return; }
    saved = save(SAVED, { playlists, owner, zone });
    if (share) { share.whole = true; save(SHARE, share); later(0); }
    const made = score(songs);
    // Nothing to tell: straight to the diary
    if (saved && made.tracks.length && !made.left.length && !made.tracks.some(t => t.how) && !lumped(made.tracks)) open(songs, made.tracks); else report(songs, made);
  });

  // ---- buttons that open the place each playlist file comes from ----
  const agent = navigator.userAgent;
  const device = /iPhone|iPod|iPad|Android/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) ? "phone" // iPads call themselves Macs
    : /Macintosh/.test(agent) ? "mac" : /Windows/.test(agent) ? "windows" : "other";
  const presses = list => `<ol class="presses">${list.map(b => `<li><b>${b}</b></li>`).join("")}</ol>`;
  const goTo = (label, href, blank) => `<a class="btn big primary" id="go" href="${href}"${blank ? ' target="_blank" rel="noopener"' : ""}>${label}</a>`;
  const note = text => `<p class="start-note">${text}</p>`;
  const online = /^https?:$/.test(location.protocol); // a page opened from a file has no link to send
  const EXPORT = ["Pick a playlist", "File", "Library", "Export Playlist", "XML"];
  const SHORTCUT = "", ADDED = "music-mood-shortcut"; // the shortcut's iCloud link, made from shortcut.py
  const hasShortcuts = /iPhone|iPod|iPad|Macintosh/.test(agent);
  const file = () => goTo("Open the Music app", "music://") + presses(EXPORT);
  const throughShortcut = () => {
    const added = load(ADDED, false), button = (id, label, href, main) => `<a class="btn big${main ? " primary" : ""}" id="${id}" href="${href}">${label}</a>`;
    return `<div class="start-go">${added ? "" : button("getShortcut", "Add the shortcut", SHORTCUT, true)}${button("runShortcut", "Pick a playlist", "shortcuts://run-shortcut?name=Music%20Mood%20Diary", added)}</div>`
      + note(`${added ? `If nothing opens, <a href="${SHORTCUT}">add the shortcut again</a>.` : "The shortcut copies the playlist you pick and brings you back here. You only add it once."} Songs go on the day they joined your library.`)
      + (device === "mac" ? `<details><summary>Use a file instead</summary>${file().replace(" primary", "")}</details>` : "");
  };
  const ROUTES = {
    spotify: () => goTo("Open Exportify", "https://exportify.app/", true) + presses(["Get Started", "Export All"])
      + note("Exportify is a free site that saves your Spotify playlists as a file. Come back here with it."),
    apple: () => SHORTCUT && hasShortcuts ? throughShortcut() : device === "mac" ? file()
        + note("Songs go on the day they joined your library, which can be earlier than the day they joined the playlist.")
      : device === "windows" ? goTo("Get iTunes", "https://support.apple.com/en-us/118290", true) + presses(EXPORT)
        + note("If this PC has the Apple Music app, iTunes may not show your music. A Mac's Music app always can.")
      : `<p>Apple only saves playlists as a file on a computer, so you'll need this page there.</p>${online ? '<button class="btn big primary" id="send">Send this page to my computer</button>' : ""}`,
  };
  let away = false;
  document.querySelectorAll("[data-service]").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("[data-service]").forEach(o => o.setAttribute("aria-pressed", o === b));
    $("route").innerHTML = ROUTES[b.dataset.service]();
    $("start").classList.toggle("no-files", device === "phone" && !!$("runShortcut")); // the shortcut brings no files
    if ($("getShortcut")) $("getShortcut").addEventListener("click", () => {
      save(ADDED, true);
      $("getShortcut").classList.remove("primary"); $("runShortcut").classList.add("primary");
    });
    if ($("go")) $("go").addEventListener("click", () => { away = true; });
    if ($("send")) $("send").addEventListener("click", async () => {
      try {
        if (navigator.share) await navigator.share({ title: document.title, url: location.href });
        else { await navigator.clipboard.writeText(location.href); $("send").textContent = "Link copied"; }
      } catch (e) { /* closed without sending */ }
    });
  }));
  // Back from the shortcut, with the playlist on the clipboard. Browsers only hand that over after a press.
  function arrive() {
    history.replaceState(null, "", location.pathname + location.search);
    save(ADDED, true);
    document.querySelector('[data-service="apple"]').click();
    const box = document.createElement("div"), add = document.createElement("button"), problem = document.createElement("p");
    box.id = "copied"; add.className = "btn big primary"; add.textContent = "Add my playlist"; problem.setAttribute("role", "alert");
    box.append(add, problem); $("route").prepend(box);
    $("start").classList.add("arriving"); // one thing to press
    $("runShortcut")?.classList.remove("primary");
    const take = text => {
      const list = readCopied(text);
      if (!list.songs.length) return false;
      put(list); keepList(); show();
      box.remove(); $("start").classList.remove("arriving"); if ($("runShortcut")) $("runShortcut").textContent = "Pick another playlist";
      $("fileProblem").textContent = "";
      $("make").scrollIntoView({ block: "center" });
      return true;
    };
    add.addEventListener("click", async () => {
      let text = null;
      try { text = await navigator.clipboard.readText(); } catch (e) { /* not allowed: paste by hand */ }
      if (text !== null && take(text)) return;
      problem.textContent = text === null ? "Paste the playlist here:" : "There's no playlist on the clipboard. Pick it again, or paste it here:";
      $("start").classList.remove("arriving");
      if (box.querySelector("textarea")) return;
      const field = document.createElement("textarea");
      field.className = "field"; field.rows = 3; field.setAttribute("aria-label", "Playlist");
      field.addEventListener("input", () => { if (!take(field.value)) problem.textContent = "That isn't a playlist from the shortcut."; });
      box.append(field); field.focus();
    });
    add.scrollIntoView({ block: "center" });
  }
  addEventListener("hashchange", () => { if (location.hash === "#apple") { if ($("start")) arrive(); else location.reload(); } else if (location.hash.startsWith("#d=")) location.reload(); });

  // Back from the other side: the next button to press stands out.
  function back() {
    if (!away || document.hidden || !$("choose")) return;
    away = false;
    $("choose").classList.add("primary"); $("go").classList.remove("primary");
    $("choose").scrollIntoView({ block: "center" });
  }
  document.addEventListener("visibilitychange", back);
  addEventListener("focus", back);

  // Chrome and Edge can open the file window right in Downloads. Other browsers open their usual one.
  $("choose").addEventListener("click", async () => {
    if (!window.showOpenFilePicker) { $("files").click(); return; }
    let picked;
    try {
      picked = await showOpenFilePicker({ startIn: "downloads", multiple: true,
        types: [{ description: "Playlists", accept: { "text/csv": [".csv"], "application/zip": [".zip"], "text/xml": [".xml"], "text/html": [".html"] } }] });
    } catch (e) { if (e.name !== "AbortError") $("files").click(); return; }
    addFiles(await Promise.all(picked.map(h => h.getFile())));
  });
  $("files").addEventListener("change", e => { const files = [...e.target.files]; e.target.value = ""; addFiles(files); });
  ["dragover", "dragleave", "drop"].forEach(n => document.addEventListener(n, e => {
    if (!$("drop")) return;
    e.preventDefault(); $("drop").classList.toggle("over", n === "dragover");
    if (n === "drop") addFiles([...e.dataTransfer.files]);
  }));

  async function begin() {
  if (Shared.on && (LINK || share) && location.hash !== "#apple") {
    $("start").classList.add("loading");
    const problem = await receive();
    if (problem) { $("loadingText").textContent = problem; $("loadingMake").hidden = false; return; }
    $("start").classList.remove("loading");
  }
  $("ownerName").value = owner;
  show();
  let editing = null;
  try { editing = sessionStorage.getItem("edit"); sessionStorage.removeItem("edit"); } catch (e) { /* no storage */ }
  if (location.hash === "#apple") arrive();
  else if (playlists.length && !editing && !unmade) { const songs = merged(), { tracks } = score(songs); if (tracks.length) open(songs, tracks); }
  }
  $("loadingMake").href = location.pathname;
  begin();
})();
