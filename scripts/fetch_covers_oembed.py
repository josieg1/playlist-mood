"""Fill in missing album covers from Spotify's public oEmbed endpoint. Needs no API key.
Reads track ids from data/mood_data.json and adds to data/spotify_meta.json. Resumable: skips ids that already have a cover.
Covers only: album names come from fetch_spotify_meta.py."""
import json, os, re, sys, time, requests
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, META = os.path.join(ROOT, "data/mood_data.json"), os.path.join(ROOT, "data/spotify_meta.json")

class RateLimited(Exception): pass

def fetch(track_id):
    r = requests.get("https://open.spotify.com/oembed", params={"url": f"spotify:track:{track_id}"}, timeout=20)
    if r.status_code == 429: raise RateLimited(r.headers.get("Retry-After", "unknown"))
    if r.status_code != 200: return track_id, None
    url = r.json().get("thumbnail_url")
    if not url: return track_id, None
    # Use the same image host as the Web API, not whichever CDN node answered.
    url = re.sub(r"^https://[^/]+\.spotifycdn\.com/", "https://i.scdn.co/", url)
    # Spotify names its image sizes by prefix: 1e02 is 300px, 4851 is 64px.
    small = re.sub(r"ab67616d00001e02", "ab67616d00004851", url)
    return track_id, {"cover": url, "cover_sm": small, "track_url": f"https://open.spotify.com/track/{track_id}"}

def main(limit=None):
    meta = json.load(open(META)) if os.path.exists(META) else {}
    ids = sorted({t["id"] for t in json.load(open(DATA))["tracks"] if t.get("id")})
    todo = [i for i in ids if not meta.get(i, {}).get("cover")][:limit]
    print(len(todo), "to fetch", flush=True)
    failed = []
    with ThreadPoolExecutor(4) as pool:
        for n in range(0, len(todo), 40):
            try:
                for i, m in pool.map(fetch, todo[n:n+40]):
                    if m: meta[i] = {**meta.get(i, {}), **m}
                    else: failed.append(i)
            except RateLimited as e:
                print("rate limited, retry after", e, "seconds; run again later", flush=True); break
            finally:
                json.dump(meta, open(META, "w"))
            time.sleep(0.3)
    print("covers:", sum(1 for i in ids if meta.get(i, {}).get("cover")), "of", len(ids), "| not found:", failed)

if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else None)
