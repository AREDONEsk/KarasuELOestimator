// Match found alert sounds (v6.4.5). Drawn with Web Audio, so the extension ships no audio files.
// Shared by alert.js (karasu.live tabs) and popup.js (the Tools tab "Test" button).
// keeSound.play(ctx, name, volume 0..1) plays one round and returns its length in seconds.
(() => {
  const SOUNDS = {
    chime: "Chime",
    alarm: "Alarm",
    horn: "Horn",
    arcade: "Arcade",
  };

  // One note: an oscillator through its own gain envelope (fast attack, exponential release).
  function note(ctx, out, { f, t, d, type = "sine", peak = 1, attack = 0.008, f2 }) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + d + 0.05);
  }

  // A bell: the note plus a quieter octave and twelfth, which is what makes it ring instead of beep.
  const bell = (ctx, out, f, t, d) => {
    note(ctx, out, { f, t, d, peak: 0.6 });
    note(ctx, out, { f: f * 2, t, d: d * 0.6, peak: 0.22 });
    note(ctx, out, { f: f * 3, t, d: d * 0.35, peak: 0.1 });
  };

  const PLAY = {
    // Rising E major arpeggio, like a lobby "ready" chime.
    chime(ctx, out, t) {
      [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => bell(ctx, out, f, t + i * 0.13, i === 3 ? 1.2 : 0.6));
      return 1.6;
    },
    // Two bursts of three sharp beeps: hard to miss over game or music.
    alarm(ctx, out, t) {
      for (let b = 0; b < 2; b++) for (let i = 0; i < 3; i++)
        note(ctx, out, { f: 1046.5, t: t + b * 0.62 + i * 0.14, d: 0.1, type: "square", peak: 0.6, attack: 0.004 });
      return 1.3;
    },
    // A low two-tone horn (detuned saws through a lowpass).
    horn(ctx, out, t) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1400;
      lp.connect(out);
      [[220, 0, 0.42], [293.66, 0.5, 0.75]].forEach(([f, dt, d]) => {
        for (const det of [-4, 4]) note(ctx, lp, { f: f * Math.pow(2, det / 1200), t: t + dt, d, type: "sawtooth", peak: 0.38, attack: 0.03 });
      });
      return 1.35;
    },
    // Quick upward sweep then a coin-like double blip.
    arcade(ctx, out, t) {
      note(ctx, out, { f: 330, f2: 1320, t, d: 0.22, type: "triangle", peak: 0.9, attack: 0.005 });
      note(ctx, out, { f: 987.77, t: t + 0.26, d: 0.12, type: "square", peak: 0.4, attack: 0.003 });
      note(ctx, out, { f: 1318.5, t: t + 0.36, d: 0.45, type: "square", peak: 0.4, attack: 0.003 });
      return 0.9;
    },
  };

  function play(ctx, name, volume) {
    const out = ctx.createGain();
    // Slider 0..1 on a curve, so the low half is usable; 1 is a bit under full scale to avoid clipping.
    out.gain.value = Math.pow(Math.max(0, Math.min(1, Number(volume))), 1.6) * 0.9;
    out.connect(ctx.destination);
    const len = (PLAY[name] || PLAY.chime)(ctx, out, ctx.currentTime + 0.03);
    setTimeout(() => out.disconnect(), (len + 0.5) * 1000);
    return len;
  }

  globalThis.keeSound = { SOUNDS, play, DEFAULTS: { featMatchAlert: true, alertSoundOn: false, alertSound: "chime", alertVolume: 0.8, alertRepeat: true, alertFront: true } };
})();
