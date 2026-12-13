/* Zyro Store — login y registro */
(function () {
  "use strict";
  var ZY = window.ZY, $ = ZY.$;
  var next = ZY.safeNext(new URLSearchParams(location.search).get("next"));

  function showError(msg) { var e = $("#form-error"); e.textContent = msg; e.hidden = !msg; }
  function busy(on, label) {
    var b = $("#submit");
    b.disabled = on;
    b.innerHTML = on ? ZY.icon("loader-circle", "spin") + label : label.replace(/…$/, "");
    if (!on) b.dataset.label = b.textContent;
  }

  ZY.ready(function () {
    // Mantener "next" al cambiar entre login y registro
    ["to-register", "to-login"].forEach(function (id) {
      var a = document.getElementById(id);
      if (a && next !== "/") a.href += "?next=" + encodeURIComponent(next);
    });
    ZY.$$(".toggle-pw").forEach(function (b) {
      b.addEventListener("click", function () {
        var inp = b.parentNode.querySelector("input");
        var show = inp.type === "password";
        inp.type = show ? "text" : "password";
        b.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
        b.querySelector("use").setAttribute("href", "/assets/icons/sprite.svg#" + (show ? "eye" : "eye"));
      });
    });
    ZY.me().then(function (u) { if (u) location.replace(next); });

    var login = $("#login-form");
    if (login) login.addEventListener("submit", function (e) {
      e.preventDefault(); showError("");
      var email = $("#email").value.trim(), pw = $("#password").value;
      if (!email || !pw) return showError("Completá tu correo y tu contraseña.");
      busy(true, "Entrando…");
      ZY.api("/auth/login", { method: "POST", body: { email: email, password: pw } })
        .then(function () { location.href = next; })
        .catch(function (err) { busy(false, "Entrar"); showError(err.message); });
    });

    var reg = $("#reg-form");
    if (reg) {
      var meter = $("#meter");
      $("#password").addEventListener("input", function () {
        var v = this.value, s = 0;
        if (v.length >= 10) s++;
        if (v.length >= 14) s++;
        if (/[a-z]/.test(v) && /[A-Z0-9]/.test(v)) s++;
        if (/[^A-Za-z0-9]/.test(v) || v.length >= 18) s++;
        meter.setAttribute("data-s", v ? Math.max(1, s) : 0);
      });
      reg.addEventListener("submit", function (e) {
        e.preventDefault(); showError("");
        var name = $("#name").value.trim(), email = $("#email").value.trim(), pw = $("#password").value;
        if (name.length < 2) return showError("Escribí tu nombre.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError("Escribí un correo válido.");
        if (pw.length < 10) return showError("La contraseña debe tener al menos 10 caracteres.");
        if (pw !== $("#password2").value) return showError("Las contraseñas no coinciden.");
        if (!$("#terms").checked) return showError("Tenés que aceptar los términos y la privacidad.");
        busy(true, "Creando cuenta…");
        ZY.api("/auth/register", { method: "POST", body: { name: name, email: email, password: pw } })
          .then(function () { location.href = next; })
          .catch(function (err) { busy(false, "Crear cuenta"); showError(err.message); });
      });
    }
  });
})();
