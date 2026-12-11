# Subir a Render (internet + HTTPS)

## Un solo clic (recomendado)

1. Entrá a [Render → Blueprint con este repo](https://dashboard.render.com/blueprint/new?repo=https://github.com/enzomantay-del/control-asistencia-municipal).
2. Iniciá sesión en Render si lo pide (GitHub).
3. Aceptá el blueprint → **Apply**.
4. Copiá la **`ADMIN_PASSWORD`** que genera Render (Environment) y guardala.

## URLs (nombre por defecto del servicio)

| Uso | URL |
| --- | --- |
| Salud | https://asistencia-municipal.onrender.com/health |
| Supervisor | https://asistencia-municipal.onrender.com/admin/ |
| **Link para todos los trabajadores** | https://asistencia-municipal.onrender.com/empleado/ |
| Portada para compartir | https://asistencia-municipal.onrender.com/ |

En Render → **Environment** verificá `PUBLIC_URL=https://asistencia-municipal.onrender.com` (sin barra final).

## Repo

Código: https://github.com/enzomantay-del/control-asistencia-municipal

## Plan free

Si el servicio “duerme”, la primera visita puede tardar ~1 minuto. Los datos viven en un archivo en el servidor; en el plan free pueden perderse al redeploy — para producción pedí disco persistente o Postgres más adelante.