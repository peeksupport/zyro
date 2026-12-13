/* Zyro Store — búsqueda compartida (navegador y servidor usan este mismo archivo) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ZyroMatch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Apodos comunes que la gente escribe en vez del nombre completo.
  var ALIASES = {
    ff: "free fire", freefire: "free fire", garena: "free fire",
    cod: "cod mobile", codm: "cod mobile", cp: "cod mobile", warzone: "cod mobile",
    bs: "blood strike", bloodstrike: "blood strike",
    rbx: "roblox", robux: "roblox",
    mc: "minecraft", minecraf: "minecraft",
    psn: "playstation", ps: "playstation", ps4: "playstation", ps5: "playstation",
    gp: "play store", googleplay: "play store", google: "play store", android: "play store",
    switch: "nintendo", eshop: "nintendo",
    saldo: "tigo", celular: "tigo", recarga: "tigo",
    diamantes: "diamantes", gift: "gift", giftcard: "gift", giftcards: "gift"
  };

  function norm(s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function tokens(q) {
    var out = [];
    norm(q).split(" ").forEach(function (w) {
      if (!w) return;
      var a = ALIASES[w];
      (a ? a.split(" ") : [w]).forEach(function (x) { out.push(x); });
    });
    return out;
  }

  // Distancia de edición con corte temprano (tolera 1 error de tipeo).
  function within1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  function fuzzyWord(tok, text) {
    if (tok.length < 5) return false;
    var words = text.split(" ");
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w.length >= 4 && (within1(tok, w) || within1(tok, w.slice(0, tok.length)))) return true;
    }
    return false;
  }

  function scoreProduct(p, catName, toks) {
    var name = norm(p.name), cat = norm(catName), desc = norm(p.description);
    var total = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], s = 0;
      if (name.split(" ").some(function (w) { return w.indexOf(t) === 0; })) s = 10;
      else if (name.indexOf(t) !== -1) s = 7;
      else if (cat.indexOf(t) !== -1) s = 6;
      else if (desc.indexOf(t) !== -1) s = 2;
      else if (fuzzyWord(t, name) || fuzzyWord(t, cat)) s = 3;
      if (!s) return 0;
      total += s;
    }
    if (toks.length && name.indexOf(toks[0]) === 0) total += 4;
    return total;
  }

  // Devuelve productos ordenados por relevancia. Sin consulta: todos, tal cual.
  function searchProducts(products, categories, q) {
    var toks = tokens(q);
    if (!toks.length) return products.slice();
    var names = {};
    (categories || []).forEach(function (c) { names[c.id] = c.name + " " + (c.groupName || ""); });
    return products
      .map(function (p) { return { p: p, s: scoreProduct(p, names[p.category] || "", toks) }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s || (a.p.order || 0) - (b.p.order || 0); })
      .map(function (x) { return x.p; });
  }

  function searchCategories(categories, q) {
    var toks = tokens(q);
    if (!toks.length) return [];
    return categories.filter(function (c) {
      var n = norm(c.name + " " + (c.groupName || ""));
      return toks.every(function (t) { return n.indexOf(t) !== -1 || fuzzyWord(t, n); });
    });
  }

  return { norm: norm, tokens: tokens, searchProducts: searchProducts, searchCategories: searchCategories };
});
