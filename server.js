"use strict";
/**
 * Zyro Store — servidor sin dependencias (solo Node 18+).
 *
 * Seguridad en una línea: solo se sirve /public (nunca data/ ni server.js),
 * sesión en cookie HttpOnly, rol verificado contra la base en cada request,
 * CSRF por Origin + JSON obligatorio, límites de intentos por IP y por correo.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Match = require("./public/js/match.js");

/* ───────────── Configuración ───────────── */
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const SEED_DIR = path.join(ROOT, "data");
const DATA = path.resolve(process.env.DATA_DIR || SEED_DIR);
const isProd = process.env.NODE_ENV === "production";
const TRUST_PROXY = process.env.TRUST_PROXY === "1" || (isProd && !!process.env.RENDER);
const COOKIE = isProd ? "__Host-zyro" : "zyro";
const TOKEN_TTL = 8 * 3600; // segundos

let JWT_SECRET = process.env.JWT_SECRET || "";
if (!JWT_SECRET) {
  if (isProd) {
    console.error("FATAL: falta JWT_SECRET (mínimo 32 caracteres) en producción.");
    process.exit(1);
  }
  JWT_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("[aviso] JWT_SECRET no definido: las sesiones se pierden al reiniciar (solo desarrollo).");
} else if (isProd && JWT_SECRET.length < 32) {
  console.error("FATAL: JWT_SECRET demasiado corto (mínimo 32 caracteres).");
  process.exit(1);
}

const GROUPS = [
  { id: "games", name: "Juegos" },
  { id: "giftcards", name: "Gift cards" },
  { id: "topups", name: "Recargas" },
];
const INPUTS = {
  none: { label: "", test: () => true },
  player_id: { label: "ID de jugador", test: (v) => /^[A-Za-z0-9._#-]{3,40}$/.test(v) },
  roblox_user: { label: "Usuario de Roblox", test: (v) => /^[A-Za-z0-9_]{3,20}$/.test(v) },
  email: { label: "Correo de la cuenta", test: (v) => v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
  phone: { label: "Número de teléfono", test: (v) => /^\+?[0-9 ]{7,16}$/.test(v) },
};
const STATUSES = ["pending", "processing", "completed", "cancelled"];

/* ───────────── "Base de datos" JSON en memoria ───────────── */
fs.mkdirSync(DATA, { recursive: true });
const FILES = ["users", "orders", "products", "categories", "audit"];
const db = {};

function load(name) {
  const target = path.join(DATA, name + ".json");
  if (!fs.existsSync(target)) {
    const seed = path.join(SEED_DIR, name + ".json");
    if (seed !== target && fs.existsSync(seed) && (name === "products" || name === "categories")) {
      fs.copyFileSync(seed, target);
    } else {
      fs.writeFileSync(target, "[]");
    }
  }
  try {
    const v = JSON.parse(fs.readFileSync(target, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch (e) {
    console.error("No se pudo leer " + name + ".json — se renombra y se empieza vacío:", e.message);
    fs.renameSync(target, target + ".corrupto-" + Date.now());
    return [];
  }
}
FILES.forEach((n) => (db[n] = load(n)));

function save(name) {
  const p = path.join(DATA, name + ".json");
  const tmp = p + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db[name], null, 2), { mode: 0o600 });
  fs.renameSync(tmp, p);
}

function audit(actor, action, detail) {
  db.audit.unshift({ at: new Date().toISOString(), by: actor.email, action, detail: String(detail || "").slice(0, 200) });
  if (db.audit.length > 500) db.audit.length = 500;
  save("audit");
}

/* ───────────── Utilidades ───────────── */
function clean(s, max) {
  // Quita caracteres de control y recorta. Se guarda tal cual: el escape se hace al mostrar.
  return String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max || 200);
}
function isInt(n) {
  return Number.isInteger(n) && Number.isSafeInteger(n);
}
function uuid() {
  return crypto.randomUUID();
}
function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

const scryptP = (pw, salt, N) =>
  new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: N, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const N = 16384;
  const k = await scryptP(pw, salt, N);
  return ["scrypt", N, salt.toString("hex"), k.toString("hex")].join("$");
}
async function verifyPassword(pw, stored) {
  try {
    const parts = String(stored).split("$");
    if (parts[0] !== "scrypt") return false;
    const k = await scryptP(pw, Buffer.from(parts[2], "hex"), Number(parts[1]));
    const want = Buffer.from(parts[3], "hex");
    return k.length === want.length && crypto.timingSafeEqual(k, want);
  } catch (e) {
    return false;
  }
}
let DUMMY_HASH = null; // para igualar tiempos cuando el correo no existe
hashPassword("dummy-password-for-timing").then((h) => (DUMMY_HASH = h));

const COMMON = new Set(["1234567890", "password12", "contrasena1", "qwertyuiop", "1q2w3e4r5t", "0123456789", "passw0rd12"]);
function passwordProblem(pw, email) {
  if (pw.length < 10) return "La contraseña debe tener al menos 10 caracteres";
  if (pw.length > 128) return "La contraseña es demasiado larga (máximo 128)";
  if (COMMON.has(pw.toLowerCase()) || /^(.)\1+$/.test(pw)) return "Elegí una contraseña menos común";
  if (email && pw.toLowerCase() === email.toLowerCase()) return "La contraseña no puede ser tu correo";
  return "";
}

/* ───────────── Sesión (JWT HS256 en cookie HttpOnly) ───────────── */
const b64u = (x) => Buffer.from(x).toString("base64url");
function signToken(user) {
  const h = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const b = b64u(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL }));
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(h + "." + b).digest("base64url");
  return h + "." + b + "." + sig;
}
function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const expect = crypto.createHmac("sha256", JWT_SECRET).update(parts[0] + "." + parts[1]).digest();
  let got;
  try {
    got = Buffer.from(parts[2], "base64url");
  } catch (e) {
    return null;
  }
  if (got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch (e) {
    return null;
  }
}
function parseCookies(h) {
  const out = {};
  String(h || "").split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i < 1) return;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch (e) {}
  });
  return out;
}
function setSession(res, user) {
  res.setHeader(
    "Set-Cookie",
    COOKIE + "=" + signToken(user) + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + TOKEN_TTL + (isProd ? "; Secure" : "")
  );
}
function clearSession(res) {
  res.setHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" + (isProd ? "; Secure" : ""));
}
// El usuario SIEMPRE se lee de la base: si lo bajan de admin o lo borran, el efecto es inmediato.
function currentUser(req) {
  const t = verifyToken(parseCookies(req.headers.cookie)[COOKIE]);
  if (!t) return null;
  return db.users.find((u) => u.id === t.sub) || null;
}

/* ───────────── Límite de intentos ───────────── */
const buckets = new Map();
function hit(key, max, windowMs) {
  const now = Date.now();
  let e = buckets.get(key);
  if (!e || now > e.reset) {
    e = { n: 0, reset: now + windowMs };
    buckets.set(key, e);
  }
  e.n++;
  return e.n <= max;
}
function peek(key, max) {
  const e = buckets.get(key);
  return !e || Date.now() > e.reset || e.n < max;
}
setInterval(() => {
  const now = Date.now();
  buckets.forEach((v, k) => now > v.reset && buckets.delete(k));
}, 60000).unref();

function clientIp(req) {
  if (TRUST_PROXY) {
    const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (xf) return xf;
  }
  return req.socket.remoteAddress || "unknown";
}

/* ───────────── Respuestas ───────────── */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function baseHeaders(res) {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  if (isProd) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  baseHeaders(res);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}
const fail = (res, code, msg) => sendJson(res, code, { error: msg });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        const v = JSON.parse(raw);
        resolve(v && typeof v === "object" && !Array.isArray(v) ? v : {});
      } catch (e) {
        reject(new Error("bad json"));
      }
    });
    req.on("error", reject);
  });
}

/* ───────────── Catálogo ───────────── */
function publicCategories() {
  const gname = {};
  GROUPS.forEach((g) => (gname[g.id] = g.name));
  const counts = {};
  db.products.forEach((p) => p.active !== false && (counts[p.category] = (counts[p.category] || 0) + 1));
  return db.categories
    .filter((c) => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((c) => Object.assign({}, c, { groupName: gname[c.group] || "", count: counts[c.id] || 0 }));
}
function publicProduct(p) {
  return {
    id: p.id, name: p.name, category: p.category, price: p.price, oldPrice: p.oldPrice || null,
    description: p.description || "", input: p.input || "none", inputLabel: INPUTS[p.input || "none"].label,
    badge: p.badge || "", featured: !!p.featured, order: p.order || 0,
  };
}
function activeProducts() {
  const live = new Set(db.categories.filter((c) => c.active !== false).map((c) => c.id));
  return db.products.filter((p) => p.active !== false && live.has(p.category)).sort((a, b) => (a.order || 0) - (b.order || 0));
}

/* ───────────── Validación de productos/categorías (admin) ───────────── */
function validateProduct(b, existing) {
  const out = {};
  const id = existing ? existing.id : clean(b.id, 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) return { error: "ID inválido (usá minúsculas, números y guiones)" };
  out.id = id;
  out.name = clean(b.name, 80);
  if (out.name.length < 2) return { error: "El nombre es obligatorio" };
  out.category = clean(b.category, 40);
  if (!db.categories.some((c) => c.id === out.category)) return { error: "Categoría inexistente" };
  out.price = Number(b.price);
  if (!isInt(out.price) || out.price < 1 || out.price > 10000000) return { error: "Precio inválido (entero entre 1 y 10.000.000)" };
  if (b.oldPrice === "" || b.oldPrice == null) out.oldPrice = null;
  else {
    out.oldPrice = Number(b.oldPrice);
    if (!isInt(out.oldPrice) || out.oldPrice <= out.price) return { error: "El precio anterior debe ser mayor al actual" };
  }
  out.description = clean(b.description, 200);
  out.input = clean(b.input || "none", 20);
  if (!INPUTS[out.input]) return { error: "Tipo de dato a pedir inválido" };
  out.badge = clean(b.badge, 20);
  out.featured = !!b.featured;
  out.active = b.active !== false;
  const ord = Number(b.order);
  out.order = isInt(ord) && ord >= 0 && ord < 100000 ? ord : existing ? existing.order || 0 : db.products.length + 1;
  return { value: out };
}
function validateCategory(b, existing) {
  const out = {};
  const id = existing ? existing.id : clean(b.id, 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) return { error: "ID inválido (usá minúsculas, números y guiones)" };
  out.id = id;
  out.name = clean(b.name, 40);
  if (out.name.length < 2) return { error: "El nombre es obligatorio" };
  out.group = clean(b.group, 20);
  if (!GROUPS.some((g) => g.id === out.group)) return { error: "Grupo inválido" };
  out.glyph = /^[a-z0-9-]{2,30}$/.test(String(b.glyph || "")) ? b.glyph : "gamepad";
  out.color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || "")) ? b.color : "#3b4bff";
  const ord = Number(b.order);
  out.order = isInt(ord) && ord >= 0 && ord < 100000 ? ord : existing ? existing.order || 0 : db.categories.length + 1;
  out.active = b.active !== false;
  return { value: out };
}

/* ───────────── API ───────────── */
function seedAdmin() {
  const email = clean(process.env.ADMIN_EMAIL, 120).toLowerCase();
  const pw = String(process.env.ADMIN_PASSWORD || "");
  if (!email || !pw) {
    if (!db.users.some((u) => u.role === "admin")) {
      console.warn(
        isProd
          ? "[aviso] No hay administrador. Definí ADMIN_EMAIL y ADMIN_PASSWORD para crearlo al iniciar."
          : "[dev] Sin admin: el primer usuario que se registre será administrador (solo fuera de producción)."
      );
    }
    return;
  }
  const bad = passwordProblem(pw, email);
  if (bad) return console.error("[aviso] ADMIN_PASSWORD no es válida: " + bad);
  const found = db.users.find((u) => u.email === email);
  if (found) {
    if (found.role !== "admin") {
      found.role = "admin";
      save("users");
    }
    return;
  }
  hashPassword(pw).then((passwordHash) => {
    db.users.push({ id: uuid(), email, name: "Administrador", passwordHash, role: "admin", createdAt: new Date().toISOString() });
    save("users");
    console.log("Administrador creado: " + email);
  });
}

async function handleApi(req, res, pathname, query) {
  const ip = clientIp(req);
  if (!hit("api:" + ip, 300, 60000)) return fail(res, 429, "Demasiadas solicitudes. Probá en un minuto.");
  const method = req.method;

  // CSRF: en métodos que modifican, el Origin (si viene) debe ser este mismo sitio y el cuerpo debe ser JSON.
  if (method !== "GET" && method !== "HEAD") {
    const origin = req.headers.origin;
    if (origin) {
      let host = "";
      try {
        host = new URL(origin).host;
      } catch (e) {}
      if (host !== req.headers.host) return fail(res, 403, "Origen no permitido");
    }
    const ct = String(req.headers["content-type"] || "");
    if (Number(req.headers["content-length"] || 0) > 0 && !/^application\/json/i.test(ct)) {
      return fail(res, 415, "Content-Type debe ser application/json");
    }
  }

  const body = async (limit) => {
    try {
      return await readBody(req, limit || 16384);
    } catch (e) {
      fail(res, 400, "Solicitud inválida");
      return null;
    }
  };
  const needUser = () => {
    const u = currentUser(req);
    if (!u) fail(res, 401, "Iniciá sesión para continuar");
    return u;
  };
  const needAdmin = () => {
    const u = currentUser(req);
    if (!u) {
      fail(res, 401, "Iniciá sesión para continuar");
      return null;
    }
    if (u.role !== "admin") {
      fail(res, 403, "Solo administradores");
      return null;
    }
    return u;
  };

  /* — público — */
  if (pathname === "/api/health" && method === "GET") return sendJson(res, 200, { ok: true });

  if (pathname === "/api/catalog" && method === "GET") {
    return sendJson(res, 200, { groups: GROUPS, categories: publicCategories(), products: activeProducts().map(publicProduct) });
  }

  if (pathname === "/api/products" && method === "GET") {
    const cats = publicCategories();
    let list = activeProducts();
    if (query.category) list = list.filter((p) => p.category === query.category);
    if (query.group) {
      const ids = new Set(cats.filter((c) => c.group === query.group).map((c) => c.id));
      list = list.filter((p) => ids.has(p.category));
    }
    if (query.q) list = Match.searchProducts(list, cats, String(query.q).slice(0, 80));
    else if (query.sort === "price-asc") list.sort((a, b) => a.price - b.price);
    else if (query.sort === "price-desc") list.sort((a, b) => b.price - a.price);
    return sendJson(res, 200, { products: list.map(publicProduct) });
  }

  if (pathname.startsWith("/api/products/") && method === "GET") {
    const id = decodeURIComponent(pathname.slice(14));
    const p = activeProducts().find((x) => x.id === id);
    if (!p) return fail(res, 404, "Producto no encontrado");
    return sendJson(res, 200, { product: publicProduct(p) });
  }

  /* — cuenta — */
  if (pathname === "/api/auth/register" && method === "POST") {
    if (!hit("auth:" + ip, 12, 15 * 60000)) return fail(res, 429, "Demasiados intentos. Esperá unos minutos.");
    const b = await body(4096);
    if (!b) return;
    const email = clean(b.email, 120).toLowerCase();
    const name = clean(b.name, 60);
    const password = typeof b.password === "string" ? b.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Correo inválido");
    if (name.length < 2) return fail(res, 400, "Escribí tu nombre");
    const bad = passwordProblem(password, email);
    if (bad) return fail(res, 400, bad);
    if (db.users.some((u) => u.email === email)) return fail(res, 409, "Ese correo ya tiene una cuenta");
    const devFirstAdmin = !isProd && db.users.length === 0 && !process.env.ADMIN_EMAIL;
    const user = {
      id: uuid(), email, name, passwordHash: await hashPassword(password),
      role: devFirstAdmin ? "admin" : "user", createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    save("users");
    setSession(res, user);
    return sendJson(res, 201, { user: publicUser(user) });
  }

  if (pathname === "/api/auth/login" && method === "POST") {
    if (!peek("auth:" + ip, 20)) return fail(res, 429, "Demasiados intentos. Esperá unos minutos.");
    const b = await body(4096);
    if (!b) return;
    const email = clean(b.email, 120).toLowerCase();
    const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
    const emailKey = "login:" + email;
    if (!peek(emailKey, 8)) return fail(res, 429, "Demasiados intentos con este correo. Esperá unos minutos.");
    const user = db.users.find((u) => u.email === email);
    const ok = await verifyPassword(password, user ? user.passwordHash : DUMMY_HASH || "x");
    if (!user || !ok) {
      hit("auth:" + ip, 20, 15 * 60000);
      hit(emailKey, 8, 15 * 60000);
      return fail(res, 401, "Correo o contraseña incorrectos");
    }
    buckets.delete(emailKey);
    setSession(res, user);
    return sendJson(res, 200, { user: publicUser(user) });
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    clearSession(res);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/auth/me" && method === "GET") {
    const u = currentUser(req);
    return sendJson(res, 200, { user: u ? publicUser(u) : null });
  }

  /* — pedidos del cliente — */
  if (pathname === "/api/orders" && method === "POST") {
    const u = needUser();
    if (!u) return;
    if (!hit("order:" + u.id, 10, 10 * 60000)) return fail(res, 429, "Estás creando pedidos muy rápido. Esperá unos minutos.");
    const b = await body();
    if (!b) return;
    const items = Array.isArray(b.items) ? b.items.slice(0, 20) : [];
    if (!items.length) return fail(res, 400, "El carrito está vacío");
    const live = activeProducts();
    const lines = [];
    const seen = new Set();
    let total = 0;
    for (const it of items) {
      const prod = live.find((p) => p.id === it.id);
      if (!prod) return fail(res, 400, "Un producto del carrito ya no está disponible. Actualizá el carrito.");
      if (seen.has(prod.id)) return fail(res, 400, "Producto repetido en el carrito");
      seen.add(prod.id);
      const qty = Number(it.qty);
      if (!isInt(qty) || qty < 1 || qty > 10) return fail(res, 400, "Cantidad inválida (1 a 10)");
      const type = prod.input || "none";
      let value = "";
      if (type !== "none") {
        value = clean(it.value, 60);
        if (!INPUTS[type].test(value)) return fail(res, 400, "Revisá el dato de «" + prod.name + "»: " + INPUTS[type].label);
      }
      lines.push({ id: prod.id, name: prod.name, price: prod.price, qty, input: type === "none" ? null : { type, label: INPUTS[type].label, value } });
      total += prod.price * qty;
    }
    const order = {
      id: "ZY-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
      userId: u.id, userEmail: u.email, userName: u.name,
      items: lines, total, status: "pending", note: "",
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    save("orders");
    return sendJson(res, 201, { order });
  }

  if (pathname === "/api/orders/mine" && method === "GET") {
    const u = needUser();
    if (!u) return;
    const orders = db.orders.filter((o) => o.userId === u.id).slice(0, 100);
    return sendJson(res, 200, { orders });
  }

  /* — administración — */
  if (pathname.startsWith("/api/admin/")) {
    const admin = needAdmin();
    if (!admin) return;
    const rest = pathname.slice(11);

    if (rest === "stats" && method === "GET") {
      const days = 14;
      const series = [];
      const idx = {};
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        idx[d] = series.length;
        series.push({ date: d, orders: 0, revenue: 0 });
      }
      const byStatus = { pending: 0, processing: 0, completed: 0, cancelled: 0 };
      const top = {};
      let revenue = 0;
      db.orders.forEach((o) => {
        byStatus[o.status] = (byStatus[o.status] || 0) + 1;
        const d = (o.createdAt || "").slice(0, 10);
        if (d in idx) {
          series[idx[d]].orders++;
          if (o.status === "completed") series[idx[d]].revenue += o.total;
        }
        if (o.status === "completed") {
          revenue += o.total;
          o.items.forEach((l) => (top[l.name] = (top[l.name] || 0) + l.qty));
        }
      });
      return sendJson(res, 200, {
        ordersTotal: db.orders.length, users: db.users.length, products: db.products.length, revenue, byStatus, series,
        top: Object.keys(top).map((n) => ({ name: n, qty: top[n] })).sort((a, b) => b.qty - a.qty).slice(0, 5),
      });
    }

    if (rest === "orders" && method === "GET") {
      const q = clean(query.q, 60).toLowerCase();
      let list = db.orders;
      if (STATUSES.includes(query.status)) list = list.filter((o) => o.status === query.status);
      if (q) list = list.filter((o) => (o.id + " " + o.userEmail + " " + o.userName + " " + o.items.map((i) => i.name + " " + (i.input ? i.input.value : "")).join(" ")).toLowerCase().includes(q));
      const limit = Math.min(Math.max(parseInt(query.limit, 10) || 50, 1), 200);
      const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
      return sendJson(res, 200, { orders: list.slice(offset, offset + limit), total: list.length });
    }

    if (rest.startsWith("orders/") && method === "PATCH") {
      const id = decodeURIComponent(rest.slice(7));
      const b = await body(4096);
      if (!b) return;
      const o = db.orders.find((x) => x.id === id);
      if (!o) return fail(res, 404, "Pedido no encontrado");
      if (b.status !== undefined) {
        if (!STATUSES.includes(b.status)) return fail(res, 400, "Estado inválido");
        o.status = b.status;
      }
      if (b.note !== undefined) o.note = clean(b.note, 500);
      o.updatedAt = new Date().toISOString();
      save("orders");
      audit(admin, "pedido", id + " → " + o.status);
      return sendJson(res, 200, { order: o });
    }

    if (rest === "products" && method === "GET") return sendJson(res, 200, { products: db.products.slice().sort((a, b) => (a.order || 0) - (b.order || 0)) });

    if (rest === "products" && method === "POST") {
      const b = await body();
      if (!b) return;
      const r = validateProduct(b, null);
      if (r.error) return fail(res, 400, r.error);
      if (db.products.some((p) => p.id === r.value.id)) return fail(res, 409, "Ya existe un producto con ese ID");
      db.products.push(r.value);
      save("products");
      audit(admin, "producto creado", r.value.id);
      return sendJson(res, 201, { product: r.value });
    }

    if (rest.startsWith("products/") && (method === "PUT" || method === "DELETE")) {
      const id = decodeURIComponent(rest.slice(9));
      const i = db.products.findIndex((p) => p.id === id);
      if (i < 0) return fail(res, 404, "Producto no encontrado");
      if (method === "DELETE") {
        db.products.splice(i, 1);
        save("products");
        audit(admin, "producto eliminado", id);
        return sendJson(res, 200, { ok: true });
      }
      const b = await body();
      if (!b) return;
      const r = validateProduct(b, db.products[i]);
      if (r.error) return fail(res, 400, r.error);
      db.products[i] = r.value;
      save("products");
      audit(admin, "producto editado", id);
      return sendJson(res, 200, { product: r.value });
    }

    if (rest === "categories" && method === "GET") {
      const counts = {};
      db.products.forEach((p) => (counts[p.category] = (counts[p.category] || 0) + 1));
      return sendJson(res, 200, {
        groups: GROUPS,
        categories: db.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map((c) => Object.assign({}, c, { count: counts[c.id] || 0 })),
      });
    }

    if (rest === "categories" && method === "POST") {
      const b = await body();
      if (!b) return;
      const r = validateCategory(b, null);
      if (r.error) return fail(res, 400, r.error);
      if (db.categories.some((c) => c.id === r.value.id)) return fail(res, 409, "Ya existe una categoría con ese ID");
      db.categories.push(r.value);
      save("categories");
      audit(admin, "categoría creada", r.value.id);
      return sendJson(res, 201, { category: r.value });
    }

    if (rest.startsWith("categories/") && (method === "PUT" || method === "DELETE")) {
      const id = decodeURIComponent(rest.slice(11));
      const i = db.categories.findIndex((c) => c.id === id);
      if (i < 0) return fail(res, 404, "Categoría no encontrada");
      if (method === "DELETE") {
        if (db.products.some((p) => p.category === id)) return fail(res, 409, "Mové o eliminá los productos de esta categoría primero");
        db.categories.splice(i, 1);
        save("categories");
        audit(admin, "categoría eliminada", id);
        return sendJson(res, 200, { ok: true });
      }
      const b = await body();
      if (!b) return;
      const r = validateCategory(b, db.categories[i]);
      if (r.error) return fail(res, 400, r.error);
      db.categories[i] = r.value;
      save("categories");
      audit(admin, "categoría editada", id);
      return sendJson(res, 200, { category: r.value });
    }

    if (rest === "users" && method === "GET") {
      const count = {};
      db.orders.forEach((o) => (count[o.userId] = (count[o.userId] || 0) + 1));
      return sendJson(res, 200, {
        users: db.users.map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt, orders: count[u.id] || 0 })),
      });
    }

    if (rest.startsWith("users/") && method === "PATCH") {
      const id = decodeURIComponent(rest.slice(6));
      const b = await body(1024);
      if (!b) return;
      const u = db.users.find((x) => x.id === id);
      if (!u) return fail(res, 404, "Usuario no encontrado");
      if (b.role !== "admin" && b.role !== "user") return fail(res, 400, "Rol inválido");
      if (u.id === admin.id) return fail(res, 400, "No podés cambiar tu propio rol");
      u.role = b.role;
      save("users");
      audit(admin, "rol de usuario", u.email + " → " + u.role);
      return sendJson(res, 200, { user: publicUser(u) });
    }

    if (rest === "audit" && method === "GET") return sendJson(res, 200, { audit: db.audit.slice(0, 100) });
  }

  return fail(res, 404, "No encontrado");
}

/* ───────────── Archivos estáticos (solo /public) ───────────── */
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};
const partialCache = {};
function partial(name) {
  if (isProd && partialCache[name]) return partialCache[name];
  let s = "";
  try {
    s = fs.readFileSync(path.join(PUBLIC, "partials", name + ".html"), "utf8");
  } catch (e) {}
  if (isProd) partialCache[name] = s;
  return s;
}

function sendFile(req, res, file, status) {
  const ext = path.extname(file).toLowerCase();
  let st;
  try {
    st = fs.statSync(file);
  } catch (e) {
    res.writeHead(404);
    return res.end("Not found");
  }
  baseHeaders(res);
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  if (path.basename(file) === "admin.html" || path.basename(file) === "cuenta.html") res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-cache");

  if (ext === ".html") {
    // Plantillas mínimas: <!--@header--> <!--@footer--> <!--@consent-->
    let html = fs.readFileSync(file, "utf8").replace(/<!--@(\w+)-->/g, (m, n) => partial(n));
    const buf = Buffer.from(html);
    res.setHeader("Content-Length", buf.length);
    res.writeHead(status || 200);
    return req.method === "HEAD" ? res.end() : res.end(buf);
  }
  const etag = 'W/"' + st.size.toString(16) + "-" + Math.floor(st.mtimeMs).toString(16) + '"';
  res.setHeader("ETag", etag);
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304);
    return res.end();
  }
  res.setHeader("Content-Length", st.size);
  res.writeHead(status || 200);
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end();
  }
  if (pathname.indexOf("\0") !== -1) {
    res.writeHead(400);
    return res.end("Bad request");
  }
  let rel = pathname === "/" ? "/index.html" : pathname;
  // Nada de archivos ocultos ni de la carpeta partials (son plantillas).
  if (/(^|\/)\./.test(rel) || /^\/partials\//.test(rel)) return sendFile(req, res, path.join(PUBLIC, "404.html"), 404);
  let file = path.resolve(PUBLIC, "." + rel);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  if (!path.extname(file)) file += ".html"; // /admin → admin.html
  try {
    if (fs.statSync(file).isFile()) return sendFile(req, res, file);
  } catch (e) {}
  return sendFile(req, res, path.join(PUBLIC, "404.html"), 404);
}

/* ───────────── Servidor ───────────── */
const server = http.createServer(async (req, res) => {
  try {
    if (isProd && TRUST_PROXY && req.headers["x-forwarded-proto"] === "http") {
      res.writeHead(301, { Location: "https://" + req.headers.host + req.url });
      return res.end();
    }
    const url = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch (e) {
      res.writeHead(400);
      return res.end("Bad request");
    }
    if (pathname.startsWith("/api/")) {
      const query = {};
      url.searchParams.forEach((v, k) => (query[k] = v));
      return await handleApi(req, res, pathname, query);
    }
    return serveStatic(req, res, pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, "Error interno");
    else res.end();
  }
});
server.headersTimeout = 15000;
server.requestTimeout = 20000;

seedAdmin();
server.listen(PORT, () => {
  console.log("Zyro Store en http://localhost:" + PORT + (isProd ? " (producción)" : " (desarrollo)"));
  if (isProd && DATA === SEED_DIR) console.warn("[aviso] Los datos viven en ./data. En Render (plan free) se borran en cada deploy: usá un Disk + DATA_DIR o una base externa.");
});
