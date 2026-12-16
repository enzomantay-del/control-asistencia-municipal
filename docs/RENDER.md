# Subir a Render (internet + HTTPS)

## Qué pasó si “desaparecieron” los empleados

En el **plan free**, cada **redeploy** o reinicio borraba el archivo de datos del disco del servidor. No era un error del panel: el servidor volvía vacío.

**Solución:** base **PostgreSQL** en Render (persistente). Este repo ya trae `render.yaml` con una base `asistencia-db` y la variable `DATABASE_URL`.

## Si ya tenés el servicio creado (sin base)

1. Render → **Dashboard** → **New +** → **PostgreSQL** → nombre `asistencia-db` → plan **Free** → Create.
2. Copiá la **Internal Database URL** (o External si aplica).
3. Entrá a tu **Web Service** `asistencia-municipal` → **Environment** → agregá:
   - `DATABASE_URL` = la URL de la base (pegá completa).
4. **Manual Deploy** → último commit de GitHub.
5. Abrí `https://asistencia-municipal.onrender.com/health` y verificá que diga `"kind":"postgres"`.

Volvé a cargar empleados y lugares (los anteriores en disco efímero no se pueden recuperar salvo que tengas un **respaldo JSON** del panel).

## Respaldo manual (recomendado)

En el panel supervisor: **Respaldo completo** (descarga JSON). Guardalo en la PC. Si hace falta: **Restaurar desde archivo**.

## URLs

| Uso | URL |
| --- | --- |
| Salud / persistencia | https://asistencia-municipal.onrender.com/health |
| Sistema (inicio) | https://asistencia-municipal.onrender.com/ |
| Supervisor | https://asistencia-municipal.onrender.com/admin/ |

En **Environment**: `PUBLIC_URL=https://asistencia-municipal.onrender.com` (sin barra final).

## Repo

https://github.com/enzomantay-del/control-asistencia-municipal

## Plan free

La primera visita tras dormir puede tardar ~1 minuto. Con **PostgreSQL** los datos quedan guardados entre deploys.