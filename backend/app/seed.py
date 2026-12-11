import secrets

from sqlalchemy.orm import Session

from app.auth import hash_pin
from app.models import Empleado, Lugar


def seed_demo(db: Session) -> None:
    if db.query(Lugar).count() > 0:
        return

    lugar = Lugar(
        nombre="Puesto remoto — ejemplo",
        lat=-27.0431,
        lng=-55.2245,
        radio_metros=120,
        qr_secreto=secrets.token_hex(16),
    )
    db.add(lugar)
    db.flush()

    demo = Empleado(
        legajo="DEMO001",
        nombre="Agente de prueba",
        pin_hash=hash_pin("1234"),
        lugar_id=lugar.id,
    )
    db.add(demo)
    db.commit()