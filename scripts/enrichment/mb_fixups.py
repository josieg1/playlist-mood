import requests, time, json

HEADERS = {"User-Agent": "PlaylistMoodTool/1.0 (personal-project, contact: n/a)"}

def request_with_retry(url, params, max_tries=5):
    delay = 2.0
    for attempt in range(max_tries):
        try:
            r = requests.get(url, params=params, headers=HEADERS, timeout=20)
            time.sleep(1.5)
            if r.status_code == 200:
                return r, None
            if r.status_code == 503:
                time.sleep(delay); delay *= 2; continue
            return r, r.status_code
        except requests.exceptions.RequestException:
            time.sleep(delay); delay *= 2; continue
    return None, "failed_after_retries"

def best_candidate(name, limit=5):
    r, err = request_with_retry("https://musicbrainz.org/ws/2/artist/",
                                 {"query": f'artist:"{name}"', "fmt": "json", "limit": limit})
    if r is None or err:
        return None
    candidates = r.json().get("artists", [])
    best = None
    for c in candidates:
        r2, err2 = request_with_retry(f"https://musicbrainz.org/ws/2/artist/{c['id']}",
                                       {"inc": "genres", "fmt": "json"})
        if r2 is None or err2:
            continue
        data = r2.json()
        genres = sorted(data.get("genres", []), key=lambda g: -g["count"])
        genre_names = [g["name"] for g in genres]
        n_tags = sum(g["count"] for g in genres)
        cand_info = {"mbid": c["id"], "matched_name": c["name"], "genres": genre_names,
                     "score": c.get("score", 0), "n_tags": n_tags,
                     "disambiguation": c.get("disambiguation", "")}
        print(f"    candidate: {c['name']} ({c.get('disambiguation','')}) score={c.get('score')} genres={genre_names[:4]}", flush=True)
        if best is None or (cand_info["n_tags"] > best["n_tags"]):
            best = cand_info
    return best

if __name__ == "__main__":
    with open("musicbrainz_genres.json") as f:
        results = json.load(f)

    retry_names = ['Beck', 'Engelbert Humperdinck', 'Evie Irie', 'My Chemical Romance',
                   'Pebbles The Invisible Girl', 'Pink Floyd', 'SZA', 'triple j',
                   'Ivy Rush', 'Kid Cudi', 'Muse', 'Pearl Jam', 'Richard & Linda Thompson',
                   'Sex Pistols', 'Soundgarden', "The O'Jays", 'The Terrys',
                   'Trent Reznor and Atticus Ross']

    for name in retry_names:
        print(f"=== {name} ===", flush=True)
        best = best_candidate(name)
        if best is None:
            print(f"  -> still no result", flush=True)
            continue
        old = results.get(name, {})
        print(f"  -> BEST: {best['matched_name']} ({best['disambiguation']}) genres={best['genres'][:6]}", flush=True)
        results[name] = {"mbid": best["mbid"], "matched_name": best["matched_name"],
                          "genres": best["genres"], "error": None if best["genres"] or best["n_tags"]==0 else None}
        with open("musicbrainz_genres.json", "w") as f:
            json.dump(results, f, indent=2)

    print("FIXUP DONE")
