import csv
import io
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.auth import (
    admin_actual,
    crear_token_admin,
    crear_token_empleado,
    empleado_actual,
    hash_pin,
    verify_pin,
)
from app.config import settings
from app.database import Base, engine, get_db
from app.geo import dentro_de_geocerca
from app.models import Empleado, IntentoFallido, Lugar, Marcacion
from app.qr_lugar import codigo_dia_lugar, qr_payload_valido
from app.schemas import (
    EmpleadoCreate,
    EmpleadoUpdatePin,
    LoginAdmin,
    LoginEmpleado,
    LugarCreate,
    MarcarRequest,
)
from app.seed import seed_demo

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"

app = FastAPI(title="Asistencia Municipal", version="0.1.0")

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins != ["*"] else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def registrar_fallo(db: Session, legajo: str | None, motivo: str, detalle: str | None = None):
    db.add(IntentoFallido(legajo=legajo, motivo=motivo, detalle=detalle))
    db.commit()


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = next(get_db())
    try:
        seed_demo(db)
    finally:
        db.close()


@app.get("/health")
def health():
    return {"ok": True, "service": "asistencia-municipal"}


# --- Auth ---


@app.post("/api/empleado/login")
def login_empleado(body: LoginEmpleado, db: Session = Depends(get_db)):
    emp = db.query(Empleado).filter(Empleado.legajo == body.legajo.strip().upper()).first()
    if not emp or not emp.activo or not verify_pin(body.pin, emp.pin_hash):
        registrar_fallo(db, body.legajo, "login_incorrecto")
        raise HTTPException(status_code=401, detail="Legajo o PIN incorrectos")

    if body.dispositivo_id:
        if emp.dispositivo_id and emp.dispositivo_id != body.dispositivo_id:
            registrar_fallo(db, emp.legajo, "dispositivo_distinto", body.dispositivo_id)
        elif not emp.dispositivo_id:
            emp.dispositivo_id = body.dispositivo_id
            db.commit()

    token = crear_token_empleado(emp.id, emp.legajo)
    lugar = db.get(Lugar, emp.lugar_id)
    return {
        "token": token,
        "empleado": {"legajo": emp.legajo, "nombre": emp.nombre, "lugar": lugar.nombre if lugar else ""},
    }


@app.post("/api/admin/login")
def login_admin(body: LoginAdmin):
    if body.usuario != settings.admin_user or body.password != settings.admin_password:
        raise HTTPException(status_code=401, detail="Usuario o clave incorrectos")
    return {"token": crear_token_admin()}


@app.get("/api/empleado/estado")
def estado_empleado(emp: Empleado = Depends(empleado_actual), db: Session = Depends(get_db)):
    ultima = (
        db.query(Marcacion)
        .filter(Marcacion.empleado_id == emp.id)
        .order_by(desc(Marcacion.registrado_en))
        .first()
    )
    lugar = db.get(Lugar, emp.lugar_id)
    siguiente = "entrada"
    if ultima and ultima.tipo == "entrada":
        hoy = datetime.now(timezone.utc).date()
        if ultima.registrado_en.astimezone(timezone.utc).date() == hoy:
            siguiente = "salida"
    codigo = codigo_dia_lugar(lugar.id, lugar.qr_secreto) if lugar else None
    return {
        "ultima_marcacion": ultima.tipo if ultima else None,
        "ultima_hora": ultima.registrado_en.isoformat() if ultima else None,
        "siguiente": siguiente,
        "lugar": {
            "id": lugar.id,
            "nombre": lugar.nombre,
            "lat": lugar.lat,
            "lng": lugar.lng,
            "radio_metros": lugar.radio_metros,
            "codigo_dia": codigo,
            "qr_texto": f"L{lugar.id}:{codigo}" if codigo else None,
        },
    }


@app.post("/api/empleado/marcar")
def marcar(
    body: MarcarRequest,
    emp: Empleado = Depends(empleado_actual),
    db: Session = Depends(get_db),
):
    lugar = db.get(Lugar, emp.lugar_id)
    if not lugar or not lugar.activo:
        raise HTTPException(status_code=400, detail="Lugar no configurado")

    if not qr_payload_valido(lugar.id, lugar.qr_secreto, body.qr_token):
        registrar_fallo(db, emp.legajo, "qr_invalido", body.qr_token[:20])
        raise HTTPException(status_code=400, detail="Código o QR del puesto incorrecto (pedí el del día)")

    ok, dist, msg = dentro_de_geocerca(
        body.lat, body.lng, lugar.lat, lugar.lng, lugar.radio_metros, body.precision_metros
    )
    if not ok:
        registrar_fallo(db, emp.legajo, "fuera_de_zona", msg)
        raise HTTPException(status_code=400, detail=msg)

    ultima = (
        db.query(Marcacion)
        .filter(Marcacion.empleado_id == emp.id)
        .order_by(desc(Marcacion.registrado_en))
        .first()
    )
    if body.tipo == "entrada":
        if ultima and ultima.tipo == "entrada":
            if ultima.registrado_en.astimezone(timezone.utc).date() == datetime.now(timezone.utc).date():
                raise HTTPException(status_code=400, detail="Ya registraste entrada hoy. Marcá salida.")
    elif body.tipo == "salida":
        if not ultima or ultima.tipo != "entrada":
            raise HTTPException(status_code=400, detail="Primero tenés que marcar entrada")
        if ultima.registrado_en.astimezone(timezone.utc).date() != datetime.now(timezone.utc).date():
            raise HTTPException(status_code=400, detail="No hay entrada abierta para hoy")

    m = Marcacion(
        empleado_id=emp.id,
        lugar_id=lugar.id,
        tipo=body.tipo,
        lat=body.lat,
        lng=body.lng,
        precision_metros=body.precision_metros,
        distancia_metros=dist,
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return {
        "ok": True,
        "tipo": m.tipo,
        "hora": m.registrado_en.isoformat(),
        "distancia_metros": round(dist, 1),
    }


# --- Admin ---


@app.get("/api/admin/lugares")
def listar_lugares(_: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    rows = db.query(Lugar).order_by(Lugar.nombre).all()
    out = []
    for l in rows:
        codigo = codigo_dia_lugar(l.id, l.qr_secreto)
        out.append(
            {
                "id": l.id,
                "nombre": l.nombre,
                "lat": l.lat,
                "lng": l.lng,
                "radio_metros": l.radio_metros,
                "activo": l.activo,
                "codigo_dia": codigo,
                "qr_texto": f"L{l.id}:{codigo}",
            }
        )
    return out


@app.post("/api/admin/lugares")
def crear_lugar(body: LugarCreate, _: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    lugar = Lugar(
        nombre=body.nombre,
        lat=body.lat,
        lng=body.lng,
        radio_metros=body.radio_metros,
        qr_secreto=secrets.token_hex(16),
    )
    db.add(lugar)
    db.commit()
    db.refresh(lugar)
    return {"id": lugar.id}


@app.get("/api/admin/empleados")
def listar_empleados(_: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    rows = db.query(Empleado).order_by(Empleado.nombre).all()
    return [
        {
            "id": e.id,
            "legajo": e.legajo,
            "nombre": e.nombre,
            "lugar_id": e.lugar_id,
            "activo": e.activo,
            "dispositivo_id": e.dispositivo_id,
        }
        for e in rows
    ]


@app.post("/api/admin/empleados")
def crear_empleado(body: EmpleadoCreate, _: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    if db.query(Empleado).filter(Empleado.legajo == body.legajo.strip().upper()).first():
        raise HTTPException(status_code=400, detail="Legajo ya existe")
    emp = Empleado(
        legajo=body.legajo.strip().upper(),
        nombre=body.nombre,
        pin_hash=hash_pin(body.pin),
        lugar_id=body.lugar_id,
    )
    db.add(emp)
    db.commit()
    return {"id": emp.id}


@app.patch("/api/admin/empleados/{emp_id}/pin")
def cambiar_pin(emp_id: int, body: EmpleadoUpdatePin, _: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    emp = db.get(Empleado, emp_id)
    if not emp:
        raise HTTPException(status_code=404, detail="No encontrado")
    emp.pin_hash = hash_pin(body.pin)
    emp.dispositivo_id = None
    db.commit()
    return {"ok": True}


@app.get("/api/admin/hoy")
def resumen_hoy(_: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    inicio = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    empleados = db.query(Empleado).filter(Empleado.activo.is_(True)).all()
    filas = []
    for e in empleados:
        marc = (
            db.query(Marcacion)
            .filter(Marcacion.empleado_id == e.id, Marcacion.registrado_en >= inicio)
            .order_by(Marcacion.registrado_en)
            .all()
        )
        entrada = next((m for m in marc if m.tipo == "entrada"), None)
        salida = next((m for m in reversed(marc) if m.tipo == "salida"), None)
        filas.append(
            {
                "legajo": e.legajo,
                "nombre": e.nombre,
                "entrada": entrada.registrado_en.isoformat() if entrada else None,
                "salida": salida.registrado_en.isoformat() if salida else None,
                "estado": "ok"
                if entrada and salida
                else ("en_turno" if entrada else "ausente"),
            }
        )
    return filas


@app.get("/api/admin/marcaciones")
def historial(
    desde: str | None = None,
    hasta: str | None = None,
    _: dict = Depends(admin_actual),
    db: Session = Depends(get_db),
):
    q = db.query(Marcacion).join(Empleado).order_by(desc(Marcacion.registrado_en)).limit(500)
    if desde:
        q = q.filter(Marcacion.registrado_en >= datetime.fromisoformat(desde))
    if hasta:
        q = q.filter(Marcacion.registrado_en <= datetime.fromisoformat(hasta))
    rows = q.all()
    return [
        {
            "id": m.id,
            "legajo": m.empleado.legajo,
            "nombre": m.empleado.nombre,
            "lugar": m.lugar.nombre,
            "tipo": m.tipo,
            "hora": m.registrado_en.isoformat(),
            "distancia_metros": m.distancia_metros,
        }
        for m in rows
    ]


@app.get("/api/admin/export.csv")
def export_csv(_: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    inicio = datetime.now(timezone.utc) - timedelta(days=31)
    rows = (
        db.query(Marcacion)
        .join(Empleado)
        .filter(Marcacion.registrado_en >= inicio)
        .order_by(Marcacion.registrado_en)
        .all()
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["legajo", "nombre", "lugar", "tipo", "hora_utc", "distancia_m"])
    for m in rows:
        w.writerow(
            [
                m.empleado.legajo,
                m.empleado.nombre,
                m.lugar.nombre,
                m.tipo,
                m.registrado_en.isoformat(),
                m.distancia_metros,
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=marcaciones.csv"},
    )


@app.get("/api/admin/intentos")
def intentos_fallidos(_: dict = Depends(admin_actual), db: Session = Depends(get_db)):
    rows = db.query(IntentoFallido).order_by(desc(IntentoFallido.creado_en)).limit(100).all()
    return [
        {
            "legajo": r.legajo,
            "motivo": r.motivo,
            "detalle": r.detalle,
            "cuando": r.creado_en.isoformat(),
        }
        for r in rows
    ]


# --- Static web ---

if WEB.is_dir():
    app.mount("/shared", StaticFiles(directory=WEB / "shared"), name="shared")

    @app.get("/empleado/{rest:path}")
    def empleado_spa(rest: str = ""):
        f = WEB / "empleado" / (rest or "index.html")
        if f.is_file():
            return FileResponse(f)
        return FileResponse(WEB / "empleado" / "index.html")

    @app.get("/admin/{rest:path}")
    def admin_spa(rest: str = ""):
        f = WEB / "admin" / (rest or "index.html")
        if f.is_file():
            return FileResponse(f)
        return FileResponse(WEB / "admin" / "index.html")