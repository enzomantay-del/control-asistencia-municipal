# Sistema de asistencia municipal — diseño

## Problema

Usted necesita saber, **sin ir al puesto**, que cada agente:

1. **Marcó él o ella misma** (no un compañero con el teléfono ajeno).
2. **Estaba en el lugar de trabajo** al marcar.
3. **Marcó en el momento real** de entrada y salida (no después desde casa).

## Enfoque recomendado: tres capas

Ninguna medida sola es perfecta; la combinación es la que usan municipios y empresas con personal en campo.

| Capa | Qué prueba | Cómo |
| --- | --- | --- |
| **Identidad** | Quién marca | Legajo/DNI + PIN personal; opcional foto al marcar (fase 2). |
| **Lugar** | Dónde marca | GPS dentro de un **perímetro** (geocerca) + **código/QR del puesto** visible solo en el sitio. |
| **Momento** | Cuándo marca | Hora del **servidor**; ventanas de turno; alertas si marca muy tarde o sin salida. |

### Por qué GPS + QR/código del puesto

- Solo GPS: se puede falsificar con apps de “ubicación falsa” (aunque en Android reciente es más difícil).
- Solo QR fijo pegado en la pared: alguien puede **fotografiarlo** y marcar desde otro lado.
- **GPS dentro del radio del lugar + escanear QR o ingresar código del día** del puesto correcto: para hacer trampa hace falta estar físicamente ahí **o** falsear GPS (auditable) **y** tener el código vigente.

### Refuerzos opcionales (según presupuesto)

1. **Tablet en el puesto** con código que cambia cada 1–2 minutos (como un TOTP en pantalla).
2. **Un celular por empleado** registrado; si cambia de dispositivo, queda pendiente de aprobación del supervisor.
3. **Selfie al marcar** (cámara frontal); usted revisa solo los casos dudosos.
4. **App nativa Android** con detección básica de mock location (fase 2).

## Roles

- **Empleado**: PWA en el celular (`/empleado/`). Entrada y salida.
- **Supervisor (usted)**: panel web (`/admin/`). Altas, lugares, reportes, export CSV.
- **Servidor**: API en la nube o PC de la municipalidad con HTTPS.

## Flujo del empleado

```mermaid
sequenceDiagram
  participant E as Empleado
  participant P as Celular PWA
  participant S as Servidor
  E->>P: Legajo + PIN
  P->>S: Login
  S-->>P: Token
  E->>P: Escanear QR del puesto
  P->>P: Pedir GPS
  E->>P: Entrada / Salida
  P->>S: lat, lng, lugar, QR, tipo
  S->>S: PIN ok, geocerca, QR, turno
  S-->>P: OK + hora oficial
```

## Geocerca

- Por cada **lugar de trabajo** define: latitud, longitud, **radio en metros** (ej. 80–150 m según el terreno).
- Si la precisión del GPS es peor que el radio (ej. `accuracy > 50 m`), el sistema **no deja marcar** y pide reintentar al aire libre.

## Código / QR del puesto

- Cada lugar tiene un **código del día** (válido 24 h) y un **QR** que lo incluye.
- Usted imprime el QR en el guardia/entrada o lo muestra en una tablet.
- El empleado **escanea** antes de marcar (el MVP lo pide una vez por sesión).

## Panel supervisor

- Lista de empleados y lugares asignados.
- **Hoy**: quién entró, quién no, quién no marcó salida.
- Historial por fecha y export CSV para RRHH.
- Registro de intentos fallidos (fuera de zona, QR inválido).

## Despliegue sugerido

1. **Piloto**: un solo lugar lejano + 5–10 empleados, 2 semanas.
2. Servidor: [Render](https://render.com), [Railway](https://railway.app) o un PC municipal con dominio `asistencia.tudominio.gob.ar` y **HTTPS** (obligatorio para GPS en el navegador).
3. Entregar a cada agente: link guardado en pantalla de inicio “Asistencia Municipal”.

## Qué incluye esta carpeta (MVP)

- API Node.js + SQLite (carpeta `server/`).
- PWA empleado y panel admin (HTML/JS).
- Validación: login, geocerca, QR del lugar, entrada/salida alternada.
- Usuario admin inicial documentado en `README.md`.

## Roadmap breve

- Fase 2: fotos, app Android, códigos rotativos en tablet, integración nómina.
- Fase 3: turnos por horario, licencias, notificaciones WhatsApp al supervisor si falta entrada.