// =================================================================
// LYRICS — a second panel that slides in beside a song's details.
// The words come from LRCLIB (lrclib.net) when a song's lyrics are opened. They aren't saved here,
// except for songs whose words were added by hand in data/lyrics (OWN_LYRICS).
// =================================================================
const LRCLIB = "https://lrclib.net/api/";
const lyricsPanel = document.getElementById("lyricsPanel");
const lyricsHead = document.getElementById("lyricsHead");
const lyricsBody = document.getElementById("lyricsBody");
const lyricsCover = matchMedia("(max-width: 1000px)"); // no room beside the details, so lyrics cover them
const lyricsFound = new Map(); // song id -> result, for this visit only
let lyricsSong = null;  // the song whose details are open
let lyricsChoices = []; // songs with the same title, on offer when there is no match
let lyricsLoad = null;  // AbortController of the lookup under way
const lyricsOpen = () => lyricsPanel.classList.contains("open");

// ---- finding the right entry ----
const VERSION_WORDS = /\b(remaster(ed)?|remix(ed)?|mix|version|edit|live|mono|stereo|demo|session|recording|soundtrack|series|master)\b/i;
// "Song (feat. X) - Remastered 2010" -> "Song". Brackets that belong to the title, like "(Nice Dream)", stay.
function plainTitle(title) {
  const short = title
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inside) => /^(feat|ft|featuring|with|from)\b/i.test(inside) || VERSION_WORDS.test(inside) ? "" : all)
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, "")
    .replace(/\s+-\s.*$/, "").trim();
  return short || title;
}
const sameText = s => {
  const t = String(s || "").normalize("NFKD").toLowerCase().replace(/&/g, "and").replace(/\p{M}/gu, "");
  return t.replace(/[^\p{L}\p{N}]/gu, "") || t.trim();
};
const sameName = s => sameText(String(s || "").replace(/^the\s+/i, ""));
const hasWords = r => !!(r && (r.plainLyrics || r.syncedLyrics));

// The search entry with the same title and artist whose length is closest to Josie's version.
function bestMatch(results, song) {
  const title = sameText(plainTitle(song.track)), artist = sameName(song.lead);
  const off = r => Math.abs((r.duration || 0) - song.seconds);
  return results.filter(r => {
    const theirs = sameName(r.artistName);
    return (hasWords(r) || r.instrumental) && sameText(plainTitle(r.trackName || "")) === title
      && (theirs === artist || (Math.min(theirs.length, artist.length) > 2 && (theirs.includes(artist) || artist.includes(theirs))));
  }).sort((a, b) => hasWords(b) - hasWords(a) || off(a) - off(b))[0] || null;
}

// Both services are free and shared, so they are sometimes too busy to answer. Ask again a few times before giving up.
async function askJson(url, signal) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(url, { signal }).catch(e => { if (signal.aborted || tries === 3) throw e; });
    if (r && r.ok) return r.json();
    if (r && r.status === 404) return null;
    if (r && (tries === 3 || (r.status !== 429 && r.status < 500))) throw new Error(new URL(url).host + " answered " + r.status);
    await new Promise(done => setTimeout(done, 1100 * (tries + 1)));
  }
}
const askLrclib = (path, params, signal) => askJson(LRCLIB + path + "?" + new URLSearchParams(params), signal);
async function findLyrics(t, signal) {
  if (OWN_LYRICS[t.id]) return { plainLyrics: OWN_LYRICS[t.id], own: true };
  const [seconds, lead] = SONG_LOOKUP[t.id], album = COVERS[t.id] && COVERS[t.id].a;
  const song = { track: t.track, lead: lead || t.artist, seconds };
  const exact = await askLrclib("get", { track_name: t.track, artist_name: song.lead, ...(album && { album_name: album }), duration: seconds }, signal);
  if (hasWords(exact) || (exact && exact.instrumental)) return exact;
  // Then by the title without version tags, under each artist the song is credited to.
  const title = plainTitle(t.track);
  for (const name of [...new Set([song.lead, ...t.artist.split(", ").filter(n => n !== "triple j").slice(0, 3)])]) {
    const found = bestMatch(await searchLrclib(title, name, signal), { ...song, lead: name });
    if (found) return found;
  }
  // Then by the title alone, since the search can miss an artist spelled a little differently ("The Beths" and "Beths").
  const same = (await askLrclib("search", { track_name: title }, signal) || []).filter(r => hasWords(r) && sameText(plainTitle(r.trackName || "")) === sameText(title));
  const respelled = bestMatch(same, song);
  if (respelled) return respelled;
  // Still nothing: if this is a cover, the original has the same words.
  let busy = false; // MusicBrainz didn't answer, so look again next time instead of remembering "not found"
  const originals = COVER_OF[t.id] ? [COVER_OF[t.id]] : await originalsOf(title, song.lead.split(", ")[0], AbortSignal.any([signal, AbortSignal.timeout(15000)])).catch(e => { if (signal.aborted) throw e; busy = true; return []; });
  for (const [track, artist] of originals) {
    const found = bestMatch(await searchLrclib(plainTitle(track), artist, signal), { track, lead: artist, seconds });
    if (hasWords(found)) return { ...found, from: artist };
  }
  // Or let the reader pick from the songs that share the title.
  // Songs with more entries on LRCLIB are better known, so they come first.
  const artists = Map.groupBy(same, r => sameName(r.artistName));
  return { choices: [...artists.values()].sort((a, b) => b.length - a.length).slice(0, 6).map(list => list[0]), busy };
}
const searchLrclib = async (title, artist, signal) => await askLrclib("search", { track_name: title, artist_name: artist }, signal) || [];

// MusicBrainz knows which recordings are of the same song. Gives [title, artist] of its other performers, earliest first.
async function originalsOf(title, artist, signal) {
  const ask = async (path, params) => await askJson("https://musicbrainz.org/ws/2/recording" + path + "?" + new URLSearchParams({ ...params, fmt: "json" }), signal) || {};
  const pause = () => new Promise(r => setTimeout(r, 1100)); // MusicBrainz allows one request a second
  const quoted = s => `"${s.replace(/["\\]/g, " ")}"`, credit = r => (r["artist-credit"] || []).map(c => c.name + (c.joinphrase || "")).join("");
  const theirs = ((await ask("", { query: `recording:${quoted(title)} AND artist:${quoted(artist)}`, limit: 5 })).recordings || [])
    .find(r => sameText(plainTitle(r.title)) === sameText(title) && sameName(credit(r)).includes(sameName(artist)));
  if (!theirs) return [];
  await pause();
  const work = ((await ask("/" + theirs.id, { inc: "work-rels" })).relations || []).find(r => r.work);
  if (!work) return [];
  await pause();
  const others = ((await ask("", { work: work.work.id, inc: "artist-credits", limit: 100 })).recordings || [])
    .filter(r => !sameName(credit(r)).includes(sameName(artist)))
    .sort((a, b) => (a["first-release-date"] || "9999") < (b["first-release-date"] || "9999") ? -1 : 1);
  return [...new Map(others.map(r => [sameName(credit(r)), [r.title, credit(r)]])).values()].slice(0, 3);
}

// ---- showing it ----
// Blank lines split verses; a line such as "[Chorus]" becomes a label.
function lyricsHTML(found) {
  const text = found.plainLyrics || found.syncedLyrics.replace(/^(\[[\d:.]+\]\s*)+/gm, "").replace(/<[\d:.]+>\s*/g, "");
  return text.replace(/\r/g, "").trim().split(/\n\s*\n/).map(verse => {
    const lines = verse.split("\n").map(l => l.trim()).filter(Boolean).map(l => {
      const label = l.match(/^\[([^\]]+)\]$/);
      return label ? `<span class="verse-label">${esc(label[1])}</span>` : `<span class="line">${esc(l)}</span>`;
    });
    return `<p>${lines.join("")}</p>`;
  }).join("");
}
const lyricsNote = (iconName, title, text, button) => `<div class="empty-state">${icon(iconName)}<p>${title}</p>
  <div class="lyrics-why">${text}</div>${button ? `<button class="btn" id="lyricsRetry">Try again</button>` : ""}</div>`;

function showLyrics(found) {
  lyricsBody.innerHTML = found.choices ? noLyricsHTML(found)
    : hasWords(found) ? `<div class="lyrics">${lyricsHTML(found)}</div><p class="lyrics-source">${found.own ? "Lyrics added by hand" : `${found.from ? `Words from ${esc(found.from)}&rsquo;s version, on` : "Lyrics from"} <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>`}</p>`
    : lyricsNote("notes", "Instrumental", "LRCLIB lists this song as having no words.");
}

// No match: say so, and in case it is a cover, offer the songs with the same title or a search by the original artist.
const noLyricsHTML = found => lyricsNote("searchRemove", "No lyrics found", "LRCLIB doesn't have this version yet.", found.busy)
  + `<div class="lyrics-choices"><p>${found.choices.length ? "Is this a cover? Pick the original to see its words." : "Is this a cover? The original has the same words."}</p>
    ${found.choices.map((r, i) => `<button class="btn" data-lyrics-choice="${i}"><strong>${esc(r.trackName)}</strong><span>${esc(r.artistName)}</span></button>`).join("")}
    <form id="lyricsArtist"><label for="lyricsArtistName">${found.choices.length ? "Or type" : "Type"} the original artist</label>
      <span><input class="field" id="lyricsArtistName" required autocomplete="off"><button class="btn">Find</button></span><p role="status"></p></form></div>`;

async function loadLyrics(t) {
  if (lyricsLoad) lyricsLoad.abort();
  const load = lyricsLoad = new AbortController();
  lyricsPanel.style.setProperty("--mood", moodColor(t.mood));
  lyricsPanel.style.setProperty("--on-mood", onMood(t.mood));
  lyricsHead.innerHTML = `<h2 class="panel-title${t.track.length > 34 ? " long" : ""}" id="lyricsTitle">${esc(t.track)}</h2><p class="panel-artist">${esc(t.artist)}</p>`;
  lyricsPanel.querySelector(".lyrics-sheet").scrollTop = 0;
  if (lyricsFound.has(t.id)) { const found = lyricsFound.get(t.id); lyricsChoices = found.choices || []; showLyrics(found); return; }
  lyricsBody.innerHTML = `<p class="lyrics-wait">Looking for the lyrics<span aria-hidden="true"></span></p>`;
  const timer = setTimeout(() => load.abort(), 45000);
  try {
    await new Promise(r => setTimeout(r, 250)); // skipping quickly through songs shouldn't ask for every one
    if (load !== lyricsLoad) return;
    const found = await findLyrics(t, load.signal);
    if (load !== lyricsLoad) return;
    lyricsChoices = found.choices || [];
    if (!found.busy) lyricsFound.set(t.id, found);
    showLyrics(found);
  } catch (e) {
    if (load !== lyricsLoad) return; // another song was opened meanwhile
    lyricsBody.innerHTML = lyricsNote("searchRemove", "Couldn't load lyrics", "LRCLIB didn't answer. Check your connection, or try again in a moment.", true);
  } finally { clearTimeout(timer); }
}

// ---- opening and closing ----
const lyricsButtonHTML = () => `<button class="btn lyrics-open" id="lyricsOpen" aria-expanded="${lyricsOpen()}" aria-controls="lyricsPanel">${icon("mic")}<span>${lyricsOpen() ? "Hide lyrics" : "Show lyrics"}</span></button>`;
function syncLyrics() {
  const open = lyricsOpen(), button = document.getElementById("lyricsOpen");
  if (button) { button.setAttribute("aria-expanded", open); button.querySelector("span").textContent = open ? "Hide lyrics" : "Show lyrics"; }
  // While lyrics cover the details, keep the keyboard and screen readers out of what is underneath.
  [...sidePanel.children].forEach(el => { if (el !== lyricsPanel) el.inert = open && lyricsCover.matches; });
}
function openLyrics() {
  lyricsPanel.classList.add("open");
  syncLyrics();
  loadLyrics(lyricsSong);
  document.getElementById("lyricsClose").focus({ preventScroll: true });
}
function closeLyrics() {
  if (!lyricsOpen()) return;
  if (lyricsLoad) { lyricsLoad.abort(); lyricsLoad = null; }
  const hadFocus = lyricsPanel.contains(document.activeElement);
  lyricsPanel.classList.remove("open");
  syncLyrics();
  const button = document.getElementById("lyricsOpen");
  if (hadFocus && button) button.focus({ preventScroll: true });
}
// Called whenever a song's details open: open lyrics follow along to the new song.
function lyricsFollow(t) {
  lyricsSong = t;
  syncLyrics();
  if (lyricsOpen()) loadLyrics(t);
}
document.getElementById("lyricsClose").addEventListener("click", closeLyrics);
panelBody.addEventListener("click", e => { if (e.target.closest("#lyricsOpen")) lyricsOpen() ? closeLyrics() : openLyrics(); });
lyricsBody.addEventListener("click", e => {
  const pick = e.target.closest("[data-lyrics-choice]"), found = pick && lyricsChoices[pick.dataset.lyricsChoice];
  if (found) useOriginal(found);
});
function useOriginal(found) {
  lyricsFound.set(lyricsSong.id, { ...found, from: found.artistName });
  showLyrics(lyricsFound.get(lyricsSong.id));
  lyricsPanel.querySelector(".lyrics-sheet").scrollTop = 0;
  document.getElementById("lyricsClose").focus();
}
lyricsBody.addEventListener("submit", async e => {
  e.preventDefault();
  const t = lyricsSong, load = lyricsLoad, lead = document.getElementById("lyricsArtistName").value.trim(), status = e.target.querySelector("[role=status]");
  if (!lead) return;
  status.textContent = "Looking...";
  try {
    const found = bestMatch(await searchLrclib(plainTitle(t.track), lead, AbortSignal.timeout(20000)), { track: t.track, lead, seconds: SONG_LOOKUP[t.id][0] });
    if (t !== lyricsSong || load !== lyricsLoad) return; // another song was opened meanwhile
    if (hasWords(found)) useOriginal(found); else status.textContent = "LRCLIB doesn't have this title by that artist.";
  } catch (err) { status.textContent = "LRCLIB didn't answer. Try again in a moment."; }
});
lyricsBody.addEventListener("click", e => { if (e.target.closest("#lyricsRetry")) { loadLyrics(lyricsSong); document.getElementById("lyricsClose").focus(); } });
lyricsCover.addEventListener("change", syncLyrics);
