import pandas as pd
import numpy as np
import json
import math

RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758]
MOODS = ['Happy','Exuberance','Energetic','Frantic','Anxious/Sad','Depression','Calm','Contentment']

def angle_mood_intensity_rv(energy_axis, stress_axis, std_e, std_s, energy_center=0.5):
    ez = (energy_axis - energy_center) / std_e
    hz = (0.5 - stress_axis) / std_s
    ang = math.degrees(math.atan2(ez, hz)) % 360
    r = math.sqrt(ez**2 + hz**2)
    sector_c = int((ang + 22.5) // 45) % 8
    mood = MOODS[sector_c]
    intensity = round(min(r/2.6, 1.0), 3)
    sector_i = int(ang // 45) % 8
    frac = (ang - sector_i*45) / 45
    rv = RV_ANCHORS[sector_i]*(1-frac) + RV_ANCHORS[(sector_i+1)%8]*frac
    rv = round(0.5 + (rv - 0.5)*min(r/2.6, 1.0), 3)  # the weaker the mood, the closer to the middle
    return mood, intensity, rv

def build_exports(full, std_e, std_s, energy_center=0.5):
    full = full.copy()
    full["date_str"] = full["Added At"].dt.strftime("%Y-%m-%d")
    full["month_str"] = full["Added At"].dt.strftime("%Y-%m")
    full["time_str"] = full["Added At"].dt.strftime("%-I:%M %p UTC")

    TRACKS = []
    for _, r in full.iterrows():
        TRACKS.append({
            "date": r["date_str"],
            "datetime": r["Added At"].isoformat(),
            "valence": round(float(r["Valence"]), 3),
            "track": r["Track Name"],
            "artist": r["Artist Name(s)"],
            "energy": round(float(r["Energy"]), 3),
            "norm_loudness": round(float(r["norm_loudness"]), 3),
            "norm_tempo": round(float(r["norm_tempo"]), 3),
            "danceability": round(float(r["Danceability"]), 3),
            "mode": (int(r["Mode"]) if pd.notna(r["Mode"]) else None),
            "key": (int(r["Key"]) if pd.notna(r["Key"]) else None),
            "key_name": r["key_name"],
            "key_severity": float(r["key_severity"]),
            "genre_flag": bool(r["genre_flag"]),
            "genre_has_data": bool(r["genre_has_data"]),
            "key_has_data": bool(r["key_has_data"]),
            "genres_raw": r["Genres"] if isinstance(r["Genres"], str) else "",
            "energy_axis": round(float(r["energy_axis"]), 3),
            "stress_axis": round(float(r["stress_axis"]), 3),
            **({"stress_lift": round(float(r["stress_lift"]), 3)} if r["stress_lift"] else {}),
            "mood": r["mood"],
            "intensity": round(float(r["intensity"]), 3),
            "research_valence": round(float(r["research_valence"]), 3),
            "happiness_score": round(float(r["happiness_score"]), 3),
        })

    # MONTHLY: simple averages
    MONTHLY = []
    for month, g in full.groupby("month_str"):
        MONTHLY.append({
            "month": month,
            "avg_valence": round(float(g["Valence"].mean()), 3),
            "avg_research_valence": round(float(g["research_valence"].mean()), 3),
            "avg_happiness_score": round(float(g["happiness_score"].mean()), 3),
        })
    MONTHLY.sort(key=lambda m: m["month"])

    # DAILY: angle-based mood/intensity/research_valence from day-average energy/stress axis
    DAILY = {}
    for date, g in full.groupby("date_str"):
        avg_energy = float(g["energy_axis"].mean())
        avg_stress = float(g["stress_axis"].mean())
        mood, intensity, rv = angle_mood_intensity_rv(avg_energy, avg_stress, std_e, std_s, energy_center)
        if len(g) == 1:
            mood = g["mood"].iloc[0]  # a lone song's day has the song's mood
        songs = []
        for _, r in g.iterrows():
            songs.append({
                "track": r["Track Name"],
                "artist": r["Artist Name(s)"],
                "valence": round(float(r["Valence"]), 3),
                "time": r["time_str"],
                "energy": round(float(r["Energy"]), 3),
                "norm_loudness": round(float(r["norm_loudness"]), 3),
                "norm_tempo": round(float(r["norm_tempo"]), 3),
                "danceability": round(float(r["Danceability"]), 3),
                "mode": (int(r["Mode"]) if pd.notna(r["Mode"]) else None),
                "key": (int(r["Key"]) if pd.notna(r["Key"]) else None),
                "key_name": r["key_name"],
                "key_severity": float(r["key_severity"]),
                "genre_flag": bool(r["genre_flag"]),
                "genre_has_data": bool(r["genre_has_data"]),
            "key_has_data": bool(r["key_has_data"]),
                "genres_raw": r["Genres"] if isinstance(r["Genres"], str) else "",
                "energy_axis": round(float(r["energy_axis"]), 3),
                "stress_axis": round(float(r["stress_axis"]), 3),
                **({"stress_lift": round(float(r["stress_lift"]), 3)} if r["stress_lift"] else {}),
                "mood": r["mood"],
                "intensity": round(float(r["intensity"]), 3),
                "research_valence": round(float(r["research_valence"]), 3),
                "happiness_score": round(float(r["happiness_score"]), 3),
            })
        DAILY[date] = {
            "date": date,
            "avg_valence": round(float(g["Valence"].mean()), 3),
            "avg_research_valence": rv,
            "avg_happiness_score": round(float(g["happiness_score"].mean()), 3),
            "mood": mood,
            "intensity": intensity,
            "count": len(g),
            "songs": songs,
        }

    return TRACKS, MONTHLY, DAILY

if __name__ == "__main__":
    full = pd.read_pickle("/home/claude/full_20months.pkl")
    std_e = full["energy_axis"].std()
    std_s = full["stress_axis"].std()
    mean_e = full["energy_axis"].mean()
    energy_center = 0.5 + 0.5 * (mean_e - 0.5)
    TRACKS, MONTHLY, DAILY = build_exports(full, std_e, std_s, energy_center)
    print("tracks:", len(TRACKS), "months:", len(MONTHLY), "days:", len(DAILY))
    with open("/home/claude/data_v13.json", "w") as f:
        json.dump({"TRACKS": TRACKS, "MONTHLY": MONTHLY, "DAILY": DAILY}, f)
    print("saved data_v13.json")
