// =================================================================
// LISTEN — click the colored strip at the top of a song's details to pick a streaming service.
// `song` gives the link to the song itself, where it is known (STREAM_LINKS comes from scripts/fetch_streaming_links.py).
// Otherwise the service opens a search for the title and artist, without tags such as "Remastered 2010".
// =================================================================
const STREAMING = [
  { name: "Spotify", icon: "spotify", song: t => spotifyTrackUrl(t.id) },
  { name: "Apple Music", icon: "appleMusic", song: t => STREAM_LINKS.apple[t.id] && "https://music.apple.com/us/" + STREAM_LINKS.apple[t.id], search: "https://music.apple.com/us/search?term=" },
  { name: "YouTube Music", icon: "youtubeMusic", search: "https://music.youtube.com/search?q=" },
  { name: "Amazon Music", icon: "amazonMusic", search: "https://music.amazon.com/search/" },
  { name: "Tidal", icon: "tidal", search: "https://listen.tidal.com/search?q=" },
  { name: "Deezer", icon: "deezer", song: t => STREAM_LINKS.deezer[t.id] && "https://www.deezer.com/track/" + STREAM_LINKS.deezer[t.id], search: "https://www.deezer.com/search/" },
  // Songlink's page for the Spotify song links straight to it on Tidal, Amazon Music, Pandora and others.
  { name: "All services", icon: "link", song: t => "https://song.link/s/" + t.id, note: "Songlink" },
];
const listenWindow = document.getElementById("listenWindow");

// The cover is the strip's button for keyboards and screen readers. Not a <button>, because browsers won't let an image be dragged out of one.
function listenCoverHTML(t, image) {
  return `<span class="cover" id="listenOpen" role="button" tabindex="0" aria-haspopup="dialog" aria-label="Listen to ${esc(t.track)}: choose a streaming service">${image}</span>`;
}
// Songs whose Apple Music page isn't saved yet are looked up when the window opens. Until Apple answers, or if it
// has no match, the link stays a search.
const OTHER_TAKE = /\b(live|remix|demo|acoustic|instrumental|karaoke|cover|tribute|session)\b/gi;
const takes = title => [...new Set((title.toLowerCase().match(OTHER_TAKE) || []))].sort().join();
async function findOnApple(t) {
  const [seconds, lead] = SONG_LOOKUP[t.id], artist = sameName(lead || t.artist), title = plainTitle(t.track);
  const r = await fetch("https://itunes.apple.com/search?" + new URLSearchParams({ term: `${lead || t.artist} ${title}`, entity: "song", country: "US", limit: 50 }));
  if (!r.ok) return;
  const off = s => Math.abs(s.trackTimeMillis / 1000 - seconds);
  const [song] = (await r.json()).results.filter(s => {
    const theirs = sameName(s.artistName);
    return s.trackViewUrl && off(s) <= 4 && sameText(plainTitle(s.trackName)) === sameText(title) && takes(s.trackName) === takes(t.track)
      && (theirs.includes(artist) || artist.includes(theirs));
  }).sort((a, b) => off(a) - off(b));
  STREAM_LINKS.apple[t.id] = song ? song.trackViewUrl.replace(/^https:\/\/music\.apple\.com\/us\/|&uo=\d+$/g, "") : null;
}
function openListen(t) {
  listServices(t);
  listenWindow.showModal();
  if (!(t.id in STREAM_LINKS.apple)) findOnApple(t).then(() => { if (listenWindow.open && lyricsSong === t) listServices(t); }).catch(() => {});
}
function listServices(t) {
  const words = encodeURIComponent(`${plainTitle(t.track)} ${SONG_LOOKUP[t.id][1] || t.artist}`);
  document.getElementById("listenSong").innerHTML = `<strong>${esc(t.track)}</strong><span>${esc(t.artist)}</span>`;
  document.getElementById("listenList").innerHTML = STREAMING.map(s => {
    const song = s.song && s.song(t);
    return `<a href="${esc(song || s.search + words)}" target="_blank" rel="noopener">${icon(s.icon)}<strong>${s.name}</strong><span class="mono">${s.note || (song ? "Song" : "Search")} &nearr;</span></a>`;
  }).join("");
}
panelHead.addEventListener("click", e => {
  // The whole colored strip is clickable, unless the click ends a text selection, such as copying the title.
  if (e.target.closest(".head-main") && getSelection().isCollapsed) openListen(lyricsSong);
});
panelHead.addEventListener("keydown", e => {
  if (e.target.id === "listenOpen" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openListen(lyricsSong); }
});
// A click on the close button, on a service, or outside the window closes it.
listenWindow.addEventListener("click", e => { if (e.target === listenWindow || e.target.closest("a, #listenClose")) listenWindow.close(); });
// Escape closes only this window, not the song details behind it.
listenWindow.addEventListener("keydown", e => e.stopPropagation());
