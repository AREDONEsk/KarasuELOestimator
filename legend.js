// Badge legend page (v6.2.1; v6.3.4 brought over the popup legend's look). Draws the level rows from model.js's
// level table, so the colours always match what the extension shows on karasu.live, the level marks
// ([data-mk] spans) and the three profile score cards. Everything else on legend.html is static.
(() => {
  const NS = "http://www.w3.org/2000/svg";

  // Level hexagon / FACEIT circle with its digit placed by the measured ink box (canvas measureText), not
  // centred as HTML text, so it sits in the middle in any font. Same as popup.js markSvg (v6.3.0).
  function markSvg(kind, text, col, size = 1) {
    const hex = kind === "hx", W = 18, H = hex ? 20 : 18, fs = hex ? 9.5 : 8;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "mk");
    svg.setAttribute("width", W * size); svg.setAttribute("height", H * size); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const shape = document.createElementNS(NS, hex ? "path" : "circle");
    if (hex) shape.setAttribute("d", "M9 .9 17.1 5.6v8.8L9 19.1.9 14.4V5.6Z");
    else { shape.setAttribute("cx", 9); shape.setAttribute("cy", 9); shape.setAttribute("r", 8.25); }
    shape.setAttribute("fill", hex ? `color-mix(in srgb, ${col} 18%, #111319)` : "none");
    shape.setAttribute("stroke", col); shape.setAttribute("stroke-width", 1.5);
    const t = document.createElementNS(NS, "text");
    t.textContent = text; t.setAttribute("fill", col);
    t.setAttribute("font-size", fs); t.setAttribute("font-weight", 800);
    svg.append(shape, t);
    const place = () => {
      const fam = getComputedStyle(document.body).fontFamily;
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = `800 ${fs * 8}px ${fam}`;
      const m = ctx.measureText(text), k = 1 / 8;
      const L = m.actualBoundingBoxLeft * k, R = m.actualBoundingBoxRight * k;
      const A = m.actualBoundingBoxAscent * k, D = m.actualBoundingBoxDescent * k;
      t.setAttribute("font-family", fam);
      t.setAttribute("x", (W / 2 - (R - L) / 2).toFixed(3));
      t.setAttribute("y", (H / 2 + (A - D) / 2).toFixed(3));
    };
    place();
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(place);
    return svg;
  }

  // Levels, Ultimate first, each with its digit (★ for Ultimate).
  const M = globalThis.KarasuEloModel;
  const box = document.getElementById("levels");
  if (M && box) {
    for (const [min, label, rgb] of [...M.levels].reverse()) {
      const col = `rgb(${rgb.replace(/ /g, ",")})`;
      const row = document.createElement("div");
      const name = document.createElement("span");
      name.textContent = label;
      name.style.color = col;
      const at = document.createElement("small");
      at.textContent = `${min.toLocaleString()}+ Elo`;
      row.append(markSvg("hx", label === "Ultimate" ? "★" : label.replace("Level ", ""), col, 1.15), name, at);
      box.append(row);
    }
  }

  // <span data-mk="hx|fc" data-n="5" data-c="colour">: a level mark in front of the number.
  for (const s of document.querySelectorAll("[data-mk]")) s.prepend(markSvg(s.dataset.mk, s.dataset.n, s.dataset.c));

  // Profile scores: every tier with the symbol the profile and Compare panel use (content.js CMP_ICO /
  // CMP_IICO / cmpShield; same copy as popup.js TIER_ICO / tierIcon).
  const TIER_ICO = {
    "Locked in": `<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>`,
    "Reliable": `<path d="M7 10v10H4V10zM7 10l4-6c1.5 0 2.5 1 2 3l-.6 3H19a1.6 1.6 0 0 1 1.5 2l-1.6 6.3a2 2 0 0 1-2 1.7H7"/>`,
    "Average": `<path d="M6 9.5h12M6 14.5h12"/>`,
    "Shaky": `<path d="M4 14l3.5-6 3.5 10 3.5-10 3.5 6 2-2"/>`,
    "Coinflip": `<circle cx="12" cy="12" r="7.5"/><path d="M10 10a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.4"/><circle cx="12" cy="16" r=".5" fill="currentColor"/>`,
    "Playmaker": `<path d="M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4 1.5 9z"/><path d="M5 20h14"/>`,
    "Impactful": `<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>`,
    "Solid": `<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`,
    "Low": `<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/>`,
    "Bot": `<rect x="5" y="8" width="14" height="11" rx="2.5"/><path d="M12 8V5M9.5 13h.01M14.5 13h.01M9.5 16.5h5"/><circle cx="12" cy="4.5" r="1"/>`,
  };
  function tierIcon(score, word, cc) {
    if (score === "Behavior") {
      const ok = word === "Trusted" || word === "Good", tox = word === "Toxic"; // Toxic: purple→red (v6.5.7)
      const sk = tox ? "url(#lgtx)" : cc;
      return `<svg viewBox="0 0 38 44" aria-hidden="true">` + (tox ? `<defs><linearGradient id="lgtx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c084fc"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs>` : "")
        + `<path d="M19 2 L35 8 V21 C35 32 27 39 19 42 C11 39 3 32 3 21 V8 Z" fill="${cc}22" stroke="${sk}" stroke-width="2.6"/>`
        + (ok ? `<path d="M12 22 l5 5 l9 -11" fill="none" stroke="${cc}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`
          : tox ? `<path d="M19 11.5c-5.2 0-8.4 3.4-8.4 7.9 0 2.7 1.2 4.5 3.1 5.5v2.7c0 .8.6 1.4 1.4 1.4h7.8c.8 0 1.4-.6 1.4-1.4v-2.7c1.9-1 3.1-2.8 3.1-5.5 0-4.5-3.2-7.9-8.4-7.9z" fill="url(#lgtx)"/><circle cx="15.6" cy="20" r="2.1" fill="#0d0d10"/><circle cx="22.4" cy="20" r="2.1" fill="#0d0d10"/><path d="M19 22.6l-1.2 2.1h2.4z" fill="#0d0d10"/><path d="M16.8 26.6v2.4M19 26.6v2.4M21.2 26.6v2.4" stroke="#0d0d10" stroke-width="0.9"/>` // skull for Toxic (v6.5.7)
          : `<path d="M19 13 V24" stroke="${cc}" stroke-width="3.4" stroke-linecap="round"/><circle cx="19" cy="30" r="2.2" fill="${cc}"/>`) + `</svg>`;
    }
    const frame = score === "Consistency" ? `<circle cx="22" cy="22" r="19" fill="${cc}22" stroke="${cc}" stroke-width="2.6"/>`
      : `<rect x="3" y="3" width="38" height="38" rx="11" fill="${cc}22" stroke="${cc}" stroke-width="2.6"/>`;
    return `<svg viewBox="0 0 44 44" aria-hidden="true">${frame}<g transform="translate(10 10)" fill="none" stroke="${cc}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="color:${cc}">${TIER_ICO[word] || ""}</g></svg>`;
  }
  // [name, short line, how it's worked out (shown on click), tiers]
  const SCORES = [
    ["Consistency", "How steady the last 30 games are. 50 = a typical player",
      "KAST, ADR and K/D swings plus bad games, compared with players who average about the same. A bad game is well below the player's own average rating. Drops in games the team was expected to lose, and big ADR games in games it was clearly expected to win, count less. Needs 15 games. The Graph button shows how the score moved over the last 30 games.",
      [["Locked in", "80+", "#22d3ee"], ["Reliable", "60–79", "#34d399"], ["Average", "40–59", "#e4e4e7"], ["Shaky", "20–39", "#fb7a3c"], ["Coinflip", "under 20", "#f05252"]]],
    ["Impact", "Clutch, entry, trade and carry, compared with all players",
      "Last 30 games: clutches won (1v2 or harder), opening duels won and taken, deaths traded and trade kills, top frag in wins and staying off the bottom in losses. Each part is 25%; hover a row on the profile for its numbers. Needs 15 games. Playmaker gets an occasional cyan flash behind it.",
      [["Playmaker", "80+", "#22d3ee"], ["Impactful", "60–79", "#fbbf24"], ["Solid", "40–59", "#86efac"], ["Low", "20–39", "#f3d4d4"], ["Bot", "under 20", "#f05252"]]],
    ["Behavior", "A rank from Karasu's sanctions in the last 30 days",
      "Everyone starts at Trusted and drops with each sanction. Missed accepts barely count; dodges (not joining) and warnings count more, abandoning a match and team damage more still, and toxicity, griefing, ghosting or hate speech the most. Older sanctions count a bit less. Smurf or account sharing sanctions show Unsportsmanlike (Banned if permanent), and a cheating ban shows Cheating instead of Toxic (Flagged for an anti-cheat flag or an account under review; one Karasu already lifted barely counts). A chip per kind of sanction (hover for dates), plus one while they're restricted right now.",
      [["Trusted", "", "#34d399"], ["Good", "", "#e4e4e7"], ["Sketchy", "", "#fb7a3c"], ["Problematic", "", "#f05252"], ["Toxic", "", "#c026d3"], ["Cheating", "cheating ban", "#ff2d2d"], ["Flagged", "flag / under review", "#ff2d2d"], ["Unsportsmanlike", "smurf / account", "#dc2626"]]],
  ];
  const band = document.getElementById("scores");
  if (band) {
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    for (const [name, what, how, tiers] of SCORES) {
      const c = el("div", "sc x");
      c.append(el("b", "", name), el("p", "", what));
      for (const [w, at, col] of tiers) {
        const t = el("div", "t");
        const ic = el("i", "ti"); ic.innerHTML = tierIcon(name, w, col);
        const nm = el("span", "", w); nm.style.color = col;
        if (w === "Toxic") nm.style.cssText = "background:linear-gradient(90deg,#c084fc,#ef4444);-webkit-background-clip:text;background-clip:text;color:transparent";
        t.append(ic, nm, el("em", "", at));
        c.append(t);
      }
      c.append(el("div", "more", how));
      band.append(c);
    }
  }

  // v6.4.1: entries with details (.more) open and close on click; "Show all details" opens every one.
  const items = [...document.querySelectorAll(".it, .sc")].filter((x) => x.querySelector(":scope > .more"));
  for (const x of items) {
    x.classList.add("x");
    x.tabIndex = 0;
    const flip = () => x.classList.toggle("open");
    x.addEventListener("click", flip);
    x.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
  }
  const all = document.getElementById("allMore");
  all?.addEventListener("click", () => {
    const open = !items.every((x) => x.classList.contains("open"));
    for (const x of items) x.classList.toggle("open", open);
    all.textContent = open ? "Hide all details" : "Show all details";
  });
})();
