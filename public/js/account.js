/* Zyro Store — Mis pedidos */
(function () {
  "use strict";
  var ZY = window.ZY, $ = ZY.$;

  function orderHtml(o) {
    var lines = o.items.map(function (l) {
      return '<div class="order-line"><span>' + ZY.esc(l.name) + " × " + l.qty +
        (l.input ? "<small>" + ZY.esc(l.input.label) + ": " + ZY.esc(l.input.value) + "</small>" : "") + "</span><span>" + ZY.price(l.price * l.qty) + "</span></div>";
    }).join("");
    var note = "";
    if (o.note && o.status !== "cancelled") {
      note = '<div class="delivery"><strong>' + (o.status === "completed" ? "Tu entrega" : "Mensaje del equipo") + '</strong><div class="row"><code>' + ZY.esc(o.note) + '</code><button type="button" class="btn btn-outline btn-sm" data-copy="' + ZY.esc(o.note) + '">Copiar</button></div></div>';
    } else if (o.note) {
      note = '<div class="delivery"><strong>Mensaje del equipo</strong>' + ZY.esc(o.note) + "</div>";
    }
    return '<article class="order"><div class="order-head"><div><strong>' + ZY.esc(o.id) + '</strong><div class="order-meta">' + ZY.date(o.createdAt) + '</div></div><span class="status ' + o.status + '">' + ZY.STATUS[o.status] + "</span></div>" +
      '<div class="order-lines">' + lines + '<div class="order-line"><strong>Total</strong><strong>' + ZY.price(o.total) + "</strong></div></div>" + note + "</article>";
  }

  function load() {
    return ZY.api("/orders/mine").then(function (d) {
      var box = $("#orders");
      box.innerHTML = d.orders.length ? d.orders.map(orderHtml).join("") :
        '<div class="empty">' + ZY.icon("receipt", "ico-lg") + "<h3>Todavía no hiciste pedidos</h3><p>Cuando confirmes tu primera compra, la vas a ver acá con su estado.</p>" +
        '<div class="row"><a class="btn btn-primary" href="/#catalogo">Ver productos</a></div></div>';
    });
  }

  ZY.ready(function () {
    ZY.me().then(function (u) {
      if (!u) { location.href = "/login?next=" + encodeURIComponent("/cuenta"); return; }
      return load().catch(function (e) { $("#orders").innerHTML = '<div class="form-error">' + ZY.esc(e.message) + "</div>"; });
    });
    $("#refresh-orders").addEventListener("click", function () { load().then(function () { ZY.toast("Pedidos actualizados", "ok"); }); });
    $("#orders").addEventListener("click", function (e) {
      var b = e.target.closest("[data-copy]");
      if (!b) return;
      (navigator.clipboard ? navigator.clipboard.writeText(b.getAttribute("data-copy")) : Promise.reject()).then(
        function () { ZY.toast("Copiado", "ok"); },
        function () { ZY.toast("No se pudo copiar. Seleccionalo y copialo a mano.", "error"); }
      );
    });
  });
})();
