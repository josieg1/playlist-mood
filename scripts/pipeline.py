import pandas as pd
import numpy as np
import glob
import math
import json

KEY_NAMES = {0:"C",1:"C#/Db",2:"D",3:"D#/Eb",4:"E",5:"F",6:"F#/Gb",7:"G",8:"G#/Ab",9:"A",10:"A#/Bb",11:"B"}

# (key, mode) -> severity, reconstructed from the live dataset
# Schubart called Ab and B major very dark (0.80 and 0.75 until 2026-12-23), but the playlist's songs in them
# sound no sadder than the rest, so both now count like Db major.
KEY_SEVERITY = {
    (0,0):0.61, (0,1):0.07,
    (1,0):0.72, (1,1):0.46,
    (2,0):0.59, (2,1):0.43,
    (3,0):0.95, (3,1):0.19,
    (4,0):0.35, (4,1):0.11,
    (5,0):0.93, (5,1):0.23,
    (6,0):0.68, (6,1):0.15,
    (7,0):0.64, (7,1):0.09,
    (8,0):0.79, (8,1):0.41,
    (9,0):0.30, (9,1):0.05,
    (10,0):0.89, (10,1):0.17,
    (11,0):0.40, (11,1):0.47,
}

MOODS = ['Happy','Exuberance','Energetic','Frantic','Anxious/Sad','Depression','Calm','Contentment']
RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758]

# Keys the page colors as Frantic, Anxious/Sad or Depression (KEY_MOODS in src/app.js). A song in one of them
# that sounds cheerful has its stress moved halfway to 0.70, the usual stress of those moods.
# In a minor key a milder cheer is enough, and a song that would still come out Calm or Contentment moves three
# quarters of the way. Josie chose this on 2026-12-23. "stress_lift" is how much was added.
DARK_KEYS = {(0,0), (1,0), (1,1), (2,0), (3,0), (5,0), (6,0), (7,0), (8,0), (8,1), (10,0), (11,1)}
KEY_MOODS = {  # (key, mode): the mood each key is colored on the page; same as in rescore.py and src/app.js
    (0,0):"Anxious/Sad", (0,1):"Contentment", (1,0):"Depression", (1,1):"Anxious/Sad", (2,0):"Depression", (2,1):"Energetic",
    (3,0):"Anxious/Sad", (3,1):"Contentment", (4,0):"Calm", (4,1):"Exuberance", (5,0):"Depression", (5,1):"Calm",
    (6,0):"Anxious/Sad", (6,1):"Happy", (7,0):"Anxious/Sad", (7,1):"Contentment", (8,0):"Frantic", (8,1):"Depression",
    (9,0):"Calm", (9,1):"Happy", (10,0):"Depression", (10,1):"Happy", (11,0):"Calm", (11,1):"Frantic",
}
FAST, LIVELY = 124.5, 0.797  # an Energetic song needs this tempo or this much energy; same as in rescore.py
GENTLE = 0.65  # an Exuberance song in a Contentment key needs this much energy at any tempo; same as in rescore.py
TENSE = 0.30  # an Exuberance song in the Energetic key needs this much stress to count as Energetic; same as in rescore.py
WISTFUL, LONGER = 0.335, 240  # valence and seconds; same as in rescore.py
PLODDING = 110  # beats per minute; same as in rescore.py
LOUD = 0.80  # an Exuberance song this loud, fast and at least TENSE counts as Energetic; same as in rescore.py
UNEASY = 0.465  # with a valence under 0.5, enough stress to make a slow or barely Energetic song in a bright key Anxious/Sad; same as in rescore.py
STIFF = 0.50  # a song like that with less danceability than this needs no such stress, only a valence under 0.60; same as in rescore.py
DOWNCAST, HUSHED = 0.40, 0.10  # a Calm song at least UNEASY with less valence than the first is Depression, unless it has less energy than the second or a Happy or Exuberance key; same as in rescore.py
SOFT = 0.40  # a Calm song in a Contentment key with less energy than this and under 25% strength counts as Contentment; same as in rescore.py
HEAVY, LONG = 0.565, 230  # a sad song like that stays Calm with less stress than the first, if it is no longer than this many seconds; same as in rescore.py
EASED = 0.30  # a song that comes out Depression in a Contentment key needs this much strength to stay there; same as in rescore.py
STRESS_SPREAD = 1.0816  # stress counts as this much more spread out than it is; same as in rescore.py
MILD = 0.34  # an Energetic song with less strength than this counts as its key's mood; same as in rescore.py
CHEERFUL, CHEERFUL_MINOR, DARK_STRESS = 0.75, 0.60, 0.70
DARK_PULL = 0.25  # how far every other song in a dark key moves; same as in rescore.py
DARK_MOODS = "Frantic", "Anxious/Sad", "Depression"
ENERGY_SHARE = 0.10  # how much of a song's energy above or below the middle is added to its stress

def research_valence(angle_deg):
    sector = int(angle_deg // 45) % 8
    nxt = (sector + 1) % 8
    frac = (angle_deg - sector*45) / 45
    return RV_ANCHORS[sector]*(1-frac) + RV_ANCHORS[nxt]*frac

def run_pipeline(csv_files):
    dfs = [pd.read_csv(f) for f in csv_files]
    full = pd.concat(dfs, ignore_index=True)
    full["Added At"] = pd.to_datetime(full["Added At"])
    full = full.sort_values("Added At").reset_index(drop=True)

    min_loud, max_loud = full["Loudness"].min(), full["Loudness"].max()
    min_tempo, max_tempo = full["Tempo"].min(), full["Tempo"].max()

    full["norm_loudness"] = (full["Loudness"] - min_loud) / (max_loud - min_loud)
    full["norm_tempo"] = (full["Tempo"] - min_tempo) / (max_tempo - min_tempo)

    full["energy_axis"] = (0.45*full["Energy"] + 0.25*full["norm_loudness"] +
                            0.20*full["norm_tempo"] + 0.10*full["Danceability"])

    full["key_has_data"] = full["Key"].notna() & full["Mode"].notna()
    # Mean key_severity across tracks with known keys -- neutral fallback for tracks whose
    # Key/Mode is unknown (e.g. recovered via direct audio-file analysis rather than a
    # catalog lookup, which doesn't return key/mode at all). Documented transparently via
    # key_has_data.
    known = full[full["Key"].notna() & full["Mode"].notna()]
    mean_key_severity = (
        known.apply(lambda r: KEY_SEVERITY[(int(r["Key"]), int(r["Mode"]))], axis=1).mean()
        if len(known) else 0.283
    )

    def _key_severity(r):
        if pd.isna(r["Key"]) or pd.isna(r["Mode"]):
            return mean_key_severity
        return KEY_SEVERITY[(int(r["Key"]), int(r["Mode"]))]

    full["key_severity"] = full.apply(_key_severity, axis=1)
    full["key_name"] = full["Key"].apply(lambda k: KEY_NAMES[int(k)] if pd.notna(k) else "Unknown")

    # Energy-axis mean-centering correction (committed 2026-12-15): energy_axis's true
    # dataset mean runs well above the arbitrary 0.5 fixed point used for stress_axis
    # (whose own mean sits close to 0.5), so a fixed 0.5 center on energy systematically
    # over-promoted below-average-energy, melancholy tracks into the "energetic" half of
    # the mood wheel (e.g. Frantic catching mid-tempo moody songs like "Rainy Days and
    # Mondays" or "Locomotive Breath"). Center is pulled halfway from 0.5 toward
    # the dataset's true energy_axis mean. It was a quarter of the way until 2026-12-22, which
    # still counted 70% of the playlist as high energy. A half move does push a few upbeat songs
    # the other way; those are corrected by hand in data/mood_overrides.json.
    # Keep in step with export_data.py, rescore.py, src/app.js and src/weighed.js.
    mean_energy = full["energy_axis"].mean()
    energy_center = 0.5 + 0.5 * (mean_energy - 0.5)

    stress_raw = 0.75*(1-full["Valence"]) + 0.25*full["key_severity"]
    stress_raw += ENERGY_SHARE * (full["energy_axis"] - energy_center)
    full["stress_axis"] = stress_raw.clip(0.0, 1.0).round(3)
    std_energy = full["energy_axis"].std()
    std_stress = STRESS_SPREAD * full["stress_axis"].std()  # before the pull of a dark key, so it doesn't shift the other songs

    base = full["stress_axis"].copy()
    minor = full["Mode"] == 0
    in_dark_key = pd.Series([(k, m) in DARK_KEYS for k, m in zip(full["Key"], full["Mode"])], index=full.index)
    cheerful = full["Valence"] >= minor.map({True: CHEERFUL_MINOR, False: CHEERFUL})
    key_mood = pd.Series([KEY_MOODS.get((k, m)) for k, m in zip(full["Key"], full["Mode"])], index=full.index)
    pulled = in_dark_key & (base < DARK_STRESS)
    share = pulled * cheerful.map({True: 0.5, False: DARK_PULL})  # how far a dark key moves the stress toward DARK_STRESS

    def on_wheel(stress, sounds=None):
        ez = (full["energy_axis"] - energy_center) / std_energy
        hz = (0.5 - stress) / std_stress
        ang = np.degrees(np.arctan2(ez, hz)) % 360
        r = np.sqrt(ez**2 + hz**2)
        mood = ang.apply(lambda a: MOODS[int((a+22.5)//45) % 8])
        landed = mood
        strength = np.minimum(r/2.6, 1.0).round(3)
        # A stressed Exuberance song counts as Energetic. Josie chose this on 2026-12-23. Same places to keep in step.
        mood = mood.mask((mood == "Exuberance") & (stress.round(3) >= 0.39), "Energetic")
        # A faint Happy is a weak guess: those songs sit near the middle and sound closer to Calm.
        # Josie asked for this on 2026-12-22. Keep the limit in step with rescore.py and src/weighed.js.
        mood = mood.mask((mood == "Happy") & (strength < 0.25), "Calm")
        if sounds is None:  # without the rules that look at the key
            return ang, r, mood
        # A peaceful song that only its dark key turned into a faint Depression stays as it sounds. Same places again.
        mood = mood.mask((mood == "Depression") & sounds.isin(["Calm", "Contentment"]) & (strength < 0.25), sounds)
        # A song in a dark key that only sounds happy gets a dark mood, unless its energy is high. Depression has low energy
        # and Frantic high, so a song on the wrong side counts as Anxious/Sad. Josie asked for this on 2026-12-23. Same places again.
        high = full["energy_axis"] > energy_center
        between = ((key_mood == "Depression") & high) | ((key_mood == "Frantic") & ~high)
        upbeat = (sounds == "Cheerful") & (mood == "Energetic")  # the pull already made these Energetic, and they stay so
        only_sounds = in_dark_key & sounds.isin(["Cheerful", "Happy", "Exuberance"]) & ~upbeat & (full["Energy"] < LIVELY) & ~mood.isin(DARK_MOODS)
        # A Calm song in a dark key with more stress than the middle does the same, unless it is faint. Tuned on 2026-12-23 from
        # Josie's verdict on "Am I Blue". Same places again.
        somber = in_dark_key & (mood == "Calm") & (stress.round(3) >= 0.5) & (strength >= 0.25)
        mood = mood.mask(only_sounds | somber, key_mood.mask(between, "Anxious/Sad"))
        # A mild Depression song in a Contentment key counts as Contentment. Tuned on 2026-12-23 from Josie's verdict on "Win".
        # Same places again.
        mood = mood.mask((mood == "Depression") & (key_mood == "Contentment") & (strength < EASED), "Contentment")
        # The same for a faint Anxious/Sad song. Tuned the same day from Josie's verdict on "She" by Jeff Lynne.
        mood = mood.mask((landed == "Anxious/Sad") & (key_mood == "Contentment") & (strength >= 0.06) & (strength < 0.25), "Contentment")
        # A faint Contentment song that is in a minor key or stressed counts as Depression, unless it is fast or in a
        # Contentment or Happy key. Tuned on 2026-12-23 from Josie's verdicts on "A Punch Up at a Wedding", "A Man Without Love" and "Pravda". Same places again.
        light = key_mood.notna() & ~in_dark_key & ~key_mood.isin(["Contentment", "Happy"])
        gloomy = light & (strength < 0.25) & (full["Tempo"] < FAST) & ((full["Mode"] == 0) | (stress.round(3) >= UNEASY))
        mood = mood.mask((mood == "Contentment") & gloomy, "Depression")
        # A sad song isn't Calm only because its energy is low. Tuned on 2026-12-23 from Josie's verdicts on 54 songs, among them
        # "All Out of Love" and "Living on a Thin Line". Same places again.
        downcast = (full["Valence"] < DOWNCAST) & (full["Energy"] >= HUSHED) & (stress.round(3) >= UNEASY)
        short = (full["Duration (ms)"] / 1000).round() <= LONG  # short and without much stress stays Calm
        downcast = downcast & ((stress.round(3) >= HEAVY) | ~short)
        brightest = key_mood.isin(["Happy", "Exuberance"])
        mood = mood.mask((mood == "Calm") & key_mood.notna() & ~in_dark_key & ~brightest & downcast, "Depression")
        # In the brightest keys such a song is Anxious/Sad if it lasts over four minutes and its valence isn't among the lowest.
        # Tuned the same day from Josie's verdicts on "Wicked Game" and 16 songs like it. Same places again.
        wistful = full["Valence"].between(WISTFUL, DOWNCAST, inclusive="left") & (full["Energy"] >= HUSHED) & (stress.round(3) >= UNEASY)
        wistful = wistful & ((full["Duration (ms)"] / 1000).round() > LONGER)
        mood = mood.mask((mood == "Calm") & brightest & wistful, "Anxious/Sad")
        mood = mood.mask((mood == "Calm") & (landed == "Calm") & (key_mood == "Contentment") & (strength < 0.25) & (full["Energy"] < SOFT), "Contentment")
        # A Happy song in a minor key with a fast tempo counts as Frantic. Tuned on 2026-12-23 from Josie's verdict on
        # "Too Much Time On My Hands". Same places again.
        restless = key_mood.notna() & (full["Mode"] == 0) & (full["Tempo"] >= FAST)
        mood = mood.mask((mood == "Happy") & restless, "Frantic")
        # A fast, loud and a little stressed Exuberance song counts as Energetic, unless its key is one of Exuberance.
        # Tuned on 2026-12-23 from Josie's verdict on "Gorilla". Same places again.
        driving = (full["Tempo"] >= FAST) & (full["norm_loudness"] >= LOUD) & (stress.round(3) >= TENSE)
        mood = mood.mask((mood == "Exuberance") & key_mood.notna() & (key_mood != "Exuberance") & driving, "Energetic")
        # An Exuberance song in a Contentment key counts as Contentment if it is slow and mild, or has little energy at any
        # tempo. Josie asked for this on 2026-12-23. Same places again.
        gentle = ((full["Tempo"] < FAST) & (full["Energy"] < LIVELY)) | (full["Energy"] < GENTLE)
        mood = mood.mask((mood == "Exuberance") & (key_mood == "Contentment") & gentle, "Contentment")
        # A light key can hide the stress of a song that isn't cheerful. One that is fast or lively counts as Energetic, unless
        # its key is one of Exuberance. Tuned on 2026-12-23 from Josie's verdict on "I Want The World To Stop". Same places again.
        # In a minor key it takes a higher valence. Tuned the same day from "El Mañana", which isn't Exuberance, and "Amber", which is.
        dim = (full["Valence"] < np.where(full["Mode"] == 0, 0.70, 0.60)) | ((full["Valence"] < 0.63) & ((full["Energy"] >= 0.90) | (full["Danceability"] < 0.62)))
        hidden = dim & ((full["Tempo"] >= FAST) | (full["Energy"] >= LIVELY))
        mood = mood.mask((mood == "Exuberance") & key_mood.notna() & (key_mood != "Exuberance") & hidden, "Energetic")
        pleased = (full["Valence"] < 0.83) & (full["Energy"] < 0.85) & (full["Tempo"] < FAST)
        mood = mood.mask((mood == "Exuberance") & (key_mood == "Contentment") & pleased, "Contentment")
        # An Exuberance song in the Energetic key counts as Energetic if it is fast or lively enough for that mood and
        # not among the happiest. Josie chose this on 2026-12-23. Same places again.
        fast = (full["Tempo"] >= FAST) | (full["Energy"] >= LIVELY)
        mood = mood.mask((mood == "Exuberance") & (key_mood == "Energetic") & fast & (stress.round(3) >= TENSE), "Energetic")
        # A mildly Energetic song counts as its key's mood, or Calm in a Happy key. One that only a dark key made Frantic is the same.
        # Josie asked for this on 2026-12-23. Same places again.
        # Josie's verdicts on "what's wrong with me", "maggots for brains" and "Drink You Away" set when such a song is Anxious/Sad instead of Calm.
        uneasy = ((stress.round(3) >= UNEASY) & (full["Valence"] < 0.5)) | ((full["Danceability"] < STIFF) & (full["Valence"] < 0.60))
        unsure = uneasy.map({True: "Anxious/Sad", False: "Calm"})
        energetic = (mood == "Energetic") | ((mood == "Frantic") & (sounds == "Energetic"))
        key_decides = energetic & ~upbeat & (strength < MILD) & key_mood.notna()
        mood = mood.mask(key_decides, key_mood.mask(key_mood == "Happy", unsure))
        # An Energetic song with neither a fast tempo nor high energy counts as its key's mood, or goes by its stress when
        # that key is a bright one: Calm, or Anxious/Sad because its energy is above the middle. In the Energetic key a mild
        # song needs a fast tempo whatever its energy. Josie asked for this on 2026-12-23. Same places again.
        faint = (key_mood == "Energetic") & (strength < MILD)
        slow = (mood == "Energetic") & ~upbeat & (full["Tempo"] < FAST) & ((full["Energy"] < LIVELY) | faint) & key_mood.notna()
        bright = key_mood.isin(["Happy", "Exuberance", "Energetic"])
        mood = mood.mask(slow, key_mood.mask(bright, unsure))
        # A Contentment key doesn't settle a song like that if it's uneasy and slow, unless it's faint. Tuned on 2026-12-23 from
        # Josie's verdicts on "Falling Down" by Tears For Fears and six songs like it. Same places again.
        troubled = energetic & ~upbeat & (key_mood == "Contentment") & uneasy & (strength >= 0.25) & (full["Tempo"] < PLODDING)
        mood = mood.mask((mood == "Contentment") & troubled, "Anxious/Sad")
        # Calm is an absence of agitation. With energy above the middle, a song that is uneasy, or fast with a low valence, isn't
        # Calm in any key. Tuned on 2026-12-23 from Josie's verdict on "Metal". Same places again.
        agitated = high & (uneasy | ((full["Tempo"] >= FAST) & (full["Valence"] < 0.5)))
        mood = mood.mask((mood == "Calm") & key_mood.notna() & agitated, "Anxious/Sad")
        return ang, r, mood

    _, _, sounds = on_wheel(base)
    sounds = sounds.mask(pulled & cheerful, "Cheerful")
    stress = (base + share * (DARK_STRESS - base)).round(3)
    _, _, mood = on_wheel(stress)
    still_peaceful = pulled & cheerful & minor & mood.isin(["Calm", "Contentment"])
    stress = stress.where(~still_peaceful, (base + 0.75 * (DARK_STRESS - base)).round(3))
    ang, r, mood = on_wheel(stress, sounds)
    # The last rules, tuned from Josie's mood checks on 2026-12-24 and 2026-12-26. Same as settle in rescore.py.
    landed = pd.Series([MOODS[int((a + 22.5) // 45) % 8] for a in ang], index=full.index)
    strength, level, fast, seconds = (r/2.6).round(3), stress.round(3), full["Tempo"] >= FAST, (full["Duration (ms)"] / 1000).round()
    faint, high = strength < 0.25, full["energy_axis"] > energy_center
    uneasy = ((level >= UNEASY) & (full["Valence"] < 0.5)) | ((full["Danceability"] < STIFF) & (full["Valence"] < 0.60))
    between = ((key_mood == "Depression") & high) | ((key_mood == "Frantic") & ~high)
    first = mood
    mellow = (full["Energy"] < 0.50) & (full["Valence"] < 0.915) & (full["Danceability"] < 0.90)
    mood = mood.mask((first == "Happy") & (key_mood == "Calm") & mellow, "Contentment")
    mood = mood.mask((first == "Happy") & (key_mood == "Exuberance") & fast & (full["Energy"] >= 0.60), "Exuberance")
    weak = (first == "Calm") & (landed == "Happy") & faint & (key_mood == "Contentment")
    mood = mood.mask(weak, (level >= 0.455).map({True: "Anxious/Sad", False: "Contentment"}))
    brooding = (first == "Calm") & in_dark_key & faint & uneasy & (level >= 0.5) & (seconds > 180) & full["norm_loudness"].between(0.62, 0.86, inclusive="left")
    mood = mood.mask(brooding, key_mood.mask(between, "Anxious/Sad"))
    mood = mood.mask((first == "Calm") & (landed == "Energetic") & (key_mood == "Calm") & fast & ~faint, "Energetic")
    stiff = full["Danceability"] < STIFF
    mood = mood.mask(first.isin(["Energetic", "Exuberance"]) & key_mood.notna() & (full["Energy"] >= LIVELY) & stiff & (full["Valence"] < 0.65), "Frantic")
    held = (first == "Contentment") & key_mood.notna() & stiff
    mood = mood.mask(held & landed.isin(["Energetic", "Frantic"]) & (full["Energy"] >= 0.75), "Frantic")
    mood = mood.mask(held & landed.isin(["Anxious/Sad", "Depression"]) & (full["Energy"] >= 0.60), "Anxious/Sad")
    wired = (full["energy_axis"].round(3) >= 0.798) | (minor & (full["Energy"] >= 0.85))
    mood = mood.mask((first == "Energetic") & key_mood.notna() & fast & (full["Valence"] < 0.50) & wired, "Frantic")
    mood = mood.mask((first == "Energetic") & key_mood.notna() & fast & (level >= 0.595) & (full["Valence"] < 0.75), "Frantic")
    weary = (landed == "Frantic") & key_mood.notna() & ~in_dark_key & ~fast & (full["Energy"] < LIVELY) & (level >= 0.53) & (level < 0.59) & (seconds > 150)
    mood = mood.mask((first == "Frantic") & weary, "Anxious/Sad")
    beat = (full["Danceability"] >= 0.55) & (full["Energy"] >= 0.69) & (full["norm_loudness"].round(3) >= 0.785) & (full["Tempo"] >= 95)
    swaying = (key_mood == "Contentment") & (full["Danceability"] >= 0.575) & (full["Energy"] < GENTLE)
    mood = mood.mask((first == "Frantic") & (mood == "Frantic") & swaying, "Contentment")
    mood = mood.mask((first == "Frantic") & key_mood.notna() & ~fast & (full["Energy"] < LIVELY) & (level >= 0.66) & ~beat, "Anxious/Sad")
    # Happy has to sound burden-free, as Josie put it on 2026-12-27. Same as lighten in rescore.py.
    mood = mood.mask((mood == "Happy") & (level > 0.12), high.map({True: "Exuberance", False: "Contentment"}))
    mood = mood.mask((mood == "Happy") & (full["energy_axis"].round(3) >= 0.585), "Exuberance")
    full["stress_axis"] = stress
    full["stress_lift"] = (stress - base).round(3)
    full["happiness_score"] = (1 - stress).round(3)

    full["angle"] = ang
    full["mood"] = mood
    full["intensity"] = np.minimum(r/2.6, 1.0).round(3)
    # The weaker the mood, the closer research valence sits to the middle.
    full["research_valence"] = (0.5 + (ang.apply(research_valence) - 0.5) * np.minimum(r/2.6, 1.0)).round(3)
    full["energy_axis"] = full["energy_axis"].round(3)

    return full, std_energy, std_stress, energy_center

if __name__ == "__main__":
    import sys
    files = sorted(glob.glob("/mnt/user-data/uploads/*.csv"))
    files_18mo = [f for f in files if "september_2026" not in f and "october_2026" not in f]
    full, se, ss, ec = run_pipeline(files_18mo)
    full.to_pickle("/home/claude/validate_18mo.pkl")
    print("18mo rows:", len(full), "std_energy:", se, "std_stress:", ss, "energy_center:", ec)
