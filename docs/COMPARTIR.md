# Compartir con los trabajadores (celulares)

## Una sola dirección para todos

Todos abren **el mismo link** (página de empleados). No hace falta instalar una app distinta por persona.

- Ejemplo: `https://su-servidor/empleado/`
- Cada uno ingresa con **su legajo** y **su PIN** (que usted carga en el panel).

## Cómo repartirlo

1. Entrá al **panel supervisor** → bloque **“Link para el personal”**.
2. Tocá **Copiar para WhatsApp** y pegá el mensaje en el grupo del personal.
3. O usá el texto listo en **`docs/CIRCULAR-PERSONAL.md`** (WhatsApp, cartel o mail).

También podés usar la portada del sitio (`/`) con los mismos botones.

## Importante: HTTPS

En el celular, **GPS y cámara solo funcionan con HTTPS** (excepto pruebas en la misma PC).

Para que marquen en el puesto real, el sistema tiene que estar publicado en internet con certificado SSL (Render, Railway, servidor municipal, etc.).

En `server/.env` definí la dirección final:

```env
PUBLIC_URL=https://asistencia.tumunicipio.gob.ar
```

Así el link que copiás siempre sale bien aunque entres al panel por otra vía.

## En el celular de cada agente

1. Abrir el link **una vez** (ideal: Chrome en Android, Safari en iPhone).
2. **Agregar a pantalla de inicio** → ícono **«Asistencia»** (recomendado, no opcional en la práctica).
3. Entrar **siempre por ese ícono**, no por el link del grupo cada día.
4. Permitir **ubicación** cuando lo pida (obligatorio para marcar).
5. Entrar con legajo + PIN → marcar entrada / salida en el puesto.

Textos para repartir: **`docs/CIRCULAR-PERSONAL.md`**.