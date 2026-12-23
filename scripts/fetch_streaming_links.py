"""Find each song's own page on Apple Music and Deezer -> data/links_apple.json and data/links_deezer.json.

Uses Apple's iTunes Search API and Deezer's public API. Neither needs a key. A song counts as found only when the
title, artist and length all match; songs without a match keep a search link on the page. Progress is saved as it goes,
and only songs not looked up yet are asked for, so it can be stopped and run again.

    python3 scripts/fetch_streaming_links.py deezer [minutes]
    python3 scripts/fetch_streaming_links.py apple [minutes]     # Apple allows about 20 requests a minute
"""
import collections, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load = lambda p: json.load(open(os.path.join(root, p), encoding="utf-8"))
service, minutes = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 1e9
out = os.path.join(root, f"data/links_{service}.json")   # {track id: link, or null when there is no match}
links = json.load(open(out)) if os.path.exists(out) else {}
lengths = load("data/track_lengths.json")
songs = {t["id"]: t for t in load("data/mood_data.json")["tracks"]}
stop = time.time() + minutes * 60

VERSION = r"\b(remaster(ed)?|remix(ed)?|mix|version|edit|live|mono|stereo|demo|session|recording|soundtrack|series|master)\b"
OTHER_TAKE = r"\b(live|remix|demo|acoustic|instrumental|karaoke|cover|tribute|sped up|slowed|session)\b"
def plain(title):
    drop = lambda m: "" if re.match(r"(feat|ft|featuring|with|from)\b", m[1], re.I) or re.search(VERSION, m[1], re.I) else m[0]
    short = re.sub(r"\s*[(\[]([^)\]]*)[)\]]", drop, title)
    short = re.sub(r"\s+(feat\.?|ft\.?|featuring)\s.*$", "", short, flags=re.I)
    return re.sub(r"\s+-\s.*$", "", short).strip() or title
def norm(s):
    s = unicodedata.normalize("NFKD", s).lower().replace("&", "and")
    return "".join(c for c in s if c.isalnum()) or s.strip()
name = lambda s: norm(re.sub(r"^the\s+", "", s, flags=re.I))
takes = lambda title: set(re.findall(OTHER_TAKE, title.lower()))

def score(song, title, artist, seconds):
    """Lower is better; None when it isn't the same recording."""
    theirs, off = name(artist), abs(seconds - lengths[song["id"]])
    if norm(plain(title)) != norm(plain(song["track"])) or takes(title) != takes(song["track"]) or off > 4:
        return None
    if not any(name(a) in theirs or theirs in name(a) for a in song["artist"].split(";")):
        return None
    return off + (0 if norm(title) == norm(song["track"]) else 2)
def best(song, results):
    scored = [(s, link) for title, artist, seconds, link in results if (s := score(song, title, artist, seconds)) is not None]
    return min(scored)[1] if scored else None

def get(url):
    for wait in (10, 30, 60, None):
        try:
            data = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20))
            if "error" not in data: return data
            if data["error"].get("code") != 4: return {}   # 4 is Deezer's "too many requests"
        except urllib.error.HTTPError as e:
            if e.code not in (403, 429, 502, 503): raise
        except (TimeoutError, urllib.error.URLError): pass
        if wait is None: sys.exit("The service keeps refusing. Run this again later.")
        time.sleep(wait)
def save(): json.dump(dict(sorted(links.items())), open(out, "w"), indent=0)

def deezer(q):
    time.sleep(.15)   # Deezer allows 50 requests in 5 seconds
    return [(r["title"], r["artist"]["name"], r["duration"], r["id"]) for r in get("https://api.deezer.com/search?" + urllib.parse.urlencode({"q": q, "limit": 25})).get("data", [])]
def apple(q, **more):
    time.sleep(3)
    data = get("https://itunes.apple.com/search?" + urllib.parse.urlencode({"term": q, "entity": "song", "country": "US", "limit": 50, **more}))
    return [(r["trackName"], r["artistName"], r["trackTimeMillis"] / 1000, re.sub(r"^https://music\.apple\.com/us/|&uo=\d+$", "", r["trackViewUrl"]))
            for r in data.get("results", []) if r.get("trackTimeMillis") and r.get("trackViewUrl")]

lead = lambda t: t["artist"].split(";")[0].strip()
todo = [t for i, t in songs.items() if i not in links]
if service == "apple":   # one request per artist covers most of the songs of artists who appear often
    for artist, n in collections.Counter(map(lead, todo)).most_common():
        if n < 3 or time.time() > stop: break
        results = apple(artist, attribute="artistTerm", limit=200)
        for t in todo:
            if lead(t) == artist and (link := best(t, results)): links[t["id"]] = link
        save()
for t in todo:
    if time.time() > stop: break
    if t["id"] in links: continue
    links[t["id"]] = best(t, {"deezer": deezer, "apple": apple}[service](f"{lead(t)} {plain(t['track'])}"))
    save() if len(links) % 20 == 0 else None
save()
print(f"{service}: {len(links)} of {len(songs)} looked up, {sum(v is not None for v in links.values())} found")
