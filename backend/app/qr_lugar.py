import hashlib
import hmac
from datetime import datetime, timezone


def codigo_dia_lugar(lugar_id: int, qr_secreto: str, cuando: datetime | None = None) -> str:
    """Código de 6 dígitos válido para el día UTC (imprimible / tablet)."""
    cuando = cuando or datetime.now(timezone.utc)
    dia = cuando.strftime("%Y-%m-%d")
    digest = hmac.new(
        qr_secreto.encode(),
        f"{lugar_id}:{dia}".encode(),
        hashlib.sha256,
    ).hexdigest()
    return str(int(digest[:8], 16) % 1_000_000).zfill(6)


def qr_payload_valido(lugar_id: int, qr_secreto: str, token: str) -> bool:
    """
    Token en QR: formato 'L{id}:{codigo_dia}' o solo el código de 6 dígitos.
    """
    token = (token or "").strip()
    if not token:
        return False
    esperado = codigo_dia_lugar(lugar_id, qr_secreto)
    if ":" in token:
        parte = token.split(":", 1)[-1]
    else:
        parte = token
    return hmac.compare_digest(parte, esperado)