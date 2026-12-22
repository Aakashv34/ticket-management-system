from rest_framework import serializers

from .models import Ticket

CUSTOMER_FIELDS = {"title", "description"}
AGENT_FIELDS = {"title", "description", "category", "priority", "status"}


class TicketSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    assigned_to_name = serializers.SerializerMethodField()

    class Meta:
        model = Ticket
        fields = (
            "id", "title", "description", "category", "priority", "status",
            "created_by", "created_by_name", "assigned_to", "assigned_to_name",
            "ai_summary", "ai_category", "ai_priority", "ai_suggested_response",
            "ai_analyzed_at", "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "created_by", "ai_summary", "ai_category", "ai_priority",
            "ai_suggested_response", "ai_analyzed_at", "created_at", "updated_at",
        )

    def get_created_by_name(self, obj):
        return obj.created_by.username

    def get_assigned_to_name(self, obj):
        return obj.assigned_to.username if obj.assigned_to else None

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 5:
            raise serializers.ValidationError("Title must be at least 5 characters.")
        return value

    def validate_description(self, value):
        value = value.strip()
        if len(value) < 10:
            raise serializers.ValidationError("Description must be at least 10 characters.")
        return value

    def validate_assigned_to(self, value):
        if value and value.role != "agent":
            raise serializers.ValidationError("Tickets can only be assigned to support agents.")
        return value

    def validate(self, attrs):
        user = self.context["request"].user
        if user.role == "admin":
            return attrs
        allowed = CUSTOMER_FIELDS if user.role == "customer" else AGENT_FIELDS
        forbidden = set(attrs) - allowed
        if forbidden:
            raise serializers.ValidationError(
                {field: "You are not allowed to change this field." for field in forbidden}
            )
        return attrs