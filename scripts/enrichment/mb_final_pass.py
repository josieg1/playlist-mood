import requests, time, json

HEADERS = {"User-Agent": "PlaylistMoodTool/1.0 (personal-project, contact: n/a)"}

def req(url, params, max_tries=6):
    delay = 2.0
    for _ in range(max_tries):
        try:
            r = requests.get(url, params=params, headers=HEADERS, timeout=20)
            time.sleep(1.5)
            if r.status_code == 200:
                return r
            if r.status_code == 503:
                time.sleep(delay); delay *= 2; continue
            return None
        except requests.exceptions.RequestException:
            time.sleep(delay); delay *= 2; continue
    return None

def genres_for_mbid(mbid):
    r = req(f"https://musicbrainz.org/ws/2/artist/{mbid}", {"inc": "genres", "fmt": "json"})
    if r is None:
        return None
    genres = sorted(r.json().get("genres", []), key=lambda g: -g["count"])
    return [g["name"] for g in genres]

if __name__ == "__main__":
    with open("musicbrainz_genres.json") as f:
        results = json.load(f)

    # Known-correct MBIDs resolved manually earlier / via unambiguous lookup
    known = {
        "Muse": "9c9f1380-2516-4fc9-a3e6-f9f61941d090",  # UK rock band, confirmed earlier
    }
    for name, mbid in known.items():
        g = genres_for_mbid(mbid)
        if g is not None:
            results[name] = {"mbid": mbid, "matched_name": "Muse", "genres": g, "error": None}
            print(f"{name} -> manually resolved: {g[:8]}", flush=True)
        with open("musicbrainz_genres.json", "w") as f:
            json.dump(results, f, indent=2)

    # Wider search (type:Group filter where helpful) for the still-missing ones
    retry = ["Soundgarden", "Pearl Jam", "Richard & Linda Thompson", "The O'Jays",
             "The Terrys", "Trent Reznor and Atticus Ross", "Kid Cudi", "Ivy Rush",
             "Pebbles The Invisible Girl", "triple j"]
    for name in retry:
        r = req("https://musicbrainz.org/ws/2/artist/", {"query": f'artist:"{name}"', "fmt": "json", "limit": 8})
        if r is None:
            print(f"{name}: search failed", flush=True)
            continue
        candidates = r.json().get("artists", [])
        if not candidates:
            print(f"{name}: no candidates", flush=True)
            continue
        best = None
        for c in candidates[:5]:
            g = genres_for_mbid(c["id"])
            if g is None:
                continue
            n_tags = len(g)
            print(f"  {name} candidate: {c['name']} ({c.get('disambiguation','')}) score={c.get('score')} genres={g[:4]}", flush=True)
            if best is None or n_tags > best[2]:
                best = (c["id"], c["name"], n_tags, g)
        if best:
            results[name] = {"mbid": best[0], "matched_name": best[1], "genres": best[3], "error": None}
            print(f"{name} -> BEST: {best[1]} {best[3][:6]}", flush=True)
        else:
            print(f"{name}: no usable candidate", flush=True)
        with open("musicbrainz_genres.json", "w") as f:
            json.dump(results, f, indent=2)

    print("FINAL PASS DONE")
