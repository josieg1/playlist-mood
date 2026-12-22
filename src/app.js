
const svgNS = "http://www.w3.org/2000/svg";
const tooltip = document.getElementById("tooltip");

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
  bg.setAttribute("rx", Math.max(1, size*0.1));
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
  let rects = `<rect x="0" y="0" width="${size}" height="${size}" rx="${Math.max(1, size*0.1)}" fill="${meta.color}" stroke="#000000" stroke-width="${Math.max(0.5,size*0.03)}"/>`;
  const pixels = [
    ...(EYEBROWS[meta.eyebrows] || []),
    ...(EYES[meta.eyes] || []),
    ...(MOUTHS[meta.mouth] || []),
  ];
  pixels.forEach(([row, col]) => {
    rects += `<rect x="${col*unit}" y="${row*unit}" width="${unit}" height="${unit}" fill="#141414"/>`;
  });
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${rects}</svg>`;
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
  const style = `--cs:${size}px`;
  return `<img class="cover ${cls || ""}${url ? "" : " empty"}" style="${style}" data-cid="${id || ""}" alt="" loading="lazy" onerror="this.removeAttribute('src');this.classList.add('empty')" ${url ? `src="${url}"` : ""}>`;
}
const coverQueue = []; let coverInflight = 0; const coverTried = new Set();
function pumpCovers() {
  while (coverInflight < 4 && coverQueue.length) {
    const id = coverQueue.shift(); coverInflight++;
    fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent("spotify:track:" + id))
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        if (j && j.thumbnail_url) {
          coverCache[id] = j.thumbnail_url; saveCoverCache();
          document.querySelectorAll(`img.cover[data-cid="${id}"]`).forEach(img => { img.src = j.thumbnail_url; img.classList.remove("empty"); });
        }
      })
      .catch(() => {})
      .finally(() => { coverInflight--; pumpCovers(); });
  }
}
function hydrateCovers(root) {
  (root || document).querySelectorAll("img.cover.empty[data-cid]").forEach(img => {
    const id = img.dataset.cid;
    if (!id || coverTried.has(id)) return;
    const u = coverUrl(id, true);
    if (u) { img.src = u; img.classList.remove("empty"); return; }
    coverTried.add(id); coverQueue.push(id);
  });
  pumpCovers();
}
function spotifyTrackUrl(id) { return (COVERS[id] && COVERS[id].u) || `https://open.spotify.com/track/${id}`; }

function showTooltip(e, html, borderColor) {
  tooltip.style.display = "block";
  tooltip.style.left = (e.clientX + 14) + "px";
  tooltip.style.top = (e.clientY + 14) + "px";
  tooltip.style.borderLeftColor = borderColor || "#f5f5f5";
  tooltip.innerHTML = html;
  hydrateCovers(tooltip);
}
function hideTooltip() { tooltip.style.display = "none"; }

// ---- side panel (click-to-open, scrollable, doesn't disappear on mouse move) ----
const sidePanel = document.getElementById("sidePanel");
const panelOverlay = document.getElementById("panelOverlay");
const panelTitle = document.getElementById("panelTitle");
const panelMeta = document.getElementById("panelMeta");
const panelBody = document.getElementById("panelBody");

function openPanel(title, meta, bodyHtml) {
  panelTitle.textContent = title;
  panelMeta.innerHTML = meta;
  panelBody.innerHTML = bodyHtml;
  hydrateCovers(sidePanel);
  sidePanel.classList.add("open");
  panelOverlay.classList.add("open");
  hideTooltip();
}
function closePanel() {
  sidePanel.classList.remove("open");
  panelOverlay.classList.remove("open");
}
document.getElementById("panelClose").addEventListener("click", closePanel);
panelOverlay.addEventListener("click", closePanel);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });

function songHeroHTML(t) {
  const c = (typeof COVERS !== "undefined" && COVERS[t.id]) || null;
  return `<div class="panel-hero">${coverHTML(t.id, 96, "cover-lg")}
      <div class="panel-links">${c && c.a ? `<span class="album-name">${c.a}</span>` : ""}<a href="${spotifyTrackUrl(t.id)}" target="_blank" rel="noopener">Open in Spotify &nearr;</a></div>
    </div>`;
}

function panelSongRow(s, idx) {
  const color = (MOOD_META[s.mood] || MOOD_META["Happy"]).color;
  return `<div class="panel-song-row clickable" data-song-idx="${idx}">
    ${coverHTML(s.id, 40)}
    <div class="panel-song-info">
      <div class="panel-song-title">${s.track}</div>
      <div class="panel-song-artist">${s.artist}</div>
      <div class="panel-song-mood" style="color:${color}">${s.time ? s.time + " &middot; " : ""}${s.mood}${s.research_valence !== undefined ? " &middot; RV " + s.research_valence.toFixed(2) : ""}</div>
    </div>
    ${moodFaceHTML(s.mood, 30)}
  </div>`;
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
  let html = '<div class="panel-section-label">Mood breakdown</div>';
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
    html += `<div class="metric-explainer" style="color:#e63950;">Genre flagged aggressive (${t.genres_raw.split(",").slice(0,3).join(", ")}) &mdash; +0.30 nudge applied to Stress axis.</div>`;
  } else if (t.genre_has_data) {
    html += `<div class="metric-explainer">Genres: ${t.genres_raw.split(",").slice(0,3).join(", ")} &mdash; not in the aggression-flagged list.</div>`;
  } else {
    html += `<div class="metric-explainer">No genre data available for this track.</div>`;
  }
  html += '</div>';
  html += '<div class="panel-section-label">Metrics compared</div>';
  html += '<div class="panel-meter-group">';
  html += meterRow("Spotify Valence", t.valence, "#bdbdbd", { composite: true });
  html += meterRow("Research Valence", t.research_valence, "#f5f5f5", { composite: true });
  html += meterRow("Happiness Score", t.happiness_score, valenceColor(t.happiness_score), { composite: true });
  html += '<div class="metric-explainer">Happiness score = 1 &minus; Stress axis &mdash; energy-independent, so an energetic-happy song and a calm-happy song can score the same.</div>';
  html += '</div>';
  html += '<div class="panel-section-label">Key</div>';
  html += keyDetailHTML(t);
  return html;
}

function openSongDetailPanel(t, contextLabel) {
  const color = (MOOD_META[t.mood] || MOOD_META["Happy"]).color;
  const meta = contextLabel || (t.time ? t.time : "");
  openPanel(
    t.track,
    `${t.artist}${meta ? " &middot; " + meta : ""}`,
    `${songHeroHTML(t)}
    <div class="panel-mood-row">${moodFaceHTML(t.mood, 40)}
      <div><div class="panel-mood-name" style="color:${color}">${t.mood}</div>
      <div class="panel-mood-sub">Research valence ${t.research_valence.toFixed(2)} <span style="opacity:0.7">(Spotify ${t.valence.toFixed(2)})</span></div></div>
    </div>
    ${buildBreakdownHtml(t)}`
  );
}

function wireSongRowClicks(container, songsArray, dayLabel) {
  container.querySelectorAll(".panel-song-row[data-song-idx]").forEach(el => {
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
const rowHeight = 320;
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
    svg.appendChild(lbl);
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

  TRACKS.forEach(t => {
    const d = new Date(t.datetime);
    const x = xForDate(d);
    const y = yForValence(t[spikeMetric]);
    const meta = MOOD_META[t.mood] || MOOD_META["Happy"];
    const color = meta.color;
    const visualWidth = pxPerDay < 3 ? "1" : "1.6";

    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", x); line.setAttribute("x2", x);
    line.setAttribute("y1", marginTop + rowHeight); line.setAttribute("y2", y);
    line.setAttribute("stroke", color); line.setAttribute("stroke-width", visualWidth);
    line.style.pointerEvents = "none";
    svg.appendChild(line);

    if (showFaces) {
      const faceG = moodFaceGroup(t.mood, faceSize);
      faceG.setAttribute("transform", `translate(${x - faceSize/2}, ${y - faceSize - 2})`);
      faceG.style.pointerEvents = "none";
      svg.appendChild(faceG);
    } else {
      const dot = document.createElementNS(svgNS, "circle");
      dot.setAttribute("cx", x); dot.setAttribute("cy", y); dot.setAttribute("r", 2.5);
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
      line.style.filter = `drop-shadow(0 0 4px ${color})`;
    });
    hit.addEventListener("mousemove", (e) => {
      const niceDate = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
      showTooltip(e, `<div class="t-body">
        ${coverHTML(t.id, 56)}
        <div class="t-info">
          <div class="t-track">${t.track}</div>
          <div class="t-artist">${t.artist}</div>
          <div class="t-date">${niceDate}</div>
          <div class="t-mood" style="color:${color}">${t.mood} &middot; ${METRIC_LABELS[spikeMetric]} ${t[spikeMetric].toFixed(2)} <span style="color:var(--muted)">(valence ${t.valence.toFixed(2)}, happy ${t.happiness_score.toFixed(2)})</span></div>
        </div>
        ${moodFaceHTML(t.mood, 46)}
      </div>`, color);
    });
    hit.addEventListener("mouseleave", () => {
      hideTooltip();
      line.setAttribute("stroke-width", visualWidth); line.setAttribute("stroke", color);
      line.style.filter = "none";
    });
    hit.addEventListener("click", () => {
      const niceDate = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
      const dayKey = t.date;
      const dayData = DAILY[dayKey];
      const others = dayData ? dayData.songs.filter(s => s.track !== t.track || s.artist !== t.artist) : [];
      let extra = "";
      if (others.length > 0) {
        extra = `<div class="panel-section-label">Also added ${niceDate}</div>` +
          others.map((s, i) => panelSongRow(s, i)).join("");
      }
      openPanel(
        t.track,
        `${t.artist} &middot; ${niceDate}`,
        `${songHeroHTML(t)}
        <div class="panel-mood-row">${moodFaceHTML(t.mood, 40)}
          <div><div class="panel-mood-name" style="color:${color}">${t.mood}</div>
          <div class="panel-mood-sub">Research valence ${t.research_valence.toFixed(2)} <span style="opacity:0.7">(Spotify ${t.valence.toFixed(2)})</span></div></div>
        </div>
        ${buildBreakdownHtml(t)}
        ${extra}`
      );
      if (others.length > 0) wireSongRowClicks(panelBody, others, niceDate);
    });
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
      const dotColor = valenceColor(p.m[monthlyMetricKey(spikeMetric)]);
      const [yy, mm] = p.m.month.split("-").map(Number);
      const niceMonth = new Date(yy, mm - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
      showTooltip(e, `<div class="t-track">${niceMonth}</div><div class="t-date">Monthly average</div><div class="t-mood" style="color:${dotColor}">${METRIC_LABELS[spikeMetric]} ${p.m[monthlyMetricKey(spikeMetric)].toFixed(3)} <span style="color:var(--muted)">(valence ${p.m.avg_valence.toFixed(3)})</span></div>`, dotColor);
    });
    dot.addEventListener("mouseleave", hideTooltip);
    avgGroup.appendChild(dot);
  });
  svg.appendChild(avgGroup);
  avgGroup.style.display = document.getElementById("toggleAvg").checked ? "block" : "none";
}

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
  newPxPerDay = Math.min(30, Math.max(1, newPxPerDay));
  pxPerDay = newPxPerDay;
  zoomSlider.value = pxPerDay;
  renderIconChart();
  if (opts.scrollToStart) chartWrap.scrollLeft = 0;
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
    `${minDate.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} — ${maxDate.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} · height = ${metricDesc[spikeMetric]} · scroll to see full timeline`;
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
  calGrid.style.gridTemplateColumns = `repeat(${totalWeeks}, 15px)`;
  calMonthLabels.style.gridTemplateColumns = `repeat(${totalWeeks}, 15px)`;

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
      const cell = document.createElement("div");
      const dayData = (cursor >= start && cursor <= end) ? DAILY[dayKey] : null;

      if (dayData) {
        cell.className = "cal-cell";
        cell.innerHTML = moodFaceHTML(dayData.mood, 15);
        const meta = MOOD_META[dayData.mood];
        const niceDate = new Date(dayKey + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
        cell.addEventListener("mousemove", (e) => {
          let songRows = dayData.songs.slice(0, 6).map(s => {
            return `<div class="t-song-row">${coverHTML(s.id, 26)}${moodFaceHTML(s.mood, 18)}
              <div><div class="t-song-title">${s.track}</div><div class="t-song-artist">${s.artist} &middot; ${s.mood}</div></div>
              <div class="t-song-time">${s.time}</div>
            </div>`;
          }).join("");
          const hint = dayData.count > 6
            ? `<div class="t-hint">+ ${dayData.count - 6} more &middot; click to view full list</div>`
            : `<div class="t-hint">Click to open in side panel</div>`;
          showTooltip(e, `<div class="t-body">
            <div class="t-info">
              <div class="t-track">${niceDate}</div>
              <div class="t-mood" style="color:${meta.color}">${dayData.mood} &middot; ${dayData.count} song${dayData.count > 1 ? "s" : ""} &middot; avg valence ${dayData.avg_valence.toFixed(2)}</div>
              <div class="t-songlist">${songRows}</div>
              ${hint}
            </div>
          </div>`, meta.color);
        });
        cell.addEventListener("mouseleave", hideTooltip);
        cell.addEventListener("click", () => {
          const bodyHtml = dayData.songs.map((s, i) => panelSongRow(s, i)).join("");
          openPanel(
            niceDate,
            `${dayData.mood} &middot; ${dayData.count} song${dayData.count > 1 ? "s" : ""} &middot; avg valence ${dayData.avg_valence.toFixed(2)}`,
            `<div class="panel-mood-row">${moodFaceHTML(dayData.mood, 40)}
              <div><div class="panel-mood-name" style="color:${meta.color}">${dayData.mood}</div>
              <div class="panel-mood-sub">Day average across ${dayData.count} song${dayData.count > 1 ? "s" : ""}</div></div>
            </div>
            <div class="panel-section-label">Songs added this day &middot; click a song for its full breakdown</div>
            ${bodyHtml}`
          );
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
    `${minDate.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} — ${maxDate.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} · each cell = that day's average mood`;
}

let calendarRendered = false;

// =================================================================
// VIEW SWITCHING
// =================================================================
const btnIcon = document.getElementById("btnIconView");
const btnCal = document.getElementById("btnCalendarView");
const btnDocs = document.getElementById("btnDocsView");
const btnWeights = document.getElementById("btnWeightsView");
const iconView = document.getElementById("iconView");
const calendarView = document.getElementById("calendarView");
const docsView = document.getElementById("docsView");
const weightsView = document.getElementById("weightsView");

function setActiveView(activeBtn) {
  [btnIcon, btnCal, btnDocs, btnWeights].forEach(b => b.classList.toggle("active", b === activeBtn));
  iconView.style.display = activeBtn === btnIcon ? "block" : "none";
  calendarView.style.display = activeBtn === btnCal ? "block" : "none";
  docsView.style.display = activeBtn === btnDocs ? "block" : "none";
  weightsView.style.display = activeBtn === btnWeights ? "block" : "none";
}

btnIcon.addEventListener("click", () => setActiveView(btnIcon));
btnCal.addEventListener("click", () => {
  setActiveView(btnCal);
  if (!calendarRendered) { renderCalendar(); calendarRendered = true; }
});
btnDocs.addEventListener("click", () => setActiveView(btnDocs));
btnWeights.addEventListener("click", () => setActiveView(btnWeights));

// =================================================================
// LEGEND + STATS
// =================================================================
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
  const size = 260, cx = size / 2, cy = size / 2, r = 95;
  let html = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`;
  // axis lines
  html += `<line x1="${cx-r-15}" y1="${cy}" x2="${cx+r+15}" y2="${cy}" stroke="#555555" stroke-width="1"/>`;
  html += `<line x1="${cx}" y1="${cy-r-15}" x2="${cx}" y2="${cy+r+15}" stroke="#555555" stroke-width="1"/>`;
  html += `<text x="${cx+r+18}" y="${cy+4}" font-size="9" fill="#bdbdbd">Stress \u2192</text>`;
  html += `<text x="${cx-r-18}" y="${cy+4}" font-size="9" fill="#bdbdbd" text-anchor="end">Happy</text>`;
  html += `<text x="${cx}" y="${cy-r-20}" font-size="9" fill="#bdbdbd" text-anchor="middle">Energetic</text>`;
  html += `<text x="${cx}" y="${cy+r+28}" font-size="9" fill="#bdbdbd" text-anchor="middle">Calm</text>`;
  // 8 sector divider lines at 22.5, 67.5, ... degrees
  for (let i = 0; i < 8; i++) {
    const angle = (22.5 + i * 45 - 90) * Math.PI / 180;
    const x2 = cx + r * Math.cos(angle), y2 = cy + r * Math.sin(angle);
    html += `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#333333" stroke-width="1" stroke-dasharray="2,3"/>`;
  }
  // mood labels at sector centers (0,45,90...315 degrees, matching MOODS_BY_SECTOR order)
  const sectorMoods = ["Anxious/Sad","Frantic","Energetic","Exuberance","Happy","Contentment","Calm","Depression"];
  sectorMoods.forEach((mood, i) => {
    const angle = (i * 45 - 90) * Math.PI / 180;
    const lx = cx + (r * 0.62) * Math.cos(angle);
    const ly = cy + (r * 0.62) * Math.sin(angle);
    const color = MOOD_META[mood].color;
    html += `<text x="${lx}" y="${ly}" font-size="9" font-weight="700" fill="${color}" text-anchor="middle">${mood}</text>`;
  });
  // outer circle
  html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#555555" stroke-width="1.5"/>`;
  // sample point
  const sampleAngle = -25 * Math.PI / 180;
  const px = cx + r * 0.7 * Math.cos(sampleAngle), py = cy + r * 0.7 * Math.sin(sampleAngle);
  html += `<line x1="${cx}" y1="${cy}" x2="${px}" y2="${py}" stroke="#f5f5f5" stroke-width="1.5"/>`;
  html += `<circle cx="${px}" cy="${py}" r="4.5" fill="#f5f5f5" stroke="#000000" stroke-width="1"/>`;
  html += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="#f5f5f5"/>`;
  html += `<text x="${px+10}" y="${py-6}" font-size="9" fill="#f5f5f5">example song</text>`;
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

const legend = document.getElementById("moodLegend");
MOOD_ORDER.forEach(mood => {
  const item = document.createElement("div");
  item.className = "legend-item";
  item.innerHTML = `${moodFaceHTML(mood, 18)}<span>${mood}</span>`;
  legend.appendChild(item);
});

const allVal = TRACKS.map(t => t.valence);
const overallAvg = allVal.reduce((a,b) => a+b, 0) / allVal.length;
const saddest = TRACKS.reduce((a,b) => a.valence < b.valence ? a : b);
const happiest = TRACKS.reduce((a,b) => a.valence > b.valence ? a : b);
const moodCounts = {};
TRACKS.forEach(t => { moodCounts[t.mood] = (moodCounts[t.mood] || 0) + 1; });
const topMood = Object.entries(moodCounts).sort((a,b) => b[1]-a[1])[0];

document.getElementById("stats").innerHTML = `
  <div class="stat"><div class="label">Total songs</div><div class="value">${TRACKS.length}</div></div>
  <div class="stat"><div class="label">Days logged</div><div class="value">${Object.keys(DAILY).length}</div></div>
  <div class="stat"><div class="label">Overall avg valence</div><div class="value">${overallAvg.toFixed(3)}</div></div>
  <div class="stat"><div class="label">Most common mood</div><div class="stat-cover" style="margin-top:6px">${moodFaceHTML(topMood[0], 34)}<div class="value" style="font-size:20px;margin:0">${topMood[0]} <span style="color:var(--muted);font-family:var(--font-mono);font-size:11px;font-weight:400">${topMood[1]}</span></div></div></div>
  <div class="stat"><div class="label">Saddest song</div><div class="stat-cover" style="margin-top:6px">${coverHTML(saddest.id, 40)}<div class="value" style="font-size:13px">${saddest.track}<br><span style="color:var(--muted);font-weight:400">${saddest.artist} &middot; ${saddest.mood}</span></div></div></div>
  <div class="stat"><div class="label">Happiest song</div><div class="stat-cover" style="margin-top:6px">${coverHTML(happiest.id, 40)}<div class="value" style="font-size:13px">${happiest.track}<br><span style="color:var(--muted);font-weight:400">${happiest.artist} &middot; ${happiest.mood}</span></div></div></div>
`;
const moodStrip = document.getElementById("moodStrip");
if (moodStrip) MOOD_ORDER.forEach(m => { moodStrip.insertAdjacentHTML("beforeend", `<div class="ms-face">${moodFaceHTML(m, 30)}<span class="ms-name">${m}</span></div>`); });
hydrateCovers(document);
