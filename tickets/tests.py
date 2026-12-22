import os
from unittest.mock import patch

from rest_framework.test import APITestCase

from accounts.models import User

from . import ai_service
from .models import Ticket


class TicketAPITests(APITestCase):
    def setUp(self):
        pw = "Pass12345!"
        self.admin = User.objects.create_user("admin1", password=pw, role="admin")
        self.agent = User.objects.create_user("agent1", password=pw, role="agent")
        self.agent2 = User.objects.create_user("agent2", password=pw, role="agent")
        self.customer = User.objects.create_user("cust1", password=pw, role="customer")
        self.customer2 = User.objects.create_user("cust2", password=pw, role="customer")

        self.ticket = Ticket.objects.create(
            title="Payment failed",
            description="I was charged twice for my invoice.",
            created_by=self.customer,
            assigned_to=self.agent,
        )
        self.other_ticket = Ticket.objects.create(
            title="Cannot login",
            description="Password reset email never arrives.",
            created_by=self.customer2,
        )

    # ---------- authentication ----------
    def test_unauthenticated_request_is_rejected(self):
        res = self.client.get("/api/tickets/")
        self.assertEqual(res.status_code, 401)

    def test_register_ignores_role_and_creates_customer(self):
        res = self.client.post(
            "/api/auth/register/",
            {"username": "newbie", "password": "StrongPass#2026", "role": "admin"},
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(User.objects.get(username="newbie").role, "customer")

    # ---------- visibility ----------
    def test_customer_sees_only_own_tickets(self):
        self.client.force_authenticate(self.customer)
        res = self.client.get("/api/tickets/")
        self.assertEqual([t["id"] for t in res.data], [self.ticket.id])

    def test_customer_cannot_open_another_customers_ticket(self):
        self.client.force_authenticate(self.customer)
        res = self.client.get(f"/api/tickets/{self.other_ticket.id}/")
        self.assertEqual(res.status_code, 404)

    def test_agent_sees_only_assigned_tickets(self):
        self.client.force_authenticate(self.agent)
        res = self.client.get("/api/tickets/")
        self.assertEqual([t["id"] for t in res.data], [self.ticket.id])

    def test_other_agent_sees_nothing(self):
        self.client.force_authenticate(self.agent2)
        res = self.client.get("/api/tickets/")
        self.assertEqual(len(res.data), 0)

    def test_admin_sees_all_tickets(self):
        self.client.force_authenticate(self.admin)
        res = self.client.get("/api/tickets/")
        self.assertEqual(len(res.data), 2)

    # ---------- create / update / delete rules ----------
    def test_customer_can_create_ticket(self):
        self.client.force_authenticate(self.customer)
        res = self.client.post(
            "/api/tickets/",
            {"title": "New problem", "description": "Something is wrong with my account."},
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["created_by"], self.customer.id)

    def test_ticket_validation_rejects_short_title(self):
        self.client.force_authenticate(self.customer)
        res = self.client.post("/api/tickets/", {"title": "abc", "description": "A long enough description."})
        self.assertEqual(res.status_code, 400)
        self.assertIn("title", res.data)

    def test_agent_cannot_create_ticket(self):
        self.client.force_authenticate(self.agent)
        res = self.client.post(
            "/api/tickets/",
            {"title": "Agent ticket", "description": "Agents must not create tickets."},
        )
        self.assertEqual(res.status_code, 403)

    def test_customer_cannot_change_status(self):
        self.client.force_authenticate(self.customer)
        res = self.client.patch(f"/api/tickets/{self.ticket.id}/", {"status": "closed"})
        self.assertEqual(res.status_code, 400)

    def test_customer_cannot_edit_ticket_once_in_progress(self):
        self.ticket.status = "in_progress"
        self.ticket.save()
        self.client.force_authenticate(self.customer)
        res = self.client.patch(f"/api/tickets/{self.ticket.id}/", {"title": "Changed title"})
        self.assertEqual(res.status_code, 403)

    def test_customer_can_delete_own_open_ticket(self):
        self.client.force_authenticate(self.customer2)
        res = self.client.delete(f"/api/tickets/{self.other_ticket.id}/")
        self.assertEqual(res.status_code, 204)

    def test_agent_can_update_status_but_not_delete(self):
        self.client.force_authenticate(self.agent)
        res = self.client.patch(f"/api/tickets/{self.ticket.id}/", {"status": "resolved"})
        self.assertEqual(res.status_code, 200)
        res = self.client.delete(f"/api/tickets/{self.ticket.id}/")
        self.assertEqual(res.status_code, 403)

    # ---------- assignment ----------
    def test_admin_can_assign_ticket_to_agent(self):
        self.client.force_authenticate(self.admin)
        res = self.client.post(f"/api/tickets/{self.other_ticket.id}/assign/", {"agent_id": self.agent2.id})
        self.assertEqual(res.status_code, 200)
        self.other_ticket.refresh_from_db()
        self.assertEqual(self.other_ticket.assigned_to, self.agent2)

    def test_cannot_assign_ticket_to_a_customer(self):
        self.client.force_authenticate(self.admin)
        res = self.client.post(f"/api/tickets/{self.ticket.id}/assign/", {"agent_id": self.customer.id})
        self.assertEqual(res.status_code, 400)

    def test_customer_cannot_assign_ticket(self):
        self.client.force_authenticate(self.customer)
        res = self.client.post(f"/api/tickets/{self.ticket.id}/assign/", {"agent_id": self.agent.id})
        self.assertEqual(res.status_code, 403)

    # ---------- AI analysis ----------
    @patch.dict(os.environ, {"AI_PROVIDER": "mock"})
    def test_agent_can_analyze_assigned_ticket(self):
        self.client.force_authenticate(self.agent)
        res = self.client.post(f"/api/tickets/{self.ticket.id}/analyze/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["ai_provider"], "mock")
        self.ticket.refresh_from_db()
        self.assertEqual(self.ticket.ai_category, "payment")
        self.assertIsNotNone(self.ticket.ai_analyzed_at)

    @patch.dict(os.environ, {"AI_PROVIDER": "mock"})
    def test_customer_cannot_analyze(self):
        self.client.force_authenticate(self.customer)
        res = self.client.post(f"/api/tickets/{self.ticket.id}/analyze/")
        self.assertEqual(res.status_code, 403)

    @patch.dict(os.environ, {"AI_PROVIDER": "mock"})
    def test_agent_cannot_analyze_unassigned_ticket(self):
        self.client.force_authenticate(self.agent)
        res = self.client.post(f"/api/tickets/{self.other_ticket.id}/analyze/")
        self.assertEqual(res.status_code, 404)

    def test_ai_failure_returns_502_and_leaves_ticket_unchanged(self):
        self.client.force_authenticate(self.agent)
        with patch("tickets.views.ai_service.analyze_ticket", side_effect=ai_service.AIServiceError("AI down")):
            res = self.client.post(f"/api/tickets/{self.ticket.id}/analyze/")
        self.assertEqual(res.status_code, 502)
        self.ticket.refresh_from_db()
        self.assertEqual(self.ticket.ai_summary, "")


class AIResponseValidationTests(APITestCase):
    def test_valid_json_is_parsed(self):
        raw = '{"summary": "s", "category": "Payment", "priority": "HIGH", "suggested_response": "r"}'
        result = ai_service._parse_and_validate(raw)
        self.assertEqual(result["category"], "payment")
        self.assertEqual(result["priority"], "high")

    def test_json_inside_code_fence_is_parsed(self):
        raw = '```json\n{"summary": "s", "category": "general", "priority": "low", "suggested_response": "r"}\n```'
        self.assertEqual(ai_service._parse_and_validate(raw)["category"], "general")

    def test_invalid_json_is_rejected(self):
        with self.assertRaises(ai_service.AIServiceError):
            ai_service._parse_and_validate("this is not json")

    def test_invalid_category_is_rejected(self):
        raw = '{"summary": "s", "category": "weird", "priority": "low", "suggested_response": "r"}'
        with self.assertRaises(ai_service.AIServiceError):
            ai_service._parse_and_validate(raw)

    def test_missing_field_is_rejected(self):
        raw = '{"summary": "s", "category": "general", "priority": "low"}'
        with self.assertRaises(ai_service.AIServiceError):
            ai_service._parse_and_validate(raw)