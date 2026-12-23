"""Read each song's length from the monthly playlist CSVs -> data/track_lengths.json ({track id: seconds}).
The page uses the length to pick the matching version when it looks up lyrics.

    python3 scripts/track_lengths.py path/to/csv-folder
"""
import csv, glob, json, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
songs = {t["id"] for t in json.load(open(os.path.join(root, "data/mood_data.json"), encoding="utf-8"))["tracks"]}
out = os.path.join(root, "data/track_lengths.json")
lengths = json.load(open(out)) if os.path.exists(out) else {}
for path in glob.glob(os.path.join(sys.argv[1], "*.csv")):
    for row in csv.DictReader(open(path, encoding="utf-8-sig")):
        track, ms = row["Track URI"].split(":")[-1], row.get("Track Duration (ms)") or row.get("Duration (ms)")
        if track in songs and ms:
            lengths[track] = round(int(ms) / 1000)
json.dump(dict(sorted(lengths.items())), open(out, "w"), indent=0)
print(f"{len(lengths)} lengths, {len(songs - lengths.keys())} songs without one")
