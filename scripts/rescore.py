"""Redo scores in data/mood_data.json with the pipeline's rules, without the raw exports.

set_key and set_tempo correct one song and rescore it; every other song's scores stay as they are. build_site.py calls them.
Run this file on its own to place every song, day and month on the mood wheel again, after a change to any of the constants here."""
import json, math, os, statistics, sys

# Same tables as pipeline.py, which needs pandas and the raw exports to run.
# The order follows Schubart's descriptions and the numbers are judged from his words. On 2026-12-23 they moved
# halfway to an even spread from 0.05 to 0.95, so no two keys count the same.
KEY_SEVERITY = {  # (key, mode): severity; mode 1 is major, 0 is minor
    (0,0):0.61, (0,1):0.07, (1,0):0.72, (1,1):0.46, (2,0):0.59, (2,1):0.43,
    (3,0):0.95, (3,1):0.19, (4,0):0.35, (4,1):0.11, (5,0):0.93, (5,1):0.23,
    (6,0):0.68, (6,1):0.15, (7,0):0.64, (7,1):0.09, (8,0):0.79, (8,1):0.41,
    (9,0):0.30, (9,1):0.05, (10,0):0.89, (10,1):0.17, (11,0):0.40, (11,1):0.47,
}
KEY_MOODS = {  # (key, mode): the mood each key is colored on the page; same as KEY_MOODS in src/app.js
    (0,0):"Anxious/Sad", (0,1):"Contentment", (1,0):"Depression", (1,1):"Anxious/Sad", (2,0):"Depression", (2,1):"Energetic",
    (3,0):"Anxious/Sad", (3,1):"Contentment", (4,0):"Calm", (4,1):"Exuberance", (5,0):"Depression", (5,1):"Calm",
    (6,0):"Anxious/Sad", (6,1):"Happy", (7,0):"Anxious/Sad", (7,1):"Contentment", (8,0):"Frantic", (8,1):"Depression",
    (9,0):"Calm", (9,1):"Happy", (10,0):"Depression", (10,1):"Happy", (11,0):"Calm", (11,1):"Frantic",
}
MOODS = ["Happy", "Exuberance", "Energetic", "Frantic", "Anxious/Sad", "Depression", "Calm", "Contentment"]
RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758]
# Keys the page colors as Frantic, Anxious/Sad or Depression. A song in one of them
# that sounds cheerful has its stress moved halfway to 0.70, the usual stress of those moods.
# In a minor key a milder cheer is enough, and a song that would still come out Calm or Contentment moves three
# quarters of the way. Josie chose this on 2026-12-23. "stress_lift" is how much was added.
DARK_MOODS = "Frantic", "Anxious/Sad", "Depression"
DARK_KEYS = {key for key, mood in KEY_MOODS.items() if mood in DARK_MOODS}
CHEERFUL, CHEERFUL_MINOR, DARK_STRESS = 0.75, 0.60, 0.70
# Every other song in a dark key moves a quarter of the way. Josie asked for more weight on dark keys on 2026-12-23. A third
# or more would turn "Rebel Soul" Frantic, which Josie calls Depression.
DARK_PULL = 0.25
# A mildly Energetic song counts as its key's mood, or as Calm in a Happy key, since a faint Happy counts as Calm.
# Josie asked for this on 2026-12-23.
MILD = 0.34  # the strength an Energetic song needs to keep its mood whatever its key; also in pipeline.py and src/weighed.js
# An Energetic song needs a fast tempo or high energy. One with neither counts as its key's mood. If that key is Happy,
# Exuberance or Energetic, it keeps its stress and loses the energy: Calm under 0.5, Depression from there up.
# Josie asked for this on 2026-12-23, after "Suddenly Last Summer". Also in pipeline.py and src/weighed.js.
# A song in a dark key can sound happy without being happy: it is cheerful, or would be Happy or Exuberance without the
# pull. Unless it has high energy, its mood is always a dark one (dark_mood). Josie asked for this the same day, after
# "Just A Gigolo", which is Anxious/Sad.
FAST, LIVELY = 124.5, 0.797  # beats per minute (124.5 rounds up to 125) and Spotify's energy (0.797 rounds up to 0.80), about the middle of the Energetic songs
# An Exuberance song in a Contentment key counts as Contentment if it is slow by the same test, or has less energy than
# this at any tempo. Josie asked for this on 2026-12-23.
GENTLE = 0.65  # about the playlist's average energy; also in pipeline.py and src/weighed.js
PLEASED = 0.83, 0.85  # a song like that with less valence than the first, no fast tempo and less energy than the second counts as Contentment too; also in pipeline.py and src/weighed.js
TENSE = 0.30  # an Exuberance song in the Energetic key needs this much stress to count as Energetic; also in pipeline.py and src/weighed.js
LOUD = 0.80  # an Exuberance song this loud, fast and at least TENSE counts as Energetic; also in pipeline.py and src/weighed.js
UNEASY = 0.465  # with a valence under 0.5, enough stress to make a slow or barely Energetic song in a bright key Anxious/Sad instead of Calm; also in pipeline.py and src/weighed.js
STIFF = 0.50  # a song like that with less danceability than this needs no such stress, only a valence under 0.60; also in pipeline.py and src/weighed.js
BRIGHT = 0.70  # a fast or lively Exuberance song in a minor key with less valence than this counts as Energetic; also in pipeline.py and src/weighed.js
DOWNCAST, HUSHED = 0.40, 0.10  # a Calm song at least UNEASY with less valence than the first is Depression, unless it has less energy than the second or a Happy or Exuberance key; also in pipeline.py and src/weighed.js
SOFT = 0.40  # a Calm song in a Contentment key with less energy than this and under 25% strength counts as Contentment; also in pipeline.py and src/weighed.js
HEAVY, LONG = 0.565, 230  # a sad song like that stays Calm with less stress than the first, if it is no longer than this many seconds; also in pipeline.py and src/weighed.js
WISTFUL, LONGER = 0.335, 240  # the lowest valence and the length in seconds for a Calm song in a Happy or Exuberance key to be Anxious/Sad; also in pipeline.py and src/weighed.js
PLODDING = 110  # beats per minute; an uneasy Energetic song slower than this isn't Contentment in a Contentment key; also in pipeline.py and src/weighed.js
UNDANCEABLE = 0.62  # a danceability under this also puts an Exuberance song under the first DRIVEN limit; also in pipeline.py and src/weighed.js
DRIVEN = 0.63, 0.90  # with at least the second energy, an Exuberance song needs the first valence to stay there; also in pipeline.py and src/weighed.js
CHEERLESS = 0.65  # a lively Energetic or Exuberance song with less valence than this and less danceability than STIFF counts as Frantic; also in pipeline.py and src/weighed.js
WIRED = 0.798, 0.85  # a fast Energetic song with a valence under 0.50 counts as Frantic with at least the first energy on the wheel, or the second Spotify energy in a minor key; also in pipeline.py and src/weighed.js
BURDEN_FREE = 0.12  # the most stress a Happy song can have; also in pipeline.py and src/weighed.js
TOO_ENERGETIC = 0.585  # the energy score that makes a Happy song Exuberance; also in pipeline.py and src/weighed.js
SWAYING = 0.575  # with at least this danceability and less energy than GENTLE, a Frantic song in a Contentment key counts as Contentment; also in pipeline.py and src/weighed.js
DRIVING_BEAT = 0.55, 0.69, 0.785, 95  # danceability, energy, loudness and beats per minute that keep a slow, stressed song Frantic; also in pipeline.py and src/weighed.js
BARELY = 0.06  # with less strength than this, an Anxious/Sad song in a Contentment key stays; also in pipeline.py and src/weighed.js
EASED = 0.30  # a song that comes out Depression in a Contentment key needs this much strength to stay there; also in pipeline.py and src/weighed.js
ENERGY_SHARE = 0.10  # how much of a song's energy above or below the middle is added to its stress; also in src/weighed.js
TEMPO_RANGE = 64.043, 210.495  # the slowest and fastest songs in the raw exports, in beats per minute
mean = statistics.mean
with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "track_lengths.json")) as f:
    LENGTHS = json.load(f)  # seconds, by Spotify id
FAINT = 0.25  # a song that comes out Happy with less strength than this counts as Calm, and a peaceful song needs it before a dark key makes it Depression; pipeline.py and src/weighed.js use the same limit
STRESSED = 0.39  # a song that comes out Exuberance with this much stress or more counts as Energetic; same places
MIDDLE = 0.5  # how far the middle of energy moves from 0.5 toward the playlist's average; pipeline.py uses the same share


def energy(s):
    return 0.45 * s["energy"] + 0.25 * s["norm_loudness"] + 0.20 * s["norm_tempo"] + 0.10 * s["danceability"]


def energy_middle(tracks):
    return 0.5 + MIDDLE * (mean(energy(t) for t in tracks) - 0.5)


STRESS_SPREAD = 1.0816  # stress counts as this much more spread out than it is, the scale the rules were tuned on; also in pipeline.py and src/weighed.js


def wheel(tracks):
    """The middle of energy, and how widely energy and stress spread across the playlist, before the pull of a dark key."""
    return energy_middle(tracks), statistics.stdev(energy(t) for t in tracks), STRESS_SPREAD * statistics.stdev(t["stress_axis"] - t.get("stress_lift", 0) for t in tracks)


def place(scale, energy_axis, stress_axis):
    """Mood, intensity and research valence for a point on the mood wheel."""
    middle, energy_spread, stress_spread = scale
    ez = (energy_axis - middle) / energy_spread
    hz = (0.5 - stress_axis) / stress_spread
    angle = math.degrees(math.atan2(ez, hz)) % 360
    i = int(angle // 45) % 8
    frac = (angle - i * 45) / 45
    intensity = min(math.hypot(ez, hz) / 2.6, 1.0)
    full_strength = RV_ANCHORS[i] * (1 - frac) + RV_ANCHORS[(i + 1) % 8] * frac
    return {"mood": MOODS[int((angle + 22.5) // 45) % 8], "intensity": round(intensity, 3),
            "research_valence": round(0.5 + (full_strength - 0.5) * intensity, 3)}  # the weaker the mood, the closer to the middle


def bpm(s):
    low, high = TEMPO_RANGE
    return low + s["norm_tempo"] * (high - low)


def is_fast(s):
    return bpm(s) >= FAST


def is_slow(s):
    return not is_fast(s) and s["energy"] < LIVELY


def dark_mood(key, energetic):
    """A dark key's mood for a song that only sounds happy. Depression has low energy and Frantic high; Anxious/Sad is between them."""
    mood = KEY_MOODS[key]
    return "Anxious/Sad" if mood == ("Depression" if energetic else "Frantic") else mood


def place_song(scale, s, stress_axis, key=None, sounds=None):
    """Like place, with the rules that move a song to a neighboring mood. "sounds" is its mood without the pull of a dark key, or Cheerful."""
    placed = place(scale, energy(s), stress_axis)
    landed = placed["mood"]
    if placed["mood"] == "Exuberance" and round(stress_axis, 3) >= STRESSED:
        placed["mood"] = "Energetic"
    if placed["mood"] == "Happy" and placed["intensity"] < FAINT:
        placed["mood"] = "Calm"
    if placed["mood"] == "Depression" and sounds in ("Calm", "Contentment") and placed["intensity"] < FAINT:
        placed["mood"] = sounds  # too weak to call it Depression only for its key; Josie found those songs inconsistent on 2026-12-23
    # Calm is an absence of stress. A Calm song in a dark key with more stress than the middle takes a dark mood, unless
    # it's faint. Tuned on 2026-12-23 from Josie's verdict on "Am I Blue".
    if placed["mood"] == "Calm" and key in DARK_KEYS and round(stress_axis, 3) >= 0.5 and placed["intensity"] >= FAINT:
        placed["mood"] = dark_mood(key, energy(s) > scale[0])
    if placed["mood"] == "Energetic" and sounds == "Cheerful":  # the pull already made it Energetic, and Josie wants upbeat songs to stay so
        return placed
    if key in DARK_KEYS and sounds in ("Cheerful", "Happy", "Exuberance") and s["energy"] < LIVELY and placed["mood"] not in DARK_MOODS:
        placed["mood"] = dark_mood(key, energy(s) > scale[0])
    if placed["mood"] == "Depression" and KEY_MOODS.get(key) == "Contentment" and placed["intensity"] < EASED:
        placed["mood"] = "Contentment"  # too weak to outweigh its key; tuned on 2026-12-23 from Josie's verdict on "Win"
    if landed == "Anxious/Sad" and KEY_MOODS.get(key) == "Contentment" and BARELY <= placed["intensity"] < FAINT:
        placed["mood"] = "Contentment"  # the same for a faint Anxious/Sad; tuned the same day from Josie's verdicts on "She" by Jeff Lynne and seven songs like it
    # A faint Contentment song that is in a minor key or stressed is Depression, unless it's fast or in a Contentment
    # or Happy key. Tuned on 2026-12-23 from Josie's verdicts on "A Punch Up at a Wedding", "A Man Without Love" and "Pravda".
    light = key in KEY_MOODS and key not in DARK_KEYS and KEY_MOODS[key] not in ("Contentment", "Happy")
    gloomy = light and placed["intensity"] < FAINT and not is_fast(s) and (key[1] == 0 or round(stress_axis, 3) >= UNEASY)
    if placed["mood"] == "Contentment" and gloomy:
        placed["mood"] = "Depression"
    # Low energy alone doesn't make a sad song Calm. Very quiet ones, mostly instrumental, stay, and so do
    # short ones without much stress. Tuned on 2026-12-23 from Josie's verdicts on 54 songs, among them
    # "All Out of Love" and "Living on a Thin Line". Stress and length together match 43 of them, more than any other pair.
    stress = round(stress_axis, 3)
    downcast = s["valence"] < DOWNCAST and s["energy"] >= HUSHED and stress >= UNEASY and (stress >= HEAVY or LENGTHS[s["id"]] > LONG)
    brightest = KEY_MOODS.get(key) in ("Happy", "Exuberance")
    if placed["mood"] == "Calm" and key in KEY_MOODS and key not in DARK_KEYS and not brightest and downcast:
        placed["mood"] = "Depression"
    # In the brightest keys such a song is Anxious/Sad if it lasts over four minutes and its valence isn't among the lowest.
    # Tuned the same day from Josie's verdicts on "Wicked Game" and 16 songs like it: 14 match, and none that Josie calls Calm moves.
    wistful = WISTFUL <= s["valence"] < DOWNCAST and s["energy"] >= HUSHED and stress >= UNEASY and LENGTHS[s["id"]] > LONGER
    if placed["mood"] == "Calm" and brightest and wistful:
        placed["mood"] = "Anxious/Sad"
    # In a Contentment key a soft and faint Calm is Contentment. Tuned the same day from Josie's question about "She's Always a Woman".
    if placed["mood"] == landed == "Calm" and KEY_MOODS.get(key) == "Contentment" and placed["intensity"] < FAINT and s["energy"] < SOFT:
        placed["mood"] = "Contentment"
    if placed["mood"] == "Happy" and key in KEY_MOODS and key[1] == 0 and is_fast(s):
        placed["mood"] = "Frantic"  # a fast tempo in a minor key is restless; tuned on 2026-12-23 from Josie's verdict on "Too Much Time On My Hands"
    # Fast, loud and a little stressed makes an Exuberance song Energetic even when Spotify's energy is low, unless its key
    # is one of Exuberance. Tuned on 2026-12-23 from Josie's verdict on "Gorilla".
    driving = is_fast(s) and s["norm_loudness"] >= LOUD and round(stress_axis, 3) >= TENSE
    if placed["mood"] == "Exuberance" and key in KEY_MOODS and KEY_MOODS[key] != "Exuberance" and driving:
        placed["mood"] = "Energetic"
    if placed["mood"] == "Exuberance" and KEY_MOODS.get(key) == "Contentment" and (is_slow(s) or s["energy"] < GENTLE):
        placed["mood"] = "Contentment"
    # A light key can hide the stress of a song that isn't cheerful. One that is fast or lively counts as Energetic, unless
    # its key is one of Exuberance. Tuned on 2026-12-23 from Josie's verdict on "I Want The World To Stop".
    # In a minor key it takes a higher valence. Tuned the same day from "El Mañana", which isn't Exuberance, and "Amber", which is.
    dim = CHEERFUL_MINOR if key is None or key[1] else BRIGHT
    hidden = (s["valence"] < dim or (s["valence"] < DRIVEN[0] and (s["energy"] >= DRIVEN[1] or s["danceability"] < UNDANCEABLE))) and not is_slow(s)
    if placed["mood"] == "Exuberance" and key in KEY_MOODS and KEY_MOODS[key] != "Exuberance" and hidden:
        placed["mood"] = "Energetic"
    # In a Contentment key, only the most cheerful of the songs left stay Exuberance if they aren't fast. Tuned on 2026-12-24
    # from Josie's verdicts on "Home Life", which is Contentment, and "Fashion", which isn't.
    pleased = s["valence"] < PLEASED[0] and s["energy"] < PLEASED[1] and not is_fast(s)
    if placed["mood"] == "Exuberance" and KEY_MOODS.get(key) == "Contentment" and pleased:
        placed["mood"] = "Contentment"
    if placed["mood"] == "Exuberance" and KEY_MOODS.get(key) == "Energetic" and not is_slow(s) and round(stress_axis, 3) >= TENSE:
        placed["mood"] = "Energetic"  # lively and stressed enough for its key's mood; Josie chose to keep the happiest Exuberant on 2026-12-23
    # Tuned on 2026-12-23 from Josie's verdicts on "what's wrong with me", "maggots for brains" and "Drink You Away". A bright
    # key holds the stress down, so a song that is hard to dance to only has to be less than cheerful.
    uneasy = (round(stress_axis, 3) >= UNEASY and s["valence"] < 0.5) or (s["danceability"] < STIFF and s["valence"] < CHEERFUL_MINOR)
    unsure = "Anxious/Sad" if uneasy else "Calm"
    energetic = placed["mood"] == "Energetic" or (placed["mood"] == "Frantic" and sounds == "Energetic")
    if energetic and key in KEY_MOODS and placed["intensity"] < MILD:
        placed["mood"] = unsure if KEY_MOODS[key] == "Happy" else KEY_MOODS[key]
    # In the Energetic key the key can't settle a mild song, so only a fast one stays. With stress, a slow song in a bright
    # key is Anxious/Sad, because its energy is above the middle. Tuned on 2026-12-23 from Josie's verdict on "It Will Rain".
    faint = KEY_MOODS.get(key) == "Energetic" and placed["intensity"] < MILD and not is_fast(s)
    if placed["mood"] == "Energetic" and key in KEY_MOODS and (is_slow(s) or faint):
        bright = KEY_MOODS[key] in ("Happy", "Exuberance", "Energetic")
        placed["mood"] = KEY_MOODS[key] if not bright else unsure
    # A Contentment key doesn't settle a song like that if it's uneasy and slow, unless it's faint. Tuned on 2026-12-23 from Josie's
    # verdicts on "Falling Down" by Tears For Fears and six songs like it, which all match.
    if energetic and placed["mood"] == KEY_MOODS.get(key) == "Contentment" and uneasy and placed["intensity"] >= FAINT and bpm(s) < PLODDING:
        placed["mood"] = "Anxious/Sad"
    # Calm is an absence of agitation. With energy above the middle, a song that is uneasy, or fast with a low valence, isn't
    # Calm in any key. Tuned on 2026-12-23 from Josie's verdict on "Metal".
    agitated = energy(s) > scale[0] and (uneasy or (is_fast(s) and s["valence"] < 0.5))
    if placed["mood"] == "Calm" and key in KEY_MOODS and agitated:
        placed["mood"] = "Anxious/Sad"
    return placed


def settle(scale, s, stress_axis, key, placed):
    """The last rules, tuned from Josie's mood checks on 2026-12-24 and 2026-12-26. Also in pipeline.py and src/weighed.js."""
    mood, own, stress = placed["mood"], KEY_MOODS.get(key), round(stress_axis, 3)
    landed = place(scale, energy(s), stress_axis)["mood"]
    faint = placed["intensity"] < FAINT
    if own is None:
        return placed
    uneasy = (stress >= UNEASY and s["valence"] < 0.5) or (s["danceability"] < STIFF and s["valence"] < CHEERFUL_MINOR)
    stiff = s["danceability"] < STIFF
    danceability, lively, loud, pace = DRIVING_BEAT
    beat = s["danceability"] >= danceability and s["energy"] >= lively and s["norm_loudness"] >= loud and bpm(s) >= pace
    if mood == "Happy" and own == "Calm" and s["energy"] < 0.50 and s["valence"] < 0.915 and s["danceability"] < 0.90:
        placed["mood"] = "Contentment"  # mellow, not among the most cheerful or danceable: "Hungry Eyes"
    elif mood == "Happy" and own == "Exuberance" and is_fast(s) and s["energy"] >= 0.60:
        placed["mood"] = "Exuberance"  # "Dry the Rain"
    elif mood == "Calm" and landed == "Happy" and faint and own == "Contentment":
        placed["mood"] = "Anxious/Sad" if stress >= 0.455 else "Contentment"  # "As You Lie There" and "Sugar for the Pill"
    elif mood == "Calm" and key in DARK_KEYS and faint and uneasy and stress >= 0.5 and LENGTHS[s["id"]] > 180 and 0.62 <= s["norm_loudness"] < 0.86:
        placed["mood"] = dark_mood(key, energy(s) > scale[0])  # "Wuthering Heights"
    elif mood == "Calm" and landed == "Energetic" and own == "Calm" and is_fast(s) and not faint:
        placed["mood"] = "Energetic"  # "Live With Me"
    elif mood in ("Energetic", "Exuberance") and s["energy"] >= LIVELY and stiff and s["valence"] < CHEERLESS:
        placed["mood"] = "Frantic"  # hard to dance to: "Toxicity" and eight others from Josie's mood check of 2026-12-26
    elif mood == "Contentment" and landed in ("Energetic", "Frantic") and stiff and s["energy"] >= 0.75:
        placed["mood"] = "Frantic"  # the same for a song only its key makes Contentment: "The Sails of Charon"
    elif mood == "Contentment" and landed in ("Anxious/Sad", "Depression") and stiff and s["energy"] >= 0.60:
        placed["mood"] = "Anxious/Sad"  # "The End."
    elif mood == "Energetic" and is_fast(s) and s["valence"] < 0.50 and (round(energy(s), 3) >= WIRED[0] or (key[1] == 0 and s["energy"] >= WIRED[1])):
        placed["mood"] = "Frantic"  # "When You Die" and four others from Josie's mood checks of 2026-12-26, but not "Oh Lord"
    elif mood == "Energetic" and is_fast(s) and stress >= 0.595 and s["valence"] < CHEERFUL:
        placed["mood"] = "Frantic"  # "Love Removal Machine"
    elif mood == "Frantic" and landed == "Frantic" and key not in DARK_KEYS and is_slow(s) and 0.53 <= stress < 0.59 and LENGTHS[s["id"]] > 150:
        placed["mood"] = "Anxious/Sad"  # "Hamptons"
    elif mood == "Frantic" and is_slow(s) and stress >= 0.66 and not beat:
        placed["mood"] = "Anxious/Sad"  # "Schism", but not "Speed Demon", which has a driving beat
    elif mood == "Frantic" and own == "Contentment" and s["danceability"] >= SWAYING and s["energy"] < GENTLE:
        placed["mood"] = "Contentment"  # "Manhattan" and two songs like it, from Josie's verdicts on 2026-12-27
    return placed


def lighten(scale, s, stress_axis, placed):
    """Happy has to sound burden-free, as Josie put it on 2026-12-27. With more stress than that, a song is Exuberance or Contentment by its energy. An energetic one is Exuberance anyway, from the 28 Happy songs Josie judged the same day."""
    if placed["mood"] == "Happy" and round(stress_axis, 3) > BURDEN_FREE:
        placed["mood"] = "Exuberance" if energy(s) > scale[0] else "Contentment"
    elif placed["mood"] == "Happy" and round(energy(s), 3) >= TOO_ENERGETIC:
        placed["mood"] = "Exuberance"
    return placed


def place_day(scale, day):
    placed = place(scale, mean(s["energy_axis"] for s in day["songs"]), mean(s["stress_axis"] for s in day["songs"]))
    mood = day["songs"][0]["mood"] if len(day["songs"]) == 1 else placed["mood"]  # a lone song's day has the song's mood
    day.update(mood=mood, intensity=placed["intensity"], avg_research_valence=placed["research_valence"])


def place_month(tracks, month):
    month["avg_research_valence"] = round(mean(s["research_valence"] for s in tracks if s["date"][:7] == month["month"]), 3)


def base_stress(s, middle):
    """Stress before the pull of a dark key."""
    stress = 0.75 * (1 - s["valence"]) + 0.25 * s["key_severity"] + ENERGY_SHARE * (energy(s) - middle)
    return round(min(1.0, max(0.0, stress)), 3)


def set_stress(s, base, stress):
    s.update(stress_axis=stress, happiness_score=round(1 - stress, 3), stress_lift=round(stress - base, 3))
    if not s["stress_lift"]:
        del s["stress_lift"]


def score_song(scale, s, base):
    """Stress with the pull of a dark key, then the mood."""
    key = (s["key"], s["mode"]) if s["key_has_data"] else None
    minor = key is not None and key[1] == 0
    cheerful = s["valence"] >= (CHEERFUL_MINOR if minor else CHEERFUL)
    pulled = key in DARK_KEYS and base < DARK_STRESS
    share = 0 if not pulled else 0.5 if cheerful else DARK_PULL
    sounds = "Cheerful" if pulled and cheerful else place_song(scale, s, base)["mood"]
    stress = round(base + share * (DARK_STRESS - base), 3)
    if pulled and cheerful and minor and place_song(scale, s, stress)["mood"] in ("Calm", "Contentment"):
        stress = round(base + 0.75 * (DARK_STRESS - base), 3)
    set_stress(s, base, stress)
    s.update(lighten(scale, s, stress, settle(scale, s, stress, key, place_song(scale, s, stress, key, sounds))))


def average_happiness(data, day=None, month=None):
    for d in [day] if day else data["daily"].values():
        d["avg_happiness_score"] = round(mean(s["happiness_score"] for s in d["songs"]), 3)
    for m in [month] if month else data["monthly"]:
        m["avg_happiness_score"] = round(mean(s["happiness_score"] for s in data["tracks"] if s["date"][:7] == m["month"]), 3)


def place_all(data):
    """Score everything again. Songs with no key count with the average severity."""
    tracks = data["tracks"]
    songs = tracks + [s for day in data["daily"].values() for s in day["songs"]]
    average = mean(KEY_SEVERITY[t["key"], t["mode"]] for t in tracks if t["key_has_data"])
    middle = energy_middle(tracks)
    for s in songs:
        s["key_severity"] = KEY_SEVERITY[s["key"], s["mode"]] if s["key_has_data"] else average
        base = base_stress(s, middle)
        set_stress(s, base, base)
    scale = wheel(tracks)
    for s in songs:
        score_song(scale, s, s["stress_axis"])
    for day in data["daily"].values():
        place_day(scale, day)
    for month in data["monthly"]:
        place_month(tracks, month)
    average_happiness(data)


def rescore_song(data, song_id, new):
    """Change one song's measurements on every date, and score those dates and months again."""
    tracks = data["tracks"]
    for t in [t for t in tracks if t["id"] == song_id]:
        scale = wheel(tracks)
        day = data["daily"][t["date"]]
        for s in [t] + [s for s in day["songs"] if s["id"] == song_id]:
            s.update(new)
            s["energy_axis"] = round(energy(s), 3)
            score_song(scale, s, base_stress(s, scale[0]))
        place_day(wheel(tracks), day)
        month = next(m for m in data["monthly"] if m["month"] == t["date"][:7])
        place_month(tracks, month)
        average_happiness(data, day, month)


def set_key(data, o):
    named = [t["key_name"] for t in data["tracks"] if t["key"] == o["key"]]
    if not any(t["id"] == o["id"] for t in data["tracks"]) or not named or (o["key"], o["mode"]) not in KEY_SEVERITY:
        sys.exit(f"song_keys.json: bad song id, key or mode for {o['track']!r}")
    rescore_song(data, o["id"], {"key": o["key"], "mode": o["mode"], "key_name": named[0], "key_has_data": True,
                                 "key_severity": KEY_SEVERITY[o["key"], o["mode"]]})


def set_tempo(data, o):
    low, high = TEMPO_RANGE
    if not any(t["id"] == o["id"] for t in data["tracks"]) or not low <= o["bpm"] <= high:
        sys.exit(f"song_tempos.json: bad song id or tempo for {o['track']!r}")
    rescore_song(data, o["id"], {"norm_tempo": round((o["bpm"] - low) / (high - low), 3)})


if __name__ == "__main__":
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "mood_data.json")
    data = json.load(open(path, encoding="utf-8"))
    before = [t["mood"] for t in data["tracks"]]
    place_all(data)
    json.dump(data, open(path, "w", encoding="utf-8"), separators=(",", ":"))
    print(sum(a != t["mood"] for a, t in zip(before, data["tracks"])), "of", len(before), "songs changed mood")
