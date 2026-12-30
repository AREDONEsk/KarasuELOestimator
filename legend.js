// Badge legend page (v6.2.1; v6.3.4 brought over the popup legend's look). Draws the level rows from model.js's
// level table, so the colours always match what the extension shows on karasu.live, the level marks
// ([data-mk] spans). Everything else on legend.html is static.
(() => {
  const NS = "http://www.w3.org/2000/svg";

  // Level hexagon with its digit placed by the measured ink box (canvas measureText), not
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

  // <span data-mk="hx" data-n="5" data-c="colour">: a level mark in front of the number.
  for (const s of document.querySelectorAll("[data-mk]")) s.prepend(markSvg(s.dataset.mk, s.dataset.n, s.dataset.c));

  // v6.4.1: entries with details (.more) open and close on click; "Show all details" opens every one.
  const items = [...document.querySelectorAll(".it")].filter((x) => x.querySelector(":scope > .more"));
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
