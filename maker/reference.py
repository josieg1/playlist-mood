"""The fixed scale for other people's diaries, from the data of Josie's: python3 reference.py <repo> -> JSON"""
import json, os, statistics, sys
repo = sys.argv[1]
sys.path.insert(0, os.path.join(repo, "scripts"))
import rescore as r
tracks = json.load(open(os.path.join(repo, "data/mood_data.json"), encoding="utf-8"))["tracks"]
middle, energy_spread, stress_spread = r.wheel(tracks)
name = lambda k: f"{k[0]},{k[1]}"
print(json.dumps({
    "middle": middle, "energySpread": energy_spread, "stressSpread": stress_spread,
    "averageSeverity": statistics.mean(t["key_severity"] for t in tracks if t["key_has_data"]),
    "keySeverity": {name(k): v for k, v in r.KEY_SEVERITY.items()}, "keyMoods": {name(k): v for k, v in r.KEY_MOODS.items()},
    "loudness": [-28.714, -1.464],  # the quietest and loudest songs in Josie's exports, in decibels
    "tempo": r.TEMPO_RANGE, "driven": r.DRIVEN, "undanceable": r.UNDANCEABLE, "pleased": r.PLEASED,
    "features": {f: statistics.mean(t[f] for t in tracks) for f in ("energy", "norm_loudness", "norm_tempo", "danceability")},
    "stressFeels": sorted(round(max(0, min(1, t["stress_axis"] + 0.75 * (t["energy_axis"] - middle))), 3) for t in tracks)[::10],
}))
