// The scoring rules of scripts/rescore.py in the playlist-mood repository, for the browser.
// Every song is scored on a fixed scale (REFERENCE, taken from Josie's diary by build.py), so a playlist
// of only sad songs comes out sad instead of being spread over all eight moods.
// After a rule changes in rescore.py, change it here too: build.py stops if any of Josie's songs gets another mood.
const Score = (() => {
  const MOODS = ["Happy", "Exuberance", "Energetic", "Frantic", "Anxious/Sad", "Depression", "Calm", "Contentment"];
  const RV_ANCHORS = [1.0, 0.592, 0.328, 0.165, 0.0, 0.134, 0.329, 0.758];
  const KEY_NAMES = ["C", "C#/Db", "D", "D#/Eb", "E", "F", "F#/Gb", "G", "G#/Ab", "A", "A#/Bb", "B"];
  const DARK_MOODS = ["Frantic", "Anxious/Sad", "Depression"];
  const FAST = 124.5, LIVELY = .797, GENTLE = .65, TENSE = .3, LOUD = .8, UNEASY = .465, STIFF = .5, BRIGHT = .7, DOWNCAST = .4, HUSHED = .1,
    SOFT = .4, HEAVY = .565, LONG = 230, WISTFUL = .335, LONGER = 240, PLODDING = 110, BARELY = .06, EASED = .3, MILD = .34, FAINT = .25,
    STRESSED = .39, CHEERFUL = .75, CHEERFUL_MINOR = .6, DARK_STRESS = .7, DARK_PULL = .25, ENERGY_SHARE = .1;

  const R = REFERENCE; // middle, energySpread, stressSpread, keySeverity, keyMoods, averageSeverity, loudness, tempo, driven, undanceable, pleased
  const r3 = v => Number(v.toFixed(3)); // rounds like Python, so scores on a limit fall on the same side
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const within = ([low, high], v) => Math.max(0, Math.min(1, (v - low) / (high - low)));
  const energy = s => .45 * s.energy + .25 * s.norm_loudness + .2 * s.norm_tempo + .1 * s.danceability;
  const bpm = s => R.tempo[0] + s.norm_tempo * (R.tempo[1] - R.tempo[0]);
  const isFast = s => bpm(s) >= FAST;
  const isSlow = s => !isFast(s) && s.energy < LIVELY;
  const isUneasy = (s, stress) => (stress >= UNEASY && s.valence < .5) || (s.danceability < STIFF && s.valence < CHEERFUL_MINOR);
  const keyMood = s => s.key_has_data ? R.keyMoods[`${s.key},${s.mode}`] : null;
  const darkMood = (own, energetic) => own === (energetic ? "Depression" : "Frantic") ? "Anxious/Sad" : own;

  function place(energyAxis, stress) {
    const ez = (energyAxis - R.middle) / R.energySpread, hz = (.5 - stress) / R.stressSpread;
    const angle = (Math.atan2(ez, hz) * 180 / Math.PI + 360) % 360, i = Math.floor(angle / 45) % 8, frac = (angle - i * 45) / 45;
    const intensity = Math.min(Math.hypot(ez, hz) / 2.6, 1), full = RV_ANCHORS[i] * (1 - frac) + RV_ANCHORS[(i + 1) % 8] * frac;
    return { mood: MOODS[Math.floor((angle + 22.5) / 45) % 8], intensity: r3(intensity), research_valence: r3(.5 + (full - .5) * intensity) };
  }

  // place, with the rules that move a song to a neighboring mood. "own" is its key's mood, or null to leave the key out.
  function placeSong(s, stressAxis, own = null, sounds = null) {
    const placed = place(energy(s), stressAxis), landed = placed.mood, stress = r3(stressAxis);
    const dark = DARK_MOODS.includes(own), high = energy(s) > R.middle, weak = placed.intensity < FAINT, uneasy = isUneasy(s, stress);
    if (placed.mood === "Exuberance" && stress >= STRESSED) placed.mood = "Energetic";
    if (placed.mood === "Happy" && weak) placed.mood = "Calm";
    if (placed.mood === "Depression" && (sounds === "Calm" || sounds === "Contentment") && weak) placed.mood = sounds;
    if (placed.mood === "Calm" && dark && stress >= .5 && !weak) placed.mood = darkMood(own, high);
    if (placed.mood === "Energetic" && sounds === "Cheerful") return placed;
    if (dark && ["Cheerful", "Happy", "Exuberance"].includes(sounds) && s.energy < LIVELY && !DARK_MOODS.includes(placed.mood)) placed.mood = darkMood(own, high);
    if (!own) return placed; // every rule from here on needs a key
    if (placed.mood === "Depression" && own === "Contentment" && placed.intensity < EASED) placed.mood = "Contentment";
    if (landed === "Anxious/Sad" && own === "Contentment" && placed.intensity >= BARELY && weak) placed.mood = "Contentment";
    const light = !dark && own !== "Contentment" && own !== "Happy";
    if (placed.mood === "Contentment" && light && weak && !isFast(s) && (s.mode === 0 || stress >= UNEASY)) placed.mood = "Depression";
    const dMajor = s.key === 2 && s.mode === 1, brightest = (own === "Happy" || own === "Exuberance") && !dMajor, sad = s.valence < DOWNCAST && s.energy >= HUSHED && stress >= UNEASY;
    if (placed.mood === "Calm" && !dark && !brightest && sad && (stress >= HEAVY || s.seconds > LONG)) placed.mood = "Depression";
    if (placed.mood === "Calm" && brightest && sad && s.valence >= WISTFUL && s.seconds > LONGER) placed.mood = "Anxious/Sad";
    if (placed.mood === "Calm" && landed === "Calm" && own === "Contentment" && weak && s.energy < SOFT) placed.mood = "Contentment";
    if (placed.mood === "Happy" && s.mode === 0 && isFast(s)) placed.mood = "Frantic";
    if (placed.mood === "Exuberance" && own !== "Exuberance" && isFast(s) && s.norm_loudness >= LOUD && stress >= TENSE) placed.mood = "Energetic";
    if (placed.mood === "Exuberance" && own === "Contentment" && (isSlow(s) || s.energy < GENTLE)) placed.mood = "Contentment";
    const dim = s.valence < (s.mode ? CHEERFUL_MINOR : BRIGHT) || (s.valence < R.driven[0] && (s.energy >= R.driven[1] || s.danceability < R.undanceable));
    if (placed.mood === "Exuberance" && own !== "Exuberance" && dim && !isSlow(s)) placed.mood = "Energetic";
    if (placed.mood === "Exuberance" && own === "Contentment" && s.valence < R.pleased[0] && s.energy < R.pleased[1] && !isFast(s)) placed.mood = "Contentment";
    const unsure = uneasy ? "Anxious/Sad" : "Calm";
    const energetic = placed.mood === "Energetic" || (placed.mood === "Frantic" && sounds === "Energetic");
    if (energetic && placed.intensity < MILD) placed.mood = own === "Happy" ? unsure : dMajor && stress >= STRESSED ? "Energetic" : own;
    const faint = dMajor && placed.intensity < MILD && !isFast(s);
    if (placed.mood === "Energetic" && (isSlow(s) || faint)) placed.mood = ["Happy", "Exuberance"].includes(own) ? unsure : own;
    if (energetic && placed.mood === "Contentment" && own === "Contentment" && uneasy && !weak && bpm(s) < PLODDING) placed.mood = "Anxious/Sad";
    if (placed.mood === "Calm" && high && (uneasy || (isFast(s) && s.valence < .5))) placed.mood = "Anxious/Sad";
    return placed;
  }

  // The last rules ("settle" in rescore.py).
  function settle(s, stressAxis, own, placed) {
    if (!own) return placed;
    const mood = placed.mood, stress = r3(stressAxis), landed = place(energy(s), stressAxis).mood, faint = placed.intensity < FAINT, dark = DARK_MOODS.includes(own);
    const stiff = s.danceability < STIFF, beat = s.danceability >= .55 && s.energy >= .69 && s.norm_loudness >= .785 && bpm(s) >= 95;
    if (mood === "Happy" && own === "Calm" && s.energy < .5 && s.valence < .915 && s.danceability < .9) placed.mood = "Contentment";
    else if (mood === "Happy" && own === "Exuberance" && isFast(s) && s.energy >= .6) placed.mood = "Exuberance";
    else if (mood === "Calm" && landed === "Happy" && faint && own === "Contentment") placed.mood = stress >= .455 ? "Anxious/Sad" : "Contentment";
    else if (mood === "Calm" && dark && faint && isUneasy(s, stress) && stress >= .5 && s.seconds > 180 && s.norm_loudness >= .62 && s.norm_loudness < .86) placed.mood = darkMood(own, energy(s) > R.middle);
    else if (mood === "Calm" && landed === "Energetic" && own === "Calm" && isFast(s) && !faint) placed.mood = "Energetic";
    else if (["Energetic", "Exuberance"].includes(mood) && s.energy >= LIVELY && stiff && s.valence < .65) placed.mood = "Frantic";
    else if (mood === "Contentment" && ["Energetic", "Frantic"].includes(landed) && stiff && s.energy >= .75) placed.mood = "Frantic";
    else if (mood === "Contentment" && ["Anxious/Sad", "Depression"].includes(landed) && stiff && s.energy >= .6) placed.mood = "Anxious/Sad";
    else if (mood === "Energetic" && isFast(s) && s.valence < .5 && (r3(energy(s)) >= .798 || (s.mode === 0 && s.energy >= .85))) placed.mood = "Frantic";
    else if (mood === "Energetic" && isFast(s) && stress >= .595 && s.valence < CHEERFUL) placed.mood = "Frantic";
    else if (mood === "Frantic" && landed === "Frantic" && !dark && isSlow(s) && stress >= .53 && stress < .59 && s.seconds > 150) placed.mood = "Anxious/Sad";
    else if (mood === "Frantic" && isSlow(s) && stress >= .66 && !beat) placed.mood = "Anxious/Sad";
    else if (mood === "Frantic" && own === "Contentment" && s.danceability >= .575 && s.energy < GENTLE) placed.mood = "Contentment";
    return placed;
  }

  // Happy has to sound burden-free and be danceable ("lighten" in rescore.py).
  function lighten(s, stressAxis, placed) {
    if (placed.mood === "Happy" && (r3(stressAxis) > .12 || s.danceability < .7)) placed.mood = energy(s) > R.middle ? "Exuberance" : "Contentment";
    return placed;
  }

  // Adds the scores and the mood to a song that has its measurements.
  function song(s) {
    s.key_name = s.key_has_data ? KEY_NAMES[s.key] : "Unknown";
    s.key_severity = s.key_has_data ? R.keySeverity[`${s.key},${s.mode}`] : R.averageSeverity;
    s.energy_axis = r3(energy(s));
    const raw = .75 * (1 - s.valence) + .25 * s.key_severity + ENERGY_SHARE * (energy(s) - R.middle);
    const base = r3(Math.max(0, Math.min(1, raw))), own = keyMood(s), minor = s.key_has_data && s.mode === 0;
    const cheerful = s.valence >= (minor ? CHEERFUL_MINOR : CHEERFUL), pulled = DARK_MOODS.includes(own) && base < DARK_STRESS;
    const toward = share => r3(base + share * (DARK_STRESS - base));
    const sounds = pulled && cheerful ? "Cheerful" : placeSong(s, base).mood;
    let stress = toward(!pulled ? 0 : cheerful ? .5 : DARK_PULL);
    if (pulled && cheerful && minor && ["Calm", "Contentment"].includes(placeSong(s, stress).mood)) stress = toward(.75);
    s.stress_axis = stress; s.happiness_score = r3(1 - stress);
    delete s.stress_lift;
    if (r3(stress - base)) s.stress_lift = r3(stress - base);
    return Object.assign(s, lighten(s, stress, settle(s, stress, own, placeSong(s, stress, own, sounds))));
  }

  // How likely each mood is, the formula's own first and then the closest. Small changes to a song's measurements are scored
  // 300 times, and the share of each mood is mixed with the formula's answer and an even chance. The amounts were set on
  // 2026-12-27 from 40 random songs Josie judged without seeing the formula's mood: it matched 20, and the first three
  // moods here included Josie's for 30.
  const NUDGE = .22, OWN_WEIGHT = .3, EVEN = .2, NUDGED = ["valence", "energy", "danceability", "norm_loudness", "norm_tempo"];
  let nudges = null; // the same every time, so a song's percentages don't change
  function chances(track) {
    if (!nudges) {
      let seed = 7;
      const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      nudges = Array.from({ length: 300 }, () => NUDGED.map(() => NUDGE * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random())));
    }
    const own = song({ ...track }).mood, share = Object.fromEntries(MOODS.map(m => [m, 0]));
    nudges.forEach(n => {
      const s = { ...track };
      NUDGED.forEach((f, i) => { s[f] = Math.max(0, Math.min(1, s[f] + n[i])); });
      share[song(s).mood] += 1 / nudges.length;
    });
    MOODS.forEach(m => { share[m] = (1 - EVEN) * ((m === own ? OWN_WEIGHT : 0) + (1 - OWN_WEIGHT) * share[m]) + EVEN / MOODS.length; });
    share[own] = Math.max(...Object.values(share)); // a few songs sit so close to a limit that a neighbor comes out ahead
    const total = Object.values(share).reduce((a, b) => a + b, 0);
    return MOODS.map(mood => ({ mood, share: share[mood] / total })).sort((a, b) => (b.mood === own) - (a.mood === own) || b.share - a.share);
  }

  // Spotify-style measurements (ReccoBeats uses the same names and units) in the form the rules use.
  function measured(m, seconds) {
    const known = m.key !== null && m.key !== undefined && m.key >= 0 && (m.mode === 0 || m.mode === 1);
    return { valence: r3(m.valence), energy: r3(m.energy), norm_loudness: r3(within(R.loudness, m.loudness)), norm_tempo: r3(within(R.tempo, m.tempo)),
      danceability: r3(m.danceability), mode: known ? m.mode : null, key: known ? m.key : null, key_has_data: known,
      seconds };
  }

  // The days and months, from songs in the order they were added.
  function diary(tracks) {
    const daily = {}, months = {}, avg = (list, f) => r3(mean(list.map(s => s[f])));
    tracks.forEach(t => { (daily[t.date] = daily[t.date] || []).push(t); (months[t.date.slice(0, 7)] = months[t.date.slice(0, 7)] || []).push(t); });
    Object.entries(daily).forEach(([date, songs]) => {
      const p = place(mean(songs.map(s => s.energy_axis)), mean(songs.map(s => s.stress_axis)));
      daily[date] = { date, avg_valence: avg(songs, "valence"), avg_research_valence: p.research_valence, avg_happiness_score: avg(songs, "happiness_score"),
        mood: songs.length === 1 ? songs[0].mood : p.mood, intensity: p.intensity, count: songs.length, songs };
    });
    const monthly = Object.keys(months).sort().map(month => ({ month, avg_valence: avg(months[month], "valence"),
      avg_research_valence: avg(months[month], "research_valence"), avg_happiness_score: avg(months[month], "happiness_score") }));
    return { daily, monthly };
  }
  return { song, measured, diary, chances, MOODS };
})();
