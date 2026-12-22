"""Fetch album art + link metadata for every track via Spotify's Web API (Client Credentials).
Reads SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET from the environment (or spotify_creds.json for local use).
Writes data/spotify_meta.json keyed by track id. Resumable: skips ids already cached."""
import json, os, sys, time, requests, pandas as pd

def creds():
    cid, sec = os.environ.get("SPOTIFY_CLIENT_ID"), os.environ.get("SPOTIFY_CLIENT_SECRET")
    if cid and sec: return cid, sec
    c = json.load(open("spotify_creds.json")); return c["client_id"], c["client_secret"]

def token():
    cid, sec = creds()
    r = requests.post("https://accounts.spotify.com/api/token", timeout=20,
        data={"grant_type": "client_credentials", "client_id": cid, "client_secret": sec})
    r.raise_for_status(); return r.json()["access_token"]

def pick(images, want):
    if not images: return None
    best = min(images, key=lambda i: abs((i.get("width") or 0) - want))
    return best["url"]

def main(pickle_path, out_path):
    ids = sorted({u.split(":")[-1] for u in pd.read_pickle(pickle_path)["Track URI"].dropna()})
    cache = json.load(open(out_path)) if os.path.exists(out_path) else {}
    todo = [i for i in ids if i not in cache]
    print(len(ids), "tracks;", len(todo), "to fetch", flush=True)
    H = {"Authorization": "Bearer " + token()}
    for n in range(0, len(todo), 50):
        chunk = todo[n:n+50]
        for attempt in range(6):
            r = requests.get("https://api.spotify.com/v1/tracks", params={"ids": ",".join(chunk)}, headers=H, timeout=30)
            if r.status_code == 429:
                time.sleep(int(r.headers.get("Retry-After", "5")) + 1); continue
            if r.status_code == 401: H = {"Authorization": "Bearer " + token()}; continue
            break
        if r.status_code != 200:
            print("batch failed", r.status_code, r.text[:200], flush=True); continue
        for t in r.json().get("tracks", []):
            if not t: continue
            a = t.get("album", {})
            cache[t["id"]] = {
                "cover": pick(a.get("images"), 300), "cover_sm": pick(a.get("images"), 64),
                "album": a.get("name"), "album_url": (a.get("external_urls") or {}).get("spotify"),
                "track_url": (t.get("external_urls") or {}).get("spotify"),
                "release": a.get("release_date"), "album_type": a.get("album_type"),
            }
        json.dump(cache, open(out_path, "w"))
        print(f"{min(n+50, len(todo))}/{len(todo)}", flush=True)
        time.sleep(0.3)
    miss = [i for i in ids if i not in cache or not cache[i].get("cover")]
    print("done; missing covers:", len(miss), miss[:10])

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
