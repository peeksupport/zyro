/* Zyro Store — página del carrito y confirmación del pedido */
(function () {
  "use strict";
  var ZY = window.ZY, $ = ZY.$;
  var data = null, user = null, busy = false;

  function lines() {
    var out = [];
    ZY.cart.list().forEach(function (l) {
      var p = data.prodById[l.id];
      if (p) out.push({ l: l, p: p, c: data.catById[p.category] });
    });
    return out;
  }
  function total(ls) { return ls.reduce(function (n, x) { return n + x.p.price * (x.l.qty || 1); }, 0); }

  function empty() {
    $("#cart-root").innerHTML = '<div class="empty">' + ZY.icon("shopping-cart", "ico-lg") + "<h3>Tu carrito está vacío</h3><p>Elegí una recarga o una gift card y volvé acá para confirmar.</p>" +
      '<div class="row"><a class="btn btn-primary" href="/#catalogo">Ver productos</a></div></div>';
  }

  function render() {
    var ls = lines();
    if (!ls.length) return empty();
    var html = '<div class="cart-layout"><div id="items">';
    ls.forEach(function (x, i) {
      var needs = x.p.input !== "none", rule = ZY.INPUTS[x.p.input] || {};
      html += '<div class="cart-item" data-id="' + ZY.esc(x.p.id) + '">' + ZY.tile(x.c) + "<div>" +
        '<h3><a href="/producto?id=' + encodeURIComponent(x.p.id) + '">' + ZY.esc(x.p.name) + '</a></h3><div class="unit">' + ZY.price(x.p.price) + " c/u</div>" +
        '<div class="stepper"><button type="button" data-q="-1" aria-label="Menos">' + ZY.icon("minus", "ico-sm") + "</button><output>" + x.l.qty + '</output><button type="button" data-q="1" aria-label="Más">' + ZY.icon("plus", "ico-sm") + "</button></div>" +
        (needs ? '<div class="field"><label for="v' + i + '">' + ZY.esc(x.p.inputLabel) + '</label><input class="input" id="v' + i + '" data-val maxlength="60" autocomplete="off" value="' + ZY.esc(x.l.value || "") + '" placeholder="' + ZY.esc(rule.ph || "") + '" /><p class="error" hidden></p></div>' : "") +
        '</div><div class="cart-side"><div class="line-total">' + ZY.price(x.p.price * x.l.qty) + '</div><button type="button" class="btn btn-ghost btn-sm" data-rm>' + ZY.icon("trash-2", "ico-sm") + "Quitar</button></div></div>";
    });
    html += '</div><aside class="summary"><h2>Resumen</h2>' +
      '<div class="sum-row"><span>Productos</span><span id="sum-n">' + ZY.cart.count() + '</span></div>' +
      '<div class="sum-total"><span>Total</span><span class="price" id="sum-total">' + ZY.price(total(ls)) + "</span></div>" +
      '<div class="form-error" id="co-error" role="alert" hidden></div>' +
      '<button type="button" class="btn btn-primary btn-block" id="checkout">Confirmar pedido</button>' +
      '<p class="note" id="co-note">' + (user ? "Pedido a nombre de " + ZY.esc(user.email) + "." : "Vas a iniciar sesión para confirmar. Tu carrito se guarda.") +
      " Al confirmar se crea el pedido en estado pendiente; el pago se integra próximamente.</p></aside></div>";
    $("#cart-root").innerHTML = html;
    ZY.paint($("#cart-root"));
  }

  function refreshTotals() {
    var ls = lines();
    $("#sum-n") && ($("#sum-n").textContent = ZY.cart.count());
    $("#sum-total") && ($("#sum-total").textContent = ZY.price(total(ls)));
  }

  function validateAll(focus) {
    var ok = true;
    ZY.$$(".cart-item").forEach(function (row) {
      var inp = ZY.$("[data-val]", row);
      if (!inp) return;
      var p = data.prodById[row.getAttribute("data-id")];
      var msg = ZY.checkInput(p.input, inp.value), err = ZY.$(".error", row);
      inp.setAttribute("aria-invalid", msg ? "true" : "false");
      err.hidden = !msg; err.textContent = msg;
      if (msg && ok && focus) inp.focus();
      if (msg) ok = false;
    });
    return ok;
  }

  function checkout() {
    if (busy) return;
    var errBox = $("#co-error");
    errBox.hidden = true;
    if (!validateAll(true)) { errBox.textContent = "Completá los datos que faltan para poder entregarte los productos."; errBox.hidden = false; return; }
    if (!user) { location.href = "/login?next=" + encodeURIComponent("/carrito"); return; }
    busy = true;
    var btn = $("#checkout");
    btn.disabled = true; btn.innerHTML = ZY.icon("loader-circle", "spin") + "Creando pedido…";
    var items = lines().map(function (x) { return { id: x.p.id, qty: x.l.qty, value: x.l.value || "" }; });
    ZY.api("/orders", { method: "POST", body: { items: items } }).then(function (d) {
      ZY.cart.clear();
      $("#cart-root").innerHTML = '<div class="success"><div class="tick">' + ZY.icon("check") + "</div><h2>Pedido creado</h2>" +
        '<p>Tu número de pedido es <span class="code">' + ZY.esc(d.order.id) + "</span>. Está pendiente: podés seguir su estado y ver tus códigos en «Mis pedidos».</p>" +
        '<div class="row-gap center-row"><a class="btn btn-primary" href="/cuenta">Ver mis pedidos</a><a class="btn btn-outline" href="/#catalogo">Seguir comprando</a></div></div>';
    }).catch(function (e) {
      busy = false; btn.disabled = false; btn.textContent = "Confirmar pedido";
      if (e.status === 401) { location.href = "/login?next=" + encodeURIComponent("/carrito"); return; }
      errBox.textContent = e.message; errBox.hidden = false;
    });
  }

  ZY.ready(function () {
    Promise.all([ZY.catalog(), ZY.me()]).then(function (r) {
      data = r[0]; user = r[1];
      // Quitar lo que ya no está en venta
      var gone = ZY.cart.list().filter(function (l) { return !data.prodById[l.id]; });
      if (gone.length) {
        gone.forEach(function (l) { ZY.cart.remove(l.id); });
        ZY.toast("Quitamos " + gone.length + (gone.length === 1 ? " producto que ya no está" : " productos que ya no están") + " disponible", "error");
      }
      render();
    }).catch(function (e) {
      $("#cart-root").innerHTML = '<div class="empty">' + ZY.icon("zap", "ico-lg") + "<h3>No pudimos cargar el carrito</h3><p>" + ZY.esc(e.message) + "</p></div>";
    });

    $("#cart-root").addEventListener("click", function (e) {
      var row = e.target.closest(".cart-item");
      if (e.target.closest("#checkout")) return checkout();
      if (!row) return;
      var id = row.getAttribute("data-id");
      var q = e.target.closest("[data-q]");
      if (q) {
        var cur = ZY.cart.list().filter(function (l) { return l.id === id; })[0];
        var n = Math.max(1, Math.min(10, (cur.qty || 1) + Number(q.getAttribute("data-q"))));
        ZY.cart.patch(id, { qty: n });
        ZY.$("output", row).textContent = n;
        ZY.$(".line-total", row).textContent = ZY.price(data.prodById[id].price * n);
        refreshTotals();
      }
      if (e.target.closest("[data-rm]")) {
        row.classList.add("leaving");
        setTimeout(function () { ZY.cart.remove(id); render(); }, 260);
      }
    });
    $("#cart-root").addEventListener("input", function (e) {
      var inp = e.target.closest("[data-val]");
      if (!inp) return;
      var row = inp.closest(".cart-item");
      ZY.cart.patch(row.getAttribute("data-id"), { value: inp.value.trim() });
      if (inp.getAttribute("aria-invalid") === "true") validateAll(false);
    });
    $("#cart-root").addEventListener("focusout", function (e) { if (e.target.closest("[data-val]") && e.target.value) validateAll(false); });
  });
})();
