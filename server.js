"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const isProd = process.env.NODE_ENV === "production";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function readJson(file, fb) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));
  } catch {
    return fb;
  }
}
function writeJson(file, data) {
  const p = path.join(DATA, file);
  const tmp = p + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
}

function sanitize(s, max) {
  return String(s || "")
    .trim()
    .slice(0, max || 200)
    .replace(/[<>]/g, "");
}

function scryptHash(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key.toString("hex"));
    });
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await scryptHash(password, salt);
  return salt + ":" + hash;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const check = await scryptHash(password, salt);
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(check, "hex"));
  } catch {
    return false;
  }
}

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function signToken(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify(
      Object.assign({}, payload, {
        exp: Math.floor(Date.now() / 1000) + 8 * 3600,
      })
    )
  );
  const data = header + "." + body;
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  return data + "." + sig;
}

function verifyToken(token) {
  if (!token || token.split(".").length !== 3) return null;
  const [h, b, s] = token.split(".");
  const data = h + "." + b;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(b, "base64url").toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  String(header || "")
    .split(";")
    .forEach((part) => {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
  return out;
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function securityHeaders(res, isHtml) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );
  if (isProd) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

const rateMap = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let e = rateMap.get(key);
  if (!e || now > e.reset) {
    e = { count: 0, reset: now + windowMs };
    rateMap.set(key, e);
  }
  e.count++;
  return e.count <= max;
}

function getUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies.zyro_token;
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) token = auth.slice(7);
  return verifyToken(token);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("invalid json"));
      }
    });
    req.on("error", reject);
  });
}

function uuid() {
  return crypto.randomUUID();
}

async function handleApi(req, res, pathname) {
  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "ip";
  if (!rateLimit("api:" + ip, 120, 60000)) {
    return sendJson(res, 429, { error: "Demasiadas solicitudes" });
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, service: "zyro-store" });
  }

  if (pathname === "/api/products" && req.method === "GET") {
    const products = readJson("products.json", []).filter((p) => p.active !== false);
    return sendJson(res, 200, { products });
  }

  if (pathname.startsWith("/api/products/") && req.method === "GET") {
    const id = pathname.slice("/api/products/".length);
    const p = readJson("products.json", []).find((x) => x.id === id && x.active !== false);
    if (!p) return sendJson(res, 404, { error: "Producto no encontrado" });
    return sendJson(res, 200, { product: p });
  }

  if (pathname === "/api/auth/register" && req.method === "POST") {
    if (!rateLimit("auth:" + ip, 20, 15 * 60000)) {
      return sendJson(res, 429, { error: "Demasiados intentos" });
    }
    let body;
    try {
      body = await readBody(req, 8192);
    } catch {
      return sendJson(res, 400, { error: "Solicitud inválida" });
    }
    const email = sanitize(body.email, 120).toLowerCase();
    const name = sanitize(body.name, 80);
    const password = String(body.password || "");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, { error: "Correo inválido" });
    }
    if (password.length < 8) return sendJson(res, 400, { error: "La contraseña debe tener al menos 8 caracteres" });
    if (!name) return sendJson(res, 400, { error: "Nombre requerido" });
    const users = readJson("users.json", []);
    if (users.some((u) => u.email === email)) {
      return sendJson(res, 409, { error: "Ese correo ya está registrado" });
    }
    const passwordHash = await hashPassword(password);
    const user = {
      id: uuid(),
      email,
      name,
      passwordHash,
      role: users.length === 0 ? "admin" : "user",
      createdAt: new Date().toISOString(),
    };
    users.push(user);
    writeJson("users.json", users);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    res.setHeader(
      "Set-Cookie",
      "zyro_token=" +
        encodeURIComponent(token) +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800" +
        (isProd ? "; Secure" : "")
    );
    return sendJson(res, 201, {
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  }

  if (pathname === "/api/auth/login" && req.method === "POST") {
    if (!rateLimit("auth:" + ip, 20, 15 * 60000)) {
      return sendJson(res, 429, { error: "Demasiados intentos" });
    }
    let body;
    try {
      body = await readBody(req, 8192);
    } catch {
      return sendJson(res, 400, { error: "Solicitud inválida" });
    }
    const email = sanitize(body.email, 120).toLowerCase();
    const password = String(body.password || "");
    const users = readJson("users.json", []);
    const user = users.find((u) => u.email === email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return sendJson(res, 401, { error: "Credenciales incorrectas" });
    }
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    res.setHeader(
      "Set-Cookie",
      "zyro_token=" +
        encodeURIComponent(token) +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800" +
        (isProd ? "; Secure" : "")
    );
    return sendJson(res, 200, {
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  }

  if (pathname === "/api/auth/logout" && req.method === "POST") {
    res.setHeader("Set-Cookie", "zyro_token=; Path=/; HttpOnly; Max-Age=0");
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/auth/me" && req.method === "GET") {
    const u = getUser(req);
    if (!u) return sendJson(res, 401, { error: "No autorizado" });
    const user = readJson("users.json", []).find((x) => x.id === u.sub);
    if (!user) return sendJson(res, 401, { error: "Usuario no encontrado" });
    return sendJson(res, 200, {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  }

  if (pathname === "/api/orders" && req.method === "POST") {
    const u = getUser(req);
    if (!u) return sendJson(res, 401, { error: "No autorizado" });
    let body;
    try {
      body = await readBody(req, 16384);
    } catch {
      return sendJson(res, 400, { error: "Solicitud inválida" });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return sendJson(res, 400, { error: "Carrito vacío" });
    const products = readJson("products.json", []);
    const lines = [];
    let total = 0;
    for (const line of items.slice(0, 20)) {
      const prod = products.find((p) => p.id === line.id && p.active !== false);
      if (!prod) return sendJson(res, 400, { error: "Producto inválido" });
      const qty = Math.min(Math.max(parseInt(line.qty, 10) || 1, 1), 10);
      lines.push({
        id: prod.id,
        name: prod.name,
        price: prod.price,
        qty,
        playerId: sanitize(line.playerId, 80),
      });
      total += prod.price * qty;
    }
    const order = {
      id: "ORD-" + uuid().slice(0, 8).toUpperCase(),
      userId: u.sub,
      items: lines,
      total,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    const orders = readJson("orders.json", []);
    orders.unshift(order);
    writeJson("orders.json", orders);
    return sendJson(res, 201, { order });
  }

  if (pathname === "/api/orders/mine" && req.method === "GET") {
    const u = getUser(req);
    if (!u) return sendJson(res, 401, { error: "No autorizado" });
    const orders = readJson("orders.json", []).filter((o) => o.userId === u.sub);
    return sendJson(res, 200, { orders });
  }

  if (pathname === "/api/admin/stats" && req.method === "GET") {
    const u = getUser(req);
    if (!u || u.role !== "admin") return sendJson(res, 403, { error: "Solo administradores" });
    const orders = readJson("orders.json", []);
    const users = readJson("users.json", []);
    return sendJson(res, 200, {
      ordersTotal: orders.length,
      pending: orders.filter((o) => o.status === "pending").length,
      users: users.length,
      revenue: orders.filter((o) => o.status === "completed").reduce((s, o) => s + (o.total || 0), 0),
    });
  }

  if (pathname === "/api/admin/orders" && req.method === "GET") {
    const u = getUser(req);
    if (!u || u.role !== "admin") return sendJson(res, 403, { error: "Solo administradores" });
    return sendJson(res, 200, { orders: readJson("orders.json", []).slice(0, 100) });
  }

  if (pathname.startsWith("/api/admin/orders/") && req.method === "PATCH") {
    const u = getUser(req);
    if (!u || u.role !== "admin") return sendJson(res, 403, { error: "Solo administradores" });
    const id = pathname.slice("/api/admin/orders/".length);
    let body;
    try {
      body = await readBody(req, 2048);
    } catch {
      return sendJson(res, 400, { error: "Solicitud inválida" });
    }
    const status = sanitize(body.status, 20);
    if (!["pending", "completed", "cancelled"].includes(status)) {
      return sendJson(res, 400, { error: "Estado inválido" });
    }
    const orders = readJson("orders.json", []);
    const idx = orders.findIndex((o) => o.id === id);
    if (idx < 0) return sendJson(res, 404, { error: "Pedido no encontrado" });
    orders[idx].status = status;
    orders[idx].updatedAt = new Date().toISOString();
    writeJson("orders.json", orders);
    return sendJson(res, 200, { order: orders[idx] });
  }

  return sendJson(res, 404, { error: "No encontrado" });
}

function serveStatic(req, res, pathname) {
  let filePath = path.join(ROOT, pathname === "/" ? "index.html" : pathname);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    // SPA-ish fallback for html routes without extension
    if (!path.extname(pathname)) {
      filePath = path.join(ROOT, "index.html");
    } else {
      res.writeHead(404);
      return res.end("Not found");
    }
  }
  const ext = path.extname(filePath).toLowerCase();
  securityHeaders(res, ext === ".html");
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  if (ext === ".html") res.setHeader("Cache-Control", "no-cache");
  else if ([".css", ".js", ".svg", ".png", ".woff2"].includes(ext)) {
    res.setHeader("Cache-Control", "public, max-age=86400");
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.includes("..")) {
      res.writeHead(400);
      return res.end("Bad request");
    }
    if (pathname.startsWith("/api/")) {
      return await handleApi(req, res, pathname);
    }
    return serveStatic(req, res, pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: "Error interno" });
  }
});

server.listen(PORT, () => {
  console.log("Zyro Store listening on " + PORT);
  if (!process.env.JWT_SECRET) {
    console.warn("Set JWT_SECRET in production");
  }
});
