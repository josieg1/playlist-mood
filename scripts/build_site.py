"""Assemble the single-file site: src/style.css + src/body.html + data + src/icons.js + src/app.js + src/lyrics.js + src/listen.js -> index.html"""
import json, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda p: open(os.path.join(root, p), encoding="utf-8").read()
d = json.loads(rd("data/mood_data.json"))
# Moods Josie set by hand, one song at a time. Scores stay as computed; the scored mood is kept so the page can show both.
MOODS = {"Happy", "Exuberance", "Energetic", "Frantic", "Anxious/Sad", "Depression", "Calm", "Contentment"}
songs = d["tracks"] + [s for day in d["daily"].values() for s in day["songs"]]
def artist_text(raw):
    """The export joins artists with ";". When it lists a duo as well as its members, keep only the duo."""
    names = list(dict.fromkeys(a.strip() for a in raw.split(";") if a.strip()))
    members = {m for n in names if " & " in n for m in n.split(" & ")}
    return ", ".join(n for n in names if n not in members)
lengths = json.loads(rd("data/track_lengths.json"))
# What the lyrics lookup needs: [seconds] or, for songs with several artists, [seconds, lead artist].
lookup = {t["id"]: [lengths[t["id"]]] + ([t["artist"].split(";")[0].strip()] if ";" in t["artist"] else []) for t in d["tracks"]}
for s in songs:
    s["artist"] = artist_text(s["artist"])
for o in json.loads(rd("data/mood_overrides.json")):
    hits = [s for s in songs if s["id"] == o["id"]]
    if not hits or o["mood"] not in MOODS:
        sys.exit(f"mood_overrides.json: bad song id or mood for {o['track']!r}")
    for s in hits:
        s["scored_mood"], s["mood"] = s["mood"], o["mood"]
meta_path = os.path.join(root, "data/spotify_meta.json")
meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
covers = {i: {k: v for k, v in {"s": m.get("cover_sm"), "c": m.get("cover"), "a": m.get("album"), "u": m.get("track_url")}.items() if v}
          for i, m in meta.items() if m.get("cover")}
links = {s: {i: v for i, v in json.loads(rd(f"data/links_{s}.json")).items() if v} for s in ("apple", "deezer")}
j = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/")
data_js = (f"const TRACKS = {j(d['tracks'])};\nconst MONTHLY = {j(d['monthly'])};\n"
           f"const DAILY = {j(d['daily'])};\nconst COVERS = {j(covers)};\nconst SONG_LOOKUP = {j(lookup)};\nconst STREAM_LINKS = {j(links)};\n")
html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Playlist Mood</title>
<meta name="description" content="Every song in a day-by-day playlist, sorted into eight moods and drawn as pixel faces.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 7 7' shape-rendering='crispEdges'%3E%3Cpath fill='%23FF9F40' d='M0 0h7v7H0z'/%3E%3Cpath fill='%23141414' d='M1 0h1v1h-1zM5 0h1v1h-1zM1 2h1v1h-1zM2 2h1v1h-1zM4 2h1v1h-1zM5 2h1v1h-1zM1 4h1v1h-1zM1 5h1v1h-1zM2 5h1v1h-1zM3 5h1v1h-1zM4 5h1v1h-1zM5 5h1v1h-1zM5 4h1v1h-1z'/%3E%3C/svg%3E">
<style>
{rd('src/style.css')}
</style>
</head>
<body>
{rd('src/body.html')}
<script>
{data_js}</script>
<script>
{rd('src/icons.js')}
{rd('src/app.js')}
{rd('src/lyrics.js')}
{rd('src/listen.js')}
</script>
</body>
</html>
"""
out = os.path.join(root, "index.html")  # GitHub Pages serves this file from the repo root
open(out, "w", encoding="utf-8").write(html)
print(f"wrote {out} ({len(html)/1e6:.2f} MB, {len(covers)} baked covers of {len(d['tracks'])} tracks)")
