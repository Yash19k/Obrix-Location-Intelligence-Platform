"""
Development settings: base.py plus conveniences for a local machine.

Reads backend/.env. Works natively on Windows (with the GDAL that ships with
PostgreSQL/PostGIS), on Linux and macOS, and in Docker.
"""

import os
from pathlib import Path

os.environ.setdefault("SECRET_KEY", "dev-secret-key-only-for-local-use-not-production")
os.environ.setdefault("DB_NAME", "obrix_db")
os.environ.setdefault("DB_USER", "postgres")
os.environ.setdefault("DB_PASSWORD", "")

# .env must be read before the defaults above are used by base.py
import environ  # noqa: E402

environ.Env.read_env(
    Path(__file__).resolve().parent.parent.parent / ".env",
    overwrite=not os.environ.get("OBRIX_IGNORE_ENV_FILE"),
)

from .base import *  # noqa: E402, F401, F403

DEBUG = True
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "testserver", "backend"]

# Windows: GDAL and GEOS come with PostgreSQL. Newest installed version first.
if os.name == "nt":
    for _bin in sorted(Path(r"C:\Program Files\PostgreSQL").glob("*/bin"), reverse=True):
        _gdal = sorted(_bin.glob("libgdal-*.dll"))
        if _gdal and (_bin / "libgeos_c.dll").exists():
            GDAL_LIBRARY_PATH = str(_gdal[-1])
            GEOS_LIBRARY_PATH = str(_bin / "libgeos_c.dll")
            os.environ["PATH"] = f"{_bin}{os.pathsep}{os.environ.get('PATH', '')}"
            break

DATABASES["default"]["CONN_MAX_AGE"] = 0  # noqa: F405
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
]
CORS_ALLOW_ALL_ORIGINS = True
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
