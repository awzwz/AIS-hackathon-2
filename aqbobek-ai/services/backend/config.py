from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+asyncpg://aqbobek:aqbobek_secret@localhost:5432/aqbobek"
    REDIS_URL: str = "redis://localhost:6379"
    CHROMADB_HOST: str = "localhost"
    CHROMADB_PORT: int = 8003
    OPENAI_API_KEY: str = ""
    NLP_SERVICE_URL: str = "http://nlp-service:8002"
    BOT_SERVICE_URL: str = "http://bot-service:8001"
    SECRET_KEY: str = "supersecretkey"

    class Config:
        env_file = ".env"

settings = Settings()
