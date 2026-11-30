// Demo data for the v2 store graphics: made-up players only (never real Karasu names).
// Each player: name, Elo, last-30 HLTV (r), last-10 HLTV (r10, for the trend arrow), games,
// K/D, avg kills, win rate, recent form, country, premade party (null = solo), avatar colour.
const P = (name, elo, r, r10, kd, kills, wr, form, cc, party, av) => ({ name, elo, r, r10, games: 30, kd, kills, wr, form, cc, party, av });
module.exports = {
  viewer: "Nightjar",
  veto: { pool: ["de_ancient", "de_anubis", "de_inferno", "de_mirage", "de_nuke", "de_dust2", "de_train"], banned: ["de_train", "de_nuke", "de_inferno"] },
  matchId: "5a7e0d1c-0000-4000-8000-00000000demo".replace("demo", "0001"),
  teams: [
    { name: "Nightjar's Team", players: [
      P("Nightjar", 1646, 1.14, 1.31, 1.12, 16.4, 57, "WWLWW", "SK", "a", "#7c3aed"),
      P("PixelFox", 1722, 1.22, 1.26, 1.27, 18.6, 60, "WLWWW", "CZ", "a", "#f97316"),
      P("Quill", 1508, 0.94, 0.86, 0.91, 13.1, 43, "LLWLW", "PL", null, "#0ea5e9"),
      P("Ember", 1585, 1.08, 1.09, 1.04, 15.2, 50, "WLWLW", "DE", "c", "#ef4444"),
      P("Halcyon", 1470, 1.52, 1.64, 1.62, 21.3, 67, "WWWWL", "UA", "c", "#22c55e"),
    ] },
    { name: "Kestrel's Team", players: [
      P("Kestrel", 1904, 1.21, 1.05, 1.18, 17.4, 53, "WLLWL", "FR", "b", "#eab308"),
      P("Vortex", 1810, 1.02, 1.04, 0.98, 14.6, 47, "LWLWL", "FR", "b", "#64748b"),
      P("Glacier", 1689, 1.27, 1.29, 1.22, 17.9, 56, "WWLWW", "FR", "b", "#06b6d4"),
      P("Mantis", 1631, 0.88, 0.79, 0.84, 12.2, 40, "LLLWL", "HU", null, "#84cc16"),
      P("Driftwood", 1590, 1.16, 1.33, 1.10, 16.1, 52, "WLWWW", "AT", null, "#a855f7"),
    ] },
  ],
  // Leaderboard page (made-up players): rank, name, Elo, last-30 HLTV, last-10 HLTV, W/L, country.
  board: [
    ["Starling", 4712, 1.12, 1.10, "412 / 301", "SE"], ["Copperhead", 4583, 0.97, 0.93, "388 / 322", "DK"],
    ["Wren", 4491, 1.41, 1.55, "350 / 220", "FI"], ["Basilisk", 4402, 1.05, 1.06, "295 / 260", "NO"],
    ["Juniper", 4366, 1.28, 1.22, "310 / 240", "NL"], ["Tamarack", 4301, 0.91, 0.84, "270 / 266", "BE"],
    ["Ospreys", 4255, 1.50, 1.62, "333 / 270", "LT"], ["Lumen", 4190, 1.70, 1.78, "201 / 120", "EE"],
    ["Fennec", 4122, 1.24, 1.24, "9 / 3", "LV", 12], ["Cobalt", 4075, 1.34, 1.18, "305 / 230", "SI"],
  ],
};
