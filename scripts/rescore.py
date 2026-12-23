"""Redo scores in data/mood_data.json with the pipeline's rules, without the raw exports.

set_key gives one song a key and rescores it; every other song's scores stay as they are. build_site.py calls it.
Run this file on its own to place every song, day and month on the mood wheel again, after a change to any of the constants here."""
import json, math, os, statistics, sys

# Same tables as pipeline.py, which needs pandas and the raw exports to run.
# Schubart called Ab and B major very dark (0.80 and 0.75 until 2026-12-23), but the playlist's songs in them
# sound no sadder than the rest, so both now count like Db major.
KEY_SEVERITY = {  # (key, mode): severity; mode 1 is major, 0 is minor
    (0,0):0.55, (0,1):0.05, (1,0):0.65, (1,1):0.35, (2,0):0.55, (2,1):0.35, (3,0):0.95, (3,1):0.10,
    (4,0):0.30, (4,1):0.05, (5,0):0.95, (5,1):0.15, (6,0):0.60, (6,1):0.10, (7,0):0.55, (7,1):0.05,
    (8,0):0.75, (8,1):0.35, (9,0):0.25, (9,1):0.05, (10,0):0.90, (10,1):0.10, (11,0):0.35, (11,1):0.35,
}
MOODS = ["Happy", "Exuberance", "Energetic", "Frantic", "Anxious/Sad", "Depression", "Calm", "Contentment"]
RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758]
# Keys the page colors as Frantic, Anxious/Sad or Depression (KEY_MOODS in src/app.js). A song in one of them
# that sounds cheerful gets a middle ground: its stress moves halfway to 0.70, the usual stress of those moods.
# Josie chose this on 2026-12-23. "stress_lift" is how much was added.
DARK_KEYS = {(0,0), (1,0), (1,1), (2,0), (3,0), (5,0), (6,0), (7,0), (8,0), (8,1), (10,0), (11,1)}
CHEERFUL, DARK_STRESS = 0.75, 0.70
mean = statistics.mean
FAINT = 0.25  # a song that comes out Happy with less strength than this counts as Calm; pipeline.py and src/weighed.js use the same limit
STRESSED = 0.405  # a song that comes out Exuberance with this much stress or more counts as Energetic; same places
MIDDLE = 0.5  # how far the middle of energy moves from 0.5 toward the playlist's average; pipeline.py uses the same share


def energy(s):
    return 0.45 * s["energy"] + 0.25 * s["norm_loudness"] + 0.20 * s["norm_tempo"] + 0.10 * s["danceability"]


def wheel(tracks):
    """The middle of energy, and how widely energy and stress spread across the playlist, before any middle ground."""
    energies = [energy(t) for t in tracks]
    return 0.5 + MIDDLE * (mean(energies) - 0.5), statistics.stdev(energies), statistics.stdev(t["stress_axis"] - t.get("stress_lift", 0) for t in tracks)


def place(scale, energy_axis, stress_axis):
    """Mood, intensity and research valence for a point on the mood wheel."""
    middle, energy_spread, stress_spread = scale
    ez = (energy_axis - middle) / energy_spread
    hz = (0.5 - stress_axis) / stress_spread
    angle = math.degrees(math.atan2(ez, hz)) % 360
    i = int(angle // 45) % 8
    frac = (angle - i * 45) / 45
    intensity = min(math.hypot(ez, hz) / 2.6, 1.0)
    full_strength = RV_ANCHORS[i] * (1 - frac) + RV_ANCHORS[(i + 1) % 8] * frac
    return {"mood": MOODS[int((angle + 22.5) // 45) % 8], "intensity": round(intensity, 3),
            "research_valence": round(0.5 + (full_strength - 0.5) * intensity, 3)}  # the weaker the mood, the closer to the middle


def place_song(scale, energy_axis, stress_axis):
    placed = place(scale, energy_axis, stress_axis)
    if placed["mood"] == "Happy" and placed["intensity"] < FAINT:
        placed["mood"] = "Calm"
    elif placed["mood"] == "Exuberance" and round(stress_axis, 3) >= STRESSED:
        placed["mood"] = "Energetic"
    return placed


def place_day(scale, day):
    placed = place(scale, mean(s["energy_axis"] for s in day["songs"]), mean(s["stress_axis"] for s in day["songs"]))
    mood = day["songs"][0]["mood"] if len(day["songs"]) == 1 else placed["mood"]  # a lone song's day has the song's mood
    day.update(mood=mood, intensity=placed["intensity"], avg_research_valence=placed["research_valence"])


def place_month(tracks, month):
    month["avg_research_valence"] = round(mean(s["research_valence"] for s in tracks if s["date"][:7] == month["month"]), 3)


def stress_and_happiness(s, key, severity):
    if abs(severity - s["key_severity"]) > 1e-9:
        base = round(min(1.0, 0.75 * (1 - s["valence"]) + 0.25 * severity + (0.30 if s["genre_flag"] else 0)), 3)
    else:
        base = round(s["stress_axis"] - s.get("stress_lift", 0), 3)
    middle_ground = key in DARK_KEYS and s["valence"] >= CHEERFUL and base < DARK_STRESS
    stress = round((base + DARK_STRESS) / 2, 3) if middle_ground else base
    return {"key_severity": severity, "stress_axis": stress, "happiness_score": round(1 - stress, 3), "stress_lift": round(stress - base, 3)}


def update_song(s, new):
    s.update(new)
    if not s["stress_lift"]:
        del s["stress_lift"]


def apply_key_table(data):
    """Give every song the severity its key has now, after a change to KEY_SEVERITY. Songs with no key get the average."""
    average = mean(KEY_SEVERITY[t["key"], t["mode"]] for t in data["tracks"] if t["key_has_data"])
    for s in data["tracks"] + [s for day in data["daily"].values() for s in day["songs"]]:
        key = (s["key"], s["mode"]) if s["key_has_data"] else None
        update_song(s, stress_and_happiness(s, key, KEY_SEVERITY[key] if key else average))
    for day in data["daily"].values():
        day["avg_happiness_score"] = round(mean(s["happiness_score"] for s in day["songs"]), 3)
    for month in data["monthly"]:
        month["avg_happiness_score"] = round(mean(s["happiness_score"] for s in data["tracks"] if s["date"][:7] == month["month"]), 3)


def place_all(data):
    apply_key_table(data)
    scale = wheel(data["tracks"])
    for s in data["tracks"] + [s for day in data["daily"].values() for s in day["songs"]]:
        s.update(place_song(scale, energy(s), s["stress_axis"]))
    for day in data["daily"].values():
        place_day(scale, day)
    for month in data["monthly"]:
        place_month(data["tracks"], month)


def set_key(data, o):
    tracks = data["tracks"]
    hits = [t for t in tracks if t["id"] == o["id"]]
    named = [t["key_name"] for t in tracks if t["key"] == o["key"]]
    if not hits or not named or (o["key"], o["mode"]) not in KEY_SEVERITY:
        sys.exit(f"song_keys.json: bad song id, key or mode for {o['track']!r}")
    for t in hits:
        key = (o["key"], o["mode"])
        scores = stress_and_happiness(t, key, KEY_SEVERITY[key])
        new = {"key": o["key"], "mode": o["mode"], "key_name": named[0], "key_has_data": True,
               **scores, **place_song(wheel(tracks), energy(t), scores["stress_axis"])}
        day = data["daily"][t["date"]]
        for s in [t] + [s for s in day["songs"] if s["id"] == o["id"]]:
            update_song(s, new)
        place_day(wheel(tracks), day)
        day["avg_happiness_score"] = round(mean(s["happiness_score"] for s in day["songs"]), 3)
        month = next(m for m in data["monthly"] if m["month"] == t["date"][:7])
        in_month = [s for s in tracks if s["date"][:7] == month["month"]]
        place_month(tracks, month)
        month["avg_happiness_score"] = round(mean(s["happiness_score"] for s in in_month), 3)


if __name__ == "__main__":
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "mood_data.json")
    data = json.load(open(path, encoding="utf-8"))
    before = [t["mood"] for t in data["tracks"]]
    place_all(data)
    json.dump(data, open(path, "w", encoding="utf-8"), separators=(",", ":"))
    print(sum(a != t["mood"] for a, t in zip(before, data["tracks"])), "of", len(before), "songs changed mood")
