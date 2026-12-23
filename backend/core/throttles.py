"""Rate limits for the endpoints that are expensive or worth attacking."""

from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class LoginThrottle(AnonRateThrottle):
    scope = "login"


class RegisterThrottle(AnonRateThrottle):
    scope = "register"


class AnalysisThrottle(UserRateThrottle):
    scope = "analysis"


class AIThrottle(UserRateThrottle):
    scope = "ai"


class GeocodeThrottle(UserRateThrottle):
    scope = "geocode"
