// node check.js <repo> <reference.json>: scores Josie's songs with score.js and compares them with the diary's own data.
const fs = require("fs"), [, , repo, ref] = process.argv;
const Score = new Function("REFERENCE", fs.readFileSync(__dirname + "/score.js", "utf8") + ";return Score")(JSON.parse(fs.readFileSync(ref)));
const read = f => JSON.parse(fs.readFileSync(`${repo}/data/${f}.json`)), { tracks, daily, monthly } = read("mood_data"), lengths = read("track_lengths");
const fields = ["mood", "stress_axis", "energy_axis", "intensity", "research_valence", "happiness_score"], bad = {};
const mine = tracks.map(t => Score.song({ ...t, seconds: lengths[t.id] }));
// Two songs from November kept an old energy sum in the data when their tempo or key was corrected.
const stale = t => Math.abs(t.energy_axis - Score.song({ ...t, seconds: 0 }).energy_axis) > .0021;
const old = new Set(tracks.filter(stale).map(t => t.date));
mine.forEach((s, i) => stale(tracks[i]) || fields.forEach(f => { const a = s[f], b = tracks[i][f]; if (f === "mood" ? a !== b : Math.abs(a - b) > .0021) (bad[f] = bad[f] || []).push(`${s.track}: ${b} -> ${a}`); }));
// Days are averaged from the stored scores, which can differ from these in the last decimal. That's enough to tip a day on the line between two moods.
const d = Score.diary(mine), again = Score.diary(tracks), days = Object.keys(daily).filter(k => daily[k].mood !== d.daily[k].mood && daily[k].mood !== again.daily[k].mood && !old.has(k));
const months = monthly.filter((m, i) => Math.abs(m.avg_research_valence - d.monthly[i].avg_research_valence) > .0021);
console.log(`${tracks.length} songs, ${Object.keys(daily).length} days: ${(bad.mood || []).length} moods, ${days.length} days and ${months.length} months differ`);
if (Object.keys(bad).length || days.length || months.length) { console.log(Object.entries(bad).map(([f, l]) => `${f} ${l.length}: ${l.slice(0, 8).join("; ")}`).join("\n"), days.slice(0, 5)); process.exit(1); }
