# PROJECT ECHO · CATALYST
### Global Multilingual Voice-Enabled AI Organizational Memory Platform (TRIVORA 2026 Hackathon)

**PROJECT ECHO** turns scattered organizational documents, meeting transcripts, decisions, and incident postmortems into a living, searchable, explainable organizational memory powered by **CATALYST** (`"HEY CATALYST"`).

> **Mission:** Turn scattered organizational knowledge into a living, intelligent, multilingual memory—with **Forgotten Knowledge Discovery** as its core innovation.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React + TypeScript + Vite + Tailwind\n(13 Enterprise Views + Web Speech API)"]
  API["Node.js + Express + TypeScript\n(REST API + RBAC + CSRF + Rate Limiting)"]
  EXT["Document & Chunk Pipeline\n(PDF / DOCX / TXT / Transcripts)"]
  AI["Google Gemini AI\n(gemini-2.5-flash + text-embedding-004)"]
  DB[("PostgreSQL 18 + pgvector\n24 Tables + RLS Tenant Isolation")]
  STORE[("Private File Storage\n(Outside Public Web Root)")]

  UI -- "HTTP-Only Cookie + X-CSRF-Token" --> API
  API --> EXT
  EXT --> STORE
  API --> AI
  API --> DB
  EXT --> DB
```

---

## Implemented Modules & Features

1. **Authentication & Security (Argon2id + HTTP-Only Sessions + CSRF)**
   - Registration with work email, organization creation (assigns creator `ADMIN`) or invitation token joining (never auto-grants `ADMIN`).
   - Email verification via time-limited single-use 6-digit OTP or verification link.
   - Login with show/hide password, remember-me (30 days), progressive account lockout, rate limiting, and session identifier rotation.
   - Forgot password & single-use password reset tokens (revokes all active sessions on reset).
   - Active session management (`GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id`).
   - Honest SMTP handling: if `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS` are unconfigured, the server never fakes email delivery and surfaces explicit development-mode verification instructions.

2. **Multi-Tenant Organizations & RBAC**
   - Roles: `ADMIN`, `MANAGER`, `EMPLOYEE`.
   - Strict organization isolation enforced on every query (`organization_id` membership check + PostgreSQL Row-Level Security `app.current_organization_id`).
   - Organization switcher, member invitations, role management (last-Admin protection), and project management.

3. **Knowledge Ingestion & Document Library**
   - Supports `.pdf` (`pdf-parse`), `.docx` (`mammoth`), `.txt`/`.md`, meeting transcripts, and manual text entry (single & multi-file up to 25 MB).
   - Preserves page numbers and section titles during chunking (`document_chunks`).
   - Tracks statuses (`pending`, `processing`, `completed`, `failed`) with retry/reprocess and preview modal.

4. **CATALYST AI Assistant & `"HEY CATALYST"` Voice Engine**
   - Grounded Gemini RAG answering strictly from authorized organizational records with clickable source citations and page references.
   - Wake-word engine (`"HEY CATALYST"` -> *"Hello! I'm Catalyst. How can I help you today?"*) with 8 explicit voice states (`idle`, `wake_listening`, `activated`, `listening`, `processing`, `speaking`, `paused`, `error`), animated orb, real-time Web Audio waveform, push-to-talk, mute, stop speaking, and text fallback.
   - Voice command routing (`Open dashboard`, `Show my documents`, `Show forgotten knowledge`, `Explain in Tamil`, `Translate this answer into French`, `Stop speaking`, etc.) with confirmation required for destructive/sensitive actions.
   - **Privacy**: No silent recording, no background audio streamed to Gemini, and `store_raw_audio = false` by default.
   - **Platform Truthfulness**: Continuous browser wake-word listening works only while the supported browser tab is active with microphone permission granted.

5. **Worldwide Multilingual Support (30+ BCP-47 Languages)**
   - Supports English, Tamil (`ta-IN`, including code-mixed Tanglish), Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi, Gujarati, Punjabi, Spanish, French, German, Italian, Portuguese, Arabic (RTL), Chinese, Japanese, Korean, Russian, Turkish, Indonesian, Vietnamese, Thai, Dutch, Greek, Hebrew (RTL), Swahili, Polish, Ukrainian.
   - Cross-lingual retrieval (e.g., ask in Tamil, retrieve English documents, reply in Tamil while preserving original source titles).

6. **Forgotten Knowledge Discovery (Core Innovation)**
   - Analyzes current technical/operational problems against historical records across projects.
   - Calculates relevance scores, prevents duplicate surfacing via per-organization fingerprints, cites original dates and excerpts, and warns against treating similarity alone as proof.

7. **Knowledge Graph, Decision Intelligence, Conflict Detection & Analytics**
   - Interactive SVG Knowledge Graph (`employees`, `projects`, `documents`, `decisions`, `events`, `solutions`) backed by PostgreSQL records.
   - Decision Intelligence & non-destructive Organizational Memory Timeline.
   - Conflict Detection comparing contradictory dates, specs, or decisions side-by-side and preserving both versions upon resolution.
   - Real-time SQL Analytics dashboard & knowledge trends.

---

## Local Installation & Running

### Prerequisites
- **Node.js 20+** (or use the local binary in `.tools/node/bin` if running in this workspace)
- **PostgreSQL 16/18** (with `pgvector` recommended; pure-PostgreSQL cosine similarity fallback `echo_cosine_similarity` is automatically installed when `pgvector` is absent)
- **Google Gemini API Key** (`GEMINI_API_KEY`) for AI chat, embeddings, and translation

### 1. Configure Environment
```bash
cp .env.example backend/.env
```
Edit `backend/.env` and set:
- `DATABASE_URL` (e.g. `postgresql://echo_admin@localhost:5433/project_echo`)
- `GEMINI_API_KEY` (from Google AI Studio)
- `SESSION_SECRET` and `CSRF_SECRET`
- Optional `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` for live emails

### 2. Install Dependencies & Run Migrations
```bash
npm --prefix backend install
npm --prefix frontend install
npm --prefix backend run migrate
npm --prefix backend run seed   # Optional: loads clearly labelled [SAMPLE] demo organization
```

### 3. Start Backend & Frontend
```bash
npm run dev:backend   # Starts Express API on http://localhost:4000
npm run dev:frontend  # Starts Vite React UI on http://localhost:5173
```

### 4. Run Automated Tests
```bash
npm run test:backend
npm run test:frontend
```

---

## Hackathon Demonstration Workflow (Sample Dataset)

The `seed` script creates a clearly labelled `[SAMPLE]` workspace (`Trivora Engineering [Sample Demo]`):
- **Demo Admin:** `ananya@trivora-demo.local` / `EchoDemo#2026`
- **Demo Manager:** `karthik@trivora-demo.local` / `EchoDemo#2026`
- **Demo Employee:** `priya@trivora-demo.local` / `EchoDemo#2026`

Suggested demo flow:
1. Register a new account (or sign in using the Demo Admin button on `/login`).
2. Inspect live counts on **Dashboard** (`/dashboard`).
3. Upload a PDF/DOCX/TXT or transcript in **Knowledge Ingestion** (`/ingest`) and preview it in **Document Library** (`/documents`).
4. Open **CATALYST AI** (`/catalyst`), enable **"Hey Catalyst"**, say *"Hey Catalyst"*, and ask about the Atlas 504 timeout or ask in Tamil/Tanglish.
5. Open **Forgotten Knowledge Discovery** (`/discovery`) to see how today's Atlas 504 issue matches Orion's 6-month-old PgBouncer postmortem.
6. Explore relationships in **Knowledge Graph** (`/graph`), review rationale in **Decision Intelligence** (`/decisions`), resolve a spec contradiction in **Conflict Detection** (`/conflicts`), and view live metrics in **Knowledge Analytics** (`/analytics`).

---

## External Credentials & Deployment Status

- **Local Development**: Verified running against local PostgreSQL 18 (`localhost:5433`) with all 24 tables, migrations, seed data, backend integration tests, and frontend build/tests passing.
- **Google Gemini AI (`GEMINI_API_KEY`)**: Not bundled in repo; required in `backend/.env` to enable live Gemini RAG responses, vector embeddings, and AI translation.
- **SMTP Email Provider**: Optional in dev; required in production (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`).
- **Cloud Deployment**: Deployment manifests (`Dockerfile`, `docker-compose.yml`, `render.yaml`, `frontend/vercel.json`) and step-by-step instructions in [docs/DEPLOYMENT_AND_BACKUP.md](docs/DEPLOYMENT_AND_BACKUP.md) are prepared. No cloud component is claimed deployed yet because cloud provider credentials were not supplied in this environment.

