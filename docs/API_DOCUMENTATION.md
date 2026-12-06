# PROJECT ECHO · REST API Documentation

Base URL: `/api`  
Authentication: HTTP-only `echo_session` cookie + `X-CSRF-Token` header (copied from readable `echo_csrf` cookie) on all state-changing authenticated requests (`POST`, `PATCH`, `PUT`, `DELETE`).  
Organization Context: `X-Organization-Id` header (validated server-side against `organization_members`).

## Health
- `GET /api/health` — Returns database connectivity, `pgvector` extension availability, Gemini configuration status, and SMTP status.

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Create user + new organization (`ADMIN`) or join via `invitationToken`.
- `POST /api/auth/verify-email` — Verify account via `{ token }` or `{ email, otp }`.
- `POST /api/auth/resend-verification` — Issue new single-use verification OTP/link.
- `POST /api/auth/login` — Authenticate with Argon2id + progressive lockout + session rotation.
- `POST /api/auth/logout` — Revoke current session and clear cookies.
- `GET /api/auth/me` — Return user profile, memberships, active org/role, and voice preferences.
- `PATCH /api/auth/profile` — Update full name or preferred language.
- `POST /api/auth/forgot-password` — Issue single-use 30-min reset token.
- `POST /api/auth/reset-password` — Reset password and revoke all active sessions.
- `GET /api/auth/sessions` — List active sessions for current user.
- `DELETE /api/auth/sessions/:id` — Revoke a specific session.

## Organizations & Projects (`/api/organizations`)
- `POST /api/organizations` — Create organization and assign creator as `ADMIN`.
- `GET /api/organizations` — List organizations the authenticated user belongs to.
- `GET /api/organizations/:id` — Get organization details & projects (member-only).
- `PATCH /api/organizations/:id` — Update organization settings (`ADMIN` only).
- `POST /api/organizations/:id/switch` — Switch active organization in current session.
- `GET /api/organizations/:id/projects` — List organization projects.
- `POST /api/organizations/:id/projects` — Create project (`ADMIN` or `MANAGER`).

## Members (`/api/members`)
- `GET /api/members` — List active members (plus pending invitations for `ADMIN`/`MANAGER`).
- `POST /api/members/invite` — Create 7-day invitation (`ADMIN` only).
- `POST /api/members/accept-invitation` — Accept invitation for matching authenticated email.
- `PATCH /api/members/:id/role` — Update member role (`ADMIN` only; prevents demoting last Admin).
- `DELETE /api/members/:id` — Soft-remove member (`ADMIN` only; prevents removing last Admin).

## Documents & Knowledge (`/api/documents`, `/api/knowledge`)
- `POST /api/documents/upload` — Multipart upload (`.pdf`, `.docx`, `.txt`, `.md`, max 10 files / 25MB each) or manual/transcript JSON ingestion.
- `GET /api/documents` — Paginated document listing with search, category, project, status, and date filters.
- `GET /api/documents/:id` — Document metadata, raw extracted text, and ordered chunks.
- `POST /api/documents/:id/reprocess` — Re-run extraction, chunking, and embedding generation.
- `DELETE /api/documents/:id` — Soft-delete document (`ADMIN`, `MANAGER`, or uploader).
- `GET /api/knowledge` — List recent knowledge chunks.
- `GET /api/knowledge/search?q=...` — Semantic (`pgvector` / SQL cosine) or lexical FTS search.
- `GET /api/knowledge/:id` — Retrieve single knowledge chunk with source reference.

## CATALYST AI, Voice & Languages (`/api/ai`, `/api/voice`, `/api/languages`)
- `POST /api/ai/chat` — Grounded Gemini RAG chat with multilingual auto-matching and citations.
- `GET /api/ai/conversations` — List user's conversations in active org.
- `GET /api/ai/conversations/:id` — Get conversation and messages.
- `DELETE /api/ai/conversations/:id` — Soft-delete conversation.
- `GET /api/voice/preferences` / `PATCH /api/voice/preferences` — Read/update user voice & privacy preferences.
- `POST /api/voice/session` / `DELETE /api/voice/session/:id` — Track voice session metadata (no raw audio stored).
- `POST /api/voice/command` — Intent parser for navigation, language switch, translation, speech control, and sensitive-action confirmation.
- `POST /api/voice/transcribe` — Browser transcript normalization or Gemini audio transcription.
- `POST /api/voice/speak` — TTS provider metadata & locale capability check.
- `GET /api/languages` / `GET /api/languages/supported` / `GET /api/languages/voice-capabilities` — BCP-47 registry and capability matrix.
- `POST /api/languages/detect` — Script + lexical + Gemini language detection (including Tanglish).
- `POST /api/languages/translate` — Gemini translation preserving document titles/citations.

## Discovery, Graph, Decisions, Conflicts, Analytics & Notifications
- `GET /api/discoveries` / `GET /api/discoveries/:id` / `POST /api/discoveries/analyze` / `PATCH /api/discoveries/:id/status`
- `GET /api/graph` / `GET /api/graph/:id`
- `GET /api/decisions` / `GET /api/decisions/timeline` / `GET /api/decisions/:id` / `POST /api/decisions`
- `GET /api/conflicts` / `GET /api/conflicts/:id` / `POST /api/conflicts/scan` / `PATCH /api/conflicts/:id/resolve`
- `GET /api/analytics/dashboard` / `GET /api/analytics/knowledge` / `GET /api/analytics/activity`
- `GET /api/notifications` / `PATCH /api/notifications/:id/read` / `POST /api/notifications/read-all`

