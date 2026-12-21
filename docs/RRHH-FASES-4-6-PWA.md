# Fases 4, 5, 6 y acceso directo en el celular

## Fase 4 — Horario por sector
Panel supervisor → pestaña **Reportes** → tabla **Horario por sector** (entrada, salida, tolerancia). Los rankings y alertas usan esos valores por área.

## Fase 5 — Alertas
- **Supervisor:** pestaña **Hoy** → **Alertas del día** (sin entrada, tarde, en turno, sin salida ayer).
- Se actualizan con **Actualizar** y cada 30 s.

## Fase 6 — Encargado/a
Panel `/encargados/`: **Alertas de tu equipo** y **Reportes de tu equipo** (solo personal a cargo).

## Acceso directo (PWA)
- **Personal:** ícono «Asistencia» — login va a `/empleado/` (`manifest` propio).
- **Encargado:** ícono «Encargado» — `/encargados/`.
- **Inicio:** panel Personal → botón **Instalar en el celular** (Android) o instrucción **iPhone** (Compartir → agregar a inicio).

Tras deploy en Render: **Manual Deploy** del último commit.