/* Zyro Store — cart (localStorage prototype) */
(function () {
  "use strict";

  var STORAGE_KEY = "zyro-cart";

  function readCart() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function writeCart(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (e) {}
    updateBadge();
  }

  function updateBadge() {
    var items = readCart();
    var count = items.reduce(function (n, i) {
      return n + (i.qty || 1);
    }, 0);
    document.querySelectorAll("[data-cart-badge]").forEach(function (el) {
      el.textContent = count > 0 ? String(count) : "";
      el.style.display = count > 0 ? "grid" : "none";
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderCartPage() {
    var empty = document.getElementById("cart-empty");
    var content = document.getElementById("cart-content");
    var list = document.getElementById("cart-items");
    var totalEl = document.getElementById("cart-total");
    if (!empty || !content || !list) return;

    var items = readCart();
    if (!items.length) {
      empty.style.display = "block";
      content.style.display = "none";
      return;
    }

    empty.style.display = "none";
    content.style.display = "grid";
    var total = 0;
    list.innerHTML = items
      .map(function (item, idx) {
        var line = (item.price || 0) * (item.qty || 1);
        total += line;
        return (
          '<div class="stat-card" style="margin-bottom:10px;display:flex;justify-content:space-between;gap:12px;align-items:center">' +
          "<div><strong>" +
          escapeHtml(item.name || "Producto") +
          '</strong><div style="font-size:0.85rem;color:var(--text-muted)">x' +
          (item.qty || 1) +
          "</div></div>" +
          "<div style=\"text-align:right\"><div>$ " +
          line.toLocaleString("es") +
          '</div><button type="button" data-remove="' +
          idx +
          '" class="btn btn-ghost" style="height:32px;padding:0 10px;font-size:0.8rem;margin-top:4px">Quitar</button></div></div>'
        );
      })
      .join("");

    if (totalEl) totalEl.textContent = "$ " + total.toLocaleString("es");

    list.querySelectorAll("[data-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var i = parseInt(btn.getAttribute("data-remove"), 10);
        var next = readCart();
        next.splice(i, 1);
        writeCart(next);
        renderCartPage();
      });
    });
  }

  window.ZyroCart = {
    add: function (product) {
      if (!product || !product.id) return;
      var items = readCart();
      var found = items.find(function (i) {
        return i.id === product.id;
      });
      if (found) found.qty = (found.qty || 1) + 1;
      else
        items.push({
          id: String(product.id).slice(0, 64),
          name: String(product.name || "").slice(0, 120),
          price: Number(product.price) || 0,
          qty: 1,
        });
      writeCart(items);
    },
    list: readCart,
    clear: function () {
      writeCart([]);
    },
  };

  updateBadge();
  if (document.getElementById("cart-empty")) renderCartPage();

  var checkout = document.getElementById("checkout-btn");
  if (checkout) {
    checkout.addEventListener("click", function () {
      alert("El checkout se habilitará cuando conectemos pagos (PIX, Mercado Pago, etc.).");
    });
  }
})();
