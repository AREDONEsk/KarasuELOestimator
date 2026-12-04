// Draws the level-colour band along the bottom of each frame.
document.body.insertAdjacentHTML("beforeend", '<div class="levels">' + ["177 195 217", "177 195 217", "34 197 94", "34 197 94", "168 85 247", "168 85 247", "249 115 22", "249 115 22", "239 68 68", "245 158 11", "14 165 201"]
  .map((c) => `<i style="background:rgb(${c})"></i>`).join("") + "</div>");
document.body.insertAdjacentHTML("afterbegin", '<div class="brand"><img src="../tiles/logo-512.png" alt=""><div><b>Karasu ELO Estimator</b><small>for karasu.live</small></div></div>');
