/** Logo oficial PNG (repo público) — se actualiza sin esperar redeploy de Render. */
export const LOGO_MUNI_SRC =
  "https://raw.githubusercontent.com/enzomantay-del/control-asistencia-municipal/main/web/shared/logo-municipalidad.png?v=4";

export function mountMuniLogo(img) {
  if (!img) return;
  img.src = LOGO_MUNI_SRC;
  img.onerror = () => {
    img.onerror = null;
    img.src = "/shared/logo-municipalidad.png?v=4";
  };
}