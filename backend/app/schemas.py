from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class LoginEmpleado(BaseModel):
    legajo: str = Field(min_length=1, max_length=32)
    pin: str = Field(min_length=4, max_length=12)
    dispositivo_id: str | None = Field(default=None, max_length=128)


class LoginAdmin(BaseModel):
    usuario: str
    password: str


class MarcarRequest(BaseModel):
    tipo: Literal["entrada", "salida"]
    lat: float
    lng: float
    precision_metros: float | None = None
    qr_token: str = Field(min_length=4, max_length=64)


class LugarCreate(BaseModel):
    nombre: str
    lat: float
    lng: float
    radio_metros: int = 100


class EmpleadoCreate(BaseModel):
    legajo: str
    nombre: str
    pin: str
    lugar_id: int


class EmpleadoUpdatePin(BaseModel):
    pin: str


class MarcacionOut(BaseModel):
    id: int
    tipo: str
    registrado_en: datetime
    distancia_metros: float | None

    class Config:
        from_attributes = True