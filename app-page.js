// The app site: dark or light (mode.js applies the saved choice first), the menu on small screens, Copy buttons.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var mb = $("mode"), root = document.documentElement;
  var label = function () { var t = root.getAttribute("data-mode") === "light" ? "Switch to dark mode" : "Switch to light mode"; mb.title = t; mb.setAttribute("aria-label", t); };
  label();
  mb.addEventListener("click", function () {
    var m = root.getAttribute("data-mode") === "light" ? "dark" : "light";
    root.setAttribute("data-mode", m);
    try { localStorage.setItem("kc-mode", m); } catch (e) {}
    label();
  });
  var burger = $("burger"), top = document.querySelector("header.top");
  var setOpen = function (on) { top.classList.toggle("open", on); burger.setAttribute("aria-expanded", on ? "true" : "false"); };
  burger.addEventListener("click", function (ev) { ev.stopPropagation(); setOpen(!top.classList.contains("open")); });
  document.addEventListener("click", function (ev) { if (top.classList.contains("open") && !top.contains(ev.target)) setOpen(false); });
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-copy"), was = b.textContent;
      var done = function () { b.textContent = "Copied"; b.classList.add("done"); setTimeout(function () { b.textContent = was; b.classList.remove("done"); }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () {}); else done();
      try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: "event/app_install_copied", title: "app_install_copied", event: true }); } catch (e) {}
    });
  });
})();
