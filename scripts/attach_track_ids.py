"""Attach Spotify track ids to data/mood_data.json (join on track + artist + date) from the pipeline dataframe."""
import json, sys, pandas as pd
pkl, path = sys.argv[1], sys.argv[2]
f = pd.read_pickle(pkl)
f["d"] = f["Added At"].dt.strftime("%Y-%m-%d")
key = {(r["Track Name"], r["Artist Name(s)"], r["d"]): r["Track URI"].split(":")[-1] for _, r in f.iterrows()}
d = json.load(open(path))
miss = 0
for t in d["tracks"]:
    t["id"] = key.get((t["track"], t["artist"], t["date"]))
    miss += t["id"] is None
for day, v in d["daily"].items():
    for s in v["songs"]:
        s["id"] = key.get((s["track"], s["artist"], day)); miss += s["id"] is None
json.dump(d, open(path, "w"), separators=(",", ":"))
print("missing ids:", miss)
