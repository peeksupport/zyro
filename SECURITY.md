# Seguridad — Zyro Store (checklist de despliegue)

Cuando conectes el backend y subas a producción:

1. **HTTPS** obligatorio en todo el sitio.
2. **Headers**: Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy, Permissions-Policy, Strict-Transport-Security.
3. **Cookies de sesión**: HttpOnly, Secure, SameSite=Lax o Strict.
4. **Auth**: contraseñas con hash fuerte (argon2/bcrypt), JWT de corta vida + refresh rotativo, rate limit en login.
5. **Pagos**: solo por webhooks firmados del proveedor; nunca confiar solo en el front.
6. **Validación**: todo input validado en servidor (IDs de jugador, montos, cupones).
7. **Admin**: rol separado, 2FA, IP allowlist si es posible, auditoría de acciones.
8. **LGPD/privacidad**: bases legales, derechos del usuario, minimización de datos.

El front actual solo aplica medidas básicas (rel noopener, escape en carrito, localStorage acotado).
