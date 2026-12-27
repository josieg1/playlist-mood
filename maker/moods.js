// Lets someone change a song's mood in their own diary, with the formula's closest moods first.
// The changes stay in the browser (CHANGED in start.js) and count for every day the song is on.
const MOODS_SHOWN = 3; // the formula's mood and the next two; the others fold away
const percent = share => share < .05 ? "under 5%" : `${Math.round(share * 100)}%`;

const blocks = share => Math.max(1, Math.round(share * 20)); // the same bar as the scores below it

function moodChoicesHTML(t) {
  const all = Score.chances(t), scored = t.scored_mood || t.mood;
  const choice = ({ mood, share }) => `<button class="mood-choice" data-choose="${mood}" aria-pressed="${mood === t.mood}" style="--mood:${moodColor(mood)};--on-mood:${onMood(mood)}">
    ${moodFaceHTML(mood, 21)}<span class="mood-choice-name">${mood}</span><span class="panel-meter-bar" aria-hidden="true"><span class="panel-meter-track"><span class="panel-meter-fill" style="width:${blocks(share) * 5}%;--blocks:${blocks(share)}"></span></span></span><span class="mono">${percent(share)}</span></button>`;
  const rest = all.slice(MOODS_SHOWN), folded = !rest.some(c => c.mood === t.mood);
  return `<div class="groupbox" id="moodChoices" data-song="${esc(t.id)}"><h3 class="groupbox-label">${icon("scale")}Closest moods</h3>
    ${infoNote("About these percentages", "<p>Each percentage estimates how likely that mood is. It comes from scoring the song again with slightly different measurements, and was set from 40 songs one person judged by ear, so take it loosely.</p><p>A day with several songs keeps its average mood, because that comes from their scores.</p>")}
    <p class="mood-choices-note">${t.scored_mood ? `You changed this from ${scored}. <button class="mood-undo" data-choose="${scored}">Undo</button>` : "The mood is a starting point. If another one fits better, choose it."}</p>
    ${all.slice(0, MOODS_SHOWN).map(choice).join("")}
    <details${folded ? "" : " open"}><summary><span>Other moods</span></summary>${rest.map(choice).join("")}</details></div>`;
}

function changeMood(id, mood) {
  let changed = {};
  try { changed = JSON.parse(localStorage.getItem(CHANGED)) || {}; } catch (e) { /* no storage: the change lasts until the page closes */ }
  TRACKS.filter(t => t.id === id).forEach(t => {
    const scored = t.scored_mood || t.mood;
    t.mood = mood;
    if (mood === scored) { delete t.scored_mood; delete changed[id]; } else { t.scored_mood = scored; changed[id] = mood; }
    if (DAILY[t.date].count === 1) DAILY[t.date].mood = mood;
  });
  try { localStorage.setItem(CHANGED, JSON.stringify(changed)); } catch (e) { /* the same */ }
  redrawMoods();
}

// Everything on the page that counts or colors moods, apart from the open song.
function redrawMoods() {
  Object.keys(moodCounts).forEach(m => { delete moodCounts[m]; });
  TRACKS.forEach(t => { moodCounts[t.mood] = (moodCounts[t.mood] || 0) + 1; });
  document.querySelectorAll("#moodFilter button").forEach(b => { if (b.dataset.mood) b.querySelector(".mono").textContent = moodCounts[b.dataset.mood] || 0; });
  WEEKS.length = 0;
  SONGS.forEach(t => {
    const w = Math.floor((songTime.get(t) - firstDay) / (7 * DAY)), c = WEEKS[w] = WEEKS[w] || {};
    c[t.mood] = (c[t.mood] || 0) + 1;
  });
  const top = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0][0];
  document.querySelector("#stats .props dd:last-of-type").innerHTML = moodFaceHTML(top, 21) + top;
  document.getElementById("brandFace").innerHTML = moodFaceHTML(top, 21);
  stale.icon = stale.calendar = stale.songs = true;
  if (weighedNow) weighSong(weighedNow);
  setView(currentView);
}

panelBody.addEventListener("click", e => {
  const pressed = e.target.closest("[data-choose]"), box = document.getElementById("moodChoices");
  if (!pressed) return;
  const t = TRACKS.find(s => s.id === box.dataset.song), mood = pressed.dataset.choose;
  if (mood === t.mood) return;
  const open = box.querySelector("details").open;
  changeMood(t.id, mood);
  // Only the parts that show the mood, so the panel stays where it was scrolled
  const head = panelHead.querySelector(".song-head"), label = head.querySelector(".head-mood");
  head.style.setProperty("--mood", moodColor(mood)); head.style.setProperty("--on-mood", onMood(mood));
  label.innerHTML = `${moodFaceHTML(mood, 21)}<strong>${mood}</strong>`;
  lyricsPanel.style.setProperty("--mood", moodColor(mood)); lyricsPanel.style.setProperty("--on-mood", onMood(mood));
  box.outerHTML = moodChoicesHTML(t);
  const now = document.getElementById("moodChoices");
  if (open) now.querySelector("details").open = true;
  now.querySelector(`.mood-choice[data-choose="${mood}"]`).focus({ preventScroll: true });
});
