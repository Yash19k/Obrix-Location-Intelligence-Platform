"""Views for the AI application module."""

import logging
import uuid

from django.db import transaction
from rest_framework import generics, permissions, status, views
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from apps.analysis.models import AnalysisRequest
from apps.reports.models import Report
from apps.reports.serializers import ReportSerializer
from core.throttles import AIThrottle

from .models import AIConversation, AIMessage
from .serializers import (
    AIChatRequestSerializer,
    AIConversationSerializer,
    AIMessageSerializer,
    GenerateReportRequestSerializer,
)
from .services.analysis_data import compact, compact_context, from_request
from .services.domain_guard_service import DomainGuardService
from .services.groq_service import GroqService
from .services.prompt_builder import PromptBuilder
from .services.report_generator import ReportGenerator

logger = logging.getLogger(__name__)

UNAVAILABLE = "Obrix AI is temporarily unavailable. Your location analysis is still available."


def _stored_analysis(user, analysis_id) -> dict:
    analysis = AnalysisRequest.objects.select_related("result").filter(id=analysis_id, user=user).first()
    if analysis is None:
        raise NotFound("Analysis not found.")
    if not hasattr(analysis, "result"):
        raise ValidationError("This analysis has no result, so there is nothing to report on.")
    return from_request(analysis)


def _with_stored_facts(user, context: dict) -> dict:
    """The browser may only hold a summary; our stored analysis has all the facts."""
    def full(analysis):
        try:
            uuid.UUID(analysis.get("id") or "")
        except ValueError:
            return analysis
        stored = AnalysisRequest.objects.select_related("result").filter(
            id=analysis["id"], user=user, result__isnull=False).first()
        return from_request(stored) if stored else analysis

    if "primaryResult" in context:
        return {key: full(value) for key, value in context.items()}
    return full(context) if context else context


class GenerateReportView(views.APIView):
    """
    POST /api/v1/ai/report/
    Writes and stores a report. ``analysis_request_id`` is preferred: the facts
    then come from our database and not from the browser.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def get_throttles(self):
        return super().get_throttles() + [AIThrottle()]

    def post(self, request, *args, **kwargs):
        serializer = GenerateReportRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        analysis_id = serializer.validated_data.get("analysis_request_id")
        analysis = (_stored_analysis(request.user, analysis_id) if analysis_id
                    else compact(serializer.validated_data["analysis_data"]))
        lat, lon = analysis["latitude"], analysis["longitude"]
        if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValidationError("The analysis has no valid coordinates.")
        if analysis["site_readiness_score"] is None:
            raise ValidationError("The analysis has no score.")

        business = analysis["business_type"] or "business"
        report = Report.objects.create(
            user=request.user,
            title=f"AI Consulting Report: {business.title()} ({lat:.3f}, {lon:.3f})",
            business_type=business,
            latitude=round(lat, 6),
            longitude=round(lon, 6),
            score=analysis["site_readiness_score"],
            analysis_json=analysis,
            ai_report_json=ReportGenerator.generate_full_report(analysis),
            request_ids=[analysis_id] if analysis_id else [],
        )
        return Response(ReportSerializer(report).data, status=status.HTTP_201_CREATED)


class ConversationListCreateView(generics.ListCreateAPIView):
    """
    GET /api/v1/ai/conversations/
    POST /api/v1/ai/conversations/
    """
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = AIConversationSerializer

    def get_queryset(self):
        return AIConversation.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class ConversationDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    GET /api/v1/ai/conversations/{id}/
    PATCH /api/v1/ai/conversations/{id}/
    DELETE /api/v1/ai/conversations/{id}/
    """
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = AIConversationSerializer
    lookup_field = 'id'

    def get_queryset(self):
        return AIConversation.objects.filter(user=self.request.user)


class ConversationMessagesView(generics.ListAPIView):
    """
    GET /api/v1/ai/conversations/{id}/messages/
    """
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = AIMessageSerializer

    def get_queryset(self):
        conv_id = self.kwargs.get('id')
        return AIMessage.objects.filter(conversation_id=conv_id, conversation__user=self.request.user)


class ChatView(views.APIView):
    """
    POST /api/v1/ai/chat/
    Answers a question, optionally about an analysis or a comparison, and stores
    both sides of the conversation. Nothing is stored when the model fails, so a
    retry does not leave empty or duplicated conversations behind.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def get_throttles(self):
        return super().get_throttles() + [AIThrottle()]

    def post(self, request, *args, **kwargs):
        serializer = AIChatRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        message = data["message"].strip()
        context_type = data["context_type"]
        context = _with_stored_facts(request.user, compact_context(data.get("analysis_context")))

        conversation, history = None, []
        if data.get("conversation_id"):
            conversation = AIConversation.objects.filter(id=data["conversation_id"], user=request.user).first()
            if conversation is None:
                raise NotFound("Conversation not found.")
            if conversation.analysis_context:
                context_type = conversation.context_type
                context = compact_context(conversation.analysis_context)
            recent = conversation.messages.order_by("-created_at").values("role", "content")[:10]
            history = [dict(m) for m in reversed(recent)]
        if not history:
            history = self._from_browser(data.get("conversation_history"))

        relevant, answer = DomainGuardService.check_relevance(message)
        if relevant:
            try:
                answer = GroqService.chat_completion(
                    messages=[*history, {"role": "user", "content": message}],
                    system_prompt=PromptBuilder.build_chat_system_prompt(context_type, context))
            except Exception as exc:
                logger.error("Chat failed: %s", exc)
                return Response({"error": UNAVAILABLE, "message": UNAVAILABLE, "code": "ai_unavailable"},
                                status=status.HTTP_503_SERVICE_UNAVAILABLE)

        with transaction.atomic():
            if conversation is None:
                conversation = AIConversation.objects.create(
                    user=request.user, title=PromptBuilder.generate_auto_title(message),
                    context_type=context_type, analysis_context=context)
            elif conversation.title == "New Conversation":
                conversation.title = PromptBuilder.generate_auto_title(message)
            if context and not conversation.analysis_context:
                conversation.analysis_context, conversation.context_type = context, context_type
            AIMessage.objects.create(conversation=conversation, role="user", content=message)
            AIMessage.objects.create(conversation=conversation, role="assistant", content=answer)
            conversation.save()
        return Response({"answer": answer, "conversation_id": str(conversation.id), "title": conversation.title})

    @staticmethod
    def _from_browser(items) -> list[dict]:
        history = []
        for item in (items or [])[-10:]:
            role = item.get("role") or ("user" if item.get("isUser") else "assistant")
            content = item.get("content") or item.get("text")
            if role in ("user", "assistant") and isinstance(content, str) and content.strip():
                history.append({"role": role, "content": content[:3000]})
        return history
