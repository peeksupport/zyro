# Zyro Store

Tienda de recargas y gift cards. Node.js 18+, **sin dependencias** (no hace falta `npm install`).

```bash
node server.js          # http://localhost:3000
```

En desarrollo, el **primer usuario que se registra queda como administrador** (solo fuera de producción).

## Estructura

```
server.js        API + servidor de archivos (solo sirve /public)
public/          todo lo que ve el navegador (HTML, css/, js/, assets/)
public/partials  cabecera, pie y aviso de cookies compartidos
data/            catálogo inicial (products.json, categories.json) y datos de la tienda
```

Las páginas no tienen scripts ni estilos en línea (lo exige la política CSP). Para agregar una página,
usá `<!--@header-->`, `<!--@footer-->` y `<!--@consent-->` como en las demás.

## Variables de entorno

| Variable | Para qué | Obligatoria |
|---|---|---|
| `JWT_SECRET` | Firma de sesiones (32+ caracteres al azar) | En producción |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Crean el administrador al iniciar (contraseña de 10+ caracteres) | En producción |
| `NODE_ENV=production` | Cookies `Secure`/`__Host-`, HSTS, redirección a HTTPS | En producción |
| `TRUST_PROXY=1` | Usar la IP real detrás de Render/proxy para los límites de intentos | En Render |
| `DATA_DIR` | Carpeta donde guardar usuarios, pedidos y catálogo (un disco persistente) | Recomendada |

## Panel de administración (`/admin`)

Resumen con gráfico, **pedidos** (ven el ID de jugador a recargar, cambian estado y escriben el código de
una gift card para el cliente), **productos** y **categorías** (crear, editar, ocultar, eliminar),
usuarios (dar/quitar admin) y registro de actividad.

## Importante antes de vender

- **Los datos se guardan en archivos JSON.** En Render con plan *free* el disco se borra en cada deploy:
  usá un plan con Disk (`DATA_DIR=/var/data`) o migrá a una base de datos antes de recibir pedidos reales.
- **No hay pasarela de pagos**: los pedidos quedan en estado *pendiente* y los completa un administrador a mano.
- Falta publicar un **canal de contacto de soporte** en `public/soporte.html` y los datos del responsable en la política de privacidad.
- Las tipografías vienen de Google Fonts (está declarado en la página de cookies).
