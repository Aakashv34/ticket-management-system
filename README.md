# AI-Powered Support Ticket Management System

A support ticket system built with **Django, Django REST Framework and PostgreSQL**, with role-based dashboards and AI ticket analysis (summary, category, priority and suggested response).

## Features

- Three roles: **Admin**, **Support Agent**, **Customer**, with permissions enforced in the backend API and reflected in the frontend.
- JWT authentication (login, token refresh, customer self-registration).
- Ticket CRUD with search and filters (status, priority, category).
- Admin can assign tickets to agents and manage users.
- AI analysis: summary, category, priority and suggested response, stored on the ticket.
- Validation and error handling on both backend and frontend.
- Automated tests for permissions, validation and AI handling.

## Tech Stack

Python, Django 5.2, Django REST Framework, SimpleJWT, PostgreSQL, plain HTML/CSS/JavaScript frontend (served by Django), Gemini API (optional, mock mode by default).

## Project Structure

```
Ticket_Management_System/
├── config/            # Django project settings and root URLs
├── accounts/          # Custom user model, roles, permissions, auth and user APIs
├── tickets/           # Ticket model, ticket APIs, AI service, tests
│   ├── ai_service.py  # AI prompt, provider calls, response validation
│   └── tests.py
├── frontend/
│   ├── templates/     # login + one dashboard page per role
│   └── static/        # css and js (api.js is the shared API helper)
├── .env.example
├── requirements.txt
└── manage.py
```

## Setup

Requirements: Python 3.10+ and PostgreSQL.

1. **Clone and enter the project**
   ```bash
   git clone https://github.com/Aakashv34/ticket-management-system
   cd Ticket_Management_System
   ```

2. **Create and activate a virtual environment** (Windows PowerShell)
   ```powershell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```
   On macOS/Linux: `source venv/bin/activate`

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Create the database** in PostgreSQL (for example with pgAdmin): a database named `ticket_db`.

5. **Configure environment variables**: copy `.env.example` to `.env` and fill in the values (see the table below).

6. **Run migrations**
   ```bash
   python manage.py migrate
   ```

7. **Create the admin user**
   ```bash
   python manage.py createsuperuser
   ```
   Superusers automatically get the `admin` role.

8. **Run the app** (backend and frontend are served together)
   ```bash
   python manage.py runserver
   ```
   Open http://127.0.0.1:8000/ and log in. The Django admin site is at `/admin/`.

9. **Create test users**: log in as the admin, open the **Users** tab and create a Support Agent and a Customer. Customers can also register themselves on the login page.

10. **Run the tests**
    ```bash
    python manage.py test
    ```

### Environment variables

| Variable | Description |
|---|---|
| `SECRET_KEY` | Django secret key |
| `DEBUG` | `True` for development, `False` for production |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` | PostgreSQL connection |
| `AI_PROVIDER` | `mock` (default) or `gemini` |
| `GEMINI_API_KEY` | Gemini API key (only needed when `AI_PROVIDER=gemini`) |
| `GEMINI_MODEL` | Gemini model name, for example `gemini-2.5-flash` |

## Roles and Permissions

| Action | Admin | Agent | Customer |
|---|---|---|---|
| View tickets | All | Only assigned to them | Only their own |
| Create ticket | Yes | No | Yes |
| Update ticket | All fields | Title, description, category, priority, status | Title and description, only while status is Open |
| Delete ticket | Yes | No | Only while status is Open |
| Assign ticket to an agent | Yes | No | No |
| Run AI analysis | Yes | Yes (assigned tickets) | No |
| Manage users | Yes | No | No |

## API Documentation

Base URL: `http://127.0.0.1:8000/api`. All endpoints except login, register and refresh need the header `Authorization: Bearer <access_token>`.

### Authentication

| Method | Endpoint | Description | Access |
|---|---|---|---|
| POST | `/auth/login/` | Body `{username, password}`. Returns `access`, `refresh` and `user` (with role) | Public |
| POST | `/auth/refresh/` | Body `{refresh}`. Returns a new `access` token | Public |
| POST | `/auth/register/` | Body `{username, email, password}`. Always creates a Customer | Public |
| GET | `/auth/me/` | Current user | Any logged-in user |

### Users (Admin only)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/users/` | List users. Optional `?role=agent` |
| POST | `/users/` | Create a user (`username`, `password`, `role`, ...) |
| GET / PUT / PATCH | `/users/<id>/` | Retrieve or update a user |
| DELETE | `/users/<id>/` | Delete a user (not yourself) |

### Tickets

| Method | Endpoint | Description | Access |
|---|---|---|---|
| GET | `/tickets/` | List visible tickets. Filters: `?status=&priority=&category=&search=` | All roles (scoped by role) |
| POST | `/tickets/` | Create a ticket `{title, description}` (admin may also set category/priority) | Admin, Customer |
| GET | `/tickets/<id>/` | Retrieve a ticket | Scoped by role |
| PATCH | `/tickets/<id>/` | Update a ticket | Per the permission table |
| DELETE | `/tickets/<id>/` | Delete a ticket | Admin, Customer (own, Open) |
| POST | `/tickets/<id>/assign/` | Body `{agent_id}` | Admin |
| POST | `/tickets/<id>/analyze/` | Run AI analysis and store the result | Admin, Agent |

**Ticket fields:** `id, title, description, category, priority, status, created_by, assigned_to, ai_summary, ai_category, ai_priority, ai_suggested_response, ai_analyzed_at, created_at, updated_at`

**Choices:** category `technical | account | payment | general`, priority `low | medium | high`, status `open | in_progress | resolved | closed`.

**Status codes:** `200/201/204` success, `400` validation error, `401` missing or expired token, `403` not allowed for your role, `404` not found (including tickets you may not see), `502` AI service failure.

**Example error (400):**
```json
{ "title": ["Title must be at least 5 characters."] }
```

## Brief Explanation

### AI integration

`tickets/ai_service.py` sends the ticket title and description to a Generative AI API with a structured prompt. The prompt gives the AI a role, asks for JSON only, lists the allowed category and priority values and defines what each priority level means. The reply is never trusted: it is parsed and every field is validated (valid JSON, non-empty summary and response, category and priority from the allowed lists). The validated result is saved on the ticket in the `ai_*` fields.

Failure handling: timeouts, network errors, non-200 responses, invalid JSON and invalid values all raise `AIServiceError`. The API then returns `502` with a clear message and leaves the ticket unchanged. The frontend shows the message.

**Mock mode:** with `AI_PROVIDER=mock` (the default) a keyword-based mock produces the result, and every mock output is labelled `[MOCK]`. To use the real provider, set `AI_PROVIDER=gemini`, add `GEMINI_API_KEY` and restart. To use another provider (for example OpenAI), add one function that calls it and returns text, then route to it in `analyze_ticket`. The views, validation and frontend do not change.

### Role-based access control

- Each user has a `role` field on a custom user model.
- Authentication uses JWT. Every API is locked by default (`IsAuthenticated`).
- **Visibility** is enforced in `TicketViewSet.get_queryset`, which filters tickets by role. A ticket that isn't yours is simply not found (404).
- **Field-level rules** are enforced in the serializer's `validate`, so a customer cannot change status or assignment even by calling the API directly.
- **Action rules** (create, delete, customer edit lock, assign, analyze) are enforced in the view and with permission classes.
- Registration never accepts a role, so nobody can sign up as an admin.
- The frontend also hides actions the user cannot use and redirects users to their own dashboard, but this is only for usability. The backend is the real protection.

### Frontend to API connection

The frontend is plain HTML, CSS and JavaScript served by Django. Pages call the REST API with `fetch()` through one shared helper (`static/js/api.js`) which:

- adds the JWT in the `Authorization` header,
- refreshes an expired access token once and logs the user out if that fails,
- converts API validation errors into readable messages.

Login stores the tokens and the user's role, then redirects to `/dashboard/admin/`, `/dashboard/agent/` or `/dashboard/customer/`. Each dashboard checks the role before loading data. Buttons show loading states while requests run, errors are displayed on the page, and all user-provided text is escaped before it is rendered.

## Possible Improvements

- Token blacklisting on logout, and HttpOnly cookies instead of `localStorage`.
- Pagination for ticket lists.
- A separate table to keep the history of AI analyses.
- Email notifications when a ticket is assigned or resolved.
- Run the AI call in a background task (Celery) for slow providers.