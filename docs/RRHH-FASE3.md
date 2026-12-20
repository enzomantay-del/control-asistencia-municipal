# RRHH — Fase 3 (justificativos con certificado)

## Personal (celular)

Sección **«Justificar falta / licencia médica»** en `/empleado/`:

1. Elegir tipo y fechas (desde / hasta).
2. Subir **PDF o foto** del certificado (obligatorio para licencia médica).
3. **Enviar al supervisor** → queda *pendiente*.
4. Puede **cancelar** mientras esté pendiente y **ver** el archivo enviado.

## Encargado/a

En vacaciones/licencias puede adjuntar certificado y marcar **«Es justificación de falta»**.

## Supervisor/a

Pestaña **Licencias**: columna **Certificado** (abrir archivo), aprobar o rechazar. Al aprobar, esos días dejan de contar como falta en reportes.

## Técnico

- Archivos guardados en la base (PostgreSQL) junto al resto del sistema, hasta ~1,4 MB por archivo, máx. 3 por solicitud.
- Formatos: PDF, JPG, PNG, WEBP.
- Incluídos en el **respaldo JSON** del panel.

## Deploy

Tras subir cambios a GitHub, en Render: **Manual Deploy** → último commit.