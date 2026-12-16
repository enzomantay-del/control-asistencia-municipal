/** Mensaje breve junto al botón, sin scroll; se oculta solo. */
export function flashNear(anchorEl, text, kind = "ok", ms = 2000) {
  if (!anchorEl) return;
  let slot = anchorEl.nextElementSibling;
  if (!slot?.classList?.contains("toast-slot")) {
    slot = document.createElement("div");
    slot.className = "toast-slot";
    anchorEl.insertAdjacentElement("afterend", slot);
  }
  slot.innerHTML = `<div class="msg ${kind} toast-pop">${text}</div>`;
  const box = slot.querySelector(".toast-pop");
  clearTimeout(slot._hideTimer);
  slot._hideTimer = setTimeout(() => {
    box?.classList.add("toast-out");
    setTimeout(() => {
      slot.innerHTML = "";
    }, 280);
  }, ms);
}