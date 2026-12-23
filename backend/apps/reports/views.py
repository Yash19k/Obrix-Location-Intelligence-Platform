"""Views for the reports app — supports list, retrieve, destroy, and regenerate."""

from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import MethodNotAllowed
from rest_framework.response import Response

from core.permissions import IsOwner
from core.throttles import AIThrottle
from .models import Report
from .serializers import ReportSerializer
from apps.ai.services.report_generator import ReportGenerator


class ReportViewSet(viewsets.ModelViewSet):
    serializer_class = ReportSerializer
    permission_classes = (permissions.IsAuthenticated, IsOwner)
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_throttles(self):
        return super().get_throttles() + ([AIThrottle()] if self.action == "regenerate" else [])

    def create(self, request, *args, **kwargs):
        """Reports are only made by POST /ai/report/."""
        raise MethodNotAllowed("POST")

    def get_queryset(self):
        return Report.objects.filter(user=self.request.user).order_by("-created_at")

    @action(detail=True, methods=["post"], url_path="regenerate")
    def regenerate(self, request, pk=None):
        """Write the report again from the same measured data."""
        report = self.get_object()
        analysis_data = report.analysis_json or {
            "latitude": report.latitude,
            "longitude": report.longitude,
            "business_type": report.business_type,
            "site_readiness_score": report.score,
        }

        ai_output = ReportGenerator.generate_full_report(analysis_data)
        report.ai_report_json = ai_output
        report.save(update_fields=["ai_report_json"])

        return Response(ReportSerializer(report).data, status=status.HTTP_200_OK)
