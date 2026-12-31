// Builds the diary maker: node maker/build.js  ->  make/index.html
// It wraps the diary's own interface (src/) in a start page, and first checks that score.js agrees with the diary.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const repo = path.join(__dirname, ".."), here = f => fs.readFileSync(path.join(__dirname, f), "utf8"), src = f => fs.readFileSync(path.join(repo, "src", f), "utf8");
const reference = execFileSync("python3", [path.join(__dirname, "reference.py"), repo], { encoding: "utf8" }).trim();
const tmp = path.join(require("os").tmpdir(), "reference.json");
fs.writeFileSync(tmp, reference);
execFileSync("node", [path.join(__dirname, "check.js"), repo, tmp], { stdio: "inherit" });

// The diary compares songs with their own playlist. Here they are compared with the fixed scale, as the scoring does.
function change(text, pairs) {
  pairs.forEach(([from, to]) => {
    if (text.split(from).length !== 2) throw new Error("The diary's code changed. Update build.js for: " + from);
    text = text.replace(from, () => to);
  });
  return text;
}
const app = change(src("app.js"), [
  ['[f, mean(f)]', '[f, REFERENCE.features[f]]'],
  ['const STRESS_FEELS = TRACKS.map(stressFeel).sort((a, b) => a - b);', 'const STRESS_FEELS = REFERENCE.stressFeels;'],
  ['weighSong(WEIGH_FIRST[3])', 'weighSong(WEIGH_FIRST[0])'],
  ['lyricsButtonHTML() + buildBreakdownHtml(t)', 'lyricsButtonHTML() + (VIEWING ? "" : moodChoicesHTML(t)) + buildBreakdownHtml(t)'],
  ["This song was analyzed from its audio, which doesn't give a key, so its stress severity is the playlist's average.", "This song's key isn't known, so it counts with an average key."],
]);
const weighed = change(src("weighed.js"), [
  [/const WEIGH_FIRST = \[[\s\S]*?\.filter\(Boolean\);/.exec(src("weighed.js"))[0],
    'const WEIGH_FIRST = MOOD_ORDER.map(m => TRACKS.filter(t => (t.scored_mood || t.mood) === m).sort((a, b) => b.intensity - a.intensity)[0]).filter(Boolean); // the strongest of each mood'],
  ["Its mood was changed to ${t.mood} by hand, and the scores stay as calculated.", '${VIEWING ? "Its mood was changed to" : "You changed its mood to"} ${t.mood}, and the scores stay as calculated.'],
  ["function weighSong(t) {", "let weighedNow = null; // the song on the page\nfunction weighSong(t) {\n  weighedNow = t;"],
  ["It uses the playlist's average instead.", "It counts with an average key."],
]);
// Songs only Apple Music or Deezer has come without a Spotify id, so Spotify opens a search for those.
const listen = change(src("listen.js"), [
  ['song: t => spotifyTrackUrl(t.id) }', 'song: t => !t.id.startsWith("apple:") && spotifyTrackUrl(t.id), search: "https://open.spotify.com/search/" }'],
  ['song: t => "https://song.link/s/" + t.id', 'song: t => !t.id.startsWith("apple:") && "https://song.link/s/" + t.id'],
  ['STREAMING.map(s => {', 'STREAMING.filter(s => s.search || s.song(t)).map(s => {'],
]);
const body = change(src("body.html"), [
  ["<b>Josie G</b></span></a>", '<b></b></span></a>\n  <span class="diary-actions"><button class="textlink" id="shareDiary">Share</button><button class="textlink" id="saveDiary">Save my diary</button><button class="textlink" id="changePlaylists">Change playlists</button></span>'],
  ["</header>", '</header>\n<section id="shareBox" aria-label="Share your diary" hidden></section>\n<div id="savedNote" role="status" hidden><p></p><button class="textlink" id="savedNoteClose">Close</button></div>'],
  ['<div class="weigh-more">', '<p class="weighed-lede">The rules were tuned on the first 1,786 songs of Josie\'s diary, and these songs are measured on the same scale. <span class="owner-only">A mood is a starting point: you can change it in a song\'s details.</span> The notes below describe Josie\'s diary.</p>\n  <div class="weigh-more">'],
]);
const faces = new Function(`const document = { getElementById: () => null };${/const MOOD_ORDER[\s\S]*?\n\};/.exec(app)[0]}
  const moodColor = mood => MOOD_META[mood].color;${/const FACE_ART[\s\S]*?(?=\nfunction moodFaceGroup)/.exec(app)[0]}
  return MOOD_ORDER.map(m => '<svg class="face face-on" width="42" height="42" viewBox="0 0 42 42" shape-rendering="crispEdges">' + moodFaceShapes(m, 42) + '</svg>').join("");`)();
const icons = new Function(src("icons.js") + ";return ICONS")();
const icon = name => `<svg class="icon" aria-hidden="true" width="21" height="21" viewBox="0 0 32 32">${icons[name]}</svg>`;
const favicon = /<link rel="icon".*>/.exec(fs.readFileSync(path.join(repo, "scripts", "build_site.py"), "utf8"))[0];
const inline = js => js.replace(/<\/script/gi, "<\\/script");
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Make a Music Mood Diary</title>
<meta name="description" content="Turn your Spotify or Apple Music playlists into a day-by-day mood diary.">
${favicon}
<style>
${src("style.css")}
${here("start.css")}
${here("moods.css")}
</style>
</head>
<body>
${here("start.html").replace("{{FACES}}", () => faces).replace("{{SPOTIFY}}", () => icon("spotify")).replace("{{APPLE}}", () => icon("appleMusic"))}
<template id="diary">
${body}
</template>
<script type="text/plain" id="diaryCode">
${inline([src("icons.js"), app, weighed, src("lyrics.js"), listen, here("moods.js")].join("\n"))}
</script>
<script>
const REFERENCE = ${reference};
${inline(here("score.js"))}
${inline(here("match.js"))}
${inline(here("clip.js"))}
${inline(here("share.js"))}
${inline(here("start.js"))}
</script>
</body>
</html>
`;
const out = path.join(repo, "make", "index.html"); // GitHub Pages serves this at /make/
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`wrote ${out} (${Math.round(html.length / 1024)} KB)`);
