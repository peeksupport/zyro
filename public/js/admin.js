/* Zyro Store — panel de administración */
(function () {
  "use strict";
  var ZY = window.ZY, $ = ZY.$, esc = ZY.esc;
  var GLYPHS = ["minecraft", "free-fire", "cod-mobile", "blood-strike", "roblox", "steam", "playstation", "nintendo", "play-store", "tigo", "bigo", "gamepad", "giftcard", "gem", "coins", "ticket"];
  var INPUT_OPTS = [["none", "Nada (entrega un código)"], ["player_id", "ID de jugador"], ["roblox_user", "Usuario de Roblox"], ["email", "Correo de la cuenta"], ["phone", "Número de teléfono"]];
  var INPUT_NAME = {}; INPUT_OPTS.forEach(function (o) { INPUT_NAME[o[0]] = o[1]; });
  var cache = { cats: [], groups: [], products: [] };
  var ord = { items: [], total: 0, offset: 0 };
  var loaded = {};

  /* ───── Utilidades ───── */
  function api(path, method, body) { return ZY.api("/admin" + path, { method: method || "GET", body: body }); }
  function fail(e) { ZY.toast(e.message, "error"); }
  function catOf(id) { return cache.cats.filter(function (c) { return c.id === id; })[0]; }
  function tileFor(c) { return ZY.tile(c); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
  function countUp(el, to, fmt) {
    var t0 = performance.now(), dur = 700;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt(to); return; }
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(to * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function sel(options, value) {
    return options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  }

  /* ───── Diálogo único ───── */
  var dlg = $("#dlg");
  function openDlg(title, body, foot, wide) {
    $("#dlg-title").textContent = title;
    $("#dlg-body").innerHTML = body;
    $("#dlg-foot").innerHTML = foot || "";
    dlg.classList.toggle("wide", !!wide);
    ZY.paint(dlg);
    if (!dlg.open) dlg.showModal();
  }
  dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  function dlgError(msg) {
    var b = $("#dlg-body"), e = $(".form-error", b);
    if (!e) { e = document.createElement("div"); e.className = "form-error"; e.setAttribute("role", "alert"); b.insertBefore(e, b.firstChild); }
    e.textContent = msg; b.scrollTop = 0;
  }
  function saving(btn, on) { btn.disabled = on; if (on) btn.innerHTML = ZY.icon("loader-circle", "spin") + "Guardando…"; else btn.textContent = btn.getAttribute("data-label"); }

  /* ───── Navegación por hash ───── */
  var SECTIONS = ["resumen", "pedidos", "productos", "categorias", "usuarios", "actividad"];
  function route() {
    var s = location.hash.slice(1);
    if (SECTIONS.indexOf(s) < 0) s = "resumen";
    ZY.$$("[data-section]").forEach(function (el) { el.hidden = el.getAttribute("data-section") !== s; });
    ZY.$$("#adm-nav a").forEach(function (a) { if (a.getAttribute("data-s") === s) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.title = s.charAt(0).toUpperCase() + s.slice(1) + " — Panel Zyro";
    loaders[s](!loaded[s]);
    loaded[s] = true;
  }

  /* ───── Resumen ───── */
  function loadStats() {
    return api("/stats").then(function (s) {
      var pend = s.byStatus.pending || 0;
      var nav = $("#nav-pending"); nav.hidden = !pend; nav.textContent = pend;
      $("#stats").innerHTML =
        '<div class="stat ' + (pend ? "hot" : "") + '"><div class="label">Pedidos pendientes</div><div class="value" data-n="' + pend + '">0</div></div>' +
        '<div class="stat"><div class="label">Pedidos en total</div><div class="value" data-n="' + s.ordersTotal + '">0</div></div>' +
        '<div class="stat"><div class="label">Ingresos completados</div><div class="value" data-n="' + s.revenue + '" data-money="1">0</div></div>' +
        '<div class="stat"><div class="label">Clientes registrados</div><div class="value" data-n="' + s.users + '">0</div></div>';
      ZY.$$("#stats .value").forEach(function (el) {
        countUp(el, Number(el.getAttribute("data-n")), el.getAttribute("data-money") ? ZY.price : function (n) { return String(n); });
      });
      drawChart(s.series);
      var total = s.ordersTotal || 1;
      $("#by-status").innerHTML = ["pending", "processing", "completed", "cancelled"].map(function (k) {
        return '<div class="meter-row"><span>' + ZY.STATUS[k] + '</span><span class="track"><i class="' + k + '" data-w="' + Math.round((s.byStatus[k] || 0) / total * 100) + '"></i></span><strong>' + (s.byStatus[k] || 0) + "</strong></div>";
      }).join("");
      requestAnimationFrame(function () { ZY.$$("#by-status [data-w]").forEach(function (i) { i.style.width = i.getAttribute("data-w") + "%"; }); });
      $("#top").innerHTML = s.top.length ? s.top.map(function (t) { return '<div class="top-row"><span>' + esc(t.name) + "</span><strong>" + t.qty + "</strong></div>"; }).join("") : '<p class="muted">Todavía no hay ventas completadas.</p>';
    }).catch(fail);
  }
  function drawChart(series) {
    var NS = "http://www.w3.org/2000/svg", W = 560, H = 170, pad = 22, max = Math.max.apply(null, series.map(function (d) { return d.orders; }).concat([1]));
    var bw = (W - 8) / series.length;
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + (H + pad)); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Pedidos por día en los últimos 14 días");
    series.forEach(function (d, i) {
      var h = d.orders ? Math.max(6, (d.orders / max) * (H - 10)) : 4;
      var r = document.createElementNS(NS, "rect");
      r.setAttribute("x", 4 + i * bw + 3); r.setAttribute("width", bw - 6); r.setAttribute("rx", 5);
      r.setAttribute("y", H - h); r.setAttribute("height", h);
      r.setAttribute("class", "bar" + (d.orders ? "" : " zero"));
      var t = document.createElementNS(NS, "title");
      t.textContent = d.date + ": " + d.orders + (d.orders === 1 ? " pedido" : " pedidos") + (d.revenue ? " · " + ZY.price(d.revenue) + " completados" : "");
      r.appendChild(t); svg.appendChild(r);
    });
    [[0, "start"], [series.length - 1, "end"]].forEach(function (p) {
      var tx = document.createElementNS(NS, "text");
      tx.setAttribute("class", "axis"); tx.setAttribute("y", H + 16);
      tx.setAttribute("x", p[1] === "start" ? 4 : W - 4); tx.setAttribute("text-anchor", p[1]);
      tx.textContent = series[p[0]].date.slice(5).replace("-", "/");
      svg.appendChild(tx);
    });
    var box = $("#chart"); box.className = "chart"; box.innerHTML = ""; box.appendChild(svg);
  }

  /* ───── Pedidos ───── */
  function orderRow(o) {
    var first = o.items[0], more = o.items.length - 1;
    return '<tr><td><strong>' + esc(o.id) + '</strong></td><td>' + esc(o.userName) + "<small>" + esc(o.userEmail) + "</small></td>" +
      "<td>" + esc(first ? first.name : "") + (more > 0 ? "<small>y " + more + " más</small>" : "") + "</td><td>" + ZY.price(o.total) + '</td><td><span class="status ' + o.status + '">' + ZY.STATUS[o.status] + "</span></td>" +
      "<td>" + ZY.date(o.createdAt) + '</td><td class="actions"><button type="button" class="btn btn-outline btn-sm" data-order="' + esc(o.id) + '">Abrir</button></td></tr>';
  }
  function loadOrders(reset) {
    if (reset) { ord.offset = 0; ord.items = []; }
    var q = new URLSearchParams({ limit: 30, offset: ord.offset });
    if ($("#o-q").value.trim()) q.set("q", $("#o-q").value.trim());
    if ($("#o-status").value) q.set("status", $("#o-status").value);
    return api("/orders?" + q).then(function (d) {
      ord.items = ord.items.concat(d.orders); ord.total = d.total; ord.offset = ord.items.length;
      $("#o-body").innerHTML = ord.items.length ? ord.items.map(orderRow).join("") : '<tr><td colspan="7" class="empty-row">No hay pedidos con esos filtros.</td></tr>';
      $("#o-more").hidden = ord.items.length >= ord.total;
    }).catch(fail);
  }
  function openOrder(id) {
    var o = ord.items.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    var items = o.items.map(function (l) {
      return '<div class="it"><span>' + esc(l.name) + " × " + l.qty + (l.input ? "<small>" + esc(l.input.label) + "</small>" : "") + "</span>" +
        (l.input ? '<span><code>' + esc(l.input.value) + '</code> <button type="button" class="icon-btn" data-copy="' + esc(l.input.value) + '" aria-label="Copiar ' + esc(l.input.label) + '">' + ZY.icon("copy", "ico-sm") + "</button></span>" : '<span class="muted">Sin datos</span>') + "</div>";
    }).join("");
    var hasCode = o.items.some(function (l) { return !l.input; });
    openDlg("Pedido " + o.id,
      '<dl class="kv"><dt>Cliente</dt><dd>' + esc(o.userName) + " · " + esc(o.userEmail) + "</dd><dt>Creado</dt><dd>" + ZY.date(o.createdAt) + "</dd><dt>Total</dt><dd>" + ZY.price(o.total) + "</dd></dl>" +
      '<div class="items">' + items + "</div>" +
      '<div class="field"><label for="o-st">Estado</label><select class="select" id="o-st">' + sel(["pending", "processing", "completed", "cancelled"].map(function (k) { return [k, ZY.STATUS[k]]; }), o.status) + "</select></div>" +
      '<div class="field"><label for="o-note">' + (hasCode ? "Código o mensaje para el cliente" : "Mensaje para el cliente (opcional)") + '</label><textarea class="input" id="o-note" maxlength="500">' + esc(o.note || "") + "</textarea>" +
      '<p class="hint">El cliente lo ve en «Mis pedidos». ' + (hasCode ? "Pegá acá el código de la gift card al completar." : "") + "</p></div>",
      '<button type="button" class="btn btn-outline" data-close>Cancelar</button><button type="button" class="btn btn-primary" id="o-save" data-label="Guardar cambios">Guardar cambios</button>', true);
    $("#o-save").addEventListener("click", function () {
      var b = this; saving(b, true);
      api("/orders/" + encodeURIComponent(o.id), "PATCH", { status: $("#o-st").value, note: $("#o-note").value }).then(function (d) {
        Object.assign(o, d.order); dlg.close(); ZY.toast("Pedido actualizado", "ok");
        $("#o-body").innerHTML = ord.items.map(orderRow).join(""); loadStats();
      }).catch(function (e) { saving(b, false); dlgError(e.message); });
    });
  }

  /* ───── Productos ───── */
  function ensureCatalog() {
    return Promise.all([api("/categories"), api("/products")]).then(function (r) {
      cache.cats = r[0].categories; cache.groups = r[0].groups; cache.products = r[1].products;
    });
  }
  function renderProducts() {
    var q = ZyroMatchNorm($("#p-q").value), cat = $("#p-cat").value;
    var list = cache.products.filter(function (p) { return (!cat || p.category === cat) && (!q || ZyroMatchNorm(p.name + " " + p.id).indexOf(q) >= 0); });
    $("#p-body").innerHTML = list.length ? list.map(function (p) {
      var c = catOf(p.category);
      return '<tr class="' + (p.active === false ? "" : "") + '"><td><div class="name' + (p.active === false ? " off" : "") + '">' + tileFor(c) + "<span>" + esc(p.name) + "<small>" + esc(p.id) + (p.featured ? " · destacado" : "") + "</small></span></div></td>" +
        "<td>" + esc(c ? c.name : p.category) + "</td><td>" + ZY.price(p.price) + (p.oldPrice ? "<small>antes " + ZY.price(p.oldPrice) + "</small>" : "") + "</td><td>" + esc(INPUT_NAME[p.input || "none"]) + "</td>" +
        '<td><label class="switch"><input type="checkbox" data-toggle-product="' + esc(p.id) + '"' + (p.active !== false ? " checked" : "") + ' aria-label="Visible en la tienda: ' + esc(p.name) + '" /><i></i></label></td>' +
        '<td class="actions"><button type="button" class="icon-btn" data-edit-product="' + esc(p.id) + '" aria-label="Editar ' + esc(p.name) + '">' + ZY.icon("pencil") + '</button><button type="button" class="icon-btn" data-del-product="' + esc(p.id) + '" aria-label="Eliminar ' + esc(p.name) + '">' + ZY.icon("trash-2") + "</button></td></tr>";
    }).join("") : '<tr><td colspan="6" class="empty-row">No hay productos con ese filtro.</td></tr>';
    ZY.paint($("#p-body"));
  }
  function ZyroMatchNorm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
  function loadProducts() {
    return ensureCatalog().then(function () {
      var cur = $("#p-cat").value;
      $("#p-cat").innerHTML = '<option value="">Todas las categorías</option>' + sel(cache.cats.map(function (c) { return [c.id, c.name]; }), cur);
      renderProducts();
    }).catch(fail);
  }
  function productForm(p) {
    var isNew = !p; p = p || { category: cache.cats[0] && cache.cats[0].id, input: "none", active: true, featured: false };
    openDlg(isNew ? "Nuevo producto" : "Editar producto",
      '<div class="form-grid">' +
      '<div class="field full"><label for="f-name">Nombre</label><input class="input" id="f-name" maxlength="80" value="' + esc(p.name || "") + '" /></div>' +
      '<div class="field"><label for="f-id">ID (para el enlace)</label><input class="input" id="f-id" maxlength="40" value="' + esc(p.id || "") + '"' + (isNew ? "" : " disabled") + ' placeholder="ej: ff-5000" /></div>' +
      '<div class="field"><label for="f-cat">Categoría</label><select class="select" id="f-cat">' + sel(cache.cats.map(function (c) { return [c.id, c.name]; }), p.category) + "</select></div>" +
      '<div class="field"><label for="f-price">Precio</label><input class="input" id="f-price" type="number" min="1" step="1" value="' + (p.price || "") + '" /></div>' +
      '<div class="field"><label for="f-old">Precio anterior (opcional)</label><input class="input" id="f-old" type="number" min="1" step="1" value="' + (p.oldPrice || "") + '" /></div>' +
      '<div class="field"><label for="f-input">Dato que pedimos al cliente</label><select class="select" id="f-input">' + sel(INPUT_OPTS, p.input || "none") + "</select></div>" +
      '<div class="field"><label for="f-badge">Etiqueta (opcional)</label><input class="input" id="f-badge" maxlength="20" value="' + esc(p.badge || "") + '" placeholder="Ej: Nuevo" /></div>' +
      '<div class="field full"><label for="f-desc">Descripción corta</label><input class="input" id="f-desc" maxlength="200" value="' + esc(p.description || "") + '" /></div>' +
      '<div class="field"><label for="f-order">Orden</label><input class="input" id="f-order" type="number" min="0" value="' + (p.order == null ? cache.products.length + 1 : p.order) + '" /></div>' +
      '<div class="field"><label class="check"><input type="checkbox" id="f-feat"' + (p.featured ? " checked" : "") + " /><span>Destacado en la portada</span></label>" +
      '<label class="check"><input type="checkbox" id="f-active"' + (p.active !== false ? " checked" : "") + " /><span>Visible en la tienda</span></label></div></div>",
      '<button type="button" class="btn btn-outline" data-close>Cancelar</button><button type="button" class="btn btn-primary" id="f-save" data-label="' + (isNew ? "Crear producto" : "Guardar cambios") + '">' + (isNew ? "Crear producto" : "Guardar cambios") + "</button>", true);
    $("#f-save").addEventListener("click", function () {
      var b = this, body = {
        id: $("#f-id").value.trim(), name: $("#f-name").value, category: $("#f-cat").value, price: $("#f-price").value === "" ? NaN : Number($("#f-price").value),
        oldPrice: $("#f-old").value === "" ? null : Number($("#f-old").value), input: $("#f-input").value, badge: $("#f-badge").value,
        description: $("#f-desc").value, order: Number($("#f-order").value), featured: $("#f-feat").checked, active: $("#f-active").checked,
      };
      saving(b, true);
      (isNew ? api("/products", "POST", body) : api("/products/" + encodeURIComponent(p.id), "PUT", body)).then(function () {
        dlg.close(); ZY.toast(isNew ? "Producto creado" : "Producto guardado", "ok"); return loadProducts();
      }).catch(function (e) { saving(b, false); dlgError(e.message); });
    });
  }

  /* ───── Categorías ───── */
  function loadCategories() {
    return ensureCatalog().then(function () {
      var gname = {}; cache.groups.forEach(function (g) { gname[g.id] = g.name; });
      $("#c-body").innerHTML = cache.cats.map(function (c) {
        return '<tr><td><div class="name' + (c.active === false ? " off" : "") + '">' + tileFor(c) + "<span>" + esc(c.name) + "<small>" + esc(c.id) + "</small></span></div></td><td>" + esc(gname[c.group] || c.group) + "</td><td>" + c.count + "</td><td>" + (c.order || 0) + "</td>" +
          '<td><label class="switch"><input type="checkbox" data-toggle-cat="' + esc(c.id) + '"' + (c.active !== false ? " checked" : "") + ' aria-label="Visible: ' + esc(c.name) + '" /><i></i></label></td>' +
          '<td class="actions"><button type="button" class="icon-btn" data-edit-cat="' + esc(c.id) + '" aria-label="Editar ' + esc(c.name) + '">' + ZY.icon("pencil") + '</button><button type="button" class="icon-btn" data-del-cat="' + esc(c.id) + '" aria-label="Eliminar ' + esc(c.name) + '">' + ZY.icon("trash-2") + "</button></td></tr>";
      }).join("");
      ZY.paint($("#c-body"));
    }).catch(fail);
  }
  function catForm(c) {
    var isNew = !c; c = c || { group: "games", glyph: "gamepad", color: "#3646ff", active: true };
    openDlg(isNew ? "Nueva categoría" : "Editar categoría",
      '<div class="form-grid">' +
      '<div class="field"><label for="k-name">Nombre</label><input class="input" id="k-name" maxlength="40" value="' + esc(c.name || "") + '" /></div>' +
      '<div class="field"><label for="k-id">ID</label><input class="input" id="k-id" maxlength="40" value="' + esc(c.id || "") + '"' + (isNew ? "" : " disabled") + ' placeholder="ej: valorant" /></div>' +
      '<div class="field"><label for="k-group">Grupo</label><select class="select" id="k-group">' + sel(cache.groups.map(function (g) { return [g.id, g.name]; }), c.group) + "</select></div>" +
      '<div class="field"><label for="k-order">Orden</label><input class="input" id="k-order" type="number" min="0" value="' + (c.order == null ? cache.cats.length + 1 : c.order) + '" /></div>' +
      '<div class="field"><label for="k-color">Color de la marca</label><div class="color-row"><input type="color" id="k-color" value="' + esc(c.color) + '" aria-label="Color" /><span class="muted" id="k-hex">' + esc(c.color) + "</span></div></div>" +
      '<div class="field"><label class="check"><input type="checkbox" id="k-active"' + (c.active !== false ? " checked" : "") + " /><span>Visible en la tienda</span></label></div>" +
      '<div class="field full"><label>Icono</label><div class="glyphs" role="radiogroup" aria-label="Icono">' + GLYPHS.map(function (g) {
        return '<label><input type="radio" name="glyph" value="' + g + '"' + (g === c.glyph ? " checked" : "") + ' aria-label="' + g + '" /><span class="tile" data-tile="' + esc(c.color) + '"><svg class="glyph" aria-hidden="true"><use href="/assets/icons/sprite.svg#' + g + '"/></svg></span></label>';
      }).join("") + "</div></div></div>",
      '<button type="button" class="btn btn-outline" data-close>Cancelar</button><button type="button" class="btn btn-primary" id="k-save" data-label="' + (isNew ? "Crear categoría" : "Guardar cambios") + '">' + (isNew ? "Crear categoría" : "Guardar cambios") + "</button>");
    $("#k-color").addEventListener("input", function () {
      $("#k-hex").textContent = this.value;
      ZY.$$(".glyphs .tile").forEach(function (t) { t.style.setProperty("--tile", $("#k-color").value); });
    });
    $("#k-save").addEventListener("click", function () {
      var b = this, g = $("input[name=glyph]:checked");
      var body = { id: $("#k-id").value.trim(), name: $("#k-name").value, group: $("#k-group").value, glyph: g ? g.value : "gamepad", color: $("#k-color").value, order: Number($("#k-order").value), active: $("#k-active").checked };
      saving(b, true);
      (isNew ? api("/categories", "POST", body) : api("/categories/" + encodeURIComponent(c.id), "PUT", body)).then(function () {
        dlg.close(); ZY.toast("Categoría guardada", "ok"); return loadCategories();
      }).catch(function (e) { saving(b, false); dlgError(e.message); });
    });
  }

  /* ───── Usuarios y actividad ───── */
  var me = null;
  function loadUsers() {
    return api("/users").then(function (d) {
      $("#u-body").innerHTML = d.users.map(function (u) {
        var self = me && u.id === me.id;
        return "<tr><td><strong>" + esc(u.name) + "</strong></td><td>" + esc(u.email) + "</td><td>" + u.orders + "</td><td>" + ZY.date(u.createdAt) + '</td><td><span class="status ' + (u.role === "admin" ? "processing" : "pending") + '">' + (u.role === "admin" ? "Administrador" : "Cliente") + "</span></td>" +
          '<td class="actions">' + (self ? '<span class="muted">Vos</span>' : '<button type="button" class="btn btn-outline btn-sm" data-role="' + esc(u.id) + '" data-to="' + (u.role === "admin" ? "user" : "admin") + '" data-name="' + esc(u.email) + '">' + (u.role === "admin" ? "Quitar admin" : "Hacer admin") + "</button>") + "</td></tr>";
      }).join("");
    }).catch(fail);
  }
  function loadAudit() {
    return api("/audit").then(function (d) {
      $("#a-body").innerHTML = d.audit.length ? d.audit.map(function (a) {
        return "<tr><td>" + ZY.date(a.at) + "</td><td>" + esc(a.by) + "</td><td>" + esc(a.action) + "</td><td>" + esc(a.detail) + "</td></tr>";
      }).join("") : '<tr><td colspan="4" class="empty-row">Todavía no hay actividad.</td></tr>';
    }).catch(fail);
  }

  var loaders = {
    resumen: loadStats,
    pedidos: function () { return loadOrders(true); },
    productos: loadProducts, categorias: loadCategories, usuarios: loadUsers, actividad: loadAudit,
  };

  /* ───── Eventos ───── */
  function confirmDlg(title, text, label, onOk) {
    openDlg(title, "<p>" + esc(text) + "</p>", '<button type="button" class="btn btn-outline" data-close>Cancelar</button><button type="button" class="btn btn-danger" id="ok" data-label="' + esc(label) + '">' + esc(label) + "</button>");
    $("#ok").addEventListener("click", function () {
      var b = this; saving(b, true);
      onOk().then(function () { dlg.close(); }).catch(function (e) { saving(b, false); dlgError(e.message); });
    });
  }

  function bind() {
    document.addEventListener("click", function (e) {
      var t;
      if ((t = e.target.closest("[data-order]"))) return openOrder(t.getAttribute("data-order"));
      if ((t = e.target.closest("[data-copy]"))) {
        return navigator.clipboard.writeText(t.getAttribute("data-copy")).then(function () { ZY.toast("Copiado", "ok"); }, function () { ZY.toast("No se pudo copiar", "error"); });
      }
      if (e.target.closest("#p-new")) return productForm(null);
      if ((t = e.target.closest("[data-edit-product]"))) return productForm(cache.products.filter(function (p) { return p.id === t.getAttribute("data-edit-product"); })[0]);
      if ((t = e.target.closest("[data-del-product]"))) {
        var pid = t.getAttribute("data-del-product");
        return confirmDlg("Eliminar producto", "Se elimina «" + pid + "» del catálogo. Los pedidos anteriores no cambian. Si solo querés ocultarlo, usá el interruptor «Visible».", "Eliminar", function () {
          return api("/products/" + encodeURIComponent(pid), "DELETE").then(function () { ZY.toast("Producto eliminado", "ok"); return loadProducts(); });
        });
      }
      if (e.target.closest("#c-new")) return catForm(null);
      if ((t = e.target.closest("[data-edit-cat]"))) return catForm(catOf(t.getAttribute("data-edit-cat")));
      if ((t = e.target.closest("[data-del-cat]"))) {
        var cid = t.getAttribute("data-del-cat");
        return confirmDlg("Eliminar categoría", "Se elimina la categoría «" + cid + "». Solo se puede si no tiene productos.", "Eliminar", function () {
          return api("/categories/" + encodeURIComponent(cid), "DELETE").then(function () { ZY.toast("Categoría eliminada", "ok"); return loadCategories(); });
        });
      }
      if ((t = e.target.closest("[data-role]"))) {
        var to = t.getAttribute("data-to"), who = t.getAttribute("data-name");
        return confirmDlg(to === "admin" ? "Dar acceso de administrador" : "Quitar acceso de administrador",
          (to === "admin" ? "Vas a darle control total del panel a " : "Vas a quitarle el acceso al panel a ") + who + ".", "Confirmar", function () {
          return api("/users/" + encodeURIComponent(t.getAttribute("data-role")), "PATCH", { role: to }).then(function () { ZY.toast("Rol actualizado", "ok"); return loadUsers(); });
        });
      }
      if (e.target.closest("#o-more")) loadOrders(false);
    });
    document.addEventListener("change", function (e) {
      var t;
      if ((t = e.target.closest("[data-toggle-product]"))) {
        var p = cache.products.filter(function (x) { return x.id === t.getAttribute("data-toggle-product"); })[0];
        api("/products/" + encodeURIComponent(p.id), "PUT", Object.assign({}, p, { active: t.checked })).then(function (d) {
          Object.assign(p, d.product); renderProducts(); ZY.toast(t.checked ? "Visible en la tienda" : "Oculto de la tienda", "ok");
        }).catch(function (er) { t.checked = !t.checked; fail(er); });
      }
      if ((t = e.target.closest("[data-toggle-cat]"))) {
        var c = catOf(t.getAttribute("data-toggle-cat"));
        api("/categories/" + encodeURIComponent(c.id), "PUT", Object.assign({}, c, { active: t.checked })).then(function () {
          c.active = t.checked; loadCategories(); ZY.toast(t.checked ? "Categoría visible" : "Categoría oculta", "ok");
        }).catch(function (er) { t.checked = !t.checked; fail(er); });
      }
    });
    $("#o-q").addEventListener("input", debounce(function () { loadOrders(true); }, 250));
    $("#o-status").addEventListener("change", function () { loadOrders(true); });
    $("#p-q").addEventListener("input", debounce(renderProducts, 120));
    $("#p-cat").addEventListener("change", renderProducts);
    $("#adm-logout").addEventListener("click", function () { ZY.logout(); });
    window.addEventListener("hashchange", route);
  }

  ZY.ready(function () {
    ZY.me().then(function (u) {
      var gate = $("#gate");
      if (!u) {
        gate.innerHTML = ZY.icon("user", "ico-lg") + '<h3>Iniciá sesión para entrar al panel</h3><p>Necesitás una cuenta de administrador.</p><div class="row"><a class="btn btn-primary" href="/login?next=/admin">Entrar</a></div>';
        return;
      }
      if (u.role !== "admin") {
        gate.innerHTML = ZY.icon("shield-check", "ico-lg") + "<h3>Tu cuenta no tiene acceso al panel</h3><p>Si deberías tenerlo, pedile a un administrador que te dé el rol.</p>" + '<div class="row"><a class="btn btn-primary" href="/">Volver a la tienda</a></div>';
        return;
      }
      me = u;
      gate.hidden = true; $("#adm-body").hidden = false;
      bind(); route();
      api("/stats").then(function (s) { var n = $("#nav-pending"); n.hidden = !s.byStatus.pending; n.textContent = s.byStatus.pending; }).catch(function () {});
    });
  });
})();
