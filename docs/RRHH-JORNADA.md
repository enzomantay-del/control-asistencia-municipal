# Jornada por agente (días y horarios)

## Problema que resuelve

Antes todos se medían con el mismo calendario (lunes a viernes, sin feriados). En Turismo hay personal de **mañana**, de **tarde**, y quien trabaja **sábados, domingos y feriados**. Eso generaba falsas faltas en reportes y alertas.

## Cómo funciona ahora

Cada empleado tiene una **jornada**:

| Campo | Uso |
| --- | --- |
| **Días de la semana** | Qué días debe estar (lun–vie, solo fin de semana, etc.) |
| **Trabaja feriados** | Si ese día feriado cuenta como laborable para esa persona |
| **Turno mañana / tarde** | Usa las horas «mañana» o «tarde» del sector (supervisor en Reportes) |
| **Entrada / salida / tolerancia** | Horario propio del agente (tiene prioridad sobre el turno del sector) |

Reportes, rankings y alertas usan **solo los días laborables de esa persona** y su horario de entrada (con tolerancia).

## Quién la carga

1. **Encargado/a** → panel `/encargados/` → **Jornadas del personal** (recomendado para Turismo).
2. **Supervisor** → Personal → **Editar empleado** → bloque Jornada.

Atajos en el formulario:

- **Lun–vie oficina** — administrativo habitual.
- **Sáb, dom y feriados** — guardias / atención fin de semana.

## Horarios mañana/tarde del sector (Turismo)

Supervisor → **Reportes** → tabla **Horario por sector** → columnas **Mañ. ent./sal.** y **Tarde ent./sal.** para Turismo.

Si el encargado marca turno **Mañana** o **Tarde** y no pone horas por persona, el sistema usa esas columnas.

## Feriados municipales

Siguen cargándose en la lista de feriados del supervisor. Para quien **no** trabaja feriados, esos días no cuentan. Para quien tiene tildado **Trabaja feriados**, un feriado es día laborable (debe marcar o tener licencia aprobada).

## Después del cambio

Hacé **Manual Deploy** en Render y configurá la jornada de cada agente de prueba en Turismo antes de juzgar los reportes del mes.