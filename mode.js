// Runs in <head> before the page draws: pick dark or light from the saved choice, else from the system setting.
(function () {
  var m = null;
  try { m = localStorage.getItem("kc-mode"); } catch (e) {}
  if (m !== "light" && m !== "dark") m = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.setAttribute("data-mode", m);
})();
