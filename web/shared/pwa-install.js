/** Instalar PWA / acceso directo en pantalla de inicio (Chrome Android, Safari iOS). */
export function initPwaInstall({ buttonId, iosHintId, swUrl = "/sw.js" } = {}) {
  let deferredPrompt = null;
  const btn = buttonId ? document.getElementById(buttonId) : null;
  const iosHint = iosHintId ? document.getElementById(iosHintId) : null;

  const ua = navigator.userAgent || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isIOS && iosHint) iosHint.style.display = "block";

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (btn) btn.style.display = "block";
  });

  if (btn) {
    btn.addEventListener("click", async () => {
      if (!deferredPrompt) {
        if (isIOS && iosHint) iosHint.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      btn.style.display = "none";
    });
  }

  if ("serviceWorker" in navigator && swUrl) {
    navigator.serviceWorker.register(swUrl).catch(() => {});
  }
}