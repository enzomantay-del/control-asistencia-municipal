import math


def distancia_metros(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Haversine entre dos puntos WGS84."""
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def dentro_de_geocerca(
    lat: float, lng: float, centro_lat: float, centro_lng: float, radio: int, precision: float | None
) -> tuple[bool, float, str | None]:
    d = distancia_metros(lat, lng, centro_lat, centro_lng)
    if precision is not None and precision > max(50, radio * 0.8):
        return False, d, f"GPS impreciso ({precision:.0f} m). Salí al exterior y volvé a intentar."
    if d > radio:
        return False, d, f"Estás a {d:.0f} m del puesto (máximo {radio} m)."
    return True, d, None