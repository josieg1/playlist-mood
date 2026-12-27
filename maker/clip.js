// Measures a 30-second clip of a song in the browser, for songs ReccoBeats has no measurements for. There is no AI in it:
// it works out the sound's loudness, treble, beat and notes, and adds them up with set weights.
const Clip = (() => {
  const RATE = 22050, HOP = 512;
  const mean = l => { let t = 0; for (const v of l) t += v; return t / (l.length || 1); };
  const spreadOf = l => { const m = mean(l); let t = 0; for (const v of l) t += (v - m) ** 2; return Math.sqrt(t / (l.length || 1)); };

  // How strong each frequency is in one stretch of sound (a fast Fourier transform)
  const plans = {};
  function plan(n) {
    if (plans[n]) return plans[n];
    const p = { window: new Float32Array(n), cos: new Float32Array(n / 2), sin: new Float32Array(n / 2), flip: new Uint32Array(n) };
    for (let i = 0; i < n; i++) p.window[i] = .5 - .5 * Math.cos(2 * Math.PI * i / n);
    for (let i = 0; i < n / 2; i++) { p.cos[i] = Math.cos(2 * Math.PI * i / n); p.sin[i] = -Math.sin(2 * Math.PI * i / n); }
    for (let i = 1; i < n; i++) p.flip[i] = (p.flip[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
    return plans[n] = p;
  }
  function spectrum(samples, at, n) {
    const p = plan(n), re = new Float32Array(n), im = new Float32Array(n), out = new Float32Array(n / 2);
    for (let i = 0; i < n; i++) re[p.flip[i]] = samples[at + i] * p.window[i];
    for (let half = 1; half < n; half <<= 1) {
      const step = n / (2 * half);
      for (let i = 0; i < n; i += 2 * half) for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, c = p.cos[k * step], s = p.sin[k * step], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
    for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i], im[i]) * 4 / n;
    return out;
  }

  // How much each of the 12 notes is heard in a minor and a major key, from the home note up
  // (Albrecht and Shanahan, "The Use of Large Corpora to Train a New Type of Key-Finding Algorithm", 2013)
  const KEYS = [[.22, .006, .104, .123, .019, .103, .012, .214, .062, .022, .061, .052], [.238, .006, .111, .006, .137, .094, .016, .214, .009, .08, .008, .081]];
  const level = l => { const m = mean(l), d = [...l].map(v => v - m), size = Math.hypot(...d) || 1; return d.map(v => v / size); };
  function key(samples) {
    const N = 16384, notes = new Float64Array(12);
    for (let at = 0; at + N <= samples.length; at += N / 2) {
      const mag = spectrum(samples, at, N), here = new Float64Array(12);
      for (let i = Math.ceil(65 * N / RATE); i < 2100 * N / RATE; i++) {
        if (mag[i] <= mag[i - 1] || mag[i] < mag[i + 1]) continue; // only peaks: the notes themselves
        const shift = .5 * (mag[i - 1] - mag[i + 1]) / (mag[i - 1] - 2 * mag[i] + mag[i + 1] || 1);
        const note = 69 + 12 * Math.log2((i + shift) * RATE / N / 440), near = Math.round(note);
        here[((near % 12) + 12) % 12] += mag[i] * Math.cos(Math.PI * (note - near)) ** 2;
      }
      const top = Math.max(...here);
      if (top > 0) here.forEach((v, i) => { notes[i] += v / top; });
    }
    const heard = level(notes), scores = [];
    KEYS.forEach((pattern, mode) => { const want = level(pattern); for (let k = 0; k < 12; k++) scores.push({ key: k, mode, score: want.reduce((sum, v, i) => sum + v * heard[(i + k) % 12], 0) + .06 * mode }); });
    const top = scores.reduce((a, b) => b.score > a.score ? b : a);
    return { key: top.score > 0 ? top.key : null, mode: top.score > 0 ? top.mode : null };
  }

  // What the formulas are made of
  function listen(samples) {
    const N = 2048, frames = Math.floor((samples.length - N) / HOP) + 1, high = [], onset = [];
    const BANDS = 24, edge = i => Math.round(40 * (10000 / 40) ** (i / BANDS) * N / RATE);
    let before = null;
    for (let f = 0; f < frames; f++) {
      const mag = spectrum(samples, f * HOP, N), power = mag.map(v => v * v);
      let all = 0, treble = 0;
      for (let i = 2; i < N / 2; i++) { all += power[i]; if (i * RATE / N > 3000) treble += power[i]; }
      if (all > 1e-8) high.push(Math.log10(treble / all + 1e-6));
      const bands = Array.from({ length: BANDS }, (_, b) => { let t = 0; const a = Math.max(1, edge(b)), z = Math.max(a + 1, edge(b + 1)); for (let i = a; i < z && i < N / 2; i++) t += power[i]; return Math.log10(t + 1e-6); });
      onset.push(before ? mean(bands.map((v, i) => Math.max(0, v - before[i]))) : 0);
      before = bands;
    }
    // The beat: how well the hits line up with themselves a beat later
    const around = onset.map((v, i) => Math.max(0, v - mean(onset.slice(Math.max(0, i - 8), i + 9)))), zero = around.reduce((t, v) => t + v * v, 0) || 1;
    const perMinute = 60 * RATE / HOP, line = lag => { let t = 0; for (let i = lag; i < around.length; i++) t += around[i] * around[i - lag]; return t / zero * around.length / (around.length - lag); };
    const lines = Array.from({ length: Math.ceil(perMinute / 40) * 2 + 2 }, (_, lag) => lag < 8 ? 0 : line(lag)), at = lag => { const i = Math.floor(lag); return lines[i] + (lag - i) * ((lines[i + 1] || 0) - lines[i]); };
    let beat = { score: -1 };
    for (let bpm = 55; bpm <= 200; bpm += .5) { const lag = perMinute / bpm, s = (at(lag) + .5 * at(2 * lag) + (lag / 2 >= 8 ? .25 * at(lag / 2) : 0)) * Math.exp(-.5 * (Math.log2(bpm / 120) / .9) ** 2); if (s > beat.score) beat = { bpm, score: s }; }
    const total = samples.reduce((t, v) => t + v * v, 0) / samples.length;
    return { ...key(samples), tempo: beat.bpm, loud: 10 * Math.log10(total + 1e-9), beat: beat.score, treble: mean(high), onset: mean(onset), hits: spreadOf(onset) };
  }

  // Set weights, chosen once by comparing the clips of 294 songs in Josie's diary with their real measurements:
  // start, then loudness, steadiness of the beat, treble, how much is always starting, how sharp the hits are.
  const WEIGHTS = { energy: [0.958, 0.0165, 0.165, 0.225, 1.19, -0.139], valence: [-0.361, -0.016, 0.23, 0.131, 6.1, -0.00703],
    danceability: [-0.0338, -0.00337, 0.178, -0.0134, 0.71, 2.11], loudness: [1.37, 0.0261, -0.0339, 0.1, -1.89, 0.796] };
  // samples: one channel at RATE. The same measurements as ReccoBeats', or null for silence.
  function measure(samples) {
    const c = listen(samples);
    if (samples.length < RATE * 10 || c.loud < -60) return null;
    const sum = ([start, ...w]) => Math.max(0, Math.min(1, start + [c.loud, c.beat, c.treble, c.onset, c.hits].reduce((t, v, i) => t + v * w[i], 0)));
    const [quietest, loudest] = REFERENCE.loudness;
    return { danceability: sum(WEIGHTS.danceability), energy: sum(WEIGHTS.energy), key: c.key, loudness: quietest + sum(WEIGHTS.loudness) * (loudest - quietest), mode: c.mode, valence: sum(WEIGHTS.valence), tempo: c.tempo };
  }

  // The sound at a web address, measured. Browsers turn the MP3 into samples themselves.
  async function from(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("no clip");
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext, sound = await new Offline(1, RATE, RATE).decodeAudioData(await r.arrayBuffer());
    const one = new Float32Array(sound.length);
    for (let c = 0; c < sound.numberOfChannels; c++) { const d = sound.getChannelData(c); for (let i = 0; i < one.length; i++) one[i] += d[i] / sound.numberOfChannels; }
    return measure(one);
  }
  return { from, measure, RATE };
})();
