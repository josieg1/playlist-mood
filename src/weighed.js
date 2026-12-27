// =================================================================
// HOW IT'S WEIGHED: one song's sums, and where it lands on the wheel
// =================================================================
// The songs to start with: one for each mood, and one whose mood was changed by hand.
const WEIGH_FIRST = [
  "1kSWrMDt439cT64WpjJigW", // 19-2000, Happy
  "4ccM2xBxicGigjLqt6A0YY", // Accidentally In Love, Exuberance
  "0knbMPVHpFbsx38pLoYSRs", // Hysteria, Energetic
  "2nLtzopw4rPReszdYBJU6h", // Numb, Frantic
  "383QXk8nb2YrARMUwDdjQS", // Psycho, changed by hand
  "2mxPSHEwjJWOQS7lGw6btF", // Lucky Man, Anxious/Sad
  "0uOeAmfdyaekD2RIGwCDwq", // Glass Eyes, Depression
  "0VNzEY1G4GLqcNx5qaaTl6", // Vincent, Calm
  "71OzN2JM6BoQD3JO9hiJFi", // Sweet Jane, Contentment
].map(id => TRACKS.find(t => t.id === id)).filter(Boolean);

// The wheel's slices, counterclockwise from high stress.
const WHEEL_MOODS = ["Anxious/Sad", "Frantic", "Energetic", "Exuberance", "Happy", "Contentment", "Calm", "Depression"];
const ENERGY_PARTS = [["Energy", "energy", .45, "#FF5E5E"], ["Loudness", "norm_loudness", .25, "#FF7E7E"], ["Tempo", "norm_tempo", .2, "#FF9E9E"], ["Danceability", "danceability", .1, "#FFBEBE"]];
const ENERGY_SHARE = .1; // of the energy above or below the middle, added to stress

// The same corrections as scripts/pipeline.py: each score is divided by its spread (1.0816 times it for stress, the scale the rules were tuned on), and
// the middle of energy sits halfway from 0.5 to the playlist's average.
const WHEEL_SCALE = (() => {
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const spread = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const energy = TRACKS.map(t => t.energy_axis), stress = TRACKS.map(t => t.stress_axis - (t.stress_lift || 0));
  return { energy: spread(energy), stress: 1.0816 * spread(stress), middle: .5 + .5 * (mean(energy) - .5) };
})();
const wheelPoint = (energy, stress) => {
  const x = (stress - .5) / WHEEL_SCALE.stress, y = (energy - WHEEL_SCALE.middle) / WHEEL_SCALE.energy;
  return { x, y, angle: Math.atan2(y, x) * 180 / Math.PI };
};
const wheelMood = angle => WHEEL_MOODS[(Math.round(angle / 45) + 8) % 8];

// These rules change where a song lands, as in scripts/rescore.py, which has the reasons for each one:
//   faint     Happy with under 25% strength counts as Calm
//   gentle    a peaceful song that only its dark key made Depression, with under 25% strength, stays as it sounds
//   stressed  Exuberance with stress of 0.39 or more counts as Energetic
//   sounds    a song that sounds happy in a dark key, without an energy of 0.80, gets a dark mood
//   somber    Calm in a dark key with a stress of 0.50 or more gets a dark mood, unless it has under 25% strength
//   eased     Depression with under 30% strength in a Contentment key counts as Contentment
//   soothed   Anxious/Sad with 6% to 25% strength in a Contentment key counts as Contentment
//   gloomy    Contentment with under 25% strength counts as Depression in a minor key or with a stress of 0.465 or more, unless its
//             tempo is 125 or more or its key is a dark one, or one of Contentment or Happy
//   downcast  Calm with a valence under 0.40, an energy of 0.10 or more and a stress of 0.465 or more counts as Depression,
//             unless its key is a dark one, or one of Happy or Exuberance, or it is short (3:50 or less) with a stress under 0.565
//   shadowed  in a Happy or Exuberance key a song like that counts as Anxious/Sad if its valence is at least 0.335 and it lasts over 4:00
//   settled   Calm with under 25% strength and an energy under 0.40 in a Contentment key counts as Contentment
//   restless  Happy in a minor key with a tempo of 125 or more counts as Frantic
//   driving   Exuberance counts as Energetic if it is fast, has a loudness of 0.80 or more and a stress of 0.30 or more, unless its key is one of Exuberance
//   content   Exuberance in a Contentment key counts as Contentment if it is slow (as below) or has an energy under 0.65,
//             or, if hidden below doesn't apply, if it isn't fast, with a valence under 0.83 and an energy under 0.85
//   hidden    any other Exuberance with a valence under 0.60 (0.63 with an energy of 0.90 or more or a danceability under 0.62, 0.70 in a minor key) counts as Energetic if it isn't slow (as below), unless its key is one of Exuberance
//   lively    Exuberance in the Energetic key counts as Energetic if it isn't slow (as below) and has a stress of 0.30 or more
//   unsettled a mildly Energetic song in the Energetic key goes by its stress unless it is fast
//   uneasy    a mildly Energetic song in a Happy key counts as Anxious/Sad with a valence under 0.50 and a stress of 0.465 or more,
//             or a valence under 0.60 and a danceability under 0.50
//   troubled  a mild or slow (as below) Energetic song in a Contentment key counts as Anxious/Sad if it is uneasy by the test above and slower than 110, unless it has under 25% strength
//   mild      Energetic with under 35% strength counts as its key's mood (Calm in a Happy key)
//   agitated  a song that would be Calm with energy above the middle counts as Anxious/Sad if it is uneasy by the same test,
//             or has a tempo of 125 or more and a valence under 0.50
//   slow      Energetic with neither a tempo of 125 nor an energy of 0.80 counts as its key's mood too,
//             or as Calm or Depression by its stress in a bright key
// The last rules, tuned from Josie's mood checks ("settle" in scripts/rescore.py):
//   mellow    Happy in a Calm key counts as Contentment with an energy under 0.50, a valence under 0.915 and a danceability under 0.90
//   bouncy    Happy in the Exuberance key counts as Exuberance if it is fast with an energy of 0.60 or more
//   content2  a faint Happy in a Contentment key counts as Contentment, or as Anxious/Sad with a stress of 0.455 or more
//   brooding  a faint song in a dark key that would be Calm gets a dark mood if it is uneasy with a stress of 0.50 or more, over 3:00 and
//             neither quiet nor very loud (0.62 to 0.86)
//   stiff     Energetic or Exuberance counts as Frantic with an energy of 0.80 or more, a danceability under 0.50 and a valence under 0.65,
//             and so does a song that only its key makes Contentment, with an energy of 0.75 or more
//   braced    a song that only its key makes Contentment counts as Anxious/Sad if it leaned toward Depression or Anxious/Sad,
//             with a danceability under 0.50 and an energy of 0.60 or more
//   wired     Energetic counts as Frantic if it is fast with a valence under 0.50 and an energy on the wheel of 0.80 or more,
//             or in a minor key with a Spotify energy of 0.85 or more
//   charged   Energetic counts as Frantic if it is fast with a stress of 0.595 or more and a valence under 0.75
//   weary     Frantic with a stress of 0.53 to 0.59 counts as Anxious/Sad if it is slow and over 2:30, unless its key is a dark one
//   heavy     Frantic with a stress of 0.66 or more counts as Anxious/Sad if it is slow, unless it has a driving beat: a danceability of 0.55,
//             an energy of 0.69, a loudness of 0.785 and a tempo of 95
//   swaying   Frantic in a Contentment key counts as Contentment with a danceability of 0.575 or more and an energy under 0.65
//   burdened  Happy with a stress over 0.12 counts as Exuberance if its energy is above the middle, or else as Contentment
//   unmoved    the same for Happy with a danceability under 0.70
// A mildly Energetic song in a Calm key also stays Energetic if it is fast and not faint.
const FAINT = .25, STRESSED = .39, MILD = .34, FAST = 124.5, LIVELY = .797, GENTLE = .65, TENSE = .3, LOUD = .8, EASED = .3, PLODDING = 110, UNEASY = .465, STIFF = .5, DOWNCAST = .4, HUSHED = .1, HEAVY = .565;
const DARK_MOODS = ["Frantic", "Anxious/Sad", "Depression"];
const beatsPerMinute = t => 64.043 + t.norm_tempo * 146.452;
const isSlow = t => beatsPerMinute(t) < FAST && t.energy < LIVELY;
const isUneasy = t => (t.stress_axis >= UNEASY && t.valence < .5) || (t.danceability < STIFF && t.valence < .6);
const minutes = t => { const [s] = SONG_LOOKUP[t.id]; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const inDarkKey = t => hasKey(t) && DARK_MOODS.includes(keyMood(t.key, t.mode));
const isCheerful = t => t.valence >= (t.mode === 1 ? .75 : .6);
// The mood for a point on the wheel after the first two rules.
function landedMood(t, stress) {
  const { x, y, angle } = wheelPoint(t.energy_axis, stress), mood = wheelMood(angle);
  if (mood === "Exuberance" && stress >= STRESSED) return "Energetic";
  return mood === "Happy" && Math.hypot(x, y) / 2.6 < FAINT ? "Calm" : mood;
}
// The mood a song sounds like without the pull of its dark key.
const soundsLike = t => t.stress_lift && isCheerful(t) ? "Happy" : landedMood(t, t.stress_axis - (t.stress_lift || 0));
// Which of the last rules decided the mood, if any.
function settledBy(t, from, scored) {
  if (!hasKey(t)) return null;
  const own = keyMood(t.key, t.mode), fast = beatsPerMinute(t) >= FAST, faint = t.intensity < FAINT, [seconds] = SONG_LOOKUP[t.id];
  if (from === "Happy" && scored === "Contentment" && own === "Calm" && !faint && t.energy < .5) return "mellow";
  if (from === "Happy" && scored === "Exuberance" && own === "Exuberance" && fast) return "bouncy";
  if (from === "Happy" && faint && own === "Contentment" && scored === (t.stress_axis >= .455 ? "Anxious/Sad" : "Contentment")) return "content2";
  if (inDarkKey(t) && faint && isUneasy(t) && t.stress_axis >= .5 && seconds > 180 && DARK_MOODS.includes(scored) && soundsLike(t) !== "Exuberance" && soundsLike(t) !== "Happy" && soundsLike(t) !== "Energetic") return "brooding";
  const stiff = t.danceability < STIFF, light = from === "Energetic" || from === "Exuberance";
  if (scored === "Frantic" && light && stiff && ((t.energy >= LIVELY && t.valence < .65) || (own === "Contentment" && t.energy >= .75))) return "stiff";
  if (scored === "Anxious/Sad" && from === "Depression" && own === "Contentment" && stiff && t.energy >= .6 && t.intensity < EASED) return "braced";
  if (scored === "Frantic" && from === "Energetic" && fast && t.valence < .5 && (t.energy_axis >= .798 || (!t.mode && t.energy >= .85))) return "wired";
  if (scored === "Frantic" && fast && t.stress_axis >= .595 && t.valence < .75 && (from === "Energetic" || from === "Exuberance") && t.intensity >= MILD) return "charged";
  if (from === "Frantic" && scored === "Anxious/Sad" && !inDarkKey(t) && isSlow(t) && t.stress_axis >= .53 && t.stress_axis < .59) return "weary";
  if (from === "Frantic" && scored === "Anxious/Sad" && isSlow(t) && t.stress_axis >= .66) return "heavy";
  if (from === "Frantic" && scored === "Contentment" && own === "Contentment" && t.danceability >= .575 && t.energy < GENTLE) return "swaying";
  return null;
}
// The slice a song landed in and the rule that moved it from there, or null.
function movedBy(t) {
  const scored = t.scored_mood || t.mood, from = wheelMood(wheelPoint(t.energy_axis, t.stress_axis).angle);
  if (scored === from) return null;
  const settled = settledBy(t, from, scored);
  if (settled) return { from, rule: settled };
  if (from === "Happy" && t.stress_axis > .12 && t.intensity >= FAINT && scored === (t.energy_axis > WHEEL_SCALE.middle ? "Exuberance" : "Contentment")) return { from, rule: "burdened" };
  if (from === "Happy" && t.stress_axis <= .12 && t.danceability < .7 && scored === (t.energy_axis > WHEEL_SCALE.middle ? "Exuberance" : "Contentment")) return { from, rule: "unmoved" };
  const mood = landedMood(t, t.stress_axis), sounds = soundsLike(t);
  if (from === "Calm" && scored === "Contentment" && hasKey(t) && keyMood(t.key, t.mode) === "Contentment" && t.intensity < FAINT) return { from, rule: "settled" };
  if (mood === "Calm" && scored === "Depression" && hasKey(t) && !inDarkKey(t) && t.valence < DOWNCAST && t.energy >= HUSHED && t.stress_axis >= UNEASY) return { from, rule: "downcast" };
  if (mood === "Calm" && scored === "Anxious/Sad" && hasKey(t) && ["Happy", "Exuberance"].includes(keyMood(t.key, t.mode)) && t.valence < DOWNCAST && t.energy >= HUSHED && t.stress_axis >= UNEASY) return { from, rule: "shadowed" };
  if (scored === mood) return { from, rule: mood === "Calm" ? "faint" : "stressed" };
  if (mood === "Depression" && scored === sounds && t.intensity < FAINT) return { from, rule: "gentle" };
  if (mood === "Calm" && inDarkKey(t) && t.stress_axis >= .5 && t.intensity >= FAINT && DARK_MOODS.includes(scored)) return { from, rule: "somber" };
  if (inDarkKey(t) && ["Happy", "Exuberance"].includes(sounds) && t.energy < LIVELY && DARK_MOODS.includes(scored)) return { from, rule: "sounds" };
  if (mood === "Depression" && scored === "Contentment" && hasKey(t) && keyMood(t.key, t.mode) === "Contentment" && t.intensity < EASED) return { from, rule: "eased" };
  if (from === "Anxious/Sad" && scored === "Contentment" && hasKey(t) && keyMood(t.key, t.mode) === "Contentment" && t.intensity < FAINT) return { from, rule: "soothed" };
  if (mood === "Contentment" && scored === "Depression" && hasKey(t) && !inDarkKey(t) && !["Contentment", "Happy"].includes(keyMood(t.key, t.mode)) && t.intensity < FAINT && beatsPerMinute(t) < FAST) return { from, rule: "gloomy" };
  if (mood === "Happy" && scored === "Frantic" && hasKey(t) && !t.mode && beatsPerMinute(t) >= FAST) return { from, rule: "restless" };
  const driving = beatsPerMinute(t) >= FAST && t.norm_loudness >= LOUD && t.stress_axis >= TENSE;
  if (mood === "Exuberance" && scored === "Energetic" && driving && hasKey(t) && keyMood(t.key, t.mode) !== "Exuberance") return { from, rule: "driving" };
  if (mood === "Exuberance" && scored === "Contentment" && hasKey(t) && keyMood(t.key, t.mode) === "Contentment" && (isSlow(t) || t.energy < GENTLE || (t.valence < .83 && t.energy < .85 && beatsPerMinute(t) < FAST))) return { from, rule: "content" };
  if (mood === "Exuberance" && scored === "Energetic" && hasKey(t) && keyMood(t.key, t.mode) === "Energetic" && !isSlow(t) && t.stress_axis >= TENSE) return { from, rule: "lively" };
  if (mood === "Exuberance" && scored === "Energetic" && hasKey(t) && keyMood(t.key, t.mode) !== "Exuberance" && !isSlow(t) && (t.valence < (t.mode ? .6 : .7) || (t.valence < .63 && (t.energy >= .9 || t.danceability < .62)))) return { from, rule: "hidden" };
  if (mood === "Energetic" && scored === "Anxious/Sad" && hasKey(t) && keyMood(t.key, t.mode) === "Contentment" && isUneasy(t) && t.intensity >= FAINT && beatsPerMinute(t) < PLODDING) return { from, rule: "troubled" };
  if (scored === "Anxious/Sad" && hasKey(t) && !inDarkKey(t) && t.energy_axis > WHEEL_SCALE.middle
    && !(mood === "Energetic" && isUneasy(t) && ["Happy", "Exuberance", "Energetic"].includes(keyMood(t.key, t.mode)))) return { from, rule: "agitated" };
  if (!hasKey(t) || (mood !== "Energetic" && !(mood === "Frantic" && sounds === "Energetic"))) return null;
  const own = keyMood(t.key, t.mode);
  if (t.intensity < MILD && scored === (own === "Happy" ? "Calm" : own)) return { from, rule: "mild" };
  if (t.intensity < MILD && own === "Happy" && scored === "Anxious/Sad") return { from, rule: "uneasy" };
  if (isSlow(t)) return { from, rule: "slow" };
  return own === "Energetic" && t.intensity < MILD && beatsPerMinute(t) < FAST ? { from, rule: "unsettled" } : null;
}

// Hundredths for each part that add up to the rounded total, as on a receipt.
function roundedParts(values, total) {
  const cents = values.map(v => Math.floor(v * 100 + 1e-9));
  const byRest = values.map((v, i) => i).sort((a, b) => (values[b] * 100 - cents[b]) - (values[a] * 100 - cents[a]));
  const missing = Math.round(total * 100 + 1e-6) - cents.reduce((a, b) => a + b, 0);
  for (let i = 0; i < Math.abs(missing); i++) cents[byRest[i % byRest.length]] += Math.sign(missing);
  return cents.map(c => c / 100);
}

function receiptHTML(title, iconName, total, parts) {
  let sum = 0, filled = 0; // each part takes whole blocks of 5%, up to where the running total rounds
  const blocks = parts.filter(p => p.color).map(p => {
    sum += p.amount;
    const upTo = Math.min(20, Math.round(sum * 20)), count = upTo - filled;
    filled = upTo;
    return count ? `<div style="width:${count * 5}%;background:${p.color}"></div>` : "";
  }).join("");
  return `<section class="receipt"><h2>${icon(iconName)}${title}<b>${(Math.round(total * 100 + 1e-6) / 100).toFixed(2)}</b></h2>
    <div class="receipt-bar" aria-hidden="true"><div class="receipt-blocks">${blocks}</div></div>
    <dl>${parts.map(p => `<div><dt><i style="background:${p.color || "none"}"></i>${p.name}</dt><dd class="receipt-sum">${p.sum}</dd><dd>${p.amount < 0 ? "&minus;" : ""}${Math.abs(p.amount).toFixed(2)}</dd></div>`).join("")}</dl></section>`;
}
function energyReceipt(t) {
  const amounts = roundedParts(ENERGY_PARTS.map(([, field, weight]) => t[field] * weight), t.energy_axis);
  return receiptHTML("Energy", "flash", t.energy_axis, ENERGY_PARTS.map(([name, field, weight, color], i) =>
    ({ name, color, sum: `${t[field].toFixed(2)} &times; ${Math.round(weight * 100)}%`, amount: amounts[i] })));
}
// How far a dark key moved a song's stress toward 0.70. Cheerful songs move half of the way or three quarters, others a quarter.
const liftShare = t => !isCheerful(t) ? .25 : t.stress_lift / (.7 - t.stress_axis + t.stress_lift) > .625 ? .75 : .5;
const LIFT_WORDS = { .25: "a quarter of the way", .5: "halfway", .75: "three quarters of the way" };
function stressReceipt(t) {
  const fromEnergy = Math.round(ENERGY_SHARE * (t.energy_axis - WHEEL_SCALE.middle) * 100) / 100;
  const values = [.75 * (1 - t.valence), .25 * t.key_severity, fromEnergy];
  const full = values.reduce((a, b) => a + b, 0), over = Math.round(full * 100) / 100 - 1;
  const lift = t.stress_lift || 0;
  const amounts = roundedParts(values.slice(0, 2), (over > 0 ? full : t.stress_axis) - fromEnergy - Math.round(lift * 100) / 100);
  const parts = [
    { name: "Valence, reversed", color: "#A98BCF", sum: `${(1 - t.valence).toFixed(2)} &times; 75%`, amount: amounts[0] },
    { name: hasKey(t) ? "Key" : "Key, average", color: "#C5B1DF", sum: `${t.key_severity.toFixed(2)} &times; 25%`, amount: amounts[1] },
    { name: "Energy", color: "#FF7E7E", sum: `${t.energy_axis < WHEEL_SCALE.middle ? "Below" : "Above"} the middle &times; 10%`, amount: fromEnergy },
  ];
  if (lift) parts.push({ name: "Dark key", color: "#7E5FA8", sum: `${liftShare(t) * 100}% of the way to 0.70`, amount: Math.round(lift * 100) / 100 });
  if (over > 0) parts.push({ name: "Over the limit", color: "", sum: "Up to 1.00", amount: -over });
  return receiptHTML("Stress", "heartbeat", t.stress_axis, parts);
}

const hasKey = t => t.key !== null && t.key !== undefined && t.mode !== null && t.mode !== undefined;
function weighedKeyHTML(t) {
  if (!hasKey(t)) return `<p class="weighed-key"><b class="unknown">?</b><span><strong>Key unknown</strong>It uses the playlist's average instead.</span></p>`;
  const mood = keyMood(t.key, t.mode), blurb = (t.mode === 1 ? MAJOR_KEY_BLURBS : MINOR_KEY_BLURBS)[t.key];
  return `<p class="weighed-key"><b style="background:${moodColor(mood)};color:${onMood(mood)}">${KEY_NAMES_WHEEL[t.key]}</b><span><strong>${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"}</strong>${blurb}</span></p>`;
}

// One or two plain sentences on what decided the song's mood.
function weighedReason(t) {
  const scored = t.scored_mood || t.mood, { x, y } = wheelPoint(t.energy_axis, t.stress_axis);
  const level = v => v > .4 ? "high" : v < -.4 ? "low" : "middling";
  const energy = level(y), stress = level(x);
  const both = energy === stress ? `Both energy and stress are ${energy}` : `${energy[0].toUpperCase()}${energy.slice(1)} energy and ${stress} stress`;
  if (t.scored_mood && t.scored_mood !== t.mood) return `The numbers say ${scored}. Its mood was changed to ${t.mood} by hand, and the scores stay as calculated.`;
  const first = energy === "middling" && stress === "middling" ? `Energy and stress are both near the middle, leaning toward ${scored}.` : energy === stress ? `${both}, which points to ${scored}.` : `${both} point to ${scored}.`;
  const moved = movedBy(t), key = hasKey(t) ? `${KEY_NAMES_WHEEL[t.key]} ${t.mode === 1 ? "major" : "minor"}` : "", own = hasKey(t) ? keyMood(t.key, t.mode) : "";
  const strength = `${Math.round(t.intensity * 100)}% strength`;
  const pull = t.stress_lift ? `Its dark key moved its stress ${LIFT_WORDS[liftShare(t)]} toward 0.70, from ${(t.stress_axis - t.stress_lift).toFixed(2)} to ${t.stress_axis.toFixed(2)}. ` : "";
  if (moved) {
    const why = {
      faint: `It leans toward Happy, but at only ${strength}. A Happy this faint counts as Calm.`,
      gentle: `That leans toward Depression, but at only ${strength}. That's too weak to outweigh how it sounds, so it counts as ${scored}.`,
      stressed: `It leans toward Exuberance, but a stress of ${t.stress_axis.toFixed(2)} is high for that mood, so it counts as Energetic.`,
      sounds: `It sounds happy, but ${key} is a dark key and an energy of ${t.energy.toFixed(2)} isn't lively enough to outweigh it. ${scored === own ? `The key decides, so it counts as ${scored}.` : `The key's mood is ${own}, but its energy is too ${own === "Depression" ? "high" : "low"} for that, so it counts as Anxious/Sad.`}`,
      somber: `It leans toward Calm because its energy is low, but ${key} is a dark key and a stress of ${t.stress_axis.toFixed(2)} is above the middle. ${scored === own ? `The key decides, so it counts as ${scored}.` : `The key's mood is ${own}, but its energy is too ${own === "Depression" ? "high" : "low"} for that, so it counts as Anxious/Sad.`}`,
      eased: `It leans toward Depression, but at only ${strength}. When it's this mild the key decides, and ${key} is Contentment.`,
      soothed: `It leans toward Anxious/Sad, but at only ${strength}. When it's this faint the key decides, and ${key} is Contentment.`,
      gloomy: `It leans toward Contentment, but at only ${strength}, and ${t.mode ? `a stress of ${t.stress_axis.toFixed(2)} is high for that mood` : `${key} is a minor key`}. With its energy below the middle, it counts as Depression.`,
      downcast: `It leans toward Calm because its energy is low, but a valence of ${t.valence.toFixed(2)} is sad, and ${t.stress_axis >= HEAVY ? `a stress of ${t.stress_axis.toFixed(2)} is high for that mood` : `with a stress of ${t.stress_axis.toFixed(2)} only a short song stays Calm. This one lasts ${minutes(t)}`}, so it counts as Depression.`,
      shadowed: `It leans toward ${moved.from === "Calm" ? "Calm because its energy is low" : `${moved.from}, but only faintly`}. A valence of ${t.valence.toFixed(2)} is sad, though, and with a stress of ${t.stress_axis.toFixed(2)} a song this long, ${minutes(t)}, counts as Anxious/Sad in a bright key like ${key}.`,
      settled: `It leans toward Calm, but at only ${strength}. When it's this faint the key decides, and ${key} is Contentment.`,
      restless: `It leans toward Happy, but ${key} is a minor key and about ${Math.round(beatsPerMinute(t))} beats per minute is fast. That mix is more restless than happy, so it counts as Frantic.`,
      driving: `It leans toward Exuberance, but it's fast (about ${Math.round(beatsPerMinute(t))} beats per minute) and loud (${t.norm_loudness.toFixed(2)}), with a stress of ${t.stress_axis.toFixed(2)}. Together those make it Energetic.`,
      content: `It leans toward Exuberance, but ${key} is a key of Contentment, and ${isSlow(t) ? `at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively enough` : t.energy < GENTLE ? `its energy is only ${t.energy.toFixed(2)}` : `at about ${Math.round(beatsPerMinute(t))} beats per minute, with a valence of ${t.valence.toFixed(2)}, it's neither fast nor among the most cheerful`}. The key decides, so it counts as Contentment.`,
      lively: `It leans toward Exuberance, but ${key} is the key of Energetic, and ${beatsPerMinute(t) >= FAST ? `about ${Math.round(beatsPerMinute(t))} beats per minute is fast enough` : `an energy of ${t.energy.toFixed(2)} is lively enough`} for that mood, with a stress of ${t.stress_axis.toFixed(2)}. The key decides, so it counts as Energetic.`,
      hidden: `It leans toward Exuberance, but a valence of ${t.valence.toFixed(2)} ${t.mode ? `isn't cheerful, and its light key, ${key}, holds the stress score down` : `isn't bright enough for that mood in a minor key, ${key}`}. With ${beatsPerMinute(t) >= FAST ? `about ${Math.round(beatsPerMinute(t))} beats per minute` : `an energy of ${t.energy.toFixed(2)}`} behind it, it counts as Energetic.`,
      mellow: `It leans toward Happy, but with an energy of ${t.energy.toFixed(2)} it's mellow, and ${key} is a key of Calm. Together that makes it Contentment.`,
      bouncy: `It leans toward Happy, but it's fast (about ${Math.round(beatsPerMinute(t))} beats per minute) with an energy of ${t.energy.toFixed(2)}, and ${key} is the key of Exuberance. The key decides, so it counts as Exuberance.`,
      content2: `It leans toward Happy, but at only ${strength}, and ${key} is a key of Contentment. ${scored === "Contentment" ? "When it's this faint the key decides, so it counts as Contentment." : `With a stress of ${t.stress_axis.toFixed(2)} it isn't peaceful enough for that, so it counts as Anxious/Sad.`}`,
      brooding: `It leans toward ${moved.from}, but at only ${strength}, and ${key} is a dark key. A valence of ${t.valence.toFixed(2)} with a stress of ${t.stress_axis.toFixed(2)} is too uneasy for Calm, so it counts as ${scored}.`,
      stiff: `It leans toward ${moved.from}, but with an energy of ${t.energy.toFixed(2)} and a danceability of only ${t.danceability.toFixed(2)} it pushes without settling into a groove, and a valence of ${t.valence.toFixed(2)} isn't cheerful. It counts as Frantic.`,
      braced: `It leans toward Depression, but at only ${strength}, and an energy of ${t.energy.toFixed(2)} with a danceability of ${t.danceability.toFixed(2)} is too tense for Contentment, the mood of its key. It counts as Anxious/Sad.`,
      wired: `It leans toward Energetic, but it's fast (about ${Math.round(beatsPerMinute(t))} beats per minute) with an energy of ${t.energy.toFixed(2)}, and a valence of ${t.valence.toFixed(2)} isn't cheerful${t.energy_axis >= .798 ? "" : ` in a minor key, ${key}`}. It counts as Frantic.`,
      charged: `It leans toward ${moved.from}, but it's fast (about ${Math.round(beatsPerMinute(t))} beats per minute) and a stress of ${t.stress_axis.toFixed(2)} is high for that mood, so it counts as Frantic.`,
      weary: `It leans toward Frantic, but at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively, and a stress of ${t.stress_axis.toFixed(2)} is mild for that mood. It counts as Anxious/Sad.`,
      heavy: `It leans toward Frantic, but at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively, and a stress of ${t.stress_axis.toFixed(2)} is heavy. It counts as Anxious/Sad.`,
      unmoved: `It leans toward Happy, but a danceability of ${t.danceability.toFixed(2)} is low for that mood. Its energy is ${scored === "Exuberance" ? "above" : "below"} the middle, so it counts as ${scored}.`,
      burdened: `It leans toward Happy, but Happy has to sound burden-free, and a stress of ${t.stress_axis.toFixed(2)} is more than that allows. Its energy is ${scored === "Exuberance" ? "above" : "below"} the middle, so it counts as ${scored}.`,
      swaying: `It leans toward Frantic, but its energy is only ${t.energy.toFixed(2)}, and a danceability of ${t.danceability.toFixed(2)} gives it an easy sway. ${key} is a key of Contentment, so it counts as Contentment.`,
      mild: `It leans toward Energetic, but at only ${strength}. When it's this mild the key decides, and ${key} is ${own === "Happy" ? "Happy, which counts as Calm when faint" : own}.`,
      unsettled: `It leans toward Energetic, but at only ${strength}, and about ${Math.round(beatsPerMinute(t))} beats per minute isn't fast. With its stress of ${t.stress_axis.toFixed(2)} it counts as ${scored}.`,
      uneasy: `It leans toward Energetic, but at only ${strength}. ${t.stress_axis >= UNEASY && t.valence < .5 ? `Its valence of ${t.valence.toFixed(2)} and stress of ${t.stress_axis.toFixed(2)} are too uneasy for Calm` : `Its valence of ${t.valence.toFixed(2)} isn't cheerful, and a danceability of ${t.danceability.toFixed(2)} is too uneasy for Calm`}, so it counts as Anxious/Sad.`,
      troubled: `It leans toward Energetic, but ${t.intensity < MILD ? `at only ${strength}` : `at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively enough`}. Its key, ${key}, is Contentment, but a valence of ${t.valence.toFixed(2)} with ${t.stress_axis >= UNEASY && t.valence < .5 ? `a stress of ${t.stress_axis.toFixed(2)}` : `a danceability of ${t.danceability.toFixed(2)}`} is too uneasy for that, so it counts as Anxious/Sad.`,
      agitated: `It leans toward ${moved.from}, but at only ${strength}. Its energy is above the middle, and ${isUneasy(t) ? `a valence of ${t.valence.toFixed(2)} with ${t.stress_axis >= UNEASY && t.valence < .5 ? `a stress of ${t.stress_axis.toFixed(2)}` : `a danceability of ${t.danceability.toFixed(2)}`}` : `about ${Math.round(beatsPerMinute(t))} beats per minute with a valence of ${t.valence.toFixed(2)}`} is too restless for Calm, so it counts as Anxious/Sad.`,
      slow: `It leans toward Energetic, but at about ${Math.round(beatsPerMinute(t))} beats per minute and an energy of ${t.energy.toFixed(2)} it's neither fast nor lively enough. ${own === scored ? `Its key, ${key}, makes it ${scored}.` : `${scored === "Anxious/Sad" && !(t.stress_axis >= UNEASY && t.valence < .5) ? `Its valence of ${t.valence.toFixed(2)} isn't cheerful, and with a danceability of ${t.danceability.toFixed(2)}` : `With its stress of ${t.stress_axis.toFixed(2)}`} it counts as ${scored}.`}`,
    };
    return pull + why[moved.rule];
  }
  if (pull) return pull + first;
  return t.intensity < FAINT && !first.includes("leaning") ? `${first} It sits close to the middle, so the mood is faint.` : first;
}

// ---- round charts, drawn in square pixels like an early computer display ----
const CELL = 4; // one pixel of a chart, in SVG units
// One path for every cell that "on" accepts, with neighbors in a row joined. Cells are counted from the middle.
function pixelPath(reach, on) {
  let d = "";
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      if (!on(x, y)) continue;
      const from = x;
      while (x < reach && on(x + 1, y)) x++;
      d += `M${from * CELL - CELL / 2} ${y * CELL - CELL / 2}h${(x - from + 1) * CELL}v${CELL}h-${(x - from + 1) * CELL}z`;
    }
  }
  return d;
}
const cellAngle = (x, y) => (Math.atan2(-y, x) * 180 / Math.PI + 360) % 360;
// The slice of an evenly divided circle that a cell falls in, or -1 in the one-cell gap between slices.
function cellSlice(x, y, count) {
  const step = 360 / count, turned = (cellAngle(x, y) + step / 2) % 360, slice = Math.floor(turned / step);
  const toEdge = Math.min(turned - slice * step, (slice + 1) * step - turned);
  return Math.hypot(x, y) * Math.sin(toEdge * Math.PI / 180) < .75 ? -1 : slice;
}

const WHEEL_RADIUS = 43, WHEEL_FULL = 19; // in cells: the wheel's edge, and how far out a strength of 100% sits
const WHEEL_SLICES = WHEEL_MOODS.map((mood, i) => ({ mood, d: pixelPath(WHEEL_RADIUS, (x, y) => Math.hypot(x, y) < WHEEL_RADIUS && cellSlice(x, y, 8) === i) }));

function moodWheelHTML(t) {
  const c = 236, from = movedBy(t)?.from, scored = from || t.scored_mood || t.mood;
  const slices = WHEEL_SLICES.map(s => `<path d="${s.d}" fill="${moodColor(s.mood)}"${s.mood === t.mood ? "" : ` fill-opacity=".2"`}/>`).join("");
  // The song's mood is named beside its title, so faces only show their name on hover.
  const faces = WHEEL_MOODS.map((m, i) => {
    const angle = i * Math.PI / 4, x = Math.round(Math.cos(angle) * 32) * CELL, y = Math.round(-Math.sin(angle) * 32) * CELL;
    return `<g${m === t.mood ? ` class="wheel-on" style="--mood:${moodColor(m)}"` : ""} transform="translate(${x - 21},${y - 21})"><title>${m}</title>${moodFaceHTML(m, 42)}</g>`;
  }).join("");
  // The scores are rounded, so a song right on an edge is kept inside the slice it was given.
  const middle = WHEEL_MOODS.indexOf(scored) * 45;
  const off = ((wheelPoint(t.energy_axis, t.stress_axis).angle - middle + 540) % 360) - 180;
  const angle = (middle + Math.max(-22, Math.min(22, off))) * Math.PI / 180, dist = WHEEL_FULL * t.intensity;
  const x = Math.round(Math.cos(angle) * dist) * CELL, y = Math.round(-Math.sin(angle) * dist) * CELL;
  return `<svg class="mood-wheel" viewBox="0 0 472 412" shape-rendering="crispEdges" role="img" aria-label="Mood wheel. ${esc(t.track)} lands in ${scored}, at ${Math.round(t.intensity * 100)}% strength${from ? `, but counts as ${t.scored_mood || t.mood}` : ""}.">
    <g transform="translate(${c},204)">${slices}${faces}
    <rect x="${x - 14}" y="${y - 14}" width="28" height="28" fill="#000"/><rect class="wheel-dot" x="${x - 10}" y="${y - 10}" width="20" height="20"/>
    <g class="wheel-axes" text-anchor="middle"><text y="-184">High energy</text><text y="194">Low energy</text>
    <text x="-214" y="-3">Low</text><text x="-214" y="12">stress</text><text x="214" y="-3">High</text><text x="214" y="12">stress</text></g></g></svg>`;
}

// Every key of a mode in its mood's color, as a ring of twelve squares with C at the top.
function keyRingHTML(mode) {
  const name = mode ? "Major" : "Minor", w = 38; // squares in a ring, like the key in a song's details
  const keys = KEY_NAMES_WHEEL.map((k, i) => {
    const mood = keyMood(i, mode), angle = (i * 30 - 90) * Math.PI / 180;
    const x = Math.round(118 * Math.cos(angle)), y = Math.round(118 * Math.sin(angle));
    return `<rect x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}" fill="${moodColor(mood)}"/><text class="key-name" x="${x}" y="${y + 7}" text-anchor="middle" style="fill:${onMood(mood)}">${k}</text>`;
  }).join("");
  return `<svg class="key-wheel" role="img" aria-label="${name} keys in the color of their mood, listed below" viewBox="-140 -140 280 280" shape-rendering="crispEdges">${keys}<text y="12" text-anchor="middle">${name}</text></svg>`;
}

function weighSong(t) {
  const el = document.getElementById("weighed");
  el.innerHTML = `<div class="weighed-main">
      <div class="song-head" style="--mood:${moodColor(t.mood)};--on-mood:${onMood(t.mood)}"><div class="head-main">${coverHTML(t.id, 144)}
        <div class="head-text"><div class="head-mood">${moodFaceHTML(t.mood, 21)}<strong>${t.mood}</strong></div>
          <h2 class="panel-title${t.track.length > 40 ? " long" : ""}">${esc(t.track)}</h2><div class="panel-artist">${esc(t.artist)}</div></div></div></div>
      <p class="weighed-reason" aria-live="polite">${weighedReason(t)}</p>
      <div class="receipts">${energyReceipt(t)}<div>${stressReceipt(t)}${weighedKeyHTML(t)}</div></div>
    </div>
    <div class="weighed-wheel">${moodWheelHTML(t)}<p>The white square is this song. Farther from the middle means a stronger mood.</p></div>`;
  hydrateCovers(el);
  document.querySelectorAll("#weighCovers button").forEach((b, i) => b.setAttribute("aria-pressed", WEIGH_FIRST[i] === t));
}

// ---- choosing a song ----
const weighCovers = document.getElementById("weighCovers"), weighSearch = document.getElementById("weighSearch"), weighResults = document.getElementById("weighResults");
weighCovers.innerHTML = WEIGH_FIRST.map(t => `<button title="${esc(t.track)}" aria-label="${esc(t.track)} by ${esc(t.artist)}">${coverHTML(t.id, 76)}</button>`).join("");
[...weighCovers.children].forEach((b, i) => b.addEventListener("click", () => weighSong(WEIGH_FIRST[i])));

function closeWeighResults() { weighResults.hidden = true; }
function showWeighResults() {
  const words = weighSearch.value.trim().toLowerCase();
  if (!words) return closeWeighResults();
  const starts = t => t.track.toLowerCase().startsWith(words) ? 0 : 1;
  const hits = TRACKS.filter(t => `${t.track} ${t.artist}`.toLowerCase().includes(words)).sort((a, b) => starts(a) - starts(b)).slice(0, 6);
  weighResults.innerHTML = hits.length
    ? hits.map(t => `<button class="song-row">${coverHTML(t.id, 48)}<span class="song-info"><span class="song-title">${esc(t.track)}</span><span class="song-artist">${esc(t.artist)}</span></span></button>`).join("")
    : `<p>No songs found.</p>`;
  hydrateCovers(weighResults);
  [...weighResults.querySelectorAll("button")].forEach((b, i) => b.addEventListener("click", () => {
    weighSong(hits[i]); weighSearch.value = ""; closeWeighResults(); weighSearch.focus({ preventScroll: true });
  }));
  weighResults.hidden = false;
}
weighSearch.addEventListener("input", showWeighResults);
weighSearch.addEventListener("keydown", e => {
  if (e.key === "Enter" && !weighResults.hidden) weighResults.querySelector("button")?.click();
});
document.querySelector(".weigh-search").addEventListener("keydown", e => { if (e.key === "Escape") { closeWeighResults(); weighSearch.focus(); } });
document.querySelector(".weigh-search").addEventListener("focusout", e => { if (!e.currentTarget.contains(e.relatedTarget)) closeWeighResults(); });

// The 24 keys, sorted into the mood each one is colored as.
document.getElementById("keyWheels").innerHTML = keyRingHTML(1) + keyRingHTML(0);
document.getElementById("keyMoods").innerHTML = MOOD_ORDER.map(m => {
  const keys = [1, 0].flatMap(mode => KEY_NAMES_WHEEL.flatMap((k, i) => keyMood(i, mode) === m ? [`${k} ${mode ? "major" : "minor"}`] : []));
  return `<dt>${moodPill(m)}</dt><dd>${keys.join(", ")}</dd>`;
}).join("");
