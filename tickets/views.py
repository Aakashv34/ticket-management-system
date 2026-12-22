from django.db.models import Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from accounts.models import User
from .models import Ticket
from .serializers import TicketSerializer
from django.utils import timezone
from rest_framework import viewsets
from accounts.permissions import IsAdmin, IsAdminOrAgent
from . import ai_service


class TicketViewSet(viewsets.ModelViewSet):
    serializer_class = TicketSerializer
    @action(detail=True, methods=["post"], permission_classes=[IsAdminOrAgent])
    def analyze(self, request, pk=None):
        ticket = self.get_object()
        try:
            result = ai_service.analyze_ticket(ticket)
        except ai_service.AIServiceError as exc:
            return Response({"detail": str(exc)}, status=502)

        ticket.ai_summary = result["summary"]
        ticket.ai_category = result["category"]
        ticket.ai_priority = result["priority"]
        ticket.ai_suggested_response = result["suggested_response"]
        ticket.ai_analyzed_at = timezone.now()
        ticket.save()

        data = self.get_serializer(ticket).data
        data["ai_provider"] = ai_service.get_provider()
        return Response(data)

    def get_queryset(self):
        user = self.request.user
        queryset = Ticket.objects.select_related("created_by", "assigned_to")

        # Role-based visibility: users can never even see tickets that aren't theirs
        if user.role == "agent":
            queryset = queryset.filter(assigned_to=user)
        elif user.role == "customer":
            queryset = queryset.filter(created_by=user)

        params = self.request.query_params
        for field in ("status", "priority", "category"):
            value = params.get(field)
            if value:
                queryset = queryset.filter(**{field: value})
        search = params.get("search")
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(description__icontains=search)
            )
        return queryset

    def _check_customer_can_modify(self, ticket):
        if self.request.user.role == "customer" and ticket.status != Ticket.Status.OPEN:
            raise PermissionDenied("You can only change tickets that are still open.")

    def perform_create(self, serializer):
        if self.request.user.role == "agent":
            raise PermissionDenied("Support agents cannot create tickets.")
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        self._check_customer_can_modify(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role == "agent":
            raise PermissionDenied("Support agents cannot delete tickets.")
        self._check_customer_can_modify(instance)
        instance.delete()

    @action(detail=True, methods=["post"], permission_classes=[IsAdmin])
    def assign(self, request, pk=None):
        ticket = self.get_object()
        agent_id = request.data.get("agent_id")
        try:
            agent = User.objects.get(pk=agent_id, role="agent")
        except (User.DoesNotExist, ValueError, TypeError):
            return Response({"agent_id": "A valid support agent is required."}, status=400)
        ticket.assigned_to = agent
        ticket.save()
        return Response(self.get_serializer(ticket).data)