"""Environment-driven application settings (no secrets in code)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ESM_", env_file=".env", extra="ignore")

    environment: str = "development"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    dataset_dir: Path = PROJECT_ROOT / "synthetic_dataset"
    documents_dir: Path = PROJECT_ROOT / "frontend" / "public" / "documents"
    max_upload_bytes: int = 2_000_000          # per record
    rate_limit_per_minute: int = 60            # per client, all public endpoints
    evaluation_rate_limit_per_minute: int = 20
    strict_terminology: bool = False
    # HL7 FHIR validator with ndhm.in#6.5.0 (Stage 1a). required = refuse to evaluate if it cannot run;
    # optional = fall back to the built-in checks with a warning; off = built-in checks only.
    hl7_validator: str = "required"
    java_path: str = ""
    validator_jar: Path = PROJECT_ROOT / "backend" / "vendor" / "validator_cli.jar"
    validator_ig: str = str(PROJECT_ROOT / "backend" / "vendor" / "ndhm.in-6.5.0.tgz")
    validator_tx: str = "n/a"                 # terminology server; n/a keeps every record on this machine
    validator_timeout_seconds: int = 300
    log_level: str = "INFO"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
