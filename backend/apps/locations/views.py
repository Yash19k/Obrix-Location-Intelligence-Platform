"""Views for the locations app — full CRUD via ModelViewSet."""

from rest_framework import permissions, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsOwner
from core.throttles import GeocodeThrottle

from . import geocoding
from .models import SavedLocation
from .serializers import SavedLocationSerializer


class SavedLocationViewSet(viewsets.ModelViewSet):
    """
    CRUD for user-saved locations.
    All queries are automatically scoped to the authenticated user.
    """

    serializer_class = SavedLocationSerializer
    permission_classes = (permissions.IsAuthenticated, IsOwner)
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        """
        Return only the locations belonging to the current user.
        This is a critical security boundary — never return all locations.
        """
        return SavedLocation.objects.filter(user=self.request.user).order_by("-created_at")


class GeocodeView(APIView):
    """GET /api/v1/geocode/?q=...&lat=...&lon=... — find a place by name."""

    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = (GeocodeThrottle,)

    def get(self, request):
        def coordinate(key, limit):
            try:
                value = float(request.query_params[key])
            except (KeyError, ValueError):
                return None
            return value if abs(value) <= limit else None

        results, complete = geocoding.search(
            request.query_params.get("q", ""), coordinate("lat", 90), coordinate("lon", 180))
        return Response({"results": results, "complete": complete})
