from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Lugar(Base):
    __tablename__ = "lugares"

    id = Column(Integer, primary_key=True)
    nombre = Column(String(120), nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    radio_metros = Column(Integer, default=100, nullable=False)
    qr_secreto = Column(String(64), nullable=False)
    activo = Column(Boolean, default=True)

    empleados = relationship("Empleado", back_populates="lugar")
    marcaciones = relationship("Marcacion", back_populates="lugar")


class Empleado(Base):
    __tablename__ = "empleados"

    id = Column(Integer, primary_key=True)
    legajo = Column(String(32), unique=True, nullable=False, index=True)
    nombre = Column(String(120), nullable=False)
    pin_hash = Column(String(255), nullable=False)
    lugar_id = Column(Integer, ForeignKey("lugares.id"), nullable=False)
    activo = Column(Boolean, default=True)
    dispositivo_id = Column(String(128), nullable=True)

    lugar = relationship("Lugar", back_populates="empleados")
    marcaciones = relationship("Marcacion", back_populates="empleado")


class Marcacion(Base):
    __tablename__ = "marcaciones"

    id = Column(Integer, primary_key=True)
    empleado_id = Column(Integer, ForeignKey("empleados.id"), nullable=False)
    lugar_id = Column(Integer, ForeignKey("lugares.id"), nullable=False)
    tipo = Column(String(10), nullable=False)  # entrada | salida
    registrado_en = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    precision_metros = Column(Float, nullable=True)
    distancia_metros = Column(Float, nullable=True)

    empleado = relationship("Empleado", back_populates="marcaciones")
    lugar = relationship("Lugar", back_populates="marcaciones")


class IntentoFallido(Base):
    __tablename__ = "intentos_fallidos"

    id = Column(Integer, primary_key=True)
    legajo = Column(String(32), nullable=True)
    motivo = Column(String(80), nullable=False)
    detalle = Column(Text, nullable=True)
    creado_en = Column(DateTime(timezone=True), default=utcnow, nullable=False)