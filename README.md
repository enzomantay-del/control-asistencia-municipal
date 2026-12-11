# Control de asistencia municipal

Sistema **aparte de Llegué** para que el personal marque **entrada y salida** en puestos lejanos a su oficina, con control de **identidad**, **ubicación** y **hora del servidor**.

**Carpeta del proyecto:** `D:\Documents\Prueba de Cursor\control-asistencia-municipal`

## Cómo funciona (resumen)

1. Usted (supervisor) da de alta **lugares** (coordenadas + radio en metros) y **empleados** (legajo + PIN).
2. En cada puesto hay un **cartel con código del día** o **QR** (lo genera el panel admin; cambia cada día).
3. El empleado abre la web en el celular, inicia sesión con su PIN, valida el código/QR del puesto y marca **entrada** o **salida** solo si el **GPS** lo ubica dentro del perímetro.
4. Usted ve desde su oficina quién entró, quién falta, quién no marcó salida, e intentos fraudulentos (fuera de zona, QR mal, etc.).

Documento de diseño completo: [docs/DISENO.md](docs/DISENO.md)

## Arranque rápido en su PC

```powershell
cd "D:\Documents\Prueba de Cursor\control-asistencia-municipal"
.\run.ps1
```

Luego abra en el navegador:

| Quién | URL |
| --- | --- |
| Supervisor | http://127.0.0.1:8090/admin/ |
| Empleados (todos el mismo link) | http://127.0.0.1:8090/empleado/ |
| Portada para compartir | http://127.0.0.1:8090/ |

**Clave supervisor inicial:** usuario `supervisor`, clave `Muni2026!` (cámbiela en `server/.env`).

**Empleado de prueba** (solo la primera vez que arranca la base vacía):

- Legajo: `DEMO001`
- PIN: `1234`
- Ubicación demo: coordenadas de ejemplo en Jardín América (ajuste el lugar en admin a las coordenadas reales del puesto).

> En el celular, el GPS y la cámara **exigen HTTPS** salvo en `localhost`. Para uso real suba el sistema a un servidor con certificado SSL.

## Cartel en el puesto

En el panel → **Lugares** verá el **código del día** y el texto del QR (`L1:042381`). Opciones:

- Imprimir un QR con ese texto (renová el cartel cada día, o muestre el código en una tablet).
- El empleado puede escanear o tipear el código de 6 dígitos.

## Compartir con los trabajadores

- **Un solo link** para todo el personal: `/empleado/` (cada uno usa su legajo y PIN).
- En el panel supervisor: **Copiar para WhatsApp** o **QR** para cartel.
- Guía: [docs/COMPARTIR.md](docs/COMPARTIR.md)

## Producción (para que funcione el GPS en celulares)

1. Copiar `server/.env.example` → `server/.env` con `JWT_SECRET`, `ADMIN_PASSWORD` y **`PUBLIC_URL`** (https, sin barra final).
2. Publicar (ej. `render.yaml` incluido para Render) con **HTTPS**.
3. Mandar el link del panel o de `/` al grupo de WhatsApp del personal.

## Estructura

- `server/` — API Node.js + SQLite
- `backend/` — esqueleto Python (opcional; en esta PC use `server/` con Node)
- `web/empleado/` — PWA para marcación
- `web/admin/` — panel supervisor
- `docs/DISENO.md` — decisiones y refuerzos futuros (foto, app nativa, códigos rotativos)