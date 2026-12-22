import requests, time, json

HEADERS = {"User-Agent": "PlaylistMoodTool/1.0 (personal-project, contact: n/a)"}

def req(url, params, max_tries=8):
    delay = 3.0
    for _ in range(max_tries):
        try:
            r = requests.get(url, params=params, headers=HEADERS, timeout=25)
            time.sleep(2.0)
            if r.status_code == 200:
                return r
            time.sleep(delay); delay = min(delay * 1.7, 20)
        except requests.exceptions.RequestException:
            time.sleep(delay); delay = min(delay * 1.7, 20)
    return None

if __name__ == "__main__":
    with open("musicbrainz_genres.json") as f:
        results = json.load(f)

    retry = ["Soundgarden", "Pearl Jam", "Richard & Linda Thompson",
             "Trent Reznor and Atticus Ross", "Kid Cudi", "Ivy Rush"]
    for name in retry:
        r = req("https://musicbrainz.org/ws/2/artist/", {"query": f'artist:"{name}"', "fmt": "json", "limit": 3})
        if r is None:
            print(f"{name}: search still failing", flush=True)
            continue
        candidates = r.json().get("artists", [])
        if not candidates:
            print(f"{name}: no candidates", flush=True)
            continue
        c = candidates[0]
        r2 = req(f"https://musicbrainz.org/ws/2/artist/{c['id']}", {"inc": "genres", "fmt": "json"})
        if r2 is None:
            print(f"{name}: matched {c['name']} but genre lookup failed", flush=True)
            continue
        genres = [g["name"] for g in sorted(r2.json().get("genres", []), key=lambda g: -g["count"])]
        results[name] = {"mbid": c["id"], "matched_name": c["name"], "genres": genres, "error": None}
        print(f"{name} -> {c['name']}: {genres[:6]}", flush=True)
        with open("musicbrainz_genres.json", "w") as f:
            json.dump(results, f, indent=2)

    print("LAST RETRY DONE")
