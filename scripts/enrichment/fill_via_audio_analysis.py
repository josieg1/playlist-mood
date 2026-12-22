import pandas as pd
import requests
import time
import json
import os

CACHE_FILE = "audio_analysis_cache.json"


def load_cache():
    if os.path.exists(CACHE_FILE):
        return json.load(open(CACHE_FILE))
    return {}


def save_cache(cache):
    json.dump(cache, open(CACHE_FILE, "w"))


def analyze(preview_url, cache):
    if preview_url in cache:
        return cache[preview_url]
    result = None
    try:
        audio = requests.get(preview_url, timeout=20).content
        with open("/tmp/_clip.mp3", "wb") as f:
            f.write(audio)
        resp = requests.post(
            "https://api.reccobeats.com/v1/analysis/audio-features",
            files={"audioFile": ("clip.mp3", open("/tmp/_clip.mp3", "rb"), "audio/mpeg")},
            timeout=30,
        )
        if resp.status_code == 200:
            result = resp.json()
        else:
            print(f"  [warn] status {resp.status_code}: {resp.text[:200]}")
    except Exception as e:
        print(f"  [warn] failed: {e}")
    cache[preview_url] = result
    time.sleep(0.5)
    return result


def main():
    enriched = pd.read_csv("/home/claude/november_2026_enriched.csv")
    original = pd.read_csv("/mnt/user-data/uploads/125db8bf-november_2026.csv")
    cache = load_cache()

    missing_idx = enriched[enriched["Energy"].isna()].index
    print(f"{len(missing_idx)} rows to fill via direct audio analysis")

    for idx in missing_idx:
        row = enriched.loc[idx]
        orig_row = original.iloc[idx]
        preview_url = orig_row.get("Track Preview URL")
        if not isinstance(preview_url, str) or not preview_url:
            print(f"  no preview URL for {row['Track Name']}, skipping")
            continue
        feats = analyze(preview_url, cache)
        if feats:
            enriched.loc[idx, "Danceability"] = feats.get("danceability")
            enriched.loc[idx, "Energy"] = feats.get("energy")
            enriched.loc[idx, "Loudness"] = feats.get("loudness")
            enriched.loc[idx, "Speechiness"] = feats.get("speechiness")
            enriched.loc[idx, "Acousticness"] = feats.get("acousticness")
            enriched.loc[idx, "Instrumentalness"] = feats.get("instrumentalness")
            enriched.loc[idx, "Liveness"] = feats.get("liveness")
            enriched.loc[idx, "Valence"] = feats.get("valence")
            enriched.loc[idx, "Tempo"] = feats.get("tempo")
            # Key/Mode intentionally left blank -- this endpoint doesn't return them
            print(f"  filled: {row['Track Name']} — {row['Artist Name(s)']}")
        else:
            print(f"  still missing: {row['Track Name']} — {row['Artist Name(s)']}")

    save_cache(cache)
    enriched.to_csv("/home/claude/november_2026_enriched.csv", index=False)
    still_missing = enriched[enriched["Energy"].isna()]
    print(f"\nDone. {len(missing_idx) - len(still_missing)}/{len(missing_idx)} filled via audio analysis.")
    print(f"Still missing entirely: {len(still_missing)}")
    no_key = enriched[enriched["Key"].isna()]
    print(f"Rows with Key/Mode unknown (audio-analysis path, no catalog key data): {len(no_key)}")


if __name__ == "__main__":
    main()
