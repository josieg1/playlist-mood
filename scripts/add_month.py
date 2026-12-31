"""Add a new month's playlist CSV to data/mood_data.json, scored with the rules in rescore.py.
Song lengths go in data/track_lengths.json and album names in data/spotify_meta.json.

Songs from before keep their moods, because the scale is fixed. Rows already in the diary are skipped, so it can be run
again. It stops if a song has no measurements (find those first, see scripts/enrichment). A song without a key counts
with the average severity. Afterwards run fetch_covers_oembed.py, fetch_streaming_links.py and build_site.py.

    python3 scripts/add_month.py path/to/month.csv
"""
import csv, json, os, sys
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rescore import AVERAGE_SEVERITY, KEY_SEVERITY, LENGTHS, TEMPO_RANGE, TIME_ZONE, energy, mean, place_all

KEY_NAMES = ["C", "C#/Db", "D", "D#/Eb", "E", "F", "F#/Gb", "G", "G#/Ab", "A", "A#/Bb", "B"]
LOUDNESS_RANGE = -28.714, -1.464  # same as in pipeline.py
MEASURED = "Valence", "Energy", "Loudness", "Tempo", "Danceability"


def share(value, limits):
    low, high = limits
    return round(min(1.0, max(0.0, (float(value) - low) / (high - low))), 3)


def read_song(row):
    if missing := [c for c in MEASURED if not row[c]]:
        sys.exit(f"{row['Track Name']!r} has no {', '.join(missing).lower()}")
    has_key = row["Key"] not in ("", "-1") and row["Mode"] != ""
    key, mode = (int(row["Key"]), int(row["Mode"])) if has_key else (None, None)
    s = {"valence": round(float(row["Valence"]), 3), "track": row["Track Name"], "artist": row["Artist Name(s)"].replace("; ", ";"),
         "energy": round(float(row["Energy"]), 3), "norm_loudness": share(row["Loudness"], LOUDNESS_RANGE),
         "norm_tempo": share(row["Tempo"], TEMPO_RANGE), "danceability": round(float(row["Danceability"]), 3),
         "mode": mode, "key": key, "key_name": KEY_NAMES[key] if has_key else "Unknown",
         "key_severity": KEY_SEVERITY[key, mode] if has_key else AVERAGE_SEVERITY, "key_has_data": has_key,
         "genres_raw": ", ".join(g.strip() for g in row["Genres"].split(",") if g.strip()), "id": row["Track URI"].split(":")[-1]}
    s["energy_axis"] = round(energy(s), 3)
    return s


def add(data, rows, albums):
    have = {(t["id"], t["datetime"]) for t in data["tracks"]}
    added, dates = 0, set()
    for row in rows:
        when = datetime.fromisoformat(row["Added At"].replace("Z", "+00:00")).astimezone(ZoneInfo(TIME_ZONE))  # the export gives UTC
        song, date = read_song(row), when.strftime("%Y-%m-%d")
        if (song["id"], when.isoformat()) in have:
            continue
        have.add((song["id"], when.isoformat()))
        LENGTHS[song["id"]] = round(int(row.get("Track Duration (ms)") or row["Duration (ms)"]) / 1000)  # some rules use it
        albums.setdefault(song["id"], {}).setdefault("album", row["Album Name"])
        data["tracks"].append({"date": date, "datetime": when.isoformat(), **song})
        day = data["daily"].setdefault(date, {"date": date, "songs": []})
        day["songs"].append({**song, "time": when.strftime("%I:%M %p").lstrip("0")})
        added += 1
        dates.add(date)
    data["tracks"].sort(key=lambda t: datetime.fromisoformat(t["datetime"]))
    data["daily"] = dict(sorted(data["daily"].items()))
    for date in dates:
        day = data["daily"][date]
        day["songs"].sort(key=lambda s: datetime.strptime(s["time"], "%I:%M %p"))
        day["count"] = len(day["songs"])
        day["avg_valence"] = round(mean(s["valence"] for s in day["songs"]), 3)
    months = {m["month"]: m for m in data["monthly"]}
    for month in {date[:7] for date in dates}:
        m = months.setdefault(month, {"month": month})
        m["avg_valence"] = round(mean(t["valence"] for t in data["tracks"] if t["date"][:7] == month), 3)
    data["monthly"] = [months[m] for m in sorted(months)]
    place_all(data)
    return added


if __name__ == "__main__":
    folder = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
    path = os.path.join(folder, "mood_data.json")
    data = json.load(open(path, encoding="utf-8"))
    before = [((t["id"], t["datetime"]), t["mood"]) for t in data["tracks"]]
    meta = json.load(open(os.path.join(folder, "spotify_meta.json"), encoding="utf-8"))
    added = add(data, list(csv.DictReader(open(sys.argv[1], encoding="utf-8-sig"))), meta)
    moods = {(t["id"], t["datetime"]): t["mood"] for t in data["tracks"]}
    moved = sum(moods[k] != mood for k, mood in before)
    json.dump(data, open(path, "w", encoding="utf-8"), separators=(",", ":"))
    json.dump(dict(sorted(LENGTHS.items())), open(os.path.join(folder, "track_lengths.json"), "w"), indent=0)
    json.dump(meta, open(os.path.join(folder, "spotify_meta.json"), "w"))
    print(f"{added} songs added, {len(data['tracks'])} in all over {len(data['daily'])} days; {moved} earlier songs changed mood")
