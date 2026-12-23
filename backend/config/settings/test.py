"""Settings for the test suite: no real services, no rate limits, own database."""

import os

from .development import *  # noqa: F401, F403

DATABASES["default"]["TEST"] = {"NAME": os.environ.get("TEST_DB_NAME", "test_obrix_suite")}  # noqa: F405
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
GROQ_API_KEY = ""
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
REST_FRAMEWORK = {**REST_FRAMEWORK, "DEFAULT_THROTTLE_RATES": {  # noqa: F405
    scope: None for scope in REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]}}  # noqa: F405
