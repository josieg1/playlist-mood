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
      && theirs && (theirs.includes(artist) || artist.includes(theirs));
  }).sort((a, b) => hasWords(b) - hasWords(a) || off(a) - off(b))[0] || null;
}

async function askLrclib(path, params, signal) {
  const r = await fetch(LRCLIB + path + "?" + new URLSearchParams(params), { signal });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("LRCLIB answered " + r.status);
  return r.json();
}
async function findLyrics(t, signal) {
  if (OWN_LYRICS[t.id]) return { plainLyrics: OWN_LYRICS[t.id], own: true };
  const [seconds, lead] = SONG_LOOKUP[t.id], album = COVERS[t.id] && COVERS[t.id].a;
  const song = { track: t.track, lead: lead || t.artist, seconds };
  const exact = await askLrclib("get", { track_name: t.track, artist_name: song.lead, ...(album && { album_name: album }), duration: seconds }, signal);
  if (hasWords(exact) || (exact && exact.instrumental)) return exact;
  return bestMatch(await askLrclib("search", { track_name: plainTitle(t.track), artist_name: song.lead }, signal) || [], song);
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
  lyricsBody.innerHTML = !found ? lyricsNote("searchRemove", "No lyrics found", "LRCLIB doesn't have this song yet.")
    : hasWords(found) ? `<div class="lyrics">${lyricsHTML(found)}</div><p class="lyrics-source">${found.own ? "Lyrics added by hand" : `Lyrics from <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>`}</p>`
    : lyricsNote("notes", "Instrumental", "LRCLIB lists this song as having no words.");
}

async function loadLyrics(t) {
  if (lyricsLoad) lyricsLoad.abort();
  const load = lyricsLoad = new AbortController();
  lyricsPanel.style.setProperty("--mood", moodColor(t.mood));
  lyricsPanel.style.setProperty("--on-mood", onMood(t.mood));
  lyricsHead.innerHTML = `<h2 class="panel-title${t.track.length > 34 ? " long" : ""}" id="lyricsTitle">${esc(t.track)}</h2><p class="panel-artist">${esc(t.artist)}</p>`;
  lyricsPanel.querySelector(".lyrics-sheet").scrollTop = 0;
  if (lyricsFound.has(t.id)) { showLyrics(lyricsFound.get(t.id)); return; }
  lyricsBody.innerHTML = `<p class="lyrics-wait">Looking for the lyrics<span aria-hidden="true"></span></p>`;
  const timer = setTimeout(() => load.abort(), 20000);
  try {
    await new Promise(r => setTimeout(r, 250)); // skipping quickly through songs shouldn't ask for every one
    if (load !== lyricsLoad) return;
    const found = await findLyrics(t, load.signal);
    if (load !== lyricsLoad) return;
    lyricsFound.set(t.id, found);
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
lyricsBody.addEventListener("click", e => { if (e.target.closest("#lyricsRetry")) { loadLyrics(lyricsSong); document.getElementById("lyricsClose").focus(); } });
lyricsCover.addEventListener("change", syncLyrics);
