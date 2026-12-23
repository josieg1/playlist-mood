
const svgNS = "http://www.w3.org/2000/svg";
const tooltip = document.getElementById("tooltip");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
let moodFilter = null; // null = every mood

// ---------------------------------------------------------------
// MOOD DEFINITIONS — colors for Thayer's 8 moods
// ---------------------------------------------------------------
const MOOD_ORDER = ["Happy","Exuberance","Energetic","Frantic","Anxious/Sad","Depression","Calm","Contentment"];

const MOOD_META = {
  "Happy":       { color: "#FFD93D" },
  "Exuberance":  { color: "#FF9F40" },
  "Energetic":   { color: "#FF5E5E" },
  "Frantic":     { color: "#E63950" },
  "Anxious/Sad": { color: "#8B5FBF" },
  "Depression":  { color: "#4A5FA5" },
  "Calm":        { color: "#5DADE2" },
  "Contentment": { color: "#58C48A" },
};

// ---------------------------------------------------------------
// KEY WHEEL — circular chromatic-key visualization + Schubart blurbs
// ---------------------------------------------------------------
const KEY_NAMES_WHEEL = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const MINOR_KEY_BLURBS = [
  "Bittersweet: lament of unhappy love, longing sighs",           // C minor
  "Penitential grief, sighs of disappointed friendship",           // C# minor
  "Brooding melancholy, moody spleen",                             // D minor
  "Dread and anguish: ghostly, shuddering fear",                   // D#/Eb minor
  "Gentle lament, hopeful resolution",                             // E minor
  "Deep depression, funereal, longing for the grave",              // F minor
  "Gloomy, nagging resentment and discontent",                     // F#/Gb minor
  "Discontented, uneasy, bad-tempered",                            // G minor
  "Suffocating grief, wailing struggle",                           // G#/Ab minor
  "Tender, pious, mild",                                           // A minor
  "Surly, nihilistic despair",                                     // A#/Bb minor
  "Patient, calm acceptance of fate",                              // B minor
];
const MAJOR_KEY_BLURBS = [
  "Completely pure: innocence, simplicity",                        // C major
  "Leering: degenerates into grief and rapture",                   // Db major
  "Triumph, hallelujahs, victory-rejoicing",                       // D major
  "Love and devotion",                                             // Eb major
  "Noisy shouts of joy, laughing pleasure",                        // E major
  "Complaisance and calm",                                         // F major
  "Triumph over difficulty, sigh of relief",                       // F#/Gb major
  "Idyllic, peaceful, tender gratitude",                           // G major
  "\u201cKey of the grave\u201d: death, judgment, eternity",       // G#/Ab major
  "Innocent love, hope, youthful cheerfulness",                    // A major
  "Cheerful love, clear conscience, hope",                         // A#/Bb major
  "Wild passions: anger, rage, fury, despair",                     // B major
];

// The mood each key's Schubart description fits best: [major, minor] for C, C#, D ... B.
const KEY_MOODS = [
  ["Contentment", "Anxious/Sad"], ["Anxious/Sad", "Depression"], ["Energetic", "Depression"], ["Contentment", "Anxious/Sad"],
  ["Exuberance", "Calm"], ["Calm", "Depression"], ["Happy", "Anxious/Sad"], ["Contentment", "Anxious/Sad"],
  ["Depression", "Frantic"], ["Happy", "Calm"], ["Happy", "Depression"], ["Frantic", "Calm"],
];
const keyMood = (key, mode) => KEY_MOODS[key][mode === 1 ? 0 : 1];
const moodColor = mood => MOOD_META[mood].color;

// The 12 keys around a circle. In a song's details only the song's own key is in color.
function keyWheelHTML(keyIdx, mode) {
  const size = 112, c = size / 2, r = 44;
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const angle = (i * 30 - 90) * Math.PI / 180, current = i === keyIdx, w = current ? 18 : 8;
    const x = Math.round(c + r * Math.cos(angle) - w / 2), y = Math.round(c + r * Math.sin(angle) - w / 2);
    ticks += `<rect x="${x}" y="${y}" width="${w}" height="${w}" fill="${current ? moodColor(keyMood(i, mode)) : "#555"}"${current ? ' stroke="#f5f5f5" stroke-width="2"' : ""}/>`;
  }
  return `<svg class="key-wheel" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${ticks}<text x="${c}" y="${c + 11}" text-anchor="middle">${KEY_NAMES_WHEEL[keyIdx]}</text></svg>`;
}
// Every key of a mode in its mood's color, for How it's weighed.
function fullKeyWheelHTML(mode) {
  const size = 280, c = size / 2, r = 118, w = 42, name = mode ? "Major" : "Minor";
  const keys = KEY_NAMES_WHEEL.map((k, i) => {
    const angle = (i * 30 - 90) * Math.PI / 180, x = Math.round(c + r * Math.cos(angle)), y = Math.round(c + r * Math.sin(angle)), mood = keyMood(i, mode);
    return `<rect x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}" fill="${moodColor(mood)}"/><text class="key-name" x="${x}" y="${y + 7}" text-anchor="middle" style="fill:${onMood(mood)}">${k}</text>`;
  }).join("");
  return `<svg class="key-wheel" role="img" aria-label="${name} keys in the color of their mood, listed below" viewBox="0 0 ${size} ${size}">${keys}<text x="${c}" y="${c + 12}" text-anchor="middle">${name}</text></svg>`;
}

function keyDetailHTML(t) {
  if (t.key === null || t.key === undefined || t.mode === null || t.mode === undefined) {
    return `<div class="key-detail-title">Key unknown</div>
      <div class="key-note-text">This song was analyzed from its audio, which doesn't give a key, so its stress severity is the playlist's average.</div>
      ${meterRow("Stress severity (average)", t.key_severity, "#8c8c8c", { composite: true })}`;
  }
  const mood = keyMood(t.key, t.mode);
  const blurb = (t.mode === 1 ? MAJOR_KEY_BLURBS : MINOR_KEY_BLURBS)[t.key];
  return `<div class="key-detail-row">${keyWheelHTML(t.key, t.mode)}<div class="key-detail-text">
      <div class="key-detail-title">${t.key_name} ${t.mode === 1 ? "major" : "minor"}</div>
      ${moodPill(mood)}
      <div class="key-note-text">Schubart (1806): ${blurb}</div></div></div>
    ${meterRow("Stress severity", t.key_severity, moodColor(mood), { composite: true })}`;
}

// Mood faces, drawn like the pixel icons: a 21-pixel grid with one-pixel lines.
// Each row starts at the given line of the grid; "#" is ink.
const FACE_ART = {
  "Happy": [6,
    "......#.......#......",
    ".....#.#.....#.#.....",
    "....#...#...#...#....",
    ".....................",
    ".....................",
    ".....................",
    "....#...........#....",
    ".....#.........#.....",
    "......##.....##......",
    "........#####........"],
  "Exuberance": [3,
    ".....###.....###.....",
    "....#...#...#...#....",
    ".....................",
    ".....###.....###.....",
    ".....#.#.....#.#.....",
    ".....###.....###.....",
    ".....................",
    ".....................",
    "....#############....",
    "....#...........#....",
    "....#...........#....",
    ".....#.........#.....",
    "......##.....##......",
    "........#####........"],
  "Energetic": [3,
    "....####.....####....",
    ".....................",
    ".....................",
    ".....###.....###.....",
    ".....#.#.....#.#.....",
    ".....###.....###.....",
    ".....................",
    ".....................",
    ".......#######.......",
    ".......#.....#.......",
    ".......#.....#.......",
    ".......#.....#.......",
    ".......#.....#.......",
    ".......#######......."],
  "Frantic": [3,
    "...##...........##...",
    ".....##.......##.....",
    ".......#.....#.......",
    ".....................",
    "....####.....####....",
    "....#..#.....#..#....",
    "....#..#.....#..#....",
    "....####.....####....",
    ".....................",
    ".....................",
    "....#...#...#...#....",
    "...#.#.#.#.#.#.#.#...",
    "......#...#...#......"],
  "Anxious/Sad": [4,
    "......##.....##......",
    "....##.........##....",
    ".....................",
    ".....................",
    ".....##.......##.....",
    ".....##.......##.....",
    ".....................",
    ".....................",
    ".....................",
    ".....##.....##.......",
    "....#..#...#..#..#...",
    "........###....##...."],
  "Depression": [7,
    "...#####.....#####...",
    ".....##.......##.....",
    ".....##.......##.....",
    ".....................",
    ".....................",
    ".....................",
    ".......#######.......",
    ".....##.......##.....",
    "....#...........#...."],
  "Calm": [8,
    "...#...#.....#...#...",
    "....###.......###....",
    ".....................",
    ".....................",
    ".....................",
    ".....................",
    ".......#.....#.......",
    "........#####........"],
  "Contentment": [7,
    "....###.......###....",
    "...#...#.....#...#...",
    ".....................",
    ".....................",
    ".....................",
    "....#...........#....",
    ".....#.........#.....",
    "......#########......"],
};

const onMood = mood => mood === "Depression" || mood === "Anxious/Sad" ? "#fff" : "#000"; // lines and text on a mood's color
const FACE_LINES = Object.fromEntries(MOOD_ORDER.map(m => {
  const [top, ...rows] = FACE_ART[m];
  return [m, rows.flatMap((row, i) => [...row.matchAll(/#+/g)].map(r => `M${r.index} ${top + i}h${r[0].length}v1h-${r[0].length}z`)).join("")];
}));

// The face as SVG shapes: a square with stepped, rounded corners on the icons' 21-pixel grid.
// Use 21 or 42 so its pixels stay whole and match the icons. The edge only shows where a face sits on its own color.
const FACE_TILE = "M3 0h15v1h2v2h1v15h-1v2h-2v1h-15v-1h-2v-2h-1v-15h1v-2h2z";
const FACE_EDGE = "M3 0h15v1h-15zM3 20h15v1h-15zM0 3h1v15h-1zM20 3h1v15h-1zM1 1h2v1h-1v1h-1zM18 1h2v2h-1v-1h-1zM1 18h1v1h1v1h-2zM19 18h1v2h-2v-1h1z";
function moodFaceShapes(mood, size) {
  return `<g transform="scale(${size / 21})"><path class="face-tile" fill="${MOOD_META[mood].color}" d="${FACE_TILE}"/>
    <path class="face-edge" d="${FACE_EDGE}"/><path class="face-lines" fill="${onMood(mood)}" d="${FACE_LINES[mood]}"/></g>`;
}
function moodFaceGroup(mood, size) {
  const g = document.createElementNS(svgNS, "g");
  g.innerHTML = moodFaceShapes(mood, size);
  return g;
}
function moodFaceHTML(mood, size) {
  return `<svg class="face" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${moodFaceShapes(mood, size)}</svg>`;
}

// =================================================================
// ALBUM COVERS — baked from the Spotify Web API (COVERS) with a keyless
// oEmbed fallback that fills the rest in the browser, cached locally.
// No API secret ever ships in this file.
// =================================================================
const COVER_CACHE_KEY = "playlist-mood-covers-v1";
let coverCache = {};
try { coverCache = JSON.parse(localStorage.getItem(COVER_CACHE_KEY) || "{}"); } catch (e) {}
function saveCoverCache() { try { localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(coverCache)); } catch (e) {} }
function coverUrl(id, big) {
  if (!id) return null;
  const c = (typeof COVERS !== "undefined" && COVERS[id]) || null;
  if (c) return (big ? c.c : c.s) || c.c || c.s || null;
  return coverCache[id] || null;
}
function coverHTML(id, size, cls) {
  const url = coverUrl(id, size > 64);
  return `<span class="cover ${cls || ""}" style="--cs:${size}px" data-cid="${id || ""}">${url ? coverImg(url) : ""}</span>`;
}
function coverImg(url) { return `<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">`; }
const coverQueue = []; let coverInflight = 0; const coverTried = new Set();
function pumpCovers() {
  while (coverInflight < 4 && coverQueue.length) {
    const id = coverQueue.shift(); coverInflight++;
    fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent("spotify:track:" + id))
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        if (j && j.thumbnail_url) {
          coverCache[id] = j.thumbnail_url; saveCoverCache();
          document.querySelectorAll(`.cover[data-cid="${id}"]`).forEach(el => { el.innerHTML = coverImg(j.thumbnail_url); });
        }
      })
      .catch(() => {})
      .finally(() => { coverInflight--; pumpCovers(); });
  }
}
function requestCover(el) {
  const id = el.dataset.cid;
  if (!id || el.firstChild || coverTried.has(id)) return;
  coverTried.add(id); coverQueue.push(id); pumpCovers();
}
// Long lists only ask for covers as they scroll into view.
const coverWatcher = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { coverWatcher.unobserve(e.target); requestCover(e.target); }
}), { rootMargin: "200px" });
function hydrateCovers(root, lazy) {
  (root || document).querySelectorAll(".cover[data-cid]").forEach(el => {
    if (el.firstChild) return;
    if (lazy) coverWatcher.observe(el); else requestCover(el);
  });
}
function spotifyTrackUrl(id) { return (COVERS[id] && COVERS[id].u) || `https://open.spotify.com/track/${id}`; }

function showTooltip(e, html) {
  if (tooltip.dataset.html !== html) { tooltip.innerHTML = html; tooltip.dataset.html = html; hydrateCovers(tooltip); }
  tooltip.style.display = "block";
  const w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  tooltip.style.left = Math.max(8, e.clientX + 14 + w > innerWidth ? e.clientX - w - 14 : e.clientX + 14) + "px";
  tooltip.style.top = Math.max(8, Math.min(e.clientY + 14, innerHeight - h - 8)) + "px";
}
function hideTooltip() { tooltip.style.display = "none"; }

// ---- side panel (click-to-open, scrollable, doesn't disappear on mouse move) ----
const sidePanel = document.getElementById("sidePanel");
const panelOverlay = document.getElementById("panelOverlay");
const panelHead = document.getElementById("panelHead");
const panelBody = document.getElementById("panelBody");

let panelReturnFocus = null;
// nav: { back, prev, next } — each { label, go } or null
let panelNav = {};
function openPanel(headHtml, bodyHtml, nav) {
  if (!sidePanel.classList.contains("open")) panelReturnFocus = document.activeElement;
  panelHead.innerHTML = headHtml;
  panelBody.innerHTML = bodyHtml;
  const hadFocus = document.activeElement && document.activeElement.dataset.nav;
  panelNav = nav || {};
  const navBar = document.getElementById("panelNav");
  navBar.innerHTML = panelNav.back
    ? `<button class="btn" data-nav="back">&larr; ${panelNav.back.label}</button>`
    : nav ? `<button class="btn" data-nav="prev" ${panelNav.prev ? "" : "disabled"}>&larr; Previous</button><button class="btn" data-nav="next" ${panelNav.next ? "" : "disabled"}>Next &rarr;</button>` : "";
  hydrateCovers(sidePanel);
  sidePanel.classList.add("open");
  panelOverlay.classList.add("open");
  sidePanel.scrollTop = 0;
  const again = hadFocus && navBar.querySelector(`[data-nav="${hadFocus}"]:not(:disabled)`);
  (again || sidePanel).focus();
  hideTooltip();
}
function closePanel() {
  closeLyrics();
  sidePanel.classList.remove("open");
  panelOverlay.classList.remove("open");
  if (panelReturnFocus && panelReturnFocus.isConnected) panelReturnFocus.focus({ preventScroll: true });
}
document.getElementById("panelClose").addEventListener("click", closePanel);
panelOverlay.addEventListener("click", closePanel);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sidePanel.classList.contains("open")) lyricsOpen() ? closeLyrics() : closePanel(); });
sidePanel.addEventListener("keydown", (e) => { 
  const arrow = { ArrowLeft: "prev", ArrowRight: "next" }[e.key];
  if (arrow && panelNav[arrow]) { e.preventDefault(); panelNav[arrow].go(); return; }
  // keep Tab inside the open panel
  if (e.key !== "Tab") return;
  const f = [...sidePanel.querySelectorAll("button:not(:disabled), a[href], summary, [role='button']")].filter(el => !el.closest("[inert]") && el.offsetParent), first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === sidePanel)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

document.getElementById("panelNav").addEventListener("click", e => {
  const b = e.target.closest("[data-nav]");
  if (b && panelNav[b.dataset.nav]) panelNav[b.dataset.nav].go();
});
// Previous / Next through any list.
function stepper(list, item, go) {
  const i = list.indexOf(item);
  const to = k => (k >= 0 && k < list.length) ? { go: () => go(list[k]) } : null;
  if (i < 0) return { prev: null, next: null };
  return { prev: to(i - 1), next: to(i + 1) };
}

// Spotify's largest cover (640px), so a dragged cover is good quality.
const fullCover = id => (coverUrl(id, true) || "").replace("ab67616d00001e02", "ab67616d0000b273");
const coverFileName = t => `${t.artist} - ${t.track}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) + ".jpg";

// The top of a song's details: a record sleeve in the color of the song's mood.
function songHeadHTML(t, when) {
  const c = (typeof COVERS !== "undefined" && COVERS[t.id]) || null, big = fullCover(t.id), album = c && c.a;
  const cover = listenCoverHTML(t, big ? `<img id="heroCover" src="${esc(big)}" alt="Album cover" title="Click to listen, or drag to save the cover" draggable="true" data-name="${esc(coverFileName(t))}" onerror="this.remove()">` : "");
  const title = `<h2 class="panel-title${t.track.length > 34 ? " long" : ""}" id="panelTitle">${esc(t.track)}</h2>`;
  return `<div class="song-head" style="--mood:${moodColor(t.mood)};--on-mood:${onMood(t.mood)}">
    <div class="head-main">${cover}<div class="head-text"><div class="head-mood">${moodFaceHTML(t.mood, 21)}<strong>${t.mood}</strong></div>
      ${title}<p class="panel-artist">${esc(t.artist)}</p>${album ? `<p class="album-name">${esc(album)}</p>` : ""}</div></div>
    ${when ? `<div class="head-foot">${dateHTML(when)}</div>` : ""}</div>`;
}
panelHead.addEventListener("dragstart", e => {
  if (e.target.id !== "heroCover") return;
  // Chrome and Edge use this to name the dropped file; other browsers pick their own name.
  e.dataTransfer.setData("DownloadURL", `image/jpeg:${e.target.dataset.name.replace(/:/g, " ")}:${e.target.src}`);
  e.dataTransfer.effectAllowed = "copy";
});
// Mood label filled with the mood's color; the two darkest moods take white text.
function moodPill(mood) {
  return `<span class="pill" style="--mood:${moodColor(mood)};--on-mood:${onMood(mood)}">${moodFaceHTML(mood, 21)}${mood}</span>`;
}
const icon = name => `<svg class="icon" aria-hidden="true" width="21" height="21" viewBox="0 0 32 32">${ICONS[name]}</svg>`;
const dateHTML = text => `<span class="date">${icon("calendar")}${text}</span>`;

function panelSongRow(s, idx) {
  return `<button class="song-row" data-song-idx="${idx}">
    ${coverHTML(s.id, 48)}
    <span class="song-info">
      <span class="song-title">${esc(s.track)}</span>
      <span class="song-artist">${esc(s.artist)}</span>
    </span>
    <span class="song-side">${moodPill(s.mood)}${s.time ? `<span class="mono">${s.time}</span>` : ""}</span>
  </button>`;
}

function meterRow(label, value, color, opts = {}) {
  const v = Math.max(0, Math.min(1, value));
  const blocks = v > 0 ? Math.max(1, Math.round(v * 20)) : 0; // the design system's bar: 20 blocks of 5%
  const rowClass = opts.composite ? "panel-meter-row composite" : "panel-meter-row";
  const labelClass = opts.sub ? "panel-meter-label sub" : "panel-meter-label";
  return `<div class="${rowClass}">
    <div class="${labelClass}">${label}</div>
    <div class="panel-meter-bar"><div class="panel-meter-track">${blocks ? `<div class="panel-meter-fill" style="width:${blocks * 5}%;--blocks:${blocks};color:${color}"></div>` : ""}</div></div>
    <div class="panel-meter-value">${v.toFixed(2)}</div>
  </div>`;
}

// A score takes the color of the mood it leans toward: the pole of the mood wheel on its side of the middle.
const mean = f => TRACKS.reduce((a, t) => a + t[f], 0) / TRACKS.length;
const FEATURE_AVG = Object.fromEntries(["energy", "norm_loudness", "norm_tempo", "danceability"].map(f => [f, mean(f)]));
const ENERGY_CENTER = 0.5 + (mean("energy_axis") - 0.5) / 4; // same center the scoring uses
const energyColor = (v, middle) => moodColor(v >= middle ? "Energetic" : "Calm");
const stressColor = v => moodColor(v >= 0.5 ? "Anxious/Sad" : "Happy");
const colorKey = `<div class="color-key">${[["Higher energy", "Energetic"], ["Lower energy", "Calm"], ["Higher stress", "Anxious/Sad"], ["Lower stress", "Happy"]]
  .map(([label, mood]) => `<span>${moodFaceHTML(mood, 21)}${label}</span>`).join("")}</div>`;

// Background notes fold into the information icon at the corner of their box.
const infoNote = (label, text) => `<details class="info"><summary aria-label="${label}">${icon("info")}</summary><div class="info-text">${text}</div></details>`;

function buildBreakdownHtml(t) {
  const part = (name, label, f) => meterRow(icon(name) + label, t[f], energyColor(t[f], FEATURE_AVG[f]), { sub: true });
  const genres = t.genre_has_data || t.genre_flag ? esc(t.genres_raw.split(",").slice(0, 3).join(", ")) : "";
  let html = `<div class="groupbox"><h3 class="groupbox-label">${icon("heartbeat")}Mood breakdown</h3>`
    + infoNote("Color key and genre", colorKey + "<p>" + (t.genre_flag ? `Genre flagged aggressive (${genres}) &mdash; +0.30 nudge applied to Stress axis.`
      : t.genre_has_data ? `Genres: ${genres} &mdash; not in the aggression-flagged list.` : "No genre data available for this track.") + "</p>");
  if (t.scored_mood) html += `<p class="set-by-hand">Mood set by hand to ${t.mood}. The scores below give ${t.scored_mood}.</p>`;
  html += '<div class="panel-meter-group">'
    + meterRow("Energy axis", t.energy_axis, energyColor(t.energy_axis, ENERGY_CENTER), { composite: true })
    + part("flash", "Energy", "energy") + part("sound", "Loudness", "norm_loudness")
    + part("clock", "Tempo", "norm_tempo") + part("dancer", "Danceability", "danceability") + '</div>';
  html += '<div class="panel-meter-group">'
    + meterRow("Stress axis", t.stress_axis, stressColor(t.stress_axis), { composite: true })
    + meterRow(icon("notes") + "Valence (inverted)", 1 - t.valence, stressColor(1 - t.valence), { sub: true });
  html += '</div></div>';
  html += `<div class="groupbox"><h3 class="groupbox-label">${icon("scale")}Scores compared</h3>`
    + infoNote("About the happiness score", "Happiness score = 1 &minus; Stress axis &mdash; energy-independent, so an energetic-happy song and a calm-happy song can score the same.")
    + '<div class="panel-meter-group">'
    + meterRow("Spotify Valence", t.valence, stressColor(1 - t.valence), { composite: true })
    + meterRow("Research Valence", t.research_valence, moodColor(t.scored_mood || t.mood), { composite: true })
    + meterRow("Happiness Score", t.happiness_score, stressColor(1 - t.happiness_score), { composite: true })
    + '</div></div>';
  html += `<div class="groupbox dotted"><h3 class="groupbox-label">${icon("clef")}Key</h3>${keyDetailHTML(t)}</div>`;
  return html;
}

function openSongDetailPanel(t, contextLabel, extra, nav) {
  const meta = contextLabel || t.time || "";
  openPanel(songHeadHTML(t, meta), lyricsButtonHTML() + buildBreakdownHtml(t) + (extra || ""), nav);
  lyricsFollow(t);
}
const niceDay = key => new Date(key + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
// A song plus everything else added the same day. With a list, Previous and Next walk through it.
function openTrack(t, list, onShow) {
  if (onShow) onShow(t);
  const nice = niceDay(t.date);
  const others = (DAILY[t.date] ? DAILY[t.date].songs : []).filter(s => s.track !== t.track || s.artist !== t.artist);
  openSongDetailPanel(t, nice, others.length
    ? `<div class="groupbox"><h3 class="groupbox-label">${icon("calendarHeart")}Also added this day</h3>${others.map(panelSongRow).join("")}</div>` : "",
    list ? stepper(list, t, n => openTrack(n, list, onShow)) : null);
  wireSongRowClicks(panelBody, others, nice, () => openTrack(t, list, onShow), "Back to song");
}

function wireSongRowClicks(container, songsArray, dayLabel, back, backLabel) {
  container.querySelectorAll(".song-row[data-song-idx]").forEach(el => {
    el.addEventListener("click", () => {
      const s = songsArray[parseInt(el.dataset.songIdx, 10)];
      openSongDetailPanel(s, dayLabel, "", back ? { back: { label: backLabel || "Back to day", go: back } } : null);
    });
  });
}

// =================================================================
// TIMELINE VIEW — one screen-wide window onto the playlist, moved with the overview strip
// =================================================================
const DAY = 86400000;
const svg = document.getElementById("chart");
const strip = document.getElementById("overview");
const chartWrap = document.querySelector("#iconView .chart-wrap");
const dayMs = key => Date.parse(key + "T00:00:00Z");
const fmtDay = (ms, opts) => new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

const dates = TRACKS.map(t => new Date(t.datetime));
const minDate = new Date(Math.min(...dates));
const maxDate = new Date(Math.max(...dates));
const firstDay = Math.floor(minDate / DAY) * DAY;
const lastDay = Math.floor(maxDate / DAY) * DAY + DAY; // exclusive end
const allDays = (lastDay - firstDay) / DAY;

// Songs from the same day sit side by side across that day's width, in the order they were added.
const songTime = new Map();
const byDay = {};
TRACKS.forEach(t => (byDay[t.date] = byDay[t.date] || []).push(t));
Object.entries(byDay).forEach(([key, list]) => {
  list.sort((a, b) => a.datetime < b.datetime ? -1 : 1);
  list.forEach((t, i) => songTime.set(t, dayMs(key) + (i + 0.5) / list.length * DAY));
});
const SONGS = [...TRACKS].sort((a, b) => songTime.get(a) - songTime.get(b));

const M = { left: 44, right: 14, top: 26, bottom: 34 };
const plotHeight = Math.round(Math.max(260, Math.min(460, window.innerHeight - 520)));
let spanDays = window.innerWidth <= 900 ? 30 : 90; // days on screen; Infinity shows everything
let viewStart = 0;
let spikeMetric = "research_valence";
let picked = null;  // song under the pointer or keyboard cursor
let points = [];    // what is on screen now: { t, x, y }
const METRIC_LABELS = {
  research_valence: "research valence",
  valence: "Spotify valence",
  happiness_score: "happiness score",
};
const monthlyKey = () => "avg_" + (spikeMetric === "valence" ? "valence" : spikeMetric);
const span = () => Math.min(spanDays, allDays);
const inFilter = t => !moodFilter || t.mood === moodFilter;
function moveTo(ms) { viewStart = Math.max(firstDay, Math.min(lastDay - span() * DAY, ms)); }
moveTo(lastDay); // open on the newest songs

let framePending = false;
function redrawSoon() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => { framePending = false; renderIconChart(); });
}

function renderIconChart() {
  const W = chartWrap.clientWidth;
  if (!W) return;
  const H = plotHeight + M.top + M.bottom, base = M.top + plotHeight;
  const pxDay = (W - M.left - M.right) / span(), end = viewStart + span() * DAY;
  const X = ms => M.left + (ms - viewStart) / DAY * pxDay, Y = v => base - v * plotHeight;
  const face = pxDay < 5 ? 5 : 21;
  svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

  let grid = "", stems = "", faces = "", ticks = "";
  [0, 0.25, 0.5, 0.75, 1].forEach(v => {
    grid += `<line x1="${M.left}" x2="${W - M.right}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? "gridline" : "baseline"}"/>
      <text x="${M.left - 8}" y="${Y(v) + 4}" text-anchor="end" class="axis-label">${v.toFixed(2)}</text>`;
  });

  // Month starts always; weeks too once there is room for them.
  let lastLabel = -Infinity;
  const tick = (ms, label, cls) => {
    const x = X(ms);
    if (x < M.left - 1 || x > W - M.right) return;
    ticks += `<line x1="${x}" x2="${x}" y1="${cls ? M.top : base}" y2="${base + 6}" class="gridline ${cls}"/>`;
    if (x - lastLabel < 58 || x > W - 46) return;
    ticks += `<text x="${x}" y="${base + 22}" class="month-label">${label}</text>`;
    lastLabel = x;
  };
  if (span() <= 45) {
    for (let d = viewStart; d < end; d += DAY) {
      const day = Math.ceil(d / DAY) * DAY, date = new Date(day).getUTCDate();
      if (date === 1 || (date % 7 === 1 && date < 28)) tick(day, fmtDay(day, { month: "short", day: "numeric" }), date === 1 ? "month-start" : "");
    }
  } else {
    const c = new Date(firstDay); c.setUTCDate(1);
    for (; c < end; c.setUTCMonth(c.getUTCMonth() + 1)) tick(+c, fmtDay(+c, { month: "short", year: "2-digit" }), "month-start");
  }

  points = [];
  let onScreen = 0;
  SONGS.forEach(t => {
    const ms = songTime.get(t);
    if (ms < viewStart || ms >= end) return;
    const x = X(ms), y = Y(t[spikeMetric]);
    if (!inFilter(t)) { stems += `<line x1="${x}" x2="${x}" y1="${base}" y2="${y}" stroke="#262626"/>`; return; }
    onScreen++;
    points.push({ t, x, y });
    const color = MOOD_META[t.mood].color;
    stems += `<line x1="${x}" x2="${x}" y1="${base}" y2="${y}" stroke="${color}" stroke-opacity=".4"/>`;
    faces += face === 5 ? `<rect x="${x - 2.5}" y="${y - 2.5}" width="5" height="5" fill="${color}"/>`
      : `<use href="#face-${MOOD_ORDER.indexOf(t.mood)}" x="${Math.round(x - face / 2)}" y="${Math.round(y - face / 2)}"/>`;
  });

  const avg = MONTHLY.map(m => ({ x: X(dayMs(m.month + "-15")), y: Y(m[monthlyKey()]) }));
  const average = document.getElementById("toggleAvg").checked
    ? `<g clip-path="url(#plotClip)"><polyline points="${avg.map(p => p.x + "," + p.y).join(" ")}" class="month-avg-line"/>
        ${avg.map(p => `<rect x="${p.x - 4}" y="${p.y - 4}" width="8" height="8" class="month-avg-dot"/>`).join("")}</g>` : "";

  svg.innerHTML = `<defs><clipPath id="plotClip"><rect x="${M.left}" y="0" width="${W - M.left - M.right}" height="${H}"/></clipPath></defs>
    ${grid}${ticks}<g>${stems}</g>${average}<g>${faces}</g><g id="pickLayer"></g>
    ${onScreen ? "" : `<text x="${W / 2}" y="${M.top + plotHeight / 2}" text-anchor="middle" class="axis-label">No ${moodFilter || ""} songs in these dates</text>`}`;
  if (face > 5) MOOD_ORDER.forEach((m, i) => { const g = moodFaceGroup(m, face); g.id = "face-" + i; g.setAttribute("shape-rendering", "crispEdges"); svg.querySelector("defs").appendChild(g); });
  drawPick();

  document.getElementById("rangeText").textContent =
    `${fmtDay(viewStart, { month: "short", day: "numeric", year: "numeric" })} – ${fmtDay(end - 1, { month: "short", day: "numeric", year: "numeric" })}`;
  document.getElementById("rangeCount").textContent = plural(onScreen, "song");
  document.getElementById("rangeBack").disabled = viewStart <= firstDay;
  document.getElementById("rangeOn").disabled = end >= lastDay;
  document.querySelectorAll("#spanSwitch button").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.span || Infinity) === spanDays));
  renderStrip();
}

// The picked song: full-strength stem, large face with a white edge, always on top.
function drawPick() {
  const layer = document.getElementById("pickLayer");
  const p = picked && points.find(q => q.t === picked);
  if (!layer) return;
  if (!p) { layer.innerHTML = ""; return; }
  const s = 42, y = Math.max(s / 2 + 3, p.y);
  layer.innerHTML = `<line x1="${p.x}" x2="${p.x}" y1="${M.top + plotHeight}" y2="${p.y}" stroke="#f5f5f5" stroke-width="2"/>`;
  const g = moodFaceGroup(p.t.mood, s);
  g.setAttribute("class", "picked-face");
  g.setAttribute("shape-rendering", "crispEdges");
  g.setAttribute("transform", `translate(${Math.round(p.x - s / 2)},${Math.round(y - s / 2)})`);
  layer.appendChild(g);
}
function pick(t) { if (t !== picked) { picked = t; drawPick(); } }

const songTip = t => `<div class="t-body">${coverHTML(t.id, 64)}<div class="t-info">${moodPill(t.mood)}
  <div class="t-track">${esc(t.track)}</div><div class="t-artist">${esc(t.artist)}</div>
  <div class="t-when">${dateHTML(niceDay(t.date))}</div><div class="t-date">${METRIC_LABELS[spikeMetric]} ${t[spikeMetric].toFixed(2)}</div></div></div>`;

// You never have to hit a thin line: the nearest face to the pointer is the one that's picked.
function nearestSong(e, reach) {
  const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  let best = null, bestD = reach * reach;
  points.forEach(p => {
    const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
    if (d < bestD) { best = p.t; bestD = d; }
  });
  return best;
}
let drag = null;
svg.addEventListener("pointerdown", e => { if (e.button === 0) drag = { x: e.clientX, start: viewStart, moved: false }; });
window.addEventListener("pointermove", e => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 6) return;
  drag.moved = true;
  svg.classList.add("dragging");
  pick(null); hideTooltip();
  moveTo(drag.start - dx / ((chartWrap.clientWidth - M.left - M.right) / span()) * DAY);
  redrawSoon();
});
window.addEventListener("pointerup", e => {
  const d = drag;
  drag = null;
  svg.classList.remove("dragging");
  if (!d || d.moved) return;
  const t = nearestSong(e, 48);
  if (t) { pick(t); openFromTimeline(t); }
});
window.addEventListener("pointercancel", () => { drag = null; svg.classList.remove("dragging"); });
svg.addEventListener("pointermove", e => {
  if (drag || e.pointerType === "touch") return;
  const t = nearestSong(e, 48);
  pick(t);
  svg.style.cursor = t ? "pointer" : "";
  if (t) showTooltip(e, songTip(t)); else hideTooltip();
});
svg.addEventListener("pointerleave", () => { if (!drag && document.activeElement !== svg) pick(null); hideTooltip(); });
chartWrap.addEventListener("wheel", e => { // sideways scroll pans; vertical scroll still moves the page
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
  if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
  e.preventDefault();
  hideTooltip();
  moveTo(viewStart + dx / chartWrap.clientWidth * span() * DAY);
  redrawSoon();
}, { passive: false });

function showSong(t) { // bring a song into the window if it is outside it
  const ms = songTime.get(t);
  if (ms < viewStart || ms >= viewStart + span() * DAY) moveTo(ms - span() * DAY / 2);
  picked = t;
  renderIconChart();
}
function openFromTimeline(t) { openTrack(t, SONGS.filter(inFilter), showSong); }
svg.addEventListener("keydown", e => {
  if (e.key === "Enter" && picked) { e.preventDefault(); hideTooltip(); openFromTimeline(picked); return; }
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const list = SONGS.filter(inFilter);
  const i = list.indexOf(picked);
  const next = i < 0 ? (step > 0 ? points[0] : points[points.length - 1] || {}) : { t: list[i + step] };
  if (!next || !next.t) return;
  showSong(next.t);
  document.getElementById("chartStatus").textContent = `${next.t.track}, ${next.t.artist}, ${next.t.mood}, ${niceDay(next.t.date)}`;
  const p = points.find(q => q.t === next.t), r = svg.getBoundingClientRect();
  if (p) showTooltip({ clientX: r.left + p.x + 8, clientY: r.top + p.y }, songTip(p.t));
});
svg.addEventListener("blur", () => { if (!sidePanel.classList.contains("open")) pick(null); hideTooltip(); });

// ---- overview strip: every week of the playlist, with the visible dates framed ----
const WEEKS = [];
SONGS.forEach(t => {
  const w = Math.floor((songTime.get(t) - firstDay) / (7 * DAY));
  const c = WEEKS[w] = WEEKS[w] || {};
  c[t.mood] = (c[t.mood] || 0) + 1;
});
function renderStrip() {
  const W = strip.parentElement.clientWidth, H = 64, bars = 44;
  const X = ms => (ms - firstDay) / (lastDay - firstDay) * W;
  const bw = X(firstDay + 7 * DAY), tallest = 30; // one import day has 164 songs, so bars stop here
  let html = "";
  WEEKS.forEach((c, i) => {
    const total = Object.values(c).reduce((a, b) => a + b, 0), scale = bars / Math.max(tallest, total);
    let y = bars;
    const order = moodFilter ? [moodFilter, ...MOOD_ORDER.filter(m => m !== moodFilter)] : MOOD_ORDER;
    order.forEach(m => {
      if (!c[m]) return;
      const h = c[m] * scale;
      y -= h;
      html += `<rect x="${i * bw}" y="${y}" width="${Math.max(1, bw - 1)}" height="${h}" fill="${!moodFilter || m === moodFilter ? MOOD_META[m].color : "#333"}"/>`;
    });
  });
  let last = -Infinity;
  const c = new Date(firstDay); c.setUTCDate(1); c.setUTCMonth(c.getUTCMonth() + 1);
  for (; c < lastDay; c.setUTCMonth(c.getUTCMonth() + 1)) {
    const x = X(+c), jan = c.getUTCMonth() === 0;
    if (x - last < 52 || x > W - 30) continue;
    html += `<text x="${x}" y="${H - 5}" class="month-label">${fmtDay(+c, jan ? { year: "numeric" } : { month: "short" })}</text>`;
    last = x;
  }
  const a = X(viewStart), b = X(viewStart + span() * DAY);
  html += `<rect x="0" y="0" width="${a}" height="${bars}" class="strip-shade"/><rect x="${b}" y="0" width="${Math.max(0, W - b)}" height="${bars}" class="strip-shade"/>
    <rect x="${a + 1}" y="1" width="${Math.max(6, b - a - 2)}" height="${bars - 2}" class="strip-window"/>`;
  strip.setAttribute("width", W); strip.setAttribute("height", H); strip.setAttribute("viewBox", `0 0 ${W} ${H}`);
  strip.innerHTML = html;
}
let stripGrab = null; // where inside the frame it was grabbed, in ms
const stripMs = e => { const r = strip.getBoundingClientRect(); return firstDay + (e.clientX - r.left) / r.width * (lastDay - firstDay); };
strip.addEventListener("pointerdown", e => {
  const ms = stripMs(e), width = span() * DAY;
  stripGrab = ms >= viewStart && ms <= viewStart + width ? ms - viewStart : width / 2;
  strip.setPointerCapture(e.pointerId);
  moveTo(ms - stripGrab); redrawSoon();
});
strip.addEventListener("pointermove", e => { if (stripGrab !== null) { moveTo(stripMs(e) - stripGrab); redrawSoon(); } });
["pointerup", "pointercancel"].forEach(n => strip.addEventListener(n, () => { stripGrab = null; }));

// ---- controls ----
document.querySelectorAll("#spanSwitch button").forEach(b => b.addEventListener("click", () => {
  const newest = viewStart + span() * DAY >= lastDay - 1; // stay on the newest songs, otherwise keep the middle date
  const mid = viewStart + span() * DAY / 2;
  spanDays = Number(b.dataset.span || Infinity);
  moveTo(newest ? lastDay : mid - span() * DAY / 2);
  renderIconChart();
}));
document.getElementById("rangeBack").addEventListener("click", () => { moveTo(viewStart - span() * DAY); renderIconChart(); });
document.getElementById("rangeOn").addEventListener("click", () => { moveTo(viewStart + span() * DAY); renderIconChart(); });
document.getElementById("toggleAvg").addEventListener("change", renderIconChart);
document.getElementById("metricSelect").addEventListener("change", e => { spikeMetric = e.target.value; renderIconChart(); });
new ResizeObserver(redrawSoon).observe(chartWrap);

// =================================================================
// CALENDAR VIEW — one block per month, one square per day
// =================================================================
const DAY_KEYS = Object.keys(DAILY).sort();
const YEARS = [...new Set(DAY_KEYS.map(k => k.slice(0, 4)))];
let calYear = YEARS[YEARS.length - 1];
const dayInFilter = k => !moodFilter || DAILY[k].mood === moodFilter;

function renderCalendar() {
  document.getElementById("yearSwitch").innerHTML = YEARS.map(y => `<button data-year="${y}" aria-pressed="${y === calYear}">${y}</button>`).join("");
  const grid = document.getElementById("calGrid");
  const months = [...new Set(DAY_KEYS.filter(k => k.startsWith(calYear)).map(k => k.slice(0, 7)))];
  grid.innerHTML = months.map(m => {
    const first = dayMs(m + "-01"), d = new Date(first);
    const length = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    let cells = `<span class="cal-pad" style="grid-column:span ${d.getUTCDay()}"></span>`.repeat(d.getUTCDay() ? 1 : 0), songs = 0;
    for (let n = 1; n <= length; n++) {
      const key = `${m}-${String(n).padStart(2, "0")}`, day = DAILY[key];
      if (!day) { cells += `<span class="cal-day none">${n}</span>`; continue; }
      songs += day.count;
      cells += `<button class="cal-day${dayInFilter(key) ? "" : " off"}" data-day="${key}" tabindex="-1"
        aria-label="${niceDay(key)}, ${day.mood}, ${plural(day.count, "song")}">${moodFaceHTML(day.mood, 21)}<span>${n}</span></button>`;
    }
    const name = fmtDay(first, { month: "long" });
    return `<section class="cal-month"><header><h2>${name}</h2><button class="textlink" data-month="${m}" aria-label="${plural(songs, "song")} in ${name}, show on the timeline">${plural(songs, "song")}</button></header>
      <div class="cal-days"><i>S</i><i>M</i><i>T</i><i>W</i><i>T</i><i>F</i><i>S</i>${cells}</div></section>`;
  }).join("");
  const entry = grid.querySelector("button.cal-day:not(.off)") || grid.querySelector("button.cal-day");
  if (entry) entry.tabIndex = 0; // one Tab stop; arrow keys move between days
}
document.getElementById("yearSwitch").addEventListener("click", e => {
  const y = e.target.dataset.year;
  if (!y) return;
  calYear = y; renderCalendar();
  document.querySelector(`#yearSwitch [data-year="${y}"]`).focus();
});

const calGrid = document.getElementById("calGrid");
const cellOf = e => e.target.closest("button.cal-day");
const dayTip = key => {
  const d = DAILY[key];
  return `${moodPill(d.mood)}<div class="t-track">${niceDay(key)}</div>
    <div class="t-date">${plural(d.count, "song")}, average valence ${d.avg_valence.toFixed(2)}</div>
    ${d.songs.slice(0, 5).map(s => `<div class="t-song-row">${moodFaceHTML(s.mood, 21)}<span>${esc(s.track)}</span></div>`).join("")}
    ${d.count > 5 ? `<div class="t-date">+ ${d.count - 5} more</div>` : ""}`;
};
calGrid.addEventListener("pointermove", e => { const c = cellOf(e); if (c && e.pointerType !== "touch") showTooltip(e, dayTip(c.dataset.day)); else hideTooltip(); });
calGrid.addEventListener("pointerleave", hideTooltip);
calGrid.addEventListener("click", e => {
  const c = cellOf(e), m = e.target.closest("[data-month]");
  if (c) openDay(c.dataset.day);
  else if (m) { // jump from a month to the same month on the timeline
    spanDays = 30; moveTo(dayMs(m.dataset.month + "-01")); setView("icon");
  }
});
calGrid.addEventListener("keydown", e => {
  const c = cellOf(e), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (!c || !step) return;
  e.preventDefault();
  // Next logged day in that direction, at least one step away.
  const target = dayMs(c.dataset.day) + step * DAY, cells = [...calGrid.querySelectorAll("button.cal-day")];
  const next = step > 0 ? cells.find(b => dayMs(b.dataset.day) >= target) : cells.reverse().find(b => dayMs(b.dataset.day) <= target);
  if (next) focusDay(next);
});
function focusDay(cell) {
  calGrid.querySelectorAll('button.cal-day[tabindex="0"]').forEach(b => { b.tabIndex = -1; });
  cell.tabIndex = 0; cell.focus();
}
function openDay(key) {
  closeLyrics();
  const d = DAILY[key], keys = DAY_KEYS.filter(dayInFilter);
  openPanel(`<h2 class="panel-title" id="panelTitle">${niceDay(key)}</h2><p class="panel-meta">${plural(d.count, "song")}, average valence ${d.avg_valence.toFixed(2)}</p>`,
    `<div class="panel-actions">${moodPill(d.mood)}<span class="mono">Day average</span></div>
     <div class="groupbox"><h3 class="groupbox-label">${icon("calendarHeart")}Songs added this day</h3>${d.songs.map(panelSongRow).join("")}</div>`,
    stepper(keys, key, k => {
      if (k.slice(0, 4) !== calYear) { calYear = k.slice(0, 4); renderCalendar(); }
      openDay(k);
    }));
  calGrid.querySelectorAll(".cal-day.current").forEach(b => b.classList.remove("current"));
  const cell = calGrid.querySelector(`[data-day="${key}"]`);
  if (cell) { cell.classList.add("current"); panelReturnFocus = cell; }
  wireSongRowClicks(panelBody, d.songs, niceDay(key), () => openDay(key));
}

// =================================================================
// SONGS VIEW — searchable catalog of every song, covers first
// =================================================================
const PAGE_SIZE = 48;
let songPage = 0, songLayout = "grid";
const songSearch = document.getElementById("songSearch");
const songSort = document.getElementById("songSort");
const songResults = document.getElementById("songResults");
const songPager = document.getElementById("songPager");
const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const searchText = new Map(TRACKS.map(t => [t, plain(t.track + " " + t.artist)]));

function matchingSongs() {
  const words = plain(songSearch.value).split(/\s+/).filter(Boolean);
  const list = TRACKS.filter(t => (!moodFilter || t.mood === moodFilter) && words.every(w => searchText.get(t).includes(w)));
  if (songSort.value === "new") list.reverse();
  if (songSort.value === "intense") list.sort((x, y) => y.intensity - x.intensity);
  return list;
}

function renderSongs() {
  const list = matchingSongs();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  songPage = Math.min(songPage, pages - 1);
  const shown = list.slice(songPage * PAGE_SIZE, (songPage + 1) * PAGE_SIZE);
  const day = t => new Date(t.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  songResults.className = songLayout === "grid" ? "song-grid" : "song-list";
  songResults.innerHTML = shown.map((t, i) => songLayout === "grid"
    ? `<button class="song-card" data-i="${i}" title="${esc(t.track)}&#10;${esc(t.artist)}">${coverHTML(t.id, 300)}
        <span class="card-mood">${moodPill(t.mood)}</span>
        <span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span>${dateHTML(day(t))}</button>`
    : `<button class="song-row" data-i="${i}">${coverHTML(t.id, 48)}
        <span class="song-info"><span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></span>
        <span class="song-side">${moodPill(t.mood)}${dateHTML(day(t))}</span></button>`
  ).join("") || `<div class="empty-state">${icon("searchRemove")}<p>No songs match.</p><button class="btn" id="clearSongs">Clear search and mood</button></div>`;
  songResults.querySelectorAll("[data-i]").forEach(el => el.addEventListener("click", () => openTrack(shown[+el.dataset.i], list)));
  const clear = document.getElementById("clearSongs");
  if (clear) clear.addEventListener("click", () => { songSearch.value = ""; setMood(null); });
  hydrateCovers(songResults, true);

  songPager.innerHTML = pages > 1
    ? `<button class="btn" id="prevPage" ${songPage === 0 ? "disabled" : ""}>Previous</button>
       <span class="mono">Page ${songPage + 1} of ${pages}</span>
       <button class="btn" id="nextPage" ${songPage === pages - 1 ? "disabled" : ""}>Next</button>` : "";
  const go = step => { songPage += step; renderSongs(); document.getElementById("viewSwitch").scrollIntoView(); };
  if (pages > 1) {
    document.getElementById("prevPage").addEventListener("click", () => go(-1));
    document.getElementById("nextPage").addEventListener("click", () => go(1));
  }
  document.getElementById("layoutGrid").setAttribute("aria-pressed", songLayout === "grid");
  document.getElementById("layoutList").setAttribute("aria-pressed", songLayout === "list");
  if (currentView === "songs") updateHead(list.length);
}
songSearch.addEventListener("input", () => { songPage = 0; renderSongs(); });
songSort.addEventListener("change", () => { songPage = 0; renderSongs(); });
document.getElementById("layoutGrid").addEventListener("click", () => { songLayout = "grid"; renderSongs(); });
document.getElementById("layoutList").addEventListener("click", () => { songLayout = "list"; renderSongs(); });

// =================================================================
// VIEW SWITCHING + MOOD FILTER
// =================================================================
const VIEWS = { icon: ["btnIconView", "iconView"], calendar: ["btnCalendarView", "calendarView"], songs: ["btnSongsView", "songsView"],
  docs: ["btnDocsView", "docsView"], weights: ["btnWeightsView", "weightsView"] };
let currentView = "icon";
const moodCounts = {};
TRACKS.forEach(t => { moodCounts[t.mood] = (moodCounts[t.mood] || 0) + 1; });
const plural = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

function updateHead(songCount) {
  const title = document.getElementById("viewTitle"), sub = document.getElementById("viewSub");
  if (currentView === "docs" || currentView === "weights") {
    title.textContent = currentView === "docs" ? "Sources & methodology" : "How it's weighed";
    sub.textContent = "";
    return;
  }
  title.innerHTML = moodFilter ? `${moodFaceHTML(moodFilter, 42)}${moodFilter}` : "All songs";
  const month = d => d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  const days = Object.values(DAILY).filter(d => !moodFilter || d.mood === moodFilter).length;
  const count = currentView === "calendar"
    ? (moodFilter ? `${plural(days, "day")} averaged ${moodFilter}` : `${plural(days, "day")} logged`)
    : plural(currentView === "songs" ? songCount : (moodFilter ? moodCounts[moodFilter] || 0 : TRACKS.length), "song");
  sub.textContent = `${count} · ${month(minDate)} – ${month(maxDate)}`;
}

const stale = { icon: true, calendar: true, songs: true }; // which views need drawing before they are shown
function setView(name) {
  currentView = name;
  Object.entries(VIEWS).forEach(([k, [btn, view]]) => {
    document.getElementById(btn).setAttribute("aria-pressed", k === name);
    document.getElementById(view).style.display = k === name ? "block" : "none";
  });
  updateHead(0);
  if (stale[name] || name === "icon") { stale[name] = false; ({ icon: renderIconChart, calendar: renderCalendar, songs: renderSongs })[name](); }
  else if (name === "songs") updateHead(matchingSongs().length);
}
function setMood(mood) {
  moodFilter = mood;
  songPage = 0;
  document.querySelectorAll("#moodFilter button").forEach(b => b.setAttribute("aria-pressed", (b.dataset.mood || null) === mood));
  stale.icon = stale.calendar = stale.songs = true;
  setView(VIEWS[currentView] && stale[currentView] ? currentView : "icon");
}
Object.entries(VIEWS).forEach(([k, [btn]]) => document.getElementById(btn).addEventListener("click", () => setView(k)));
document.getElementById("brandLink").addEventListener("click", (e) => { e.preventDefault(); currentView = "icon"; setMood(null); });

document.getElementById("moodFilter").innerHTML =
  `<button data-mood=""><span class="mf-name">All songs</span><span class="mono">${TRACKS.length}</span></button>` +
  MOOD_ORDER.map(m => `<button data-mood="${m}" style="--mood:${moodColor(m)};--on-mood:${onMood(m)}">${moodFaceHTML(m, 21)}<span class="mf-name">${m}</span><span class="mono">${moodCounts[m] || 0}</span></button>`).join("");
document.querySelectorAll("#moodFilter button").forEach(b => b.addEventListener("click", () => {
  const m = b.dataset.mood || null;
  setMood(m === moodFilter ? null : m); // pressing the chosen mood again clears it
}));

// =================================================================
// HOW IT'S WEIGHED — pipeline diagram, weight bars, mood wheel
// =================================================================
function renderPipelineDiagram() {
  const stages = [
    { title: "Raw Spotify features", sub: "Energy, Loudness, Tempo, Danceability, Valence, Mode, Key" },
    { title: "Normalize to 0\u20131", sub: "min\u2013max scaling / severity lookup" },
    { title: "Energy axis (0\u20131)", sub: "calm to energetic", mood: "Energetic" },
    { title: "Stress axis (0\u20131)", sub: "happy to anxious/sad", mood: "Anxious/Sad" },
    { title: "Z-score equalize", sub: "corrects for Stress's wider natural spread" },
    { title: "Angle + magnitude", sub: "point re-centered on (0.5, 0.5)" },
    { title: "Mood + Intensity + Research Valence", sub: "all bounded 0\u20131" },
  ];
  const el = document.getElementById("pipelineDiagram");
  let html = "";
  stages.forEach((s, i) => {
    html += `<div class="pipeline-box"${s.mood ? ` style="border-color:${moodColor(s.mood)}"` : ""}><div class="pb-title">${s.title}</div><div class="pb-sub">${s.sub}</div></div>`;
    if (i < stages.length - 1) html += `<div class="pipeline-arrow">&rarr;</div>`;
  });
  el.innerHTML = html;
}

function renderWeightBar(containerId, segments) {
  const el = document.getElementById(containerId);
  el.className = "weight-bar";
  el.innerHTML = segments.map(s =>
    `<div class="weight-bar-seg" style="width:${s.pct}%;background:${s.color}">${s.pct}% ${s.label}</div>`
  ).join("");
}

function renderKeyRangeBar() {
  const el = document.getElementById("keyRangeBar");
  el.style.background = `linear-gradient(to right, ${moodColor("Happy")}, ${moodColor("Anxious/Sad")})`;
  el.innerHTML = `<span class="krb-label left">0.05 (A major)<span> \u2192 1.3% of axis</span></span><span class="krb-label right">0.95 (F / D#/Eb minor)<span> \u2192 23.75% of axis</span></span>`;
}

// The 24 keys, sorted into the mood each one is colored as.
function renderKeyMoods() {
  document.getElementById("keyWheels").innerHTML = fullKeyWheelHTML(1) + fullKeyWheelHTML(0);
  document.getElementById("keyMoods").innerHTML = MOOD_ORDER.map(m => {
    const keys = [1, 0].flatMap(mode => KEY_NAMES_WHEEL.flatMap((k, i) => keyMood(i, mode) === m ? [`${k} ${mode ? "major" : "minor"}`] : []));
    return `<dt>${moodPill(m)}</dt><dd>${keys.join(", ")}</dd>`;
  }).join("");
}

function renderMoodWheelDiagram() {
  const size = 380, cx = size / 2, cy = size / 2, r = 140;
  let html = `<svg width="460" viewBox="-40 0 ${size + 80} ${size}" role="img" aria-label="Mood wheel: energy runs bottom to top, stress left to right">`;
  // each slice in its mood's color
  const sectorMoods = ["Anxious/Sad","Frantic","Energetic","Exuberance","Happy","Contentment","Calm","Depression"];
  const rim = deg => `${cx + r * Math.cos(deg * Math.PI / 180)} ${cy - r * Math.sin(deg * Math.PI / 180)}`;
  sectorMoods.forEach((mood, i) => {
    html += `<path d="M${cx} ${cy}L${rim(i * 45 - 22.5)}A${r} ${r} 0 0 0 ${rim(i * 45 + 22.5)}Z" fill="${moodColor(mood)}" fill-opacity=".28"/>`;
  });
  // axis lines
  html += `<line x1="${cx-r-15}" y1="${cy}" x2="${cx+r+15}" y2="${cy}" stroke="#555555" stroke-width="1"/>`;
  html += `<line x1="${cx}" y1="${cy-r-15}" x2="${cx}" y2="${cy+r+15}" stroke="#555555" stroke-width="1"/>`;
  html += `<text x="${cx+r+18}" y="${cy+4}" font-size="11" fill="#bdbdbd">High stress</text>`;
  html += `<text x="${cx-r-18}" y="${cy+4}" font-size="11" fill="#bdbdbd" text-anchor="end">Low stress</text>`;
  html += `<text x="${cx}" y="${cy-r-20}" font-size="11" fill="#bdbdbd" text-anchor="middle">High energy</text>`;
  html += `<text x="${cx}" y="${cy+r+28}" font-size="11" fill="#bdbdbd" text-anchor="middle">Low energy</text>`;
  // 8 sector divider lines at 22.5, 67.5, ... degrees
  for (let i = 0; i < 8; i++) {
    const angle = (22.5 + i * 45 - 90) * Math.PI / 180;
    const x2 = cx + r * Math.cos(angle), y2 = cy + r * Math.sin(angle);
    html += `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#555555" stroke-width="1" stroke-dasharray="2,3"/>`;
  }
  // mood labels at sector centers (0,45,90...315 degrees, matching MOODS_BY_SECTOR order)
  sectorMoods.forEach((mood, i) => {
    const angle = -(i * 45) * Math.PI / 180; // starts at Stress (right), runs counter-clockwise
    const lx = cx + (r * 0.72) * Math.cos(angle);
    const ly = cy + (r * 0.72) * Math.sin(angle);
    html += `<g transform="translate(${Math.round(lx - 10.5)},${Math.round(ly - 18)})">${moodFaceHTML(mood, 21)}</g><text x="${lx}" y="${ly + 13}" font-size="11" font-weight="700" fill="#f5f5f5" text-anchor="middle">${mood}</text>`;
  });
  // outer circle
  html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#555555" stroke-width="1.5"/>`;
  html += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="#f5f5f5"/>`;
  html += `</svg>`;
  document.getElementById("moodWheelDiagram").innerHTML = html;
}

renderPipelineDiagram();
renderWeightBar("energyWeightBar", [
  { label: "Energy", pct: 45, color: "#FF5E5E" },
  { label: "Loudness", pct: 25, color: "#FF7E7E" },
  { label: "Tempo", pct: 20, color: "#FF9E9E" },
  { label: "Dance", pct: 10, color: "#FFBEBE" },
]);
renderWeightBar("stressWeightBar", [
  { label: "Valence (inv.)", pct: 75, color: "#A98BCF" },
  { label: "Key severity", pct: 25, color: "#C5B1DF" },
]);
renderKeyRangeBar();
renderKeyMoods();
renderMoodWheelDiagram();

// =================================================================
// AT A GLANCE
// =================================================================
const overallAvg = TRACKS.reduce((a, t) => a + t.valence, 0) / TRACKS.length;
const saddest = TRACKS.reduce((a,b) => a.valence < b.valence ? a : b);
const happiest = TRACKS.reduce((a,b) => a.valence > b.valence ? a : b);
const topMood = Object.entries(moodCounts).sort((a,b) => b[1]-a[1])[0][0];
const glanceSong = (label, t, id) => `<div class="mono glance-label">${label}</div>
  <button class="song-row" id="${id}">${coverHTML(t.id, 48)}<span class="song-info"><span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></span></button>`;
document.getElementById("stats").innerHTML = `
  <dl class="props">
    <dt>Songs</dt><dd>${TRACKS.length.toLocaleString("en-US")}</dd>
    <dt>Days logged</dt><dd>${Object.keys(DAILY).length}</dd>
    <dt>Avg valence</dt><dd>${overallAvg.toFixed(3)}</dd>
    <dt>Top mood</dt><dd>${moodFaceHTML(topMood, 21)}${topMood}</dd>
  </dl>
  ${glanceSong("Lowest valence", saddest, "glanceLow")}${glanceSong("Highest valence", happiest, "glanceHigh")}`;
document.getElementById("glanceLow").addEventListener("click", () => openTrack(saddest));
document.getElementById("glanceHigh").addEventListener("click", () => openTrack(happiest));
document.getElementById("brandFace").innerHTML = moodFaceHTML(topMood, 42);
hydrateCovers(document.getElementById("stats"));
document.querySelectorAll("[data-icon]").forEach(el => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
document.querySelector('#moodFilter button[data-mood=""]').setAttribute("aria-pressed", "true");
setView("icon");
