# Seguridad — Zyro Store

## Qué ya está resuelto
- **Solo se sirve `/public`.** `server.js`, `data/` y `package.json` no son accesibles desde el navegador.
- **Sesión en cookie `HttpOnly` + `SameSite=Lax`** (`Secure` y prefijo `__Host-` en producción). No hay token en `localStorage`.
- **El rol se lee de la base en cada pedido a la API.** Si bajás a un admin, pierde el acceso al instante.
- **CSRF:** se rechazan métodos que modifican si el `Origin` no es el propio sitio o si el cuerpo no es JSON.
- **CSP estricta** (`script-src 'self'`, sin `unsafe-inline`), `frame-ancestors 'none'`, HSTS, `nosniff`, Permissions-Policy, COOP/CORP.
- **Contraseñas:** scrypt con sal, mínimo 10 caracteres, tiempo constante también cuando el correo no existe.
- **Límites de intentos:** por IP y por correo en el login, por usuario al crear pedidos, y global por IP.
- **Precios y datos validados en el servidor:** el total sale del catálogo, nunca del navegador; cada ID/usuario/correo/teléfono se valida según el producto.
- **Texto de usuarios siempre escapado** al mostrarlo (cliente y panel).
- **Administrador por variables de entorno**, no "el primero que se registra" en producción.
- **Registro de actividad** de las acciones del panel (`data/audit.json`).
- Archivos de datos con permisos `600` y escritura atómica.

## Pendiente (recomendado)
1. **Base de datos real** (Postgres) en lugar de JSON, y copias de seguridad.
2. **Pagos solo por webhooks firmados** del proveedor; nunca marcar un pedido como pagado desde el navegador.
3. **Verificación de correo** y recuperación de contraseña (hoy no existe).
4. **2FA** para administradores y, si es posible, lista de IPs permitidas para `/admin`.
5. **Alojar las tipografías** en el propio sitio para no depender de Google Fonts.
6. Si se escala a más de un proceso, mover los límites de intentos a Redis.
