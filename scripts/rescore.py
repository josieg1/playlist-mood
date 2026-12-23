"""Give one song a key and redo its scores with the pipeline's rules. Every other song's scores stay as they are."""
import math, statistics, sys

# Same tables as pipeline.py, which needs pandas and the raw exports to run.
KEY_SEVERITY = {  # (key, mode): severity; mode 1 is major, 0 is minor
    (0,0):0.55, (0,1):0.05, (1,0):0.65, (1,1):0.35, (2,0):0.55, (2,1):0.05, (3,0):0.95, (3,1):0.10,
    (4,0):0.30, (4,1):0.05, (5,0):0.95, (5,1):0.15, (6,0):0.60, (6,1):0.10, (7,0):0.55, (7,1):0.05,
    (8,0):0.75, (8,1):0.80, (9,0):0.25, (9,1):0.05, (10,0):0.90, (10,1):0.10, (11,0):0.35, (11,1):0.75,
}
MOODS = ["Happy", "Exuberance", "Energetic", "Frantic", "Anxious/Sad", "Depression", "Calm", "Contentment"]
RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758]
mean = statistics.mean


def energy(s):
    return 0.45 * s["energy"] + 0.25 * s["norm_loudness"] + 0.20 * s["norm_tempo"] + 0.10 * s["danceability"]


def place(tracks, energy_axis, stress_axis):
    """Mood, intensity and research valence for a point on the mood wheel."""
    energies = [energy(t) for t in tracks]
    center = 0.5 + 0.25 * (mean(energies) - 0.5)
    ez = (energy_axis - center) / statistics.stdev(energies)
    hz = (0.5 - stress_axis) / statistics.stdev(t["stress_axis"] for t in tracks)
    angle = math.degrees(math.atan2(ez, hz)) % 360
    i = int(angle // 45) % 8
    frac = (angle - i * 45) / 45
    return {"mood": MOODS[int((angle + 22.5) // 45) % 8],
            "intensity": round(min(math.hypot(ez, hz) / 2.6, 1.0), 3),
            "research_valence": round(RV_ANCHORS[i] * (1 - frac) + RV_ANCHORS[(i + 1) % 8] * frac, 3)}


def set_key(data, o):
    tracks = data["tracks"]
    hits = [t for t in tracks if t["id"] == o["id"]]
    named = [t["key_name"] for t in tracks if t["key"] == o["key"]]
    if not hits or not named or (o["key"], o["mode"]) not in KEY_SEVERITY:
        sys.exit(f"song_keys.json: bad song id, key or mode for {o['track']!r}")
    for t in hits:
        severity = KEY_SEVERITY[o["key"], o["mode"]]
        stress = round(min(1.0, 0.75 * (1 - t["valence"]) + 0.25 * severity + (0.30 if t["genre_flag"] else 0)), 3)
        new = {"key": o["key"], "mode": o["mode"], "key_name": named[0], "key_severity": severity, "key_has_data": True,
               "stress_axis": stress, "happiness_score": round(1 - stress, 3), **place(tracks, energy(t), stress)}
        day = data["daily"][t["date"]]
        for s in [t] + [s for s in day["songs"] if s["id"] == o["id"]]:
            s.update(new)
        placed = place(tracks, mean(s["energy_axis"] for s in day["songs"]), mean(s["stress_axis"] for s in day["songs"]))
        day.update(mood=placed["mood"], intensity=placed["intensity"], avg_research_valence=placed["research_valence"],
                   avg_happiness_score=round(mean(s["happiness_score"] for s in day["songs"]), 3))
        month = next(m for m in data["monthly"] if m["month"] == t["date"][:7])
        in_month = [s for s in tracks if s["date"][:7] == month["month"]]
        month.update(avg_research_valence=round(mean(s["research_valence"] for s in in_month), 3),
                     avg_happiness_score=round(mean(s["happiness_score"] for s in in_month), 3))
