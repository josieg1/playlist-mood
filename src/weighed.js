// =================================================================
// HOW IT'S WEIGHED: one song's sums, and where it lands on the wheel
// =================================================================
// The songs to start with: one for each mood, and one whose mood was changed by hand.
const WEIGH_FIRST = [
  "1kSWrMDt439cT64WpjJigW", // 19-2000, Happy
  "4ccM2xBxicGigjLqt6A0YY", // Accidentally In Love, Exuberance
  "1IsOKJDayHwNyZKGpMyaql", // Hey Now!, Energetic
  "3ckd4YA4LcD3j50rfIVwUe", // Head Like A Hole, Frantic
  "383QXk8nb2YrARMUwDdjQS", // Psycho, changed by hand
  "2mxPSHEwjJWOQS7lGw6btF", // Lucky Man, Anxious/Sad
  "0uOeAmfdyaekD2RIGwCDwq", // Glass Eyes, Depression
  "7FO7BolIZsl1o8DDSjeOph", // Twin Peaks Theme, Calm
  "71OzN2JM6BoQD3JO9hiJFi", // Sweet Jane, Contentment
].map(id => TRACKS.find(t => t.id === id)).filter(Boolean);

// The wheel's slices, counterclockwise from high stress.
const WHEEL_MOODS = ["Anxious/Sad", "Frantic", "Energetic", "Exuberance", "Happy", "Contentment", "Calm", "Depression"];
const ENERGY_PARTS = [["Energy", "energy", .45, "#FF5E5E"], ["Loudness", "norm_loudness", .25, "#FF7E7E"], ["Tempo", "norm_tempo", .2, "#FF9E9E"], ["Danceability", "danceability", .1, "#FFBEBE"]];
const GENRE_BOOST = .3;
const ENERGY_SHARE = .1; // of the energy above or below the middle, added to stress

// The same corrections as scripts/pipeline.py: each score is divided by its spread, and
// the middle of energy sits halfway from 0.5 to the playlist's average.
const WHEEL_SCALE = (() => {
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const spread = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const energy = TRACKS.map(t => t.energy_axis), stress = TRACKS.map(t => t.stress_axis - (t.stress_lift || 0));
  return { energy: spread(energy), stress: spread(stress), middle: .5 + .5 * (mean(energy) - .5) };
})();
const wheelPoint = (energy, stress) => {
  const x = (stress - .5) / WHEEL_SCALE.stress, y = (energy - WHEEL_SCALE.middle) / WHEEL_SCALE.energy;
  return { x, y, angle: Math.atan2(y, x) * 180 / Math.PI };
};
const wheelMood = angle => WHEEL_MOODS[(Math.round(angle / 45) + 8) % 8];

// Five rules change where a song lands, as in scripts/pipeline.py: Happy with under 25% strength counts as Calm,
// Exuberance with stress of 0.39 or more counts as Energetic, and Energetic with under 35% strength
// counts as its key's mood (Calm in a Happy key). Energetic with neither a tempo of 125 nor an energy of 0.80 counts as its
// key's mood too, or as Calm or Depression by its stress in a bright key. The last two skip songs with a middle ground.
// Exuberance needs one of those two as well, and in a dark key the energy. Otherwise it counts as Happy.
const FAINT = .25, STRESSED = .39, MILD = .35, FAST = 124.5, LIVELY = .8;
const beatsPerMinute = t => 64.043 + t.norm_tempo * 146.452;
const isSlow = t => beatsPerMinute(t) < FAST && t.energy < LIVELY;
function moodWhenSlow(t) {
  const mood = keyMood(t.key, t.mode);
  return !["Happy", "Exuberance", "Energetic"].includes(mood) ? mood : t.stress_axis < .5 ? "Calm" : "Depression";
}
// The slice a song landed in before one of those rules moved it, or null.
function movedFrom(t) {
  const scored = t.scored_mood || t.mood, landed = wheelMood(wheelPoint(t.energy_axis, t.stress_axis).angle);
  if (scored === "Calm" && landed === "Happy" && t.intensity < FAINT) return landed;
  if (landed === "Exuberance" && t.stress_axis < STRESSED && (scored === "Happy" || (scored === "Calm" && t.intensity < FAINT))) return landed;
  const energetic = landed === "Energetic" || (landed === "Exuberance" && t.stress_axis >= STRESSED);
  if (energetic && scored !== "Energetic" && hasKey(t) && !t.stress_lift
    && ((t.intensity < MILD && scored === (keyMood(t.key, t.mode) === "Happy" ? "Calm" : keyMood(t.key, t.mode))) || (isSlow(t) && scored === moodWhenSlow(t)))) return "Energetic";
  if (scored === "Energetic" && landed === "Exuberance" && t.stress_axis >= STRESSED) return landed;
  return null;
}

// Hundredths for each part that add up to the rounded total, as on a receipt.
function roundedParts(values, total) {
  const cents = values.map(v => Math.floor(v * 100 + 1e-9));
  const byRest = values.map((v, i) => i).sort((a, b) => (values[b] * 100 - cents[b]) - (values[a] * 100 - cents[a]));
  const missing = Math.round(total * 100 + 1e-6) - cents.reduce((a, b) => a + b, 0);
  for (let i = 0; i < Math.abs(missing); i++) cents[byRest[i % byRest.length]] += Math.sign(missing);
  return cents.map(c => c / 100);
}

function receiptHTML(title, iconName, total, parts) {
  let sum = 0, filled = 0; // each part takes whole blocks of 5%, up to where the running total rounds
  const blocks = parts.filter(p => p.color).map(p => {
    sum += p.amount;
    const upTo = Math.min(20, Math.round(sum * 20)), count = upTo - filled;
    filled = upTo;
    return count ? `<div style="width:${count * 5}%;background:${p.color}"></div>` : "";
  }).join("");
  return `<section class="receipt"><h2>${icon(iconName)}${title}<b>${(Math.round(total * 100 + 1e-6) / 100).toFixed(2)}</b></h2>
    <div class="receipt-bar" aria-hidden="true"><div class="receipt-blocks">${blocks}</div></div>
    <dl>${parts.map(p => `<div><dt><i style="background:${p.color || "none"}"></i>${p.name}</dt><dd class="receipt-sum">${p.sum}</dd><dd>${p.amount < 0 ? "&minus;" : ""}${Math.abs(p.amount).toFixed(2)}</dd></div>`).join("")}</dl></section>`;
}
function energyReceipt(t) {
  const amounts = roundedParts(ENERGY_PARTS.map(([, field, weight]) => t[field] * weight), t.energy_axis);
  return receiptHTML("Energy", "flash", t.energy_axis, ENERGY_PARTS.map(([name, field, weight, color], i) =>
    ({ name, color, sum: `${t[field].toFixed(2)} &times; ${Math.round(weight * 100)}%`, amount: amounts[i] })));
}
// How far the middle ground moved a song's stress toward 0.70: half of the way, or three quarters.
const liftShare = t => t.stress_lift / (.7 - t.stress_axis + t.stress_lift) > .625 ? .75 : .5;
function stressReceipt(t) {
  const fromEnergy = Math.round(ENERGY_SHARE * (t.energy_axis - WHEEL_SCALE.middle) * 100) / 100;
  const values = [.75 * (1 - t.valence), .25 * t.key_severity, t.genre_flag ? GENRE_BOOST : 0, fromEnergy];
  const full = values.reduce((a, b) => a + b, 0), over = Math.round(full * 100) / 100 - 1;
  const lift = t.stress_lift || 0; // the middle ground for a cheerful song in a dark key
  const share = liftShare(t) === .75 ? "Three quarters" : "Halfway";
  const amounts = roundedParts(values.slice(0, 2), (over > 0 ? full : t.stress_axis) - values[2] - fromEnergy - Math.round(lift * 100) / 100);
  const parts = [
    { name: "Valence, reversed", color: "#A98BCF", sum: `${(1 - t.valence).toFixed(2)} &times; 75%`, amount: amounts[0] },
    { name: hasKey(t) ? "Key" : "Key, average", color: "#C5B1DF", sum: `${t.key_severity.toFixed(2)} &times; 25%`, amount: amounts[1] },
    { name: "Metal or similar", color: "#F0E8FA", sum: t.genre_flag ? "Tagged" : t.genre_has_data ? "Not tagged" : "No tags", amount: values[2] },
    { name: "Energy", color: "#FF7E7E", sum: `${t.energy_axis < WHEEL_SCALE.middle ? "Below" : "Above"} the middle &times; 10%`, amount: fromEnergy },
  ];
  if (lift) parts.push({ name: "Middle ground", color: "#7E5FA8", sum: `${share} to 0.70`, amount: Math.round(lift * 100) / 100 });
  if (over > 0) parts.push({ name: "Over the limit", color: "", sum: "Up to 1.00", amount: -over });
  return receiptHTML("Stress", "heartbeat", t.stress_axis, parts);
}

const hasKey = t => t.key !== null && t.key !== undefined && t.mode !== null && t.mode !== undefined;
function weighedKeyHTML(t) {
  if (!hasKey(t)) return `<p class="weighed-key"><b class="unknown">?</b><span><strong>Key unknown</strong>It uses the playlist's average instead.</span></p>`;
  const mood = keyMood(t.key, t.mode), blurb = (t.mode === 1 ? MAJOR_KEY_BLURBS : MINOR_KEY_BLURBS)[t.key];
  return `<p class="weighed-key"><b style="background:${moodColor(mood)};color:${onMood(mood)}">${KEY_NAMES_WHEEL[t.key]}</b><span><strong>${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"}</strong>${blurb}</span></p>`;
}

// One or two plain sentences on what decided the song's mood.
function weighedReason(t) {
  const scored = t.scored_mood || t.mood, { x, y } = wheelPoint(t.energy_axis, t.stress_axis);
  const level = v => v > .4 ? "high" : v < -.4 ? "low" : "middling";
  const energy = level(y), stress = level(x);
  const both = energy === stress ? `Both energy and stress are ${energy}` : `${energy[0].toUpperCase()}${energy.slice(1)} energy and ${stress} stress`;
  if (t.scored_mood && t.scored_mood !== t.mood) return `The numbers say ${scored}. Its mood was changed to ${t.mood} by hand, and the scores stay as calculated.`;
  const first = energy === "middling" && stress === "middling" ? `Energy and stress are both near the middle, leaning toward ${scored}.` : energy === stress ? `${both}, which points to ${scored}.` : `${both} point to ${scored}.`;
  const from = movedFrom(t);
  if (t.stress_lift) return `It sounds cheerful, but its key is dark. Its stress moved ${liftShare(t) === .75 ? "three quarters of the way" : "halfway"} toward the key's mood, from ${(t.stress_axis - t.stress_lift).toFixed(2)} to ${t.stress_axis.toFixed(2)}, which makes it ${scored}.`;
  if (from) {
    const leads = energy === "middling" && stress === "middling" ? `Energy and stress are both near the middle, leaning toward ${from}` : `${both}, which points to ${from}`;
    return from === "Happy" ? `${leads}, but at only ${Math.round(t.intensity * 100)}% strength. A Happy this faint counts as Calm.`
      : from === "Energetic" && (t.intensity >= MILD || keyMood(t.key, t.mode) === "Energetic") ? `Its energy and stress lean toward Energetic, but at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively enough. ${keyMood(t.key, t.mode) === scored ? `Its key, ${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"}, makes it ${scored}.` : `With its stress of ${t.stress_axis.toFixed(2)} it counts as ${scored}.`}`
      : from === "Energetic" ? `Its energy and stress lean toward Energetic, but at only ${Math.round(t.intensity * 100)}% strength. When it's this mild the key decides, and ${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"} is ${keyMood(t.key, t.mode) === "Happy" ? "Happy, which counts as Calm when faint" : keyMood(t.key, t.mode)}.`
      : scored !== "Energetic" ? `Its energy and stress lean toward Exuberance, but at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's ${isSlow(t) ? "neither fast nor lively enough" : `not lively enough for a dark key like ${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"}`}. It counts as Happy, the calmer mood next to it${scored === "Calm" ? ", and a Happy this faint counts as Calm" : ""}.`
      : `Its energy and stress lean toward Exuberance, but a stress of ${t.stress_axis.toFixed(2)} is high for that mood, so it counts as Energetic.`;
  }
  if (t.genre_flag) {
    const without = wheelMood(wheelPoint(t.energy_axis, .75 * (1 - t.valence) + .25 * t.key_severity + ENERGY_SHARE * (t.energy_axis - WHEEL_SCALE.middle)).angle);
    return without === scored ? first : `${first} Its genre tags made the difference: without them it would be ${without}.`;
  }
  return t.intensity < FAINT && !first.includes("leaning") ? `${first} It sits close to the middle, so the mood is faint.` : first;
}

// ---- round charts, drawn in square pixels like an early computer display ----
const CELL = 4; // one pixel of a chart, in SVG units
// One path for every cell that "on" accepts, with neighbors in a row joined. Cells are counted from the middle.
function pixelPath(reach, on) {
  let d = "";
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      if (!on(x, y)) continue;
      const from = x;
      while (x < reach && on(x + 1, y)) x++;
      d += `M${from * CELL - CELL / 2} ${y * CELL - CELL / 2}h${(x - from + 1) * CELL}v${CELL}h-${(x - from + 1) * CELL}z`;
    }
  }
  return d;
}
const cellAngle = (x, y) => (Math.atan2(-y, x) * 180 / Math.PI + 360) % 360;
// The slice of an evenly divided circle that a cell falls in, or -1 in the one-cell gap between slices.
function cellSlice(x, y, count) {
  const step = 360 / count, turned = (cellAngle(x, y) + step / 2) % 360, slice = Math.floor(turned / step);
  const toEdge = Math.min(turned - slice * step, (slice + 1) * step - turned);
  return Math.hypot(x, y) * Math.sin(toEdge * Math.PI / 180) < .75 ? -1 : slice;
}

const WHEEL_RADIUS = 43, WHEEL_FULL = 19; // in cells: the wheel's edge, and how far out a strength of 100% sits
const WHEEL_SLICES = WHEEL_MOODS.map((mood, i) => ({ mood, d: pixelPath(WHEEL_RADIUS, (x, y) => Math.hypot(x, y) < WHEEL_RADIUS && cellSlice(x, y, 8) === i) }));

function moodWheelHTML(t) {
  const c = 236, from = movedFrom(t), scored = from || t.scored_mood || t.mood;
  const slices = WHEEL_SLICES.map(s => `<path d="${s.d}" fill="${moodColor(s.mood)}"${s.mood === t.mood ? "" : ` fill-opacity=".2"`}/>`).join("");
  // The song's mood is named beside its title, so faces only show their name on hover.
  const faces = WHEEL_MOODS.map((m, i) => {
    const angle = i * Math.PI / 4, x = Math.round(Math.cos(angle) * 32) * CELL, y = Math.round(-Math.sin(angle) * 32) * CELL;
    return `<g${m === t.mood ? ` class="wheel-on" style="--mood:${moodColor(m)}"` : ""} transform="translate(${x - 21},${y - 21})"><title>${m}</title>${moodFaceHTML(m, 42)}</g>`;
  }).join("");
  // The scores are rounded, so a song right on an edge is kept inside the slice it was given.
  const middle = WHEEL_MOODS.indexOf(scored) * 45;
  const off = ((wheelPoint(t.energy_axis, t.stress_axis).angle - middle + 540) % 360) - 180;
  const angle = (middle + Math.max(-22, Math.min(22, off))) * Math.PI / 180, dist = WHEEL_FULL * t.intensity;
  const x = Math.round(Math.cos(angle) * dist) * CELL, y = Math.round(-Math.sin(angle) * dist) * CELL;
  return `<svg class="mood-wheel" viewBox="0 0 472 412" shape-rendering="crispEdges" role="img" aria-label="Mood wheel. ${esc(t.track)} lands in ${scored}, at ${Math.round(t.intensity * 100)}% strength${from ? `, but counts as ${t.scored_mood || t.mood}` : ""}.">
    <g transform="translate(${c},204)">${slices}${faces}
    <rect x="${x - 14}" y="${y - 14}" width="28" height="28" fill="#000"/><rect class="wheel-dot" x="${x - 10}" y="${y - 10}" width="20" height="20"/>
    <g class="wheel-axes" text-anchor="middle"><text y="-184">High energy</text><text y="194">Low energy</text>
    <text x="-214" y="-3">Low</text><text x="-214" y="12">stress</text><text x="214" y="-3">High</text><text x="214" y="12">stress</text></g></g></svg>`;
}

// Every key of a mode in its mood's color, as a ring of twelve squares with C at the top.
function keyRingHTML(mode) {
  const name = mode ? "Major" : "Minor", w = 38; // squares in a ring, like the key in a song's details
  const keys = KEY_NAMES_WHEEL.map((k, i) => {
    const mood = keyMood(i, mode), angle = (i * 30 - 90) * Math.PI / 180;
    const x = Math.round(118 * Math.cos(angle)), y = Math.round(118 * Math.sin(angle));
    return `<rect x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}" fill="${moodColor(mood)}"/><text class="key-name" x="${x}" y="${y + 7}" text-anchor="middle" style="fill:${onMood(mood)}">${k}</text>`;
  }).join("");
  return `<svg class="key-wheel" role="img" aria-label="${name} keys in the color of their mood, listed below" viewBox="-140 -140 280 280" shape-rendering="crispEdges">${keys}<text y="12" text-anchor="middle">${name}</text></svg>`;
}

function weighSong(t) {
  const el = document.getElementById("weighed");
  el.innerHTML = `<div class="weighed-main">
      <div class="song-head" style="--mood:${moodColor(t.mood)};--on-mood:${onMood(t.mood)}"><div class="head-main">${coverHTML(t.id, 144)}
        <div class="head-text"><div class="head-mood">${moodFaceHTML(t.mood, 21)}<strong>${t.mood}</strong></div>
          <h2 class="panel-title${t.track.length > 40 ? " long" : ""}">${esc(t.track)}</h2><div class="panel-artist">${esc(t.artist)}</div></div></div></div>
      <p class="weighed-reason" aria-live="polite">${weighedReason(t)}</p>
      <div class="receipts">${energyReceipt(t)}<div>${stressReceipt(t)}${weighedKeyHTML(t)}</div></div>
    </div>
    <div class="weighed-wheel">${moodWheelHTML(t)}<p>The white square is this song. Farther from the middle means a stronger mood.</p></div>`;
  hydrateCovers(el);
  document.querySelectorAll("#weighCovers button").forEach((b, i) => b.setAttribute("aria-pressed", WEIGH_FIRST[i] === t));
}

// ---- choosing a song ----
const weighCovers = document.getElementById("weighCovers"), weighSearch = document.getElementById("weighSearch"), weighResults = document.getElementById("weighResults");
weighCovers.innerHTML = WEIGH_FIRST.map(t => `<button title="${esc(t.track)}" aria-label="${esc(t.track)} by ${esc(t.artist)}">${coverHTML(t.id, 76)}</button>`).join("");
[...weighCovers.children].forEach((b, i) => b.addEventListener("click", () => weighSong(WEIGH_FIRST[i])));

function closeWeighResults() { weighResults.hidden = true; }
function showWeighResults() {
  const words = weighSearch.value.trim().toLowerCase();
  if (!words) return closeWeighResults();
  const starts = t => t.track.toLowerCase().startsWith(words) ? 0 : 1;
  const hits = TRACKS.filter(t => `${t.track} ${t.artist}`.toLowerCase().includes(words)).sort((a, b) => starts(a) - starts(b)).slice(0, 6);
  weighResults.innerHTML = hits.length
    ? hits.map(t => `<button class="song-row">${coverHTML(t.id, 48)}<span class="song-info"><span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></span></button>`).join("")
    : `<p>No songs found.</p>`;
  hydrateCovers(weighResults);
  [...weighResults.querySelectorAll("button")].forEach((b, i) => b.addEventListener("click", () => {
    weighSong(hits[i]); weighSearch.value = ""; closeWeighResults(); weighSearch.focus({ preventScroll: true });
  }));
  weighResults.hidden = false;
}
weighSearch.addEventListener("input", showWeighResults);
weighSearch.addEventListener("keydown", e => {
  if (e.key === "Enter" && !weighResults.hidden) weighResults.querySelector("button")?.click();
});
document.querySelector(".weigh-search").addEventListener("keydown", e => { if (e.key === "Escape") { closeWeighResults(); weighSearch.focus(); } });
document.querySelector(".weigh-search").addEventListener("focusout", e => { if (!e.currentTarget.contains(e.relatedTarget)) closeWeighResults(); });

// The 24 keys, sorted into the mood each one is colored as.
document.getElementById("keyWheels").innerHTML = keyRingHTML(1) + keyRingHTML(0);
document.getElementById("keyMoods").innerHTML = MOOD_ORDER.map(m => {
  const keys = [1, 0].flatMap(mode => KEY_NAMES_WHEEL.flatMap((k, i) => keyMood(i, mode) === m ? [`${k} ${mode ? "major" : "minor"}`] : []));
  return `<dt>${moodPill(m)}</dt><dd>${keys.join(", ")}</dd>`;
}).join("");
