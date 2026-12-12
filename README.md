# Zyro Store

Tienda de recargas y gift cards para el cliente.

## Arranque (local o Render)

```bash
node server.js
```

Abre `http://localhost:3000`

**No requiere `npm install`.** Solo Node.js 18+.

## Uso rápido

1. Registrá el **primer usuario** → es **admin** automáticamente.
2. Catálogo en inicio (API `/api/products`).
3. Carrito → crear pedido (logueado).
4. Admin: `/admin.html` (completar pedidos).

## Render

1. Repo en GitHub.
2. New → **Web Service** → runtime Node.
3. Start: `node server.js`
4. Env: `JWT_SECRET` (aleatorio largo), `NODE_ENV=production`.

O usá el archivo `render.yaml`.

## Seguridad

- CSP, X-Frame-Options, nosniff, HSTS en producción
- Rate limit (API + login/register)
- Contraseñas con scrypt
- Tokens HMAC firmados (8 h) + cookie HttpOnly
- Sanitización de inputs y límite de body
- Path traversal bloqueado en estáticos

## Limitaciones actuales

- Datos en JSON en disco (para producción: Postgres/Redis).
- Pagos PIX/Mercado Pago aún no integrados (pedidos quedan `pending`).
- Un solo proceso (escalar con DB externa).

## Entrega al cliente

Pasale el ZIP de esta carpeta y este README. Él configura dominio, secreto JWT y, si quiere, base de datos y pasarela de pagos.
