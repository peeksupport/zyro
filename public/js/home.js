/* Zyro Store — portada: hero, categorías y catálogo con filtros */
(function () {
  "use strict";
  var ZY = window.ZY, M = window.ZyroMatch;
  var data = null;
  var state = { q: "", cat: "", group: "", sort: "rel", fav: false };
  var $ = ZY.$;

  function readUrl(url) {
    var u = new URL(url || location.href, location.origin);
    var p = u.searchParams;
    state.q = (p.get("q") || "").slice(0, 60);
    state.cat = p.get("cat") || "";
    state.group = p.get("group") || "";
    state.sort = ["price-asc", "price-desc"].indexOf(p.get("sort")) >= 0 ? p.get("sort") : "rel";
    state.fav = p.get("fav") === "1";
  }
  function toUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set("q", state.q);
    if (state.cat) p.set("cat", state.cat);
    if (state.group) p.set("group", state.group);
    if (state.sort !== "rel") p.set("sort", state.sort);
    if (state.fav) p.set("fav", "1");
    var s = p.toString();
    return "/" + (s ? "?" + s : "");
  }
  function filtered() {
    var list = data.products.slice();
    if (state.fav) list = list.filter(function (p) { return ZY.favs.has(p.id); });
    if (state.group) list = list.filter(function (p) { var c = data.catById[p.category]; return c && c.group === state.group; });
    if (state.cat) list = list.filter(function (p) { return p.category === state.cat; });
    if (state.q) list = M.searchProducts(list, data.categories, state.q);
    else if (state.sort === "price-asc") list.sort(function (a, b) { return a.price - b.price; });
    else if (state.sort === "price-desc") list.sort(function (a, b) { return b.price - a.price; });
    else list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.order - b.order; });
    if (state.q && state.sort !== "rel") {
      list.sort(function (a, b) { return state.sort === "price-asc" ? a.price - b.price : b.price - a.price; });
    }
    return list;
  }

  function renderGroups() {
    var items = [{ id: "", name: "Todo" }].concat(data.groups);
    $("#groups").innerHTML = items.map(function (g) {
      return '<button type="button" data-group="' + g.id + '" aria-pressed="' + (state.group === g.id) + '">' + ZY.esc(g.name) + "</button>";
    }).join("");
  }
  function renderRail() {
    var host = $("#cat-sections");
    if (!host) return;

    var SECTIONS = [
      { id: "games", title: "Juegos", group: "games" },
      { id: "giftcards", title: "Gift Cards", group: "giftcards" },
      { id: "topups", title: "Otros", group: "topups" }
    ];

    function catIcon(c) {
      var brand = { "free-fire": 1, "cod-mobile": 1, "blood-strike": 1 };
      if (brand[c.id]) {
        return '<img src="/assets/icons/brands/' + ZY.esc(c.id) + '.png" alt="" loading="lazy" width="96" height="96" />';
      }
      return '<span class="cat-tile-glyph" data-tile="' + ZY.esc(c.color) + '"><svg class="glyph" aria-hidden="true"><use href="/assets/icons/sprite.svg#' + ZY.esc(c.glyph) + '"/></svg></span>';
    }

    host.innerHTML = SECTIONS.map(function (sec) {
      var cats = data.categories.filter(function (c) { return c.group === sec.group; });
      if (!cats.length) return "";
      var tiles = cats.map(function (c) {
        return '<a class="cat-tile" href="/?cat=' + encodeURIComponent(c.id) + '#catalogo" data-cat="' + ZY.esc(c.id) + '">' +
          '<span class="cat-tile-art">' + catIcon(c) + "</span>" +
          '<span class="cat-tile-label">' + ZY.esc(c.name) + "</span>" +
          "</a>";
      }).join("");
      return '<div class="cat-block" id="sec-' + sec.id + '">' +
        '<div class="cat-block-head">' +
          "<h2>" + ZY.esc(sec.title) + "</h2>" +
          '<a class="cat-see-all" href="/?group=' + encodeURIComponent(sec.group) + '#catalogo">Ver todo <span aria-hidden="true">→</span></a>' +
        "</div>" +
        '<div class="cat-grid" role="list">' + tiles + "</div>" +
        "</div>";
    }).join("");

    ZY.paint(host);
  }


  function renderFilters(n) {
    var pills = [];
    function pill(label, key) {
      pills.push('<span class="filter-pill">' + label + '<button type="button" data-clear="' + key + '" aria-label="Quitar filtro">' + ZY.icon("x", "ico-sm") + "</button></span>");
    }
    if (state.q) pill("Búsqueda: " + ZY.esc(state.q), "q");
    if (state.cat) pill(ZY.esc(data.catById[state.cat] ? data.catById[state.cat].name : state.cat), "cat");
    if (state.fav) pill("Solo favoritos", "fav");
    $("#filters").innerHTML = pills.join("");
    $("#count").textContent = n + (n === 1 ? " producto" : " productos");
    var t = "Productos";
    if (state.group) t = data.groups.filter(function (g) { return g.id === state.group; })[0].name;
    if (state.cat && data.catById[state.cat]) t = data.catById[state.cat].name;
    if (state.fav) t = "Tus favoritos";
    if (state.q) t = "Resultados para «" + state.q + "»";
    $("#catalog-title").textContent = t;
  }
  function renderGrid(animate) {
    var list = filtered();
    renderFilters(list.length);
    var grid = $("#grid");
    if (!list.length) {
      var chips = data.categories.slice(0, 5).map(function (c) {
        return '<button type="button" class="chip" data-cat-chip="' + c.id + '">' + ZY.tile(c) + ZY.esc(c.name) + "</button>";
      }).join("");
      grid.className = "";
      grid.innerHTML = '<div class="empty">' + ZY.icon("search", "ico-lg") +
        "<h3>" + (state.fav ? "Todavía no guardaste favoritos" : state.q ? "No encontramos «" + ZY.esc(state.q) + "»" : "No hay productos acá") + "</h3>" +
        "<p>" + (state.fav ? "Tocá el corazón de un producto para guardarlo y encontrarlo rápido." : "Revisá cómo lo escribiste o mirá una de estas categorías.") + "</p>" +
        '<div class="row">' + (state.fav ? "" : chips) + '<button type="button" class="btn btn-outline btn-sm" data-reset>Ver todo</button></div></div>';
      ZY.paint(grid);
      return;
    }
    grid.className = "grid" + (animate ? " stagger" : "");
    grid.innerHTML = list.map(function (p, i) { return ZY.card(p, data.catById[p.category], Math.min(i, 12)); }).join("");
    ZY.paint(grid);
  }
  function sync() {
    $("#sort").value = state.sort;
    var q = state.q;
    ["q", "hq"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = q;
    });
    var s = $("#search"); if (s) s.classList.toggle("has-value", !!q);
    ZY.setNav(state.group || (state.cat || state.q || state.fav ? "" : "all"));
    renderGroups(); renderRail(); renderGrid(true);
  }

  function apply(url, push) {
    if (!data) return false;
    var u = new URL(url, location.origin);
    if (u.pathname !== "/") return false;
    readUrl(u.href);
    if (push) history.pushState(null, "", toUrl() + (u.hash || ""));
    sync();
    if (u.hash === "#catalogo") $("#catalogo").scrollIntoView({ behavior: "smooth" });
    return true;
  }
  function set(patch) {
    Object.keys(patch).forEach(function (k) { state[k] = patch[k]; });
    history.replaceState(null, "", toUrl());
    sync();
  }

  var promoTimer = null;
  var promoIndex = 0;

  function renderPromoSlider() {
    var box = $("#promo-slider");
    var track = $("#promo-track");
    var dots = $("#promo-dots");
    if (!box || !track) return;
    // Destacados + con badge/oferta; si hay pocos, rellena con los primeros del catálogo
    var list = data.products.filter(function (p) {
      return p.featured || p.badge || p.oldPrice;
    });
    if (list.length < 2) {
      list = data.products.slice().sort(function (a, b) {
        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.order - b.order;
      }).slice(0, 6);
    } else {
      list = list.slice(0, 8);
    }
    if (!list.length) { box.hidden = true; return; }
    box.hidden = false;
    track.innerHTML = list.map(function (p) {
      var c = data.catById[p.category];
      var badge = p.badge ? '<span class="badge" style="margin-left:6px">' + ZY.esc(p.badge) + "</span>" : "";
      return '<a class="promo-slide" href="/producto?id=' + encodeURIComponent(p.id) + '">' +
        ZY.tile(c) +
        '<span class="promo-body"><strong>' + ZY.esc(p.name) + badge + "</strong>" +
        "<span>" + ZY.esc(c ? c.name : "") + (p.oldPrice ? " · antes " + ZY.price(p.oldPrice) : "") + "</span></span>" +
        '<span class="promo-price">' + ZY.price(p.price) + "</span></a>";
    }).join("");
    dots.innerHTML = list.map(function (_, i) {
      return '<button type="button" role="tab" aria-label="Oferta ' + (i + 1) + '" aria-selected="' + (i === 0) + '" data-promo="' + i + '"></button>';
    }).join("");
    promoIndex = 0;
    function go(i) {
      promoIndex = (i + list.length) % list.length;
      track.style.transform = "translateX(-" + promoIndex * 100 + "%)";
      Array.prototype.forEach.call(dots.children, function (d, j) {
        d.setAttribute("aria-selected", String(j === promoIndex));
      });
    }
    dots.onclick = function (e) {
      var b = e.target.closest("[data-promo]");
      if (!b) return;
      go(+b.getAttribute("data-promo"));
      restart();
    };
    function restart() {
      clearInterval(promoTimer);
      promoTimer = setInterval(function () { go(promoIndex + 1); }, 4200);
    }
    // pausa al interactuar / pestaña oculta
    box.addEventListener("mouseenter", function () { clearInterval(promoTimer); });
    box.addEventListener("mouseleave", restart);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) clearInterval(promoTimer); else restart();
    });
    go(0);
    restart();
    ZY.paint(box);
  }

  function renderPlatformSlider() {
    var track = $("#platform-track");
    if (!track) return;

    // Mensajes de marketing por plataforma (ventana comercial)
    var HOOKS = {
      steam: "Llevá tu Gift Card Steam",
      nintendo: "Saldo para la eShop",
      playstation: "Crédito PSN al instante",
      "play-store": "Google Play desde",
      roblox: "Robux para tu cuenta",
      tigo: "Recargá tu línea Tigo",
      bigo: "Diamantes Bigo Live",
      minecraft: "Minecraft Java y Bedrock",
      "free-fire": "Diamantes Free Fire",
      "cod-mobile": "CP para COD Mobile",
      "blood-strike": "Monedas Blood Strike"
    };

    function minPrice(catId) {
      var min = null;
      data.products.forEach(function (p) {
        if (p.category !== catId) return;
        if (min === null || p.price < min) min = p.price;
      });
      return min;
    }

    var plats = data.categories
      .filter(function (c) { return c.group === "giftcards" || c.group === "topups" || c.id === "roblox"; })
      .slice()
      .sort(function (a, b) {
        var ma = minPrice(a.id), mb = minPrice(b.id);
        // más productos primero, luego más barato de entrada
        return (b.count || 0) - (a.count || 0) || (ma || 9e9) - (mb || 9e9);
      });
    if (plats.length < 3) {
      plats = data.categories.slice().sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
    }

    track.innerHTML = plats.map(function (c) {
      var brand = { "free-fire": 1, "cod-mobile": 1, "blood-strike": 1 };
      var icon = brand[c.id]
        ? '<img src="/assets/icons/brands/' + ZY.esc(c.id) + '.png" alt="" width="44" height="44" />'
        : '<svg class="glyph" aria-hidden="true"><use href="/assets/icons/sprite.svg#' + ZY.esc(c.glyph) + '"/></svg>';
      var from = minPrice(c.id);
      var hook = HOOKS[c.id] || ("Productos de " + c.name);
      var priceLine = from != null
        ? '<span class="plat-from">desde <strong>' + ZY.price(from) + "</strong></span>"
        : '<span class="plat-from">Ver opciones</span>';
      return '<a class="plat-card" href="/?cat=' + encodeURIComponent(c.id) + '#catalogo">' +
        '<span class="plat-icon" data-tile="' + ZY.esc(c.color) + '">' + icon + "</span>" +
        '<span class="plat-name">' + ZY.esc(c.name) + "</span>" +
        '<span class="plat-hook">' + ZY.esc(hook) + "</span>" +
        priceLine +
        "</a>";
    }).join("");
    ZY.paint(track);

    var scroller = track;
    var prev = $("#plat-prev"), next = $("#plat-next");
    function scrollByDir(dir) {
      scroller.scrollBy({ left: dir * Math.min(320, scroller.clientWidth * 0.85), behavior: "smooth" });
    }
    if (prev) prev.onclick = function () { scrollByDir(-1); };
    if (next) next.onclick = function () { scrollByDir(1); };
  }

  function renderHero() {
    var feat = data.products.filter(function (p) { return p.featured; }).slice(0, 3);
    var deal = $("#deal");
    if (feat.length) {
      deal.innerHTML = feat.map(function (p) {
        var c = data.catById[p.category];
        return '<a class="ticket" href="/producto?id=' + encodeURIComponent(p.id) + '">' + ZY.tile(c) +
          '<span class="ticket-name">' + ZY.esc(p.name) + "<small>" + ZY.esc(c.name) + '</small></span><span class="ticket-price">' + ZY.price(p.price) + "</span></a>";
      }).join("");
    } else if (deal) deal.hidden = true;
    $("#hero-quick").innerHTML = data.categories.filter(function (c) { return c.group === "games"; }).slice(0, 5).map(function (c) {
      return '<button type="button" class="chip" data-cat-chip="' + c.id + '">' + ZY.tile(c) + ZY.esc(c.name) + "</button>";
    }).join("");
    ZY.paint($("#hero-quick"));
    if (deal) ZY.paint(deal);
    renderPromoSlider();
    renderPlatformSlider();
  }

  ZY.ready(function () {
    readUrl();
    ZY.catalog().then(function (d) {
      data = d;
      ZY.home = { apply: apply };
      renderHero();
      sync();
      if (location.hash === "#catalogo" || location.search) setTimeout(function () { $("#catalogo").scrollIntoView(); }, 60);
    }).catch(function (e) {
      $("#grid").className = "";
      $("#grid").innerHTML = '<div class="empty">' + ZY.icon("zap", "ico-lg") + "<h3>No pudimos cargar el catálogo</h3><p>" + ZY.esc(e.message) + '</p><div class="row"><button type="button" class="btn btn-primary" id="retry">Reintentar</button></div></div>';
      $("#retry").addEventListener("click", function () { location.reload(); });
    });

    document.addEventListener("click", function (e) {
      if (!data) return;
      var t;
      if ((t = e.target.closest("[data-group]"))) { set({ group: t.getAttribute("data-group"), cat: "", fav: false }); return; }
      if ((t = e.target.closest("[data-cat]"))) {
        var id = t.getAttribute("data-cat");
        set({ cat: id, group: "", q: "", fav: false });
        if (state.cat) $("#catalogo").scrollIntoView({ behavior: "smooth" });
        return;
      }
      if ((t = e.target.closest("[data-cat-chip]"))) { set({ cat: t.getAttribute("data-cat-chip"), group: "", q: "", fav: false }); $("#catalogo").scrollIntoView({ behavior: "smooth" }); return; }
      if ((t = e.target.closest("[data-clear]"))) {
        var k = t.getAttribute("data-clear");
        set(k === "fav" ? { fav: false } : (function (o) { o[k] = ""; return o; })({}));
        return;
      }
      if (e.target.closest("[data-reset]")) { set({ q: "", cat: "", group: "", fav: false }); return; }
      // Enlaces internos a filtros: sin recargar la página
      var a = e.target.closest("a[href]");
      if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && /^\/(\?|#catalogo)/.test(a.getAttribute("href"))) {
        if (apply(a.getAttribute("href"), true)) e.preventDefault();
      }
    });
    $("#sort").addEventListener("change", function (e) { set({ sort: e.target.value }); });
    $("#hero-search").addEventListener("submit", function (e) {
      e.preventDefault();
      if (data) apply("/?q=" + encodeURIComponent($("#hq").value.trim()) + "#catalogo", true);
    });
    window.addEventListener("popstate", function () { if (data) { readUrl(); sync(); } });
    document.addEventListener("zyro:favs", function () { if (data && state.fav) renderGrid(false); });
  });
})();
