from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Empleado

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)


def hash_pin(pin: str) -> str:
    return pwd_context.hash(pin)


def verify_pin(pin: str, pin_hash: str) -> bool:
    return pwd_context.verify(pin, pin_hash)


def crear_token_empleado(empleado_id: int, legajo: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=settings.jwt_expire_hours)
    payload = {"sub": str(empleado_id), "legajo": legajo, "role": "empleado", "exp": exp}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def crear_token_admin() -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=8)
    payload = {"sub": "admin", "role": "admin", "exp": exp}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _decode(token: str) -> dict:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sesión inválida") from e


def empleado_actual(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Empleado:
    if not cred:
        raise HTTPException(status_code=401, detail="Falta autenticación")
    data = _decode(cred.credentials)
    if data.get("role") != "empleado":
        raise HTTPException(status_code=403, detail="No autorizado")
    emp = db.get(Empleado, int(data["sub"]))
    if not emp or not emp.activo:
        raise HTTPException(status_code=401, detail="Empleado inactivo")
    return emp


def admin_actual(cred: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if not cred:
        raise HTTPException(status_code=401, detail="Falta autenticación")
    data = _decode(cred.credentials)
    if data.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Solo supervisor")
    return data