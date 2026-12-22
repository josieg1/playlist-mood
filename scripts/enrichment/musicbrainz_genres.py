import requests, time, json, os

HEADERS = {"User-Agent": "PlaylistMoodTool/1.0 (personal-project, contact: n/a)"}
OUT = "musicbrainz_genres.json"

def request_with_retry(url, params, max_tries=5):
    delay = 2.0
    for attempt in range(max_tries):
        try:
            r = requests.get(url, params=params, headers=HEADERS, timeout=20)
            time.sleep(1.5)
            if r.status_code == 200:
                return r, None
            if r.status_code == 503:
                time.sleep(delay)
                delay *= 2
                continue
            return r, r.status_code
        except requests.exceptions.RequestException as e:
            time.sleep(delay)
            delay *= 2
            continue
    return None, "failed_after_retries"

def search_artist(name):
    r, err = request_with_retry("https://musicbrainz.org/ws/2/artist/",
                                 {"query": f'artist:"{name}"', "fmt": "json", "limit": 1})
    if r is None or err:
        return None, err or r.status_code
    data = r.json()
    artists = data.get("artists", [])
    if not artists:
        return None, "no_match"
    return artists[0]["id"], artists[0]["name"]

def get_genres(mbid):
    r, err = request_with_retry(f"https://musicbrainz.org/ws/2/artist/{mbid}",
                                 {"inc": "genres", "fmt": "json"})
    if r is None or err:
        return [], err or r.status_code
    data = r.json()
    genres = sorted(data.get("genres", []), key=lambda g: -g["count"])
    return [g["name"] for g in genres], None

if __name__ == "__main__":
    with open("november_artists.json") as f:
        artist_names = json.load(f)

    results = {}
    if os.path.exists(OUT):
        with open(OUT) as f:
            results = json.load(f)

    # retry anything not yet cleanly resolved (missing, or previously errored)
    todo = [n for n in artist_names if n not in results or results[n].get("error")]
    print(f"{len(results)} already done, {len(todo)} to go", flush=True)

    for i, name in enumerate(todo):
        mbid, matched_name = search_artist(name)
        if mbid is None:
            results[name] = {"mbid": None, "matched_name": None, "genres": [], "error": matched_name}
            print(f"[{i+1}/{len(todo)}] {name}: NO MATCH ({matched_name})", flush=True)
        else:
            genres, err = get_genres(mbid)
            results[name] = {"mbid": mbid, "matched_name": matched_name, "genres": genres, "error": err}
            print(f"[{i+1}/{len(todo)}] {name} -> {matched_name}: {genres[:6]}", flush=True)
        with open(OUT, "w") as f:
            json.dump(results, f, indent=2)

    print("DONE")
