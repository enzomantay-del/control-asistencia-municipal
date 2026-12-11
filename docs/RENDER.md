# Subir a Render (internet + HTTPS)

## Después del deploy

1. Abrí `https://asistencia-municipal.onrender.com/health` → debe decir `"ok": true`.
2. Panel: `https://asistencia-municipal.onrender.com/admin/` (clave en variables de entorno de Render).
3. Link para trabajadores: `https://asistencia-municipal.onrender.com/empleado/`

## Datos en plan free

En el plan gratuito el disco se **reinicia** al dormir el servicio. Para producción conviene más adelante un **disco persistente** en Render o base **Postgres** (Neon).

## Variables en Render → Environment

| Variable | Notas |
| --- | --- |
| `PUBLIC_URL` | `https://asistencia-municipal.onrender.com` (sin barra final) |
| `ADMIN_PASSWORD` | La que elijas; no la regeneres en cada deploy |
| `JWT_SECRET` | Cadena larga estable |