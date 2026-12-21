# Subir a Render (internet + HTTPS)

## Qué pasó si “desaparecieron” los empleados

En el **plan free**, cada **redeploy** o reinicio borraba el archivo de datos del disco del servidor. No era un error del panel: el servidor volvía vacío.

**Solución:** base **PostgreSQL** en Render (persistente). Este repo ya trae `render.yaml` con una base `asistencia-db` y la variable `DATABASE_URL`.

## Si ya tenés el servicio creado (sin base)

1. Render → **Dashboard** → **New +** → **PostgreSQL** → nombre `asistencia-db` → plan **Free** → Create.
2. Copiá la **Internal Database URL** (o External si aplica).
3. Entrá a tu **Web Service** `asistencia-municipal` → **Environment** → agregá:
   - `DATABASE_URL` = la URL de la base (pegá completa).
4. **Manual Deploy** → **Deploy latest commit** (cada vez que subimos cambios a GitHub).
5. Abrí `https://asistencia-municipal.onrender.com/health` y verificá:
   - `"kind":"postgres"` en persistencia.
   - `"ui_admin":{"panel_pestanas":true,...}` cuando el panel supervisor nuevo esté desplegado.
   - `"ui_encargado":{"historial_expandible":true,"hoy_debajo_alertas":true,...}` para el panel encargado (Últimos días + «Ver más días»).

## Si no ves cambios en el navegador (F5 no alcanza)

Render **no siempre despliega solo** al hacer push. Entrá a [Render Dashboard](https://dashboard.render.com) → servicio **asistencia-municipal** → **Manual Deploy** → **Deploy latest commit**. Esperá 2–3 minutos y abrí `/health` o `/api/public/version`. Si `ui_encargado.historial_expandible` es `false`, producción sigue sin el panel encargado nuevo (aunque GitHub ya tenga el código).

En el panel encargado, al final de la página aparece una línea **«Versión en servidor»** que avisa si hace falta ese deploy.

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