from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 12
    admin_user: str = "supervisor"
    admin_password: str = "Muni2026!"
    database_url: str = "sqlite:///./data/asistencia.db"
    cors_origins: str = "*"

    class Config:
        env_file = ".env"


settings = Settings()