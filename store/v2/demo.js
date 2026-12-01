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
  // Queue page: a full party, own card in the middle. [name, Elo] from the teams above.
  // Its own made-up party, so it can show both tiers: Saffron Overperforming, Brindle Strong form.
  queue: [P("Brindle", 1530, 1.55, 1.58, 1.4, 19.2, 58, "WWLWW", "CZ", "q", "#f59e0b"), P("Tern", 1420, 1.08, 1.1, 1.1, 16.0, 52, "WLWLW", "PL", "q", "#0ea5e9"),
    "Nightjar", P("Saffron", 1390, 1.72, 1.8, 1.7, 22.4, 68, "WWWWW", "SK", "q", "#ef4444"), P("Moth", 1150, 0.95, 0.93, 0.92, 13.4, 45, "LWLLW", "HU", "q", "#64748b")],
  // Profile clashes (you = Nightjar, them = the profile player): with?, win?, map, us, them, your HLTV, their HLTV, Elo change, days ago.
  clashes: [
    [false, true, "de_mirage", 13, 9, 1.21, 1.48, 27, 1], [true, true, "de_ancient", 13, 6, 1.34, 1.71, 22, 3],
    [true, true, "de_anubis", 13, 11, 1.05, 1.62, 18, 3], [false, false, "de_dust2", 10, 13, 0.98, 1.84, -21, 6],
    [false, true, "de_inferno", 13, 11, 1.27, 1.31, 25, 9], [true, false, "de_nuke", 11, 13, 1.12, 1.55, -16, 12],
    [false, false, "de_ancient", 7, 13, 0.86, 1.92, -23, 15], [true, true, "de_mirage", 13, 4, 1.48, 1.66, 19, 21],
    [false, true, "de_train", 13, 10, 1.19, 1.24, 24, 26],
  ],
  // FACEIT Elo karasu.live stores for linked accounts (v2.7.8+, "FACEIT Elo" switch). Missing = no linked account.
  faceit: { Nightjar: 1712, PixelFox: 1984, Ember: 1541, Halcyon: 2236, Kestrel: 2410, Vortex: 1876, Glacier: 2088, Mantis: 1395, Driftwood: 1763,
    Starling: 2954, Copperhead: 2611, Wren: 3187, Basilisk: 2402, Juniper: 3342, Tamarack: 2290, Ospreys: 2738, Lumen: 3065, Fennec: 1925, Cobalt: 2847 },
  // Leaderboard page (made-up players): rank, name, Elo, last-30 HLTV, last-10 HLTV, W/L, country.
  board: [
    ["Starling", 4712, 1.12, 1.10, "412 / 301", "SE"], ["Copperhead", 4583, 0.97, 0.93, "388 / 322", "DK"],
    ["Wren", 4491, 1.41, 1.55, "350 / 220", "FI"], ["Basilisk", 4402, 1.05, 1.06, "295 / 260", "NO"],
    ["Juniper", 4366, 1.28, 1.22, "310 / 240", "NL"], ["Tamarack", 4301, 0.91, 0.84, "270 / 266", "BE"],
    ["Ospreys", 4255, 1.50, 1.62, "333 / 270", "LT"], ["Lumen", 4190, 1.70, 1.78, "201 / 120", "EE"],
    ["Fennec", 4122, 1.24, 1.24, "9 / 3", "LV", 12], ["Cobalt", 4075, 1.34, 1.18, "305 / 230", "SI"],
  ],
};
