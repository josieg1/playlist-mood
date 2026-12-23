// =================================================================
// LISTEN — click a song's album cover to pick a streaming service.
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

// The cover in a song's details. Not a <button>, because browsers won't let an image be dragged out of one.
function listenCoverHTML(t, image) {
  return `<span class="cover" id="listenOpen" role="button" tabindex="0" aria-haspopup="dialog" aria-label="Listen to ${esc(t.track)}: choose a streaming service">${image}<span class="cover-cue">${icon("headphones")}Listen</span></span>`;
}
function openListen(t) {
  const words = encodeURIComponent(`${plainTitle(t.track)} ${SONG_LOOKUP[t.id][1] || t.artist}`);
  document.getElementById("listenSong").innerHTML = `<strong>${esc(t.track)}</strong><span>${esc(t.artist)}</span>`;
  document.getElementById("listenList").innerHTML = STREAMING.map(s => {
    const song = s.song && s.song(t);
    return `<a href="${esc(song || s.search + words)}" target="_blank" rel="noopener">${icon(s.icon)}<strong>${s.name}</strong><span class="mono">${s.note || (song ? "Song" : "Search")} &nearr;</span></a>`;
  }).join("");
  listenWindow.showModal();
}
panelHead.addEventListener("click", e => { if (e.target.closest("#listenOpen")) openListen(lyricsSong); });
panelHead.addEventListener("keydown", e => {
  if (e.target.id === "listenOpen" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openListen(lyricsSong); }
});
// A click on the close button, on a service, or outside the window closes it.
listenWindow.addEventListener("click", e => { if (e.target === listenWindow || e.target.closest("a, #listenClose")) listenWindow.close(); });
// Escape closes only this window, not the song details behind it.
listenWindow.addEventListener("keydown", e => e.stopPropagation());
