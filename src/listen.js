// =================================================================
// LISTEN — click a song's album cover to pick a streaming service.
// Only Spotify's own link to each song is known, so the others open a search for the title and artist.
// =================================================================
const STREAMING = [
  { name: "Spotify", icon: "spotify", url: t => spotifyTrackUrl(t.id) },
  { name: "Apple Music", icon: "appleMusic", search: "https://music.apple.com/us/search?term=" },
  { name: "YouTube Music", icon: "youtubeMusic", search: "https://music.youtube.com/search?q=" },
  { name: "Amazon Music", icon: "amazonMusic", search: "https://music.amazon.com/search/" },
  { name: "Tidal", icon: "tidal", search: "https://listen.tidal.com/search?q=" },
  { name: "Deezer", icon: "deezer", search: "https://www.deezer.com/search/" },
];
const listenWindow = document.getElementById("listenWindow");

// The cover in a song's details. Not a <button>, because browsers won't let an image be dragged out of one.
function listenCoverHTML(t, image) {
  return `<span class="cover" id="listenOpen" role="button" tabindex="0" aria-haspopup="dialog" aria-label="Listen to ${esc(t.track)}: choose a streaming service">${image}<span class="cover-cue">${icon("headphones")}Listen</span></span>`;
}
function openListen(t) {
  const words = encodeURIComponent(`${plainTitle(t.track)} ${SONG_LOOKUP[t.id][1] || t.artist}`);
  document.getElementById("listenSong").innerHTML = `<strong>${esc(t.track)}</strong><span>${esc(t.artist)}</span>`;
  document.getElementById("listenList").innerHTML = STREAMING.map(s =>
    `<a href="${esc(s.url ? s.url(t) : s.search + words)}" target="_blank" rel="noopener">${icon(s.icon)}<strong>${s.name}</strong><span class="mono">${s.url ? "Song" : "Search"} &nearr;</span></a>`).join("");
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
