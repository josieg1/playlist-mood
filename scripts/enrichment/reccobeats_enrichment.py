"""
ReccoBeats Audio-Feature Enrichment
====================================

WHY THIS EXISTS
---------------
Spotify deprecated the audio-features endpoint for new developer apps back in
November 2024, and in February 2026 tightened things further -- which is why
Exportify's November export came back without Danceability / Energy / Key /
Loudness / Mode / Speechiness / Acousticness / Instrumentalness / Liveness /
Valence / Tempo / Time Signature / Genres. Every earlier month's export had
these columns; this one and future ones likely won't, because Exportify
itself can no longer get them from Spotify.

ReccoBeats (https://reccobeats.com) is a free, no-signup, no-API-key service
that serves "Spotify-style" audio features for a track looked up by its
Spotify ID -- effectively a drop-in replacement for the dead endpoint. It's
not Spotify's original numbers (nobody outside Spotify has those anymore),
and at least one report online says it "doesn't always work reliably," so
treat the output as an approximation and expect some tracks to come back
empty.

This script:
  1. Reads a lean Exportify export (the 19-column format with no audio
     features -- Track URI, Track Name, Artist Name(s), Album Name,
     Album Release Date, Track Duration (ms), Popularity, Explicit,
     Added By, Added At, etc.)
  2. Pulls the Spotify track ID out of each row's "Track URI"
  3. Looks each one up against ReccoBeats to fetch Spotify-style audio
     features
  4. Writes out a new CSV in the SAME 24-column schema as your other
     monthly exports (Track URI, Track Name, Album Name, Artist Name(s),
     Release Date, Duration (ms), Popularity, Explicit, Added By, Added At,
     Genres, Record Label, Danceability, Energy, Key, Loudness, Mode,
     Speechiness, Acousticness, Instrumentalness, Liveness, Valence, Tempo,
     Time Signature) so it drops straight into the existing pipeline.

ReccoBeats doesn't expose genre tags the way Spotify's own API did, so
"Genres" and "Record Label" are left blank for every row. That's fine for
the mood pipeline -- it already treats genre data as optional (genre_flag
only fires when genre text is present and matches specific keywords; no
genre text just means no genre-aggression nudge for that track, same as
plenty of tracks in your existing 1,729-track dataset).

SETUP
-----
pip install requests pandas --break-system-packages

USAGE
-----
python reccobeats_enrichment.py november_2026.csv

Outputs november_2026_enriched.csv next to the input file. Upload that
enriched file back into the chat and it can be folded into the pipeline
exactly like any other month.

Results are cached to reccobeats_cache.json in the current directory, so
you can stop and resume without re-fetching tracks already looked up.
"""

import sys
import os
import re
import json
import time
import requests
import pandas as pd

API_BASE = "https://api.reccobeats.com/v1"
CACHE_FILE = "reccobeats_cache.json"
RATE_LIMIT_SECONDS = 0.6

TARGET_COLUMNS = [
    "Track URI", "Track Name", "Album Name", "Artist Name(s)", "Release Date",
    "Duration (ms)", "Popularity", "Explicit", "Added By", "Added At",
    "Genres", "Record Label", "Danceability", "Energy", "Key", "Loudness",
    "Mode", "Speechiness", "Acousticness", "Instrumentalness", "Liveness",
    "Valence", "Tempo", "Time Signature",
]

FEATURE_FIELDS = [
    "danceability", "energy", "key", "loudness", "mode", "speechiness",
    "acousticness", "instrumentalness", "liveness", "valence", "tempo",
    "time_signature",
]


def load_cache():
    if os.path.exists(CACHE_FILE):
        with open(CACHE_FILE) as f:
            return json.load(f)
    return {}


def save_cache(cache):
    with open(CACHE_FILE, "w") as f:
        json.dump(cache, f)


def spotify_id_from_uri(uri):
    if not isinstance(uri, str):
        return None
    m = re.search(r"spotify:track:([A-Za-z0-9]+)", uri)
    return m.group(1) if m else None


def fetch_audio_features(spotify_id, cache, debug_first=False):
    """
    Try a couple of plausible ReccoBeats call shapes, since the documented
    examples aren't fully consistent about whether you can address a track
    directly by its Spotify ID or need to resolve a ReccoBeats UUID first.
    Caches the final feature dict (or None on failure) per Spotify ID.
    """
    if spotify_id in cache:
        return cache[spotify_id]

    result = None
    try:
        # Step 1: resolve a ReccoBeats track UUID from the Spotify ID
        # (confirmed shape: GET /v1/track?ids=<spotify_id> -> {"content": [{"id": "<uuid>", ...}]})
        resp = requests.get(f"{API_BASE}/track", params={"ids": spotify_id}, timeout=15)
        if debug_first:
            print("  [debug] track-lookup status:", resp.status_code)
            print("  [debug] body:", resp.text[:500])
        if resp.status_code == 200:
            data = resp.json()
            items = data.get("content") or data.get("data") or (data if isinstance(data, list) else [])
            if items:
                rb_id = items[0].get("id")
                if rb_id:
                    time.sleep(RATE_LIMIT_SECONDS)
                    # Step 2: fetch audio features by the resolved UUID
                    resp2 = requests.get(f"{API_BASE}/track/{rb_id}/audio-features", timeout=15)
                    if debug_first:
                        print("  [debug] by-uuid status:", resp2.status_code)
                        print("  [debug] body:", resp2.text[:500])
                    if resp2.status_code == 200:
                        result = resp2.json()
                        result.setdefault("time_signature", None)
    except Exception as e:
        print(f"  [warn] lookup failed for {spotify_id}: {e}")

    cache[spotify_id] = result
    time.sleep(RATE_LIMIT_SECONDS)
    return result


def main():
    if len(sys.argv) < 2:
        print("Usage: python reccobeats_enrichment.py your_lean_export.csv")
        sys.exit(1)

    in_path = sys.argv[1]
    df = pd.read_csv(in_path)
    cache = load_cache()

    matched = 0
    rows = []
    for i, row in df.iterrows():
        sid = spotify_id_from_uri(row.get("Track URI"))
        feats = fetch_audio_features(sid, cache, debug_first=(i == 0)) if sid else None
        if feats:
            matched += 1

        out = {
            "Track URI": row.get("Track URI"),
            "Track Name": row.get("Track Name"),
            "Album Name": row.get("Album Name"),
            "Artist Name(s)": row.get("Artist Name(s)"),
            "Release Date": row.get("Album Release Date"),
            "Duration (ms)": row.get("Track Duration (ms)"),
            "Popularity": row.get("Popularity"),
            "Explicit": row.get("Explicit"),
            "Added By": row.get("Added By"),
            "Added At": row.get("Added At"),
            "Genres": "",
            "Record Label": "",
        }
        for f in FEATURE_FIELDS:
            col = {
                "danceability": "Danceability", "energy": "Energy", "key": "Key",
                "loudness": "Loudness", "mode": "Mode", "speechiness": "Speechiness",
                "acousticness": "Acousticness", "instrumentalness": "Instrumentalness",
                "liveness": "Liveness", "valence": "Valence", "tempo": "Tempo",
                "time_signature": "Time Signature",
            }[f]
            out[col] = (feats or {}).get(f)

        rows.append(out)

        if i % 10 == 0:
            print(f"  ...{i}/{len(df)} processed ({matched} matched so far), saving cache checkpoint")
            save_cache(cache)

    save_cache(cache)
    out_df = pd.DataFrame(rows, columns=TARGET_COLUMNS)
    out_path = in_path.replace(".csv", "_enriched.csv")
    out_df.to_csv(out_path, index=False)

    print(f"\nDone. {matched}/{len(df)} tracks matched ({matched/len(df)*100:.1f}%).")
    print(f"Saved {out_path}")
    unmatched = out_df[out_df["Energy"].isna()]
    if len(unmatched):
        print(f"\n{len(unmatched)} tracks came back with no audio features (left blank):")
        for _, r in unmatched.iterrows():
            print(f"  - {r['Track Name']} — {r['Artist Name(s)']}")
        print("\nThese rows can't be mood-classified until filled in some other way.")


if __name__ == "__main__":
    main()
