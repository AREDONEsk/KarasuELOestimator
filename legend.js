// Badge legend (v6.2.1): draws the level rows from model.js's level table, so the colours always match
// what the extension shows on karasu.live. Everything else on legend.html is static.
(() => {
  const M = globalThis.KarasuEloModel;
  const box = document.getElementById("levels");
  if (!M || !box) return;
  const NS = "http://www.w3.org/2000/svg";
  for (const [min, label, rgb] of [...M.levels].reverse()) {
    const col = `rgb(${rgb.replace(/ /g, ",")})`;
    const row = document.createElement("div");
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 22");
    svg.setAttribute("class", "hex");
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", "M10 1.5 18.5 6.25v9.5L10 20.5 1.5 15.75v-9.5Z");
    p.setAttribute("fill", `color-mix(in srgb, ${col} 20%, #111319)`);
    p.setAttribute("stroke", col);
    p.setAttribute("stroke-width", "1.6");
    svg.append(p);
    const name = document.createElement("span");
    name.textContent = label;
    name.style.color = col;
    const at = document.createElement("small");
    at.textContent = `${min.toLocaleString()}+ Elo`;
    row.append(svg, name, at);
    box.append(row);
  }
})();
