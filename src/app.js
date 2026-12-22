
const svgNS = "http://www.w3.org/2000/svg";
const tooltip = document.getElementById("tooltip");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
let moodFilter = null; // null = every mood

// ---------------------------------------------------------------
// MOOD DEFINITIONS — pixel-art face styles for Thayer's 8 moods
// ---------------------------------------------------------------
const MOOD_ORDER = ["Happy","Exuberance","Energetic","Frantic","Anxious/Sad","Depression","Calm","Contentment"];

const MOOD_META = {
  "Happy":       { color: "#FFD93D", eyebrows: "none",     eyes: "normal",       mouth: "smile" },
  "Exuberance":  { color: "#FF9F40", eyebrows: "raised",    eyes: "wide",         mouth: "bigSmile" },
  "Energetic":   { color: "#FF5E5E", eyebrows: "raised",    eyes: "wide",         mouth: "shoutOpen" },
  "Frantic":     { color: "#E63950", eyebrows: "angry",     eyes: "wide",         mouth: "zigzagSharp" },
  "Anxious/Sad": { color: "#8B5FBF", eyebrows: "sadWorry",  eyes: "worriedSmall", mouth: "wavy" },
  "Depression":  { color: "#4A5FA5", eyebrows: "none",      eyes: "worriedSmall", mouth: "frown" },
  "Calm":        { color: "#5DADE2", eyebrows: "none",      eyes: "chevronSoft",  mouth: "smallSmile" },
  "Contentment": { color: "#58C48A", eyebrows: "none",      eyes: "chevronSoft",  mouth: "smile" },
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

function severityColor(severity) {
  // 0 severity reads green (no negative pull), 1 reads red -- same scale used everywhere else
  return valenceColor(1 - severity);
}

function keyWheelHTML(keyIdx, mode, color) {
  const size = 96, cx = size / 2, cy = size / 2, r = 34;
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const angle = (i * 30 - 90) * Math.PI / 180;
    const tx = cx + r * Math.cos(angle);
    const ty = cy + r * Math.sin(angle);
    const isCurrent = i === keyIdx;
    if (isCurrent) {
      ticks += `<circle cx="${tx}" cy="${ty}" r="7" fill="${color}" stroke="#fff" stroke-width="1.5"/>`;
    } else {
      ticks += `<circle cx="${tx}" cy="${ty}" r="2.5" fill="#555555"/>`;
    }
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#333333" stroke-width="1.5"/>
    ${ticks}
    <text x="${cx}" y="${cy+8}" text-anchor="middle" font-size="24" font-weight="700" fill="${color}">${KEY_NAMES_WHEEL[keyIdx]}</text>
  </svg>`;
}

function keyDetailHTML(t) {
  const color = severityColor(t.key_severity);
  if (t.key === null || t.key === undefined || t.mode === null || t.mode === undefined) {
    const sub = `<div class="key-note-text">Key unknown for this track &mdash; recovered via direct audio-file
      analysis (no catalog key/mode data available), so Stress severity falls back to the dataset's average
      key severity instead of a specific key reading.</div>`;
    const severityMeter = meterRow("Stress severity (fallback avg.)", t.key_severity, color, { composite: true });
    return `<div class="key-detail-row"><div class="key-detail-text"><div class="key-detail-title">Key: Unknown</div>${sub}</div></div>${severityMeter}`;
  }
  const wheel = keyWheelHTML(t.key, t.mode, color);
  const label = t.mode === 1 ? `${t.key_name} major` : `${t.key_name} minor`;
  const blurb = t.mode === 1 ? MAJOR_KEY_BLURBS[t.key] : MINOR_KEY_BLURBS[t.key];
  const sub = `<div class="key-note-text">Schubart (1806): ${blurb}</div>`;
  const severityMeter = meterRow("Stress severity", t.key_severity, color, { composite: true });
  return `<div class="key-detail-row">${wheel}<div class="key-detail-text"><div class="key-detail-title">${label}</div>${sub}</div></div>${severityMeter}`;
}

const EYEBROWS = {
  none: [],
  raised: [[0,1],[0,5]],
  angry: [[0,1],[1,2],[1,4],[0,5]],
  sadWorry: [[1,1],[0,2],[0,4],[1,5]],
};
const EYES = {
  normal: [[2,1],[2,5]],
  wide: [[2,1],[2,2],[2,4],[2,5]],
  worriedSmall: [[3,1],[3,5]],
  chevronSoft: [[2,1],[1,2],[1,4],[2,5]],
};
const MOUTHS = {
  smile: [[4,1],[5,2],[5,3],[5,4],[4,5]],
  bigSmile: [[4,1],[5,1],[5,2],[5,3],[5,4],[5,5],[4,5]],
  shoutOpen: [[4,2],[4,3],[4,4],[5,2],[5,3],[5,4]],
  flat: [[5,2],[5,3],[5,4]],
  frown: [[4,2],[4,3],[4,4],[5,1],[5,5]],
  wavy: [[5,1],[4,2],[5,3],[4,4],[5,5]],
  zigzagSharp: [[4,1],[5,2],[4,3],[5,4],[4,5]],
  smallSmile: [[5,2],[4,3],[5,4]],
};

// Build a <g> pixel-art face for the given mood at (0,0), size x size box.
function moodFaceGroup(mood, size) {
  const meta = MOOD_META[mood] || MOOD_META["Happy"];
  const g = document.createElementNS(svgNS, "g");
  const unit = size / 7;

  const bg = document.createElementNS(svgNS, "rect");
  bg.setAttribute("x", 0); bg.setAttribute("y", 0);
  bg.setAttribute("width", size); bg.setAttribute("height", size);
  bg.setAttribute("fill", meta.color);
  bg.setAttribute("stroke", "#000000");
  bg.setAttribute("stroke-width", Math.max(0.5, size * 0.03));
  g.appendChild(bg);

  const pixels = [
    ...(EYEBROWS[meta.eyebrows] || []),
    ...(EYES[meta.eyes] || []),
    ...(MOUTHS[meta.mouth] || []),
  ];
  pixels.forEach(([row, col]) => {
    const px = document.createElementNS(svgNS, "rect");
    px.setAttribute("x", col * unit);
    px.setAttribute("y", row * unit);
    px.setAttribute("width", unit);
    px.setAttribute("height", unit);
    px.setAttribute("fill", "#141414");
    g.appendChild(px);
  });
  return g;
}

// Small HTML (non-SVG) version for tooltips / legend, built as an inline SVG string
function moodFaceHTML(mood, size) {
  const meta = MOOD_META[mood] || MOOD_META["Happy"];
  const unit = size / 7;
  let rects = `<rect x="0" y="0" width="${size}" height="${size}" fill="${meta.color}" stroke="#000000" stroke-width="${Math.max(0.5,size*0.03)}"/>`;
  const pixels = [
    ...(EYEBROWS[meta.eyebrows] || []),
    ...(EYES[meta.eyes] || []),
    ...(MOUTHS[meta.mouth] || []),
  ];
  pixels.forEach(([row, col]) => {
    rects += `<rect x="${col*unit}" y="${row*unit}" width="${unit}" height="${unit}" fill="#141414"/>`;
  });
  return `<svg class="face" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${rects}</svg>`;
}

function valenceColor(v) {
  const stops = [[0.0,[96,96,96]],[1.0,[245,245,245]]]; // grayscale ramp: chrome stays gray, only faces carry color
  let lo = stops[0], hi = stops[stops.length-1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (v >= stops[i][0] && v <= stops[i+1][0]) { lo = stops[i]; hi = stops[i+1]; break; }
  }
  const t = (v - lo[0]) / (hi[0] - lo[0] || 1);
  const c = lo[1].map((c0, i) => Math.round(c0 + (hi[1][i] - c0) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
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
const panelTitle = document.getElementById("panelTitle");
const panelMeta = document.getElementById("panelMeta");
const panelBody = document.getElementById("panelBody");

let panelReturnFocus = null;
function openPanel(title, meta, bodyHtml) {
  if (!sidePanel.classList.contains("open")) panelReturnFocus = document.activeElement;
  panelTitle.textContent = title;
  panelMeta.innerHTML = meta;
  panelBody.innerHTML = bodyHtml;
  hydrateCovers(sidePanel);
  sidePanel.classList.add("open");
  panelOverlay.classList.add("open");
  sidePanel.scrollTop = 0;
  sidePanel.focus();
  hideTooltip();
}
function closePanel() {
  sidePanel.classList.remove("open");
  panelOverlay.classList.remove("open");
  if (panelReturnFocus && panelReturnFocus.isConnected) panelReturnFocus.focus({ preventScroll: true });
}
document.getElementById("panelClose").addEventListener("click", closePanel);
panelOverlay.addEventListener("click", closePanel);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sidePanel.classList.contains("open")) closePanel(); });
sidePanel.addEventListener("keydown", (e) => { // keep Tab inside the open panel
  if (e.key !== "Tab") return;
  const f = [...sidePanel.querySelectorAll("button, a[href]")], first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === sidePanel)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

function songHeroHTML(t) {
  const c = (typeof COVERS !== "undefined" && COVERS[t.id]) || null;
  return `<div class="panel-hero">${coverHTML(t.id, 300, "cover-lg")}</div>
    <div class="panel-actions">${moodPill(t.mood)}<a class="btn primary" href="${esc(spotifyTrackUrl(t.id))}" target="_blank" rel="noopener">Open in Spotify &nearr;</a></div>
    ${c && c.a ? `<p class="album-name">From <em>${esc(c.a)}</em></p>` : ""}`;
}

function moodPill(mood) { return `<span class="pill">${moodFaceHTML(mood, 14)}${mood}</span>`; }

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
  const pct = Math.round(v * 100);
  const rowClass = opts.composite ? "panel-meter-row composite" : "panel-meter-row";
  const labelClass = opts.sub ? "panel-meter-label sub" : "panel-meter-label";
  return `<div class="${rowClass}">
    <div class="${labelClass}">${label}</div>
    <div class="panel-meter-track"><div class="panel-meter-fill" style="width:${pct}%;background:${color}"></div></div>
    <div class="panel-meter-value">${v.toFixed(2)}</div>
  </div>`;
}

function buildBreakdownHtml(t) {
  let html = '<div class="groupbox"><h3 class="groupbox-label">Mood breakdown</h3>';
  html += '<div class="panel-meter-group">';
  html += meterRow("Energy axis", t.energy_axis, "#f5f5f5", { composite: true });
  html += meterRow("Energy", t.energy, "#8c8c8c", { sub: true });
  html += meterRow("Loudness", t.norm_loudness, "#8c8c8c", { sub: true });
  html += meterRow("Tempo", t.norm_tempo, "#8c8c8c", { sub: true });
  html += meterRow("Danceability", t.danceability, "#8c8c8c", { sub: true });
  html += '</div>';
  html += '<div class="panel-meter-group">';
  html += meterRow("Stress axis", t.stress_axis, "#bdbdbd", { composite: true });
  html += meterRow("Valence (inverted)", 1 - t.valence, "#6e6e6e", { sub: true });
  if (t.genre_flag) {
    html += `<div class="metric-explainer">Genre flagged aggressive (${esc(t.genres_raw.split(",").slice(0,3).join(", "))}) &mdash; +0.30 nudge applied to Stress axis.</div>`;
  } else if (t.genre_has_data) {
    html += `<div class="metric-explainer">Genres: ${esc(t.genres_raw.split(",").slice(0,3).join(", "))} &mdash; not in the aggression-flagged list.</div>`;
  } else {
    html += `<div class="metric-explainer">No genre data available for this track.</div>`;
  }
  html += '</div></div>';
  html += '<div class="groupbox"><h3 class="groupbox-label">Scores compared</h3>';
  html += '<div class="panel-meter-group">';
  html += meterRow("Spotify Valence", t.valence, "#bdbdbd", { composite: true });
  html += meterRow("Research Valence", t.research_valence, "#f5f5f5", { composite: true });
  html += meterRow("Happiness Score", t.happiness_score, valenceColor(t.happiness_score), { composite: true });
  html += '<div class="metric-explainer">Happiness score = 1 &minus; Stress axis &mdash; energy-independent, so an energetic-happy song and a calm-happy song can score the same.</div>';
  html += '</div></div>';
  html += '<div class="groupbox dotted"><h3 class="groupbox-label">Key</h3>';
  html += keyDetailHTML(t) + '</div>';
  return html;
}

function openSongDetailPanel(t, contextLabel, extra) {
  const meta = contextLabel || t.time || "";
  openPanel(t.track, `${esc(t.artist)}${meta ? " &middot; " + meta : ""}`,
    songHeroHTML(t) + buildBreakdownHtml(t) + (extra || ""));
}
const niceDay = key => new Date(key + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
// A song plus everything else added the same day.
function openTrack(t) {
  const nice = niceDay(t.date);
  const others = (DAILY[t.date] ? DAILY[t.date].songs : []).filter(s => s.track !== t.track || s.artist !== t.artist);
  openSongDetailPanel(t, nice, others.length
    ? `<div class="groupbox"><h3 class="groupbox-label">Also added this day</h3>${others.map(panelSongRow).join("")}</div>` : "");
  wireSongRowClicks(panelBody, others, nice);
}

function wireSongRowClicks(container, songsArray, dayLabel) {
  container.querySelectorAll(".song-row[data-song-idx]").forEach(el => {
    el.addEventListener("click", () => {
      const s = songsArray[parseInt(el.dataset.songIdx, 10)];
      openSongDetailPanel(s, dayLabel);
    });
  });
}

// =================================================================
// ICON-AT-TIP VIEW
// =================================================================
const svg = document.getElementById("chart");
const marginLeft = 50, marginRight = 20, marginTop = 30, marginBottom = 40;
const rowHeight = Math.round(Math.max(280, Math.min(480, window.innerHeight - 440)));
const DEFAULT_PX_PER_DAY = 9;

const dates = TRACKS.map(t => new Date(t.datetime));
const minDate = new Date(Math.min(...dates));
const maxDate = new Date(Math.max(...dates));
const totalDays = Math.max(1, (maxDate - minDate) / 86400000);
const chartHeight = rowHeight + marginTop + marginBottom;

let pxPerDay = DEFAULT_PX_PER_DAY;
let spikeMetric = "research_valence";
const METRIC_LABELS = {
  research_valence: "research valence",
  valence: "spotify valence",
  happiness_score: "happiness score",
};
function monthlyMetricKey(metric) {
  if (metric === "valence") return "avg_valence";
  if (metric === "happiness_score") return "avg_happiness_score";
  return "avg_research_valence";
}
let xForDate, yForValence;
function computeScales() {
  xForDate = (d) => marginLeft + ((d - minDate) / 86400000) * pxPerDay;
  yForValence = (v) => marginTop + rowHeight - (v * rowHeight);
}

function renderIconChart() {
  computeScales();
  const chartWidth = Math.ceil(totalDays * pxPerDay) + marginLeft + marginRight;
  svg.setAttribute("width", chartWidth);
  svg.setAttribute("height", chartHeight);
  svg.setAttribute("viewBox", `0 0 ${chartWidth} ${chartHeight}`);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const axisGroup = document.createElementNS(svgNS, "g");
  axisGroup.setAttribute("id", "axisGroup");
  axisGroup.innerHTML = `<rect x="0" y="0" width="${marginLeft - 4}" height="${chartHeight}" class="axis-bg"/>`;

  const baseline = document.createElementNS(svgNS, "line");
  baseline.setAttribute("x1", marginLeft); baseline.setAttribute("x2", chartWidth - marginRight);
  baseline.setAttribute("y1", marginTop + rowHeight); baseline.setAttribute("y2", marginTop + rowHeight);
  baseline.setAttribute("class", "baseline");
  svg.appendChild(baseline);

  [0.25, 0.5, 0.75, 1.0].forEach(v => {
    const gl = document.createElementNS(svgNS, "line");
    gl.setAttribute("x1", marginLeft); gl.setAttribute("x2", chartWidth - marginRight);
    gl.setAttribute("y1", yForValence(v)); gl.setAttribute("y2", yForValence(v));
    gl.setAttribute("class", "gridline");
    svg.appendChild(gl);
    const lbl = document.createElementNS(svgNS, "text");
    lbl.setAttribute("x", marginLeft - 8); lbl.setAttribute("y", yForValence(v) + 4);
    lbl.setAttribute("text-anchor", "end"); lbl.setAttribute("class", "axis-label");
    lbl.textContent = v.toFixed(2);
    axisGroup.appendChild(lbl);
  });

  const minLabelSpacing = 34;
  let lastLabelX = -Infinity;
  let cursor = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  while (cursor <= maxDate) {
    const x = xForDate(cursor);
    if (x >= marginLeft) {
      const tick = document.createElementNS(svgNS, "line");
      tick.setAttribute("x1", x); tick.setAttribute("x2", x);
      tick.setAttribute("y1", marginTop + rowHeight); tick.setAttribute("y2", marginTop + rowHeight + 5);
      tick.setAttribute("class", "gridline");
      svg.appendChild(tick);
      if (x - lastLabelX >= minLabelSpacing) {
        const lbl = document.createElementNS(svgNS, "text");
        lbl.setAttribute("x", x); lbl.setAttribute("y", marginTop + rowHeight + 20);
        lbl.setAttribute("text-anchor", "start"); lbl.setAttribute("class", "month-label");
        lbl.textContent = cursor.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
        svg.appendChild(lbl);
        lastLabelX = x;
      }
    }
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }

  const showFaces = pxPerDay >= 4;
  const faceSize = Math.max(10, Math.min(pxPerDay * 1.6, 20));

  // One drawing per mood, reused for every song.
  const defs = document.createElementNS(svgNS, "defs");
  MOOD_ORDER.forEach(m => { const g = moodFaceGroup(m, faceSize); g.id = "face-" + MOOD_ORDER.indexOf(m); g.setAttribute("shape-rendering", "crispEdges"); defs.appendChild(g); });
  svg.appendChild(defs);

  // Filtered-out songs stay as faint stems behind the chosen mood, for context.
  const ordered = moodFilter ? [...TRACKS.filter(t => t.mood !== moodFilter), ...TRACKS.filter(t => t.mood === moodFilter)] : TRACKS;
  ordered.forEach(t => {
    const off = moodFilter && t.mood !== moodFilter;
    const d = new Date(t.datetime);
    const x = xForDate(d);
    const y = yForValence(t[spikeMetric]);
    const meta = MOOD_META[t.mood] || MOOD_META["Happy"];
    const color = off ? "#2e2e2e" : meta.color;
    const visualWidth = pxPerDay < 3 ? "1" : "1.6";

    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", x); line.setAttribute("x2", x);
    line.setAttribute("y1", marginTop + rowHeight); line.setAttribute("y2", y);
    line.setAttribute("stroke", color); line.setAttribute("stroke-width", visualWidth);
    line.style.pointerEvents = "none";
    svg.appendChild(line);
    if (off) return;

    if (showFaces) {
      const faceG = document.createElementNS(svgNS, "use");
      faceG.setAttribute("href", "#face-" + MOOD_ORDER.indexOf(t.mood));
      faceG.setAttribute("transform", `translate(${x - faceSize/2}, ${y - faceSize - 2})`);
      faceG.style.pointerEvents = "none";
      svg.appendChild(faceG);
    } else {
      const dot = document.createElementNS(svgNS, "rect");
      dot.setAttribute("x", x - 2.5); dot.setAttribute("y", y - 2.5); dot.setAttribute("width", 5); dot.setAttribute("height", 5);
      dot.setAttribute("fill", color);
      dot.style.pointerEvents = "none";
      svg.appendChild(dot);
    }

    const hitWidth = Math.max(8, Math.min(pxPerDay * 0.9, 14));
    const hit = document.createElementNS(svgNS, "line");
    hit.setAttribute("x1", x); hit.setAttribute("x2", x);
    hit.setAttribute("y1", marginTop + rowHeight); hit.setAttribute("y2", marginTop);
    hit.setAttribute("stroke", "transparent"); hit.setAttribute("stroke-width", hitWidth);
    hit.style.cursor = "pointer";
    hit.addEventListener("mouseenter", () => {
      line.setAttribute("stroke-width", "3"); line.setAttribute("stroke", "#ffffff");
    });
    hit.addEventListener("mousemove", (e) => {
      showTooltip(e, `<div class="t-body">
        ${coverHTML(t.id, 64)}
        <div class="t-info">
          ${moodPill(t.mood)}
          <div class="t-track">${esc(t.track)}</div>
          <div class="t-artist">${esc(t.artist)}</div>
          <div class="t-date">${niceDay(t.date)} &middot; ${METRIC_LABELS[spikeMetric]} ${t[spikeMetric].toFixed(2)}</div>
        </div>
      </div>`);
    });
    hit.addEventListener("mouseleave", () => {
      hideTooltip();
      line.setAttribute("stroke-width", visualWidth); line.setAttribute("stroke", color);
    });
    hit.addEventListener("click", () => openTrack(t));
    svg.appendChild(hit);
  });

  const avgGroup = document.createElementNS(svgNS, "g");
  avgGroup.setAttribute("id", "avgGroup");
  const pathPts = MONTHLY.map(m => {
    const [y, mo] = m.month.split("-").map(Number);
    const mid = new Date(y, mo - 1, 15);
    return { x: xForDate(mid), y: yForValence(m[monthlyMetricKey(spikeMetric)]), m };
  });
  let pathD = "";
  pathPts.forEach((p, i) => { pathD += (i === 0 ? "M" : "L") + p.x + "," + p.y + " "; });
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", pathD); path.setAttribute("class", "month-avg-line");
  avgGroup.appendChild(path);
  pathPts.forEach(p => {
    const dot = document.createElementNS(svgNS, "circle");
    dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); dot.setAttribute("r", 4.5);
    dot.setAttribute("fill", valenceColor(p.m[monthlyMetricKey(spikeMetric)])); dot.setAttribute("class", "month-avg-dot");
    dot.addEventListener("mousemove", (e) => {
      const [yy, mm] = p.m.month.split("-").map(Number);
      const niceMonth = new Date(yy, mm - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
      showTooltip(e, `<div class="t-track">${niceMonth}</div><div class="t-date">Monthly average</div><div class="t-mood" >${METRIC_LABELS[spikeMetric]} ${p.m[monthlyMetricKey(spikeMetric)].toFixed(3)} <span style="color:var(--muted)">(valence ${p.m.avg_valence.toFixed(3)})</span></div>`);
    });
    dot.addEventListener("mouseleave", hideTooltip);
    avgGroup.appendChild(dot);
  });
  svg.appendChild(avgGroup);
  svg.appendChild(axisGroup);
  pinAxis();
  avgGroup.style.display = document.getElementById("toggleAvg").checked ? "block" : "none";
}

// The value scale stays in view while the timeline scrolls sideways.
function pinAxis() {
  const g = document.getElementById("axisGroup");
  if (g) g.setAttribute("transform", `translate(${Math.max(0, document.querySelector("#iconView .chart-wrap").scrollLeft - 16)}, 0)`);
}
document.querySelector("#iconView .chart-wrap").addEventListener("scroll", pinAxis, { passive: true });
renderIconChart();
document.getElementById("toggleAvg").addEventListener("change", (e) => {
  const avgGroup = document.getElementById("avgGroup");
  if (avgGroup) avgGroup.style.display = e.target.checked ? "block" : "none";
});
document.getElementById("metricSelect").addEventListener("change", (e) => {
  spikeMetric = e.target.value;
  renderIconChart();
  updateRangeLabel();
});

const zoomSlider = document.getElementById("zoomSlider");
const chartWrap = document.querySelector("#iconView .chart-wrap");
function setZoom(newPxPerDay, opts = {}) {
  newPxPerDay = Math.min(30, Math.max(opts.scrollToStart ? 0.3 : 1, newPxPerDay));
  const oldPx = pxPerDay;
  pxPerDay = newPxPerDay;
  zoomSlider.value = pxPerDay;
  const mid = (chartWrap.scrollLeft + chartWrap.clientWidth / 2 - marginLeft) / oldPx; // keep the same date centred
  renderIconChart();
  chartWrap.scrollLeft = opts.scrollToStart ? 0 : mid * pxPerDay + marginLeft - chartWrap.clientWidth / 2;
}
zoomSlider.addEventListener("input", (e) => setZoom(parseFloat(e.target.value)));
document.getElementById("zoomIn").addEventListener("click", () => setZoom(pxPerDay + 2));
document.getElementById("zoomOut").addEventListener("click", () => setZoom(pxPerDay - 2));
document.getElementById("zoomReset").addEventListener("click", () => setZoom(DEFAULT_PX_PER_DAY));
document.getElementById("zoomFit").addEventListener("click", () => {
  const available = chartWrap.clientWidth - marginLeft - marginRight - 32;
  const fitPxPerDay = Math.max(0.3, available / totalDays);
  setZoom(fitPxPerDay, { scrollToStart: true });
  zoomSlider.min = Math.min(1, fitPxPerDay);
});

function updateRangeLabel() {
  const metricDesc = {
    research_valence: "research valence (0=Anxious/Sad, 1=Happy)",
    valence: "Spotify valence (0=negative, 1=positive)",
    happiness_score: "happiness score (0=sad/anxious, 1=happy, energy-independent)",
  };
  document.getElementById("rangeLabel").textContent =
    `Height is ${metricDesc[spikeMetric]}. Scroll sideways for the full timeline, or pick a song for its breakdown.`;
}
updateRangeLabel();

// =================================================================
// CALENDAR GRID VIEW
// =================================================================
function renderCalendar() {
  const calGrid = document.getElementById("calGrid");
  const calMonthLabels = document.getElementById("calMonthLabels");
  calGrid.innerHTML = "";
  calMonthLabels.innerHTML = "";

  // Work entirely in UTC to match how days were bucketed server-side.
  const start = new Date(Date.UTC(minDate.getUTCFullYear(), minDate.getUTCMonth(), minDate.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const end = new Date(Date.UTC(maxDate.getUTCFullYear(), maxDate.getUTCMonth(), maxDate.getUTCDate()));
  end.setUTCDate(end.getUTCDate() + (6 - end.getUTCDay()));

  const totalWeeks = Math.round((end - start) / (7 * 86400000)) + 1;
  calGrid.style.gridTemplateColumns = `repeat(${totalWeeks}, 18px)`;
  calMonthLabels.style.gridTemplateColumns = `repeat(${totalWeeks}, 18px)`;

  let cursor = new Date(start);
  let lastMonth = -1;
  for (let w = 0; w < totalWeeks; w++) {
    const weekDiv = document.createElement("div");
    weekDiv.className = "cal-week";

    if (cursor.getUTCMonth() !== lastMonth) {
      const lbl = document.createElement("div");
      lbl.className = "cal-month-label";
      lbl.textContent = cursor.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
      lbl.style.gridColumnStart = w + 1;
      calMonthLabels.appendChild(lbl);
      lastMonth = cursor.getUTCMonth();
    }

    for (let d = 0; d < 7; d++) {
      const dayKey = cursor.toISOString().slice(0, 10);
      const dayData = (cursor >= start && cursor <= end) ? DAILY[dayKey] : null;
      const cell = document.createElement(dayData ? "button" : "div");

      if (dayData) {
        cell.className = "cal-cell" + (moodFilter && dayData.mood !== moodFilter ? " off" : "");
        cell.innerHTML = moodFaceHTML(dayData.mood, 18);
        const niceDate = niceDay(dayKey);
        const daySub = `${dayData.count} song${dayData.count > 1 ? "s" : ""} &middot; avg valence ${dayData.avg_valence.toFixed(2)}`;
        cell.setAttribute("aria-label", `${niceDate}, ${dayData.mood}, ${dayData.count} song${dayData.count > 1 ? "s" : ""}`);
        cell.addEventListener("mousemove", (e) => {
          const rows = dayData.songs.slice(0, 5).map(s => `<div class="t-song-row">${moodFaceHTML(s.mood, 16)}<span>${esc(s.track)}</span></div>`).join("");
          showTooltip(e, `${moodPill(dayData.mood)}
            <div class="t-track">${niceDate}</div><div class="t-date">${daySub}</div>${rows}
            ${dayData.count > 5 ? `<div class="t-date">+ ${dayData.count - 5} more</div>` : ""}`);
        });
        cell.addEventListener("mouseleave", hideTooltip);
        cell.addEventListener("click", () => {
          openPanel(niceDate, daySub, `<div class="panel-actions">${moodPill(dayData.mood)}<span class="mono">Day average</span></div>
            <div class="groupbox"><h3 class="groupbox-label">Songs added this day</h3>${dayData.songs.map(panelSongRow).join("")}</div>`);
          wireSongRowClicks(panelBody, dayData.songs, niceDate);
        });
      } else {
        cell.className = "cal-cell empty";
      }
      weekDiv.appendChild(cell);
      cursor = new Date(cursor.getTime() + 86400000);
    }
    calGrid.appendChild(weekDiv);
  }

  document.getElementById("calRangeLabel").textContent =
    "Each face is one day's average mood. Columns are weeks, Sunday at the top.";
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
    ? `<button class="song-card" data-i="${i}">${coverHTML(t.id, 300)}
        <span class="card-meta">${moodPill(t.mood)}<span class="mono">${day(t)}</span></span>
        <span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></button>`
    : `<button class="song-row" data-i="${i}">${coverHTML(t.id, 48)}
        <span class="song-info"><span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></span>
        <span class="song-side">${moodPill(t.mood)}<span class="mono">${day(t)}</span></span></button>`
  ).join("") || `<div class="empty-state"><p>No songs match.</p><button class="btn" id="clearSongs">Clear search and mood</button></div>`;
  songResults.querySelectorAll("[data-i]").forEach(el => el.addEventListener("click", () => openTrack(shown[+el.dataset.i])));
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
  title.innerHTML = moodFilter ? `${moodFaceHTML(moodFilter, 48)}${moodFilter}` : "All songs";
  const month = d => d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  const days = Object.values(DAILY).filter(d => !moodFilter || d.mood === moodFilter).length;
  const count = currentView === "calendar"
    ? (moodFilter ? `${plural(days, "day")} averaged ${moodFilter}` : `${plural(days, "day")} logged`)
    : plural(currentView === "songs" ? songCount : (moodFilter ? moodCounts[moodFilter] || 0 : TRACKS.length), "song");
  sub.textContent = `${count} · ${month(minDate)} – ${month(maxDate)}`;
}

const stale = { icon: false, calendar: true, songs: true }; // which views need drawing before they are shown
function setView(name) {
  currentView = name;
  Object.entries(VIEWS).forEach(([k, [btn, view]]) => {
    document.getElementById(btn).setAttribute("aria-pressed", k === name);
    document.getElementById(view).style.display = k === name ? "block" : "none";
  });
  updateHead(0);
  if (stale[name]) { stale[name] = false; ({ icon: renderIconChart, calendar: renderCalendar, songs: renderSongs })[name](); }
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
  MOOD_ORDER.map(m => `<button data-mood="${m}">${moodFaceHTML(m, 21)}<span class="mf-name">${m}</span><span class="mono">${moodCounts[m] || 0}</span></button>`).join("");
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
    { title: "Energy axis (0\u20131)", sub: "+" },
    { title: "Stress axis (0\u20131)", sub: "" },
    { title: "Z-score equalize", sub: "corrects for Stress's wider natural spread" },
    { title: "Angle + magnitude", sub: "point re-centered on (0.5, 0.5)" },
    { title: "Mood + Intensity + Research Valence", sub: "all bounded 0\u20131" },
  ];
  const el = document.getElementById("pipelineDiagram");
  let html = "";
  stages.forEach((s, i) => {
    html += `<div class="pipeline-box"><div class="pb-title">${s.title}</div><div class="pb-sub">${s.sub}</div></div>`;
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
  const stops = [];
  for (let i = 0; i <= 20; i++) {
    const sev = i / 20;
    stops.push(`${valenceColor(1 - sev)} ${i * 5}%`);
  }
  el.style.background = `linear-gradient(to right, ${stops.join(",")})`;
  el.innerHTML = `<span class="krb-label left">0.05 (A major) \u2192 1.3% of axis</span><span class="krb-label right">0.95 (F / D#/Eb minor) \u2192 23.75% of axis</span>`;
}

function renderMoodWheelDiagram() {
  const size = 380, cx = size / 2, cy = size / 2, r = 140;
  let html = `<svg width="460" viewBox="-40 0 ${size + 80} ${size}" role="img" aria-label="Mood wheel: energy runs bottom to top, stress left to right">`;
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
  const sectorMoods = ["Anxious/Sad","Frantic","Energetic","Exuberance","Happy","Contentment","Calm","Depression"];
  sectorMoods.forEach((mood, i) => {
    const angle = -(i * 45) * Math.PI / 180; // starts at Stress (right), runs counter-clockwise
    const lx = cx + (r * 0.72) * Math.cos(angle);
    const ly = cy + (r * 0.72) * Math.sin(angle);
    html += `<g transform="translate(${lx - 9},${ly - 15})">${moodFaceHTML(mood, 18)}</g><text x="${lx}" y="${ly + 13}" font-size="11" font-weight="700" fill="#f5f5f5" text-anchor="middle">${mood}</text>`;
  });
  // outer circle
  html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#555555" stroke-width="1.5"/>`;
  html += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="#f5f5f5"/>`;
  html += `</svg>`;
  document.getElementById("moodWheelDiagram").innerHTML = html;
}

renderPipelineDiagram();
renderWeightBar("energyWeightBar", [
  { label: "Energy", pct: 45, color: "#f5f5f5" },
  { label: "Loudness", pct: 25, color: "#d4d4d4" },
  { label: "Tempo", pct: 20, color: "#b0b0b0" },
  { label: "Danceability", pct: 10, color: "#8c8c8c" },
]);
renderWeightBar("stressWeightBar", [
  { label: "Valence (inv.)", pct: 75, color: "#bdbdbd" },
  { label: "Key severity", pct: 25, color: "#6e6e6e" },
]);
renderKeyRangeBar();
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
    <dt>Top mood</dt><dd>${moodFaceHTML(topMood, 16)}${topMood}</dd>
  </dl>
  ${glanceSong("Lowest valence", saddest, "glanceLow")}${glanceSong("Highest valence", happiest, "glanceHigh")}`;
document.getElementById("glanceLow").addEventListener("click", () => openTrack(saddest));
document.getElementById("glanceHigh").addEventListener("click", () => openTrack(happiest));
document.getElementById("brandFace").innerHTML = moodFaceHTML(topMood, 28);
hydrateCovers(document.getElementById("stats"));
document.querySelector('#moodFilter button[data-mood=""]').setAttribute("aria-pressed", "true");
setView("icon");
