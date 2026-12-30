// Draws the level-colour band along the bottom of each frame.
document.body.insertAdjacentHTML("beforeend", '<div class="levels">' + ["148 163 184", "132 204 22", "34 197 94", "59 130 246", "99 102 241", "168 85 247", "236 72 153", "249 115 22", "239 68 68", "250 204 21", "14 165 201"]
  .map((c) => `<i style="background:rgb(${c})"></i>`).join("") + "</div>");
document.body.insertAdjacentHTML("afterbegin", '<div class="brand"><img src="../tiles/logo-512.png" alt=""><div><b>Karasu ELO Estimator</b><small>Unofficial · for karasu.live</small></div></div>');
