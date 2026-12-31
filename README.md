# Music Mood Diary

Every song in a day-by-day playlist, sorted into Thayer's eight moods (Happy, Exuberance, Energetic, Frantic, Anxious/Sad, Depression, Calm, Contentment) and drawn as colored pixel faces. 1,929 tracks, 444 days, March 2025 – December 2026.

The interface uses the dark mode of the [ccatalog.fun design system](https://ccatalog.fun/design-system): grayscale chrome, notched corners, group boxes, instant state changes. Color is reserved for the mood faces.

- **Timeline**: every song by date added, height set by its mood score. Shows a month to everything at once; drag the strip underneath to reach any date.
- **Calendar**: each day's average mood, laid out month by month.
- **Songs**: search and browse every song with its album cover.

Picking a mood in the sidebar filters all three views.

## Run it

It is a single static file. Open `index.html`, or see it live at https://josieg1.github.io/playlist-mood/. GitHub Pages publishes the `main` branch from the repo root, so merging a rebuilt `index.html` updates the site.

```
python3 scripts/build_site.py     # src/ + data/ -> index.html
```

## Diaries for other people

https://josieg1.github.io/playlist-mood/make/ makes a diary from anyone's playlists: Spotify playlists saved with Exportify (CSV or ZIP), or Apple Music playlists exported as XML. Everything runs in the browser. Missing measurements come from ReccoBeats, and songs without a usable id are looked up on Deezer. If nobody has measurements for a song, `maker/clip.js` works them out from Deezer's 30-second clip with fixed formulas and no AI. Those moods are rougher, and the diary labels them. Songs go on the day they were added in the maker's own time zone, which is kept with the diary.

```
node maker/build.js     # maker/ + src/ + data/ -> make/index.html
```

`maker/score.js` is a copy of the rules in `scripts/rescore.py`. After changing a rule, change it there too. The build scores every song in this diary with both and stops if a mood differs.

## Add a month

Save the playlist as a CSV with Exportify. Exportify gives times in UTC; the script puts each song on its day in Chicago (`TIME_ZONE` in `scripts/rescore.py`). The scale is fixed, so earlier songs keep their moods. The CSVs stay out of the repo.

```
python3 scripts/add_month.py path/to/month.csv     # scores the new songs, saves lengths and album names
python3 scripts/fetch_covers_oembed.py             # album covers, no key needed
python3 scripts/fetch_streaming_links.py deezer    # direct Deezer links
python3 scripts/build_site.py
node maker/build.js
```

It stops if a song has no measurements. Then update the totals at the top of this file and under Sources in `src/body.html`.

## How a song becomes a mood

```
Exportify CSVs ──► scripts/pipeline.py ──► scripts/export_data.py ──► data/mood_data.json
                    (audio features,        (tracks / monthly / daily)        │
                     key)                                                      ▼
                                       data/spotify_meta.json ───────► scripts/build_site.py ──► index.html
```

- `energy_axis = 0.45·Energy + 0.25·loudness + 0.20·tempo + 0.10·Danceability` (loudness and tempo normalized), with its middle at 0.546. That was halfway from 0.5 to the playlist's average, and it's fixed, so a song's mood never depends on the other songs (`SCALE` in `scripts/rescore.py`).
- `stress_axis = 0.75·(1 − Valence) + 0.25·key_severity + 0.10·(energy_axis − its middle)`, kept between 0 and 1.
- Genre is not part of the score.
- Both axes are divided by a fixed spread, the angle picks one of eight 45° sectors, and the distance from center is the intensity. The angle also gives the research valence, which is pulled toward 0.5 as the intensity drops.
- A key colored Frantic, Anxious/Sad or Depression pulls the stress toward 0.70: a quarter of the way, or halfway for a cheerful song (valence of 0.75 or more, 0.60 in a minor key). A cheerful song in a minor key that would still come out Calm or Contentment moves three quarters of the way. `stress_lift` is the amount added.
- When only that pull turns a Calm or Contentment song into Depression, it needs an intensity of 0.25. A weaker one stays as it was.
- A song that comes out Happy with an intensity under 0.25 counts as Calm.
- The stress level in a song's details is `stress_axis + 0.75·(energy_axis − middle)`, ranked against every other song. It is for reading only and doesn't pick the mood (`stressLevel` in `src/app.js`).
- A song that comes out Exuberance with a stress of 0.39 or more counts as Energetic.
- A song that comes out Energetic with an intensity under 0.34 counts as its key's mood, but in D major it stays Energetic with a stress of 0.39 or more. If its key is colored Happy it counts as Calm (Anxious/Sad if its valence is under 0.5 and its stress at least 0.465, or if its valence is under 0.6 and its danceability under 0.5).
- A song that comes out Energetic with a tempo under 125 and an energy under 0.80 counts as its key's mood. If the key is colored Happy or Exuberance, it counts as Anxious/Sad or Calm by the same test. In D major, a song with an intensity under 0.34 and a stress of 0.39 or more needs the fast tempo even if its energy is high.
- If either of those two rules would make a song Contentment, it counts as Anxious/Sad instead if it passes the same Anxious/Sad test, its intensity is at least 0.25 and its tempo is under 110.
- A song that comes out Depression in a key colored Contentment with an intensity under 0.30 counts as Contentment.
- A song that lands on Anxious/Sad in a key colored Contentment with an intensity of at least 0.06 and under 0.25 counts as Contentment.
- A song that would count as Calm with an energy axis above the middle counts as Anxious/Sad instead if it passes that same Anxious/Sad test, or if its tempo is at least 125 and its valence under 0.5. This applies in any key.
- A song that comes out Contentment with an intensity under 0.25 counts as Depression if its key is minor or its stress is at least 0.465, unless its tempo is at least 125, or its key is dark or colored Contentment or Happy.
- A song that comes out Calm counts as Depression if its valence is under 0.40, its energy at least 0.10 and its stress at least 0.465. It stays Calm if its key is dark, colored Happy or E major, or if it lasts 3:50 or less and its stress is under 0.565.
- In E major or a key colored Happy, a song that comes out Calm counts as Anxious/Sad if its valence is at least 0.335 and under 0.40, its energy at least 0.10, its stress at least 0.465 and it lasts over four minutes.
- A song that lands on Calm with an intensity under 0.25 and an energy under 0.40 counts as Contentment in a key colored Contentment, if the rule above didn't make it Depression.
- A song that comes out Happy in a minor key counts as Frantic if its tempo is at least 125.
- A song that comes out Exuberance counts as Energetic if its tempo is at least 125, its loudness at least 0.80 and its stress at least 0.30, unless its key is colored Exuberance.
- Otherwise, a song that comes out Exuberance in a key colored Contentment counts as Contentment if its tempo is under 125 and its energy under 0.80, or if its energy is under 0.65.
- Any other song that comes out Exuberance with a valence under 0.60 (0.70 in a minor key) counts as Energetic if its tempo is at least 125 or its energy at least 0.80, unless its key is colored Exuberance. With an energy of 0.90 or more, or a danceability under 0.62, the valence limit is 0.63.
- What is left of Exuberance in a key colored Contentment counts as Contentment if its tempo is under 125, its valence under 0.83 and its energy under 0.85.
- A song in one of those dark keys that comes out Calm with a stress of 0.50 or more and an intensity of at least 0.25 counts as its key's mood, or as Anxious/Sad if its energy doesn't fit that mood.
- A song in one of those dark keys that is cheerful, or would come out Happy or Exuberance without the pull, counts as its key's mood unless its energy is 0.80 or more. A cheerful song that comes out Energetic after the pull stays Energetic, whatever its tempo or strength. It is Anxious/Sad instead if its energy is above the middle in a Depression key or below it in a Frantic key.
- The last rules (`settle` in `scripts/rescore.py`) were tuned on songs Josie picked moods for:
  - Happy in a key colored Calm counts as Contentment if its energy is under 0.50, its valence under 0.915 and its danceability under 0.90.
  - Happy in a key colored Exuberance counts as Exuberance if its tempo is at least 125 and its energy at least 0.60.
  - A Happy song with an intensity under 0.25 in a key colored Contentment counts as Contentment instead of Calm, or as Anxious/Sad if its stress is at least 0.455.
  - A Calm song in a dark key with an intensity under 0.25 gets a dark mood if it passes the Anxious/Sad test with a stress of at least 0.50, lasts over three minutes and has a loudness from 0.62 to 0.86.
  - Energetic in a key colored Calm stays Energetic if its tempo is at least 125 and its intensity at least 0.25.
  - Energetic or Exuberance counts as Frantic if its energy is at least 0.80, its danceability under 0.50 and its valence under 0.65.
  - A song that only its key makes Contentment, with a danceability under 0.50, counts as Frantic if it came out Energetic or Frantic with an energy of at least 0.75, and as Anxious/Sad if it came out Anxious/Sad or Depression with an energy of at least 0.60.
  - Energetic counts as Frantic if its tempo is at least 125 and its valence under 0.50, with an energy score of at least 0.798, or an energy of at least 0.85 in a minor key.
  - Energetic counts as Frantic if its tempo is at least 125, its stress at least 0.595 and its valence under 0.75.
  - Frantic counts as Anxious/Sad if its tempo is under 125, its energy under 0.80, its stress from 0.53 to 0.59 and it lasts over 2:30, unless its key is dark.
  - Frantic also counts as Anxious/Sad in any key if its tempo is under 125, its energy under 0.80 and its stress at least 0.66, unless its danceability is at least 0.55, its energy 0.69, its loudness 0.785 and its tempo 95.
  - What is left of Frantic in a key colored Contentment counts as Contentment if its danceability is at least 0.575 and its energy under 0.65.
- After all of these, a song that is still Happy with a stress over 0.12 or a danceability under 0.70 counts as Exuberance if its energy is above the middle, or else as Contentment.
- The *How it's weighed* page inside the app (`src/weighed.js`) shows these sums for any song, and documents every constant and source (Thayer, Schubart's key characteristics, ReccoBeats).

## Correcting a mood

If the scores get a song wrong, its mood can be set by hand, one song at a time, in `data/mood_overrides.json`. The scoring rules and the song's scores don't change, and the page says when a mood was set by hand. Rebuild with `scripts/build_site.py` afterwards.

A song whose data came without a key can be given one in `data/song_keys.json` (`key` counts up from C = 0, `mode` is 1 for major and 0 for minor). The build then redoes that song's scores and mood, and its day's and month's averages, with the pipeline's rules (`scripts/rescore.py`). Run `scripts/rescore.py` on its own to place every song again after changing where the middle of energy sits.

When Spotify measured a song at half or double its real speed, put the real tempo in `data/song_tempos.json` (`id`, `track`, `artist`, `bpm`). The build scores the song again.

## Album covers

`scripts/fetch_covers_oembed.py` fills in any missing cover from Spotify's public oEmbed endpoint. It needs no key, and it only asks for songs that don't have a cover yet.

```
python3 scripts/fetch_covers_oembed.py
python3 scripts/build_site.py
```

`scripts/fetch_spotify_meta.py` is optional. It adds album names and release dates through the Spotify Web API, and stops if the app's daily limit is spent.

```
export SPOTIFY_CLIENT_ID=...  SPOTIFY_CLIENT_SECRET=...
python3 scripts/fetch_spotify_meta.py
```

Credentials are read from the environment (or a local, git-ignored `spotify_creds.json`) and are never written into the page or the repo.

## Lyrics

**Show lyrics** in a song's details slides in a panel with the words. The browser asks [LRCLIB](https://lrclib.net) for them at that moment, first by exact title, artist, album and length, then by a search that ignores tags such as "Remastered 2010". No key or server is needed, and LRCLIB's lyrics are never saved in the page or this repo.

When LRCLIB doesn't have a song, the page asks [MusicBrainz](https://musicbrainz.org) whether it is a cover, and shows the words of the original with its performer's name. If that doesn't settle it, the reader can pick from songs with the same title or type the original artist. This works the same in the diary maker. Originals already known are in `data/cover_originals.json`, as `{Spotify id: [title, artist]}`.

To add the words for a song LRCLIB doesn't have, put them in `data/lyrics/<Spotify id>.txt` and rebuild. Leave a blank line between verses, and put labels such as `[Chorus]` on their own line.

`data/track_lengths.json` holds the song lengths used for matching. `scripts/add_month.py` fills it in for new songs, and `scripts/track_lengths.py` rebuilds it from a folder of CSVs.

## Listening

Clicking the colored strip with the album cover at the top of a song's details opens a window of streaming services. Spotify, Apple Music and Deezer open the song itself when its link is known; everything else opens a search for the title and artist. The list is at the top of `src/listen.js`.

`scripts/fetch_streaming_links.py` finds the Apple Music and Deezer links by title, artist and length. It needs no key, and only asks for songs it hasn't looked up yet. The page itself looks up any Apple Music link that isn't saved when the window opens, so the Apple step can be skipped:

```
python3 scripts/fetch_streaming_links.py deezer
python3 scripts/fetch_streaming_links.py apple     # slow: Apple allows about 20 requests a minute
python3 scripts/build_site.py
```

## Layout

| Path | What |
| --- | --- |
| `src/` | `style.css`, `body.html`, `app.js`, `weighed.js`, `lyrics.js`, `listen.js` — the interface |
| `data/` | exported mood data, Spotify cover metadata, MusicBrainz genres (no longer used) |
| `scripts/` | pipeline, export, id attach, cover fetch, site build |
| `scripts/enrichment/` | one-off provenance scripts (ReccoBeats audio features, audio-file analysis, MusicBrainz genres) |
| `index.html` | the built site |
| `maker/` | the diary maker: start page, the scoring in JavaScript, and its build |
| `make/index.html` | the built diary maker |
| `store/` | the service that keeps shared diaries |

In the diary maker, a song's details show its closest moods with percentages, and people can choose another one. The percentages come from scoring the song 300 times with slightly different measurements (`chances` in `maker/score.js`), tuned on 40 random songs Josie judged. Changed moods are kept in the browser.

"Save my diary" makes a copy of the page with the diary's data in it (`diaryFile` in `maker/start.js`). It opens on its own on a computer, or through "Choose my files" on any device.

Diaries can also be shared by link, with changes saved as they are made, by the service in `store/` (see `store/README.md`). `maker/share.js` holds its address.

## Notes

- Spotify's audio-features and artist-genre endpoints are closed to new apps, so missing features came from ReccoBeats and genres from MusicBrainz.
- Pixel icons in `src/icons.js` are Streamline Pixel (CC BY 4.0), the set the ccatalog.fun design system uses. The dancer and the streaming service marks other than Spotify's are the exceptions, drawn for this page because the set has none.
- Redaction 20, Redaction 50 (key letters), and Red Hat Display, Text and Mono load from Google Fonts. Offline, the headlines fall back to Georgia.
