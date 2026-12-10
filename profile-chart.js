// Profile Elo chart in level colours (v5.1.2, Miroslav: "change the graph color to match the level colors").
// Karasu draws the Elo history on /players/<id>?tab=elo with Chart.js on a <canvas>: a #10bee5 line with a
// #10bee5 glow, a cyan-to-transparent area fill and green/red result dots. The chart object lives in the
// page's own JS, so this file runs in the page's MAIN world and repaints the draw calls instead:
//  - each frame, the y-axis tick labels ("800", "1,100") tell us which pixel row is which Elo;
//  - the line and the fill get a vertical gradient with hard stops at the level thresholds, so the colour
//    changes exactly where the line crosses e.g. 1,200 (Level 4);
//  - the cyan dots (games with no result colour, and the hover dot) take the colour of their own level.
// The green/red win/loss dots, the grid, the labels and the "+3" bubble are left as Karasu draws them.
(() => {
  "use strict";
  if (window.__keeEloChart) return;
  window.__keeEloChart = true;

  // Same table as model.js LEVELS (Karasu's own level colours); kept here because this file runs outside
  // the extension's world and cannot see model.js.
  const LEVELS = [
    [4500, "14 165 201"],
    [3600, "250 204 21"],
    [3200, "239 68 68"],
    [2800, "249 115 22"],
    [2400, "236 72 153"],
    [2000, "168 85 247"],
    [1600, "99 102 241"],
    [1200, "59 130 246"],
    [800, "34 197 94"],
    [400, "132 204 22"],
    [0, "148 163 184"],
  ];
  const KARASU = "#10bee5";
  const rgbOf = (v) => (LEVELS.find(([min]) => v >= min) || LEVELS[LEVELS.length - 1])[1];

  const P = CanvasRenderingContext2D.prototype;
  const orig = { clearRect: P.clearRect, fillText: P.fillText, arc: P.arc, stroke: P.stroke, fill: P.fill };
  // Per canvas: the y-axis ticks seen this frame (value → device-pixel y) and the last arc's centre.
  const state = new WeakMap();

  // Only Karasu's Elo chart on a profile page.
  function chartOf(ctx) {
    const c = ctx.canvas;
    if (!c || !c.closest || !/^\/players\//.test(location.pathname)) return null;
    if (!c.closest('[class*="h-[360px]"]')) return null;
    let s = state.get(c);
    if (!s) state.set(c, (s = { ticks: [], arc: null }));
    return s;
  }

  // Elo at a device-pixel row, from the two outermost ticks (the axis is linear).
  function scale(s) {
    if (s.ticks.length < 2) return null;
    const t = s.ticks.slice().sort((a, b) => a[1] - b[1]);
    const [v0, y0] = t[0], [v1, y1] = t[t.length - 1];
    if (y1 === y0 || v1 === v0) return null;
    const k = (v1 - v0) / (y1 - y0);
    return { valAt: (y) => v0 + (y - y0) * k, yAt: (v) => y0 + (v - v0) / k };
  }

  // A vertical gradient over the whole canvas, one hard-edged band per level. alpha(t) gives the opacity at
  // a point from the top (0) to the bottom (1) of the canvas, so the fill can fade out downwards.
  function levelGradient(ctx, sc, alpha) {
    const m = ctx.getTransform();
    const H = ctx.canvas.height;
    // Gradient coordinates are in the current user space; the ticks are in device pixels.
    const toUser = (yDev) => (yDev - m.f) / (m.d || 1);
    const g = ctx.createLinearGradient(0, toUser(0), 0, toUser(H));
    const vTop = sc.valAt(0), vBot = sc.valAt(H);
    const stops = [0];
    for (const [min] of LEVELS) {
      if (min > Math.min(vTop, vBot) && min < Math.max(vTop, vBot)) stops.push(sc.yAt(min) / H);
    }
    stops.push(1);
    stops.sort((a, b) => a - b);
    const col = (t, v) => `rgba(${rgbOf(v).split(" ").join(", ")}, ${alpha(t)})`;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i];
      const v = sc.valAt(((a + b) / 2) * H);
      g.addColorStop(a, col(a, v));
      g.addColorStop(b, col(b, v));
    }
    return g;
  }

  P.clearRect = function (...a) {
    const s = state.get(this.canvas);
    if (s) s.ticks = [];
    return orig.clearRect.apply(this, a);
  };

  P.fillText = function (text, x, y, ...rest) {
    const s = chartOf(this);
    if (s && this.textAlign === "right" && /^\d[\d,\s.]*$/.test(String(text))) {
      const m = this.getTransform();
      const v = Number(String(text).replace(/[,\s]/g, ""));
      if (Number.isFinite(v)) s.ticks.push([v, m.b * x + m.d * y + m.f]);
    }
    return orig.fillText.call(this, text, x, y, ...rest);
  };

  P.arc = function (x, y, ...rest) {
    const s = chartOf(this);
    if (s) { const m = this.getTransform(); s.arc = m.b * x + m.d * y + m.f; }
    return orig.arc.call(this, x, y, ...rest);
  };

  P.stroke = function (...a) {
    const s = String(this.strokeStyle) === KARASU && this.lineWidth > 1.6 ? chartOf(this) : null;
    const sc = s && scale(s);
    if (!sc) return orig.stroke.apply(this, a);
    // The Elo line: a soft blurred glow in the same colours under it (a shadow can only be one colour),
    // then the line itself.
    const grad = levelGradient(this, sc, () => 1);
    this.save();
    this.shadowColor = "transparent";
    this.strokeStyle = grad;
    this.save();
    this.globalAlpha *= 0.55;
    this.lineWidth *= 2.4;
    this.filter = "blur(5px)";
    orig.stroke.apply(this, a);
    this.restore();
    orig.stroke.apply(this, a);
    this.restore();
  };

  P.fill = function (...a) {
    const fs = this.fillStyle;
    const s = (fs instanceof CanvasGradient || String(fs) === KARASU) ? chartOf(this) : null;
    const sc = s && scale(s);
    if (!sc) return orig.fill.apply(this, a);
    this.save();
    if (fs instanceof CanvasGradient) {
      // The area under the line: level bands fading out towards the bottom, like Karasu's cyan fill.
      this.fillStyle = levelGradient(this, sc, (t) => (0.3 * Math.pow(1 - t, 1.4) + 0.015).toFixed(3));
    } else if (s.arc != null) {
      // A plain cyan dot: colour it by the level at its own height.
      this.fillStyle = `rgb(${rgbOf(sc.valAt(s.arc)).split(" ").join(", ")})`;
    }
    orig.fill.apply(this, a);
    this.restore();
  };
})();
