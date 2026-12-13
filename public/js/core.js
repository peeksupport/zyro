/* Zyro Store — núcleo compartido: utilidades, sesión, carrito, favoritos, cookies, tema, cabecera */
(function () {
  "use strict";
  var SPRITE = "/assets/icons/sprite.svg";
  var ZY = (window.ZY = { config: { currency: "$", locale: "es-AR" } });

  /* ───── Utilidades ───── */
  ZY.$ = function (s, r) { return (r || document).querySelector(s); };
  ZY.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  ZY.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  ZY.icon = function (name, cls) {
    return '<svg class="ico ' + (cls || "") + '" aria-hidden="true"><use href="' + SPRITE + "#" + name + '"/></svg>';
  };
  ZY.price = function (n) {
    return ZY.config.currency + " " + Number(n || 0).toLocaleString(ZY.config.locale);
  };
  ZY.date = function (iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString(ZY.config.locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  };
  ZY.ready = function (fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  };
  // El CSP no permite style="" en el HTML: los colores dinámicos se aplican por CSSOM.
  ZY.paint = function (root) {
    ZY.$$("[data-tile]", root).forEach(function (el) { el.style.setProperty("--tile", el.getAttribute("data-tile")); });
    ZY.$$("[data-i]", root).forEach(function (el) { el.style.setProperty("--i", el.getAttribute("data-i")); });
  };
  ZY.STATUS = { pending: "Pendiente", processing: "En proceso", completed: "Completado", cancelled: "Cancelado" };

  /* ───── Almacenamiento seguro ───── */
  function sget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function sdel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  ZY.store = { get: sget, set: sset, del: sdel };

  /* ───── Consentimiento de cookies ───── */
  var CONSENT_KEY = "zyro-consent";
  var consent = {
    get: function () {
      try { var c = JSON.parse(sget(CONSENT_KEY)); return c && c.v === 1 ? c : null; } catch (e) { return null; }
    },
    allows: function (k) { var c = consent.get(); return !!(c && c[k]); },
    set: function (prefs) {
      sset(CONSENT_KEY, JSON.stringify({ v: 1, prefs: !!prefs, at: new Date().toISOString() }));
      if (!prefs) { sdel("zyro-theme"); sdel("zyro-favs"); }
      else { sset("zyro-theme", document.documentElement.getAttribute("data-theme")); favs.persist(); }
      document.dispatchEvent(new CustomEvent("zyro:consent"));
    },
    open: function () {
      var dlg = ZY.$("#consent-dialog");
      if (!dlg || !dlg.showModal) return;
      ZY.$("#pref-prefs").checked = consent.allows("prefs");
      dlg.showModal();
    },
  };
  ZY.consent = consent;

  function initConsent() {
    var banner = ZY.$("#consent"), dlg = ZY.$("#consent-dialog");
    if (!banner || !dlg) return;
    function close(prefs) {
      consent.set(prefs);
      banner.classList.add("leaving");
      setTimeout(function () { banner.hidden = true; }, 240);
      if (dlg.open) dlg.close();
      ZY.toast(prefs ? "Guardamos tus preferencias" : "Solo usamos lo necesario", "ok");
    }
    if (!consent.get()) banner.hidden = false;
    ZY.$("#consent-accept").addEventListener("click", function () { close(true); });
    ZY.$("#consent-reject").addEventListener("click", function () { close(false); });
    ZY.$("#consent-config").addEventListener("click", consent.open);
    ZY.$("#consent-save").addEventListener("click", function () { close(ZY.$("#pref-prefs").checked); });
    ZY.$$("[data-close]", dlg).forEach(function (b) { b.addEventListener("click", function () { dlg.close(); }); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-open-consent]")) consent.open();
    });
  }

  /* ───── Tema ───── */
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    var use = ZY.$("#theme-ico use");
    if (use) use.setAttribute("href", SPRITE + "#" + (t === "dark" ? "sun" : "moon"));
    if (consent.allows("prefs")) sset("zyro-theme", t);
  }
  function initTheme() {
    applyTheme(document.documentElement.getAttribute("data-theme") || "light");
    var b = ZY.$("#theme-toggle");
    if (b) b.addEventListener("click", function () {
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });
  }

  /* ───── API ───── */
  ZY.api = function (path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", headers: { Accept: "application/json" }, credentials: "same-origin" };
    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    return fetch("/api" + path, init).then(
      function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) { var e = new Error(d.error || "No se pudo completar la acción"); e.status = r.status; throw e; }
          return d;
        });
      },
      function () { throw new Error("No hay conexión con el servidor. Revisá tu internet e intentá de nuevo."); }
    );
  };

  var mePromise = null;
  ZY.me = function (fresh) {
    if (!mePromise || fresh) mePromise = ZY.api("/auth/me").then(function (d) { return d.user; }).catch(function () { return null; });
    return mePromise;
  };
  ZY.logout = function () {
    return ZY.api("/auth/logout", { method: "POST" }).catch(function () {}).then(function () { mePromise = null; location.href = "/"; });
  };
  ZY.safeNext = function (n) {
    return /^\/(?!\/)[a-z0-9\-_\/]*(\?[\w=&%.\-]*)?$/i.test(n || "") ? n : "/";
  };

  var catPromise = null;
  ZY.catalog = function () {
    if (!catPromise) {
      catPromise = ZY.api("/catalog").then(function (d) {
        d.catById = {}; d.prodById = {};
        d.categories.forEach(function (c) { d.catById[c.id] = c; });
        d.products.forEach(function (p) { d.prodById[p.id] = p; });
        return d;
      });
      catPromise.catch(function () { catPromise = null; });
    }
    return catPromise;
  };

  /* ───── Toast ───── */
  ZY.toast = function (msg, type, action) {
    var wrap = ZY.$("#toasts");
    if (!wrap) return;
    var el = document.createElement("div");
    el.className = "toast " + (type || "");
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = (type === "ok" ? ZY.icon("check", "ico-sm") : type === "error" ? ZY.icon("x", "ico-sm") : "") +
      "<span>" + ZY.esc(msg) + "</span>" + (action ? '<a href="' + ZY.esc(action.href) + '">' + ZY.esc(action.label) + "</a>" : "");
    wrap.appendChild(el);
    while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
    setTimeout(function () { el.classList.add("out"); setTimeout(function () { el.remove(); }, 260); }, action ? 4200 : 2800);
  };

  /* ───── Datos que pide cada producto (espejo de las reglas del servidor) ───── */
  ZY.INPUTS = {
    player_id: { re: /^[A-Za-z0-9._#-]{3,40}$/, ph: "Ej: 1234567890", hint: "Lo encontrás en tu perfil dentro del juego.", err: "Revisá el ID: entre 3 y 40 caracteres, sin espacios." },
    roblox_user: { re: /^[A-Za-z0-9_]{3,20}$/, ph: "Tu nombre de usuario", hint: "Es el usuario, no el nombre visible. Nunca te pedimos la contraseña.", err: "Usuario inválido: 3 a 20 letras, números o guion bajo." },
    email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, ph: "tucorreo@ejemplo.com", hint: "El correo con el que ingresás a tu cuenta.", err: "Escribí un correo válido." },
    phone: { re: /^\+?[0-9 ]{7,16}$/, ph: "+595 981 123 456", hint: "Con código de país, solo números.", err: "Número inválido: entre 7 y 16 dígitos." },
  };
  ZY.checkInput = function (type, value) {
    var r = ZY.INPUTS[type];
    if (!r) return "";
    value = String(value || "").trim();
    if (!value) return "Este dato es obligatorio para entregarte el producto.";
    return r.re.test(value) ? "" : r.err;
  };

  /* ───── Carrito (almacenamiento necesario: siempre activo) ───── */
  var CART_KEY = "zyro-cart";
  function readCart() {
    try {
      var d = JSON.parse(sget(CART_KEY));
      return Array.isArray(d) ? d.filter(function (l) { return l && typeof l.id === "string"; }).slice(0, 20) : [];
    } catch (e) { return []; }
  }
  var cart = (ZY.cart = {
    list: readCart,
    count: function () { return readCart().reduce(function (n, l) { return n + (l.qty || 1); }, 0); },
    write: function (items) {
      sset(CART_KEY, JSON.stringify(items));
      cart.badge(true);
      document.dispatchEvent(new CustomEvent("zyro:cart"));
    },
    add: function (id, qty, value) {
      var items = readCart();
      var f = items.filter(function (l) { return l.id === id; })[0];
      qty = Math.max(1, Math.min(10, qty || 1));
      if (f) { f.qty = Math.min(10, (f.qty || 1) + qty); if (value) f.value = value; }
      else items.push({ id: id, qty: qty, value: value || "" });
      cart.write(items);
    },
    patch: function (id, p) {
      var items = readCart();
      items.forEach(function (l) { if (l.id === id) Object.keys(p).forEach(function (k) { l[k] = p[k]; }); });
      cart.write(items);
    },
    remove: function (id) { cart.write(readCart().filter(function (l) { return l.id !== id; })); },
    clear: function () { cart.write([]); },
    badge: function (bump) {
      var n = cart.count(), el = ZY.$("#cart-count");
      if (!el) return;
      el.textContent = n > 9 ? "9+" : n;
      el.hidden = n === 0;
      if (bump) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
    },
  });

  /* ───── Favoritos (se guardan solo con permiso de "preferencias") ───── */
  var favSet = {};
  try { (JSON.parse(sget("zyro-favs")) || []).forEach(function (id) { favSet[id] = 1; }); } catch (e) {}
  var favs = (ZY.favs = {
    has: function (id) { return !!favSet[id]; },
    list: function () { return Object.keys(favSet); },
    persist: function () { if (consent.allows("prefs")) sset("zyro-favs", JSON.stringify(favs.list())); },
    toggle: function (id) {
      if (favSet[id]) delete favSet[id]; else favSet[id] = 1;
      favs.persist(); favs.badge();
      document.dispatchEvent(new CustomEvent("zyro:favs"));
      return !!favSet[id];
    },
    badge: function () {
      var n = favs.list().length, el = ZY.$("#fav-count");
      if (!el) return;
      el.textContent = n; el.hidden = n === 0;
    },
  });

  /* ───── Tarjeta de producto (voucher) ───── */
  ZY.tile = function (cat) {
    var color = cat && cat.color ? cat.color : "#3646ff";
    var id = cat && cat.id ? cat.id : "";
    var brand = { "free-fire": 1, "cod-mobile": 1, "blood-strike": 1 };
    if (brand[id]) {
      return '<span class="tile tile-brand" data-tile="' + ZY.esc(color) + '"><img src="/assets/icons/brands/' + ZY.esc(id) + '.png" alt="" width="28" height="28" /></span>';
    }
    return '<span class="tile" data-tile="' + ZY.esc(color) + '"><svg class="glyph" aria-hidden="true"><use href="' + SPRITE + "#" + ZY.esc(cat ? cat.glyph : "gamepad") + '"/></svg></span>';
  };
  ZY.card = function (p, cat, i) {
    var needs = p.input && p.input !== "none";
    var url = "/producto?id=" + encodeURIComponent(p.id);
    var fav = favs.has(p.id);
    return '<article class="voucher" data-i="' + (i || 0) + '">' +
      '<a class="voucher-main" href="' + url + '">' +
      '<div class="voucher-top">' + ZY.tile(cat) + (p.badge ? '<span class="badge">' + ZY.esc(p.badge) + "</span>" : "") + "</div>" +
      "<div><span class=\"voucher-cat\">" + ZY.esc(cat ? cat.name : "") + "</span><h3>" + ZY.esc(p.name) + "</h3><p>" + ZY.esc(p.description) + "</p></div></a>" +
      '<div class="voucher-cut" aria-hidden="true"></div>' +
      '<div class="voucher-stub"><div class="price">' + (p.oldPrice ? '<s class="price-old">' + ZY.price(p.oldPrice) + "</s>" : "") + ZY.price(p.price) + "</div>" +
      '<button type="button" class="fav" data-fav="' + ZY.esc(p.id) + '" aria-pressed="' + fav + '" aria-label="' + (fav ? "Quitar de favoritos" : "Guardar en favoritos") + '">' + ZY.icon(fav ? "heart-fill" : "heart") + "</button>" +
      (needs
        ? '<a class="btn btn-primary btn-sm" href="' + url + '">Recargar</a>'
        : '<button type="button" class="btn btn-primary btn-sm btn-add" data-add="' + ZY.esc(p.id) + '">Agregar</button>') +
      "</div></article>";
  };

  document.addEventListener("click", function (e) {
    var f = e.target.closest("[data-fav]");
    if (f) {
      var on = favs.toggle(f.getAttribute("data-fav"));
      f.setAttribute("aria-pressed", on);
      f.setAttribute("aria-label", on ? "Quitar de favoritos" : "Guardar en favoritos");
      f.innerHTML = ZY.icon(on ? "heart-fill" : "heart");
      f.classList.remove("pop"); void f.offsetWidth; f.classList.add("pop");
      return;
    }
    var a = e.target.closest("[data-add]");
    if (a) {
      cart.add(a.getAttribute("data-add"), 1, "");
      a.classList.add("added");
      a.textContent = "Agregado";
      setTimeout(function () { a.classList.remove("added"); a.textContent = "Agregar"; }, 1400);
      ZY.toast("Agregado al carrito", "ok", { href: "/carrito", label: "Ver carrito" });
    }
  });

  /* ───── Cabecera ───── */
  ZY.setNav = function (key) {
    ZY.$$("#subnav a").forEach(function (a) {
      if (a.getAttribute("data-nav") === key) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  };

  function initHeader() {
    var header = ZY.$("#header");
    if (header) {
      var onScroll = function () { header.classList.toggle("scrolled", window.scrollY > 4); };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
    var drawer = ZY.$("#drawer");
    function setDrawer(open) {
      if (!drawer) return;
      drawer.classList.toggle("open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      document.body.style.overflow = open ? "hidden" : "";
      if (open) ZY.$("#menu-close").focus(); else ZY.$("#menu-open").focus();
    }
    var o = ZY.$("#menu-open"), c = ZY.$("#menu-close");
    if (o) o.addEventListener("click", function () { setDrawer(true); });
    if (c) c.addEventListener("click", function () { setDrawer(false); });
    if (drawer) drawer.addEventListener("click", function (e) { if (e.target.closest("a")) setDrawer(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer && drawer.classList.contains("open")) setDrawer(false); });

    ZY.setNav(document.body.getAttribute("data-nav") || "");
    cart.badge(); favs.badge();
    window.addEventListener("storage", function () { cart.badge(); });

    ZY.me().then(function (u) {
      if (!u) return;
      var box = ZY.$("#account-links");
      var admin = u.role === "admin" ? '<a href="/admin" class="btn btn-ghost btn-sm">Panel</a>' : "";
      if (box) box.innerHTML = admin + '<a href="/cuenta" class="btn btn-ghost btn-sm">Mis pedidos</a><button type="button" class="btn btn-outline btn-sm" id="logout-btn">Salir</button>';
      var dr = ZY.$("#drawer-account");
      if (dr) dr.innerHTML = (u.role === "admin" ? '<a href="/admin">' + ZY.icon("settings") + "Panel</a>" : "") +
        '<a href="/cuenta">' + ZY.icon("receipt") + 'Mis pedidos</a><a href="#" id="logout-drawer">' + ZY.icon("log-out") + "Salir</a>";
      ZY.$$("#logout-btn, #logout-drawer").forEach(function (b) {
        b.addEventListener("click", function (e) { e.preventDefault(); ZY.logout(); });
      });
    });
  }

  ZY.ready(function () {
    initTheme(); initConsent(); initHeader(); ZY.paint();
  });
})();
