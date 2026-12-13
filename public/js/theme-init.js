/* Se carga en <head>, antes de pintar, para evitar el parpadeo de tema. */
(function () {
  var t = null;
  try { t = localStorage.getItem("zyro-theme"); } catch (e) {}
  if (t !== "dark" && t !== "light") {
    t = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-theme", t);
})();
