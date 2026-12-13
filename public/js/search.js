/* Zyro Store — buscador con sugerencias (cabecera y portada) */
(function () {
  "use strict";
  var ZY = window.ZY, M = window.ZyroMatch;

  // Navega; en la portada aplica el filtro sin recargar.
  ZY.go = function (url) {
    if (ZY.home && ZY.home.apply(url, true)) return;
    location.href = url;
  };

  ZY.attachSearch = function (o) {
    var input = o.input, box = o.box, form = o.form, clear = o.clear;
    var rows = [], active = -1, timer = null;

    function setActive(i) {
      active = i;
      ZY.$$(".suggest-item", box).forEach(function (el, n) { el.setAttribute("aria-selected", n === i ? "true" : "false"); });
      if (i >= 0) input.setAttribute("aria-activedescendant", "sg-" + i); else input.removeAttribute("aria-activedescendant");
      var el = ZY.$("#sg-" + i, box);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }
    function close() {
      box.hidden = true; input.setAttribute("aria-expanded", "false"); setActive(-1);
    }
    function row(href, tile, title, sub, price, cls) {
      var i = rows.length;
      rows.push(href);
      return '<div class="suggest-item ' + (cls || "") + '" role="option" id="sg-' + i + '" aria-selected="false" data-href="' + ZY.esc(href) + '">' +
        (tile || "") + '<span class="suggest-name">' + title + (sub ? "<small>" + sub + "</small>" : "") + "</span>" +
        (price ? '<span class="suggest-price">' + price + "</span>" : "") + "</div>";
    }

    function render() {
      var q = input.value.trim();
      form.classList.toggle("has-value", !!q);
      ZY.catalog().then(function (c) {
        rows = [];
        var html = "";
        if (!q) {
          var pop = c.products.filter(function (p) { return p.featured; }).slice(0, 4);
          if (!pop.length) { close(); return; }
          html += '<div class="suggest-title">Populares</div>';
          pop.forEach(function (p) {
            html += row("/producto?id=" + encodeURIComponent(p.id), ZY.tile(c.catById[p.category]), ZY.esc(p.name), ZY.esc(c.catById[p.category].name), ZY.price(p.price));
          });
        } else {
          var cats = M.searchCategories(c.categories, q).slice(0, 3);
          var all = M.searchProducts(c.products, c.categories, q);
          var prods = all.slice(0, 5);
          if (cats.length) {
            html += '<div class="suggest-title">Categorías</div>';
            cats.forEach(function (k) {
              html += row("/?cat=" + k.id + "#catalogo", ZY.tile(k), "Ver " + ZY.esc(k.name), k.count + (k.count === 1 ? " producto" : " productos"));
            });
          }
          if (prods.length) {
            html += '<div class="suggest-title">Productos</div>';
            prods.forEach(function (p) {
              html += row("/producto?id=" + encodeURIComponent(p.id), ZY.tile(c.catById[p.category]), ZY.esc(p.name), ZY.esc(c.catById[p.category].name), ZY.price(p.price));
            });
          }
          if (all.length > prods.length) html += row("/?q=" + encodeURIComponent(q) + "#catalogo", "", "Ver los " + all.length + " resultados", "", "", "suggest-all");
          if (!cats.length && !prods.length) {
            html = '<div class="suggest-empty"><strong>No encontramos «' + ZY.esc(q) + '»</strong>Probá con el nombre del juego, por ejemplo «Free Fire» o «Steam».</div>';
          }
        }
        box.innerHTML = html;
        ZY.paint(box);
        box.hidden = false;
        input.setAttribute("aria-expanded", "true");
        active = -1;
      });
    }

    input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(render, 80); });
    input.addEventListener("focus", render);
    input.addEventListener("keydown", function (e) {
      var n = rows.length;
      if (e.key === "ArrowDown" && n) { e.preventDefault(); if (box.hidden) render(); else setActive((active + 1) % n); }
      else if (e.key === "ArrowUp" && n) { e.preventDefault(); setActive((active - 1 + n) % n); }
      else if (e.key === "Escape") { if (!box.hidden) { e.stopPropagation(); close(); } else if (input.value) { input.value = ""; render(); } }
      else if (e.key === "Enter" && active >= 0 && rows[active]) { e.preventDefault(); close(); ZY.go(rows[active]); }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = input.value.trim();
      close();
      ZY.go(q ? "/?q=" + encodeURIComponent(q) + "#catalogo" : "/#catalogo");
    });
    box.addEventListener("mousedown", function (e) { e.preventDefault(); }); // no perder el foco al hacer click
    box.addEventListener("click", function (e) {
      var it = e.target.closest(".suggest-item");
      if (it) { close(); ZY.go(it.getAttribute("data-href")); }
    });
    document.addEventListener("click", function (e) { if (!form.contains(e.target)) close(); });
    if (clear) clear.addEventListener("click", function () { input.value = ""; input.focus(); render(); });
    return { input: input, close: close };
  };

  ZY.ready(function () {
    var form = ZY.$("#search");
    if (!form) return;
    var main = ZY.attachSearch({ form: form, input: ZY.$("#q"), box: ZY.$("#suggest"), clear: ZY.$("#search-clear") });
    var toggle = ZY.$("#search-toggle");
    if (toggle) toggle.addEventListener("click", function () {
      form.classList.toggle("open");
      if (form.classList.contains("open")) main.input.focus(); else main.close();
    });
    document.addEventListener("click", function (e) {
      if (!form.classList.contains("open")) return;
      if (form.contains(e.target) || (toggle && toggle.contains(e.target))) return;
      form.classList.remove("open");
      main.close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && form.classList.contains("open")) {
        form.classList.remove("open");
        main.close();
      }
    });
    // Atajo: "/" enfoca la búsqueda (si no se está escribiendo en otro campo)
    document.addEventListener("keydown", function (e) {
      var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        form.classList.add("open");
        main.input.focus();
      }
    });
    var hero = ZY.$("#hero-search");
    if (hero) ZY.attachSearch({ form: hero, input: ZY.$("#hq"), box: ZY.$("#hero-suggest") });
    // Si se llegó con ?q=, reflejarlo en la cabecera
    var q = new URLSearchParams(location.search).get("q");
    if (q) { main.input.value = q; form.classList.add("has-value"); }
  });
})();
