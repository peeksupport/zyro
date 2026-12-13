/* Zyro Store — ficha de producto */
(function () {
  "use strict";
  var ZY = window.ZY, $ = ZY.$;

  function notFound(msg) {
    $("#pdp").innerHTML = '<div class="empty">' + ZY.icon("ticket", "ico-lg") + "<h3>" + ZY.esc(msg) +
      '</h3><p>Puede que ya no esté disponible. Mirá el resto del catálogo.</p><div class="row"><a class="btn btn-primary" href="/#catalogo">Ver productos</a></div></div>';
  }

  ZY.ready(function () {
    var id = new URLSearchParams(location.search).get("id") || "";
    ZY.catalog().then(function (d) {
      var p = d.prodById[id];
      if (!p) return notFound("No encontramos ese producto");
      var c = d.catById[p.category];
      document.title = p.name + " — Zyro Store";
      $("#crumbs").innerHTML = '<a href="/">Inicio</a><span>/</span><a href="/?cat=' + c.id + '#catalogo">' + ZY.esc(c.name) + "</a><span>/</span><span>" + ZY.esc(p.name) + "</span>";

      var needs = p.input !== "none";
      var rule = ZY.INPUTS[p.input] || {};
      var qty = 1;
      $("#pdp").innerHTML =
        '<div class="pdp"><div class="pdp-info">' + ZY.tile(c) + "<h1>" + ZY.esc(p.name) + '</h1><p class="lead">' + ZY.esc(p.description) + '</p>' +
        '<div class="facts">' +
        '<div class="fact">' + ZY.icon("zap") + "<div><strong>Entrega digital</strong>Sin envíos: lo seguís desde «Mis pedidos».</div></div>" +
        (needs ? '<div class="fact">' + ZY.icon("shield-check") + "<div><strong>Solo pedimos: " + ZY.esc(p.inputLabel) + "</strong>Nunca te pedimos la contraseña de tu cuenta.</div></div>"
               : '<div class="fact">' + ZY.icon("ticket") + "<div><strong>Recibís un código</strong>Aparece en «Mis pedidos» cuando el pedido está completado.</div></div>") +
        "</div></div>" +
        '<form class="buy" id="buy" novalidate><div class="buy-top"><div class="buy-price">' + ZY.price(p.price) + (p.oldPrice ? "<s>" + ZY.price(p.oldPrice) + "</s>" : "") + "</div></div>" +
        '<div class="voucher-cut" aria-hidden="true"></div><div class="buy-bottom">' +
        (needs ? '<div class="field"><label for="val">' + ZY.esc(p.inputLabel) + '</label><input class="input" id="val" autocomplete="off" maxlength="60" placeholder="' + ZY.esc(rule.ph || "") + '" aria-describedby="val-msg" /><p class="hint" id="val-msg">' + ZY.esc(rule.hint || "") + "</p></div>" : "") +
        '<div class="buy-row"><span class="muted">Cantidad</span><div class="stepper"><button type="button" id="minus" aria-label="Menos">' + ZY.icon("minus", "ico-sm") + '</button><output id="qty" aria-live="polite">1</output><button type="button" id="plus" aria-label="Más">' + ZY.icon("plus", "ico-sm") + "</button></div></div>" +
        '<div class="buy-row"><strong>Total</strong><span class="price" id="total">' + ZY.price(p.price) + "</span></div>" +
        '<div class="buy-actions"><button class="btn btn-primary" type="submit" id="buy-now">Comprar ahora</button><button class="btn btn-outline" type="button" id="add">Agregar al carrito</button></div></div></form></div>';
      ZY.paint($("#pdp"));

      function upd() { $("#qty").textContent = qty; $("#total").textContent = ZY.price(p.price * qty); }
      $("#minus").addEventListener("click", function () { qty = Math.max(1, qty - 1); upd(); });
      $("#plus").addEventListener("click", function () { qty = Math.min(10, qty + 1); upd(); });

      function validate() {
        if (!needs) return true;
        var el = $("#val"), msg = ZY.checkInput(p.input, el.value);
        el.setAttribute("aria-invalid", msg ? "true" : "false");
        var m = $("#val-msg");
        m.className = msg ? "error" : "hint";
        m.textContent = msg || rule.hint;
        if (msg) el.focus();
        return !msg;
      }
      function put() { ZY.cart.add(p.id, qty, needs ? $("#val").value.trim() : ""); }
      $("#add").addEventListener("click", function () {
        if (!validate()) return;
        put();
        ZY.toast("Agregado al carrito", "ok", { href: "/carrito", label: "Ver carrito" });
      });
      $("#buy").addEventListener("submit", function (e) {
        e.preventDefault();
        if (!validate()) return;
        put();
        location.href = "/carrito";
      });
      if (needs) $("#val").addEventListener("input", function () { if (this.getAttribute("aria-invalid") === "true") validate(); });

      var rel = d.products.filter(function (x) { return x.category === p.category && x.id !== p.id; }).slice(0, 4);
      if (rel.length) {
        $("#related").innerHTML = rel.map(function (x, i) { return ZY.card(x, c, i); }).join("");
        $("#related-wrap").hidden = false;
        ZY.paint($("#related"));
      }
    }).catch(function (e) { notFound(e.message); });
  });
})();
