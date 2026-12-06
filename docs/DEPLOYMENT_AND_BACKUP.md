# Cloud Deployment, Migrations & Backup Strategy

## 1. Local Docker Stack (with pgvector)
```bash
docker compose up --build
```
`docker-compose.yml` launches `pgvector/pgvector:pg17`, runs SQL migrations automatically on backend boot, and serves the backend API on `:4000`.

## 2. Production Cloud Architecture
- **PostgreSQL + pgvector**: [Neon](https://neon.tech) or [Supabase](https://supabase.com) (both ship `pgvector` pre-installed; `002_pgvector_and_rls.up.sql` automatically detects `vector` and enables `embedding_vector vector(768)` + HNSW cosine index).
- **Backend API**: [Render](https://render.com) or [Railway](https://railway.app) using `backend/Dockerfile` or `render.yaml`. Attach a persistent disk mounted at `/app/storage/uploads` for uploaded source files.
- **Frontend**: [Vercel](https://vercel.com) or [Cloudflare Pages](https://pages.cloudflare.com) deploying `frontend/` (`npm run build` -> `dist/`) with `frontend/vercel.json` routing `/api/*` to the backend HTTPS URL (or set `VITE_API_URL` / reverse proxy).

### Required Production Environment Variables
```env
NODE_ENV=production
PORT=4000
APP_ORIGIN=https://your-frontend-domain.vercel.app
API_BASE_URL=https://your-backend-domain.onrender.com
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
PGSSL_MODE=require
COOKIE_SECURE=true
SESSION_SECRET=<64+ random hex chars>
CSRF_SECRET=<64+ random hex chars>
GEMINI_API_KEY=<google-ai-studio-key>
SMTP_HOST=smtp.resend.com
SMTP_PORT=587
SMTP_USER=resend
SMTP_PASS=<smtp-api-key>
SMTP_FROM="PROJECT ECHO <no-reply@yourdomain.com>"
UPLOAD_DIR=/app/storage/uploads
```

## 3. Database Migrations & Rollback
```bash
# Apply all pending migrations transactionally
npm --prefix backend run migrate

# Roll back the most recent migration
npm --prefix backend run migrate:rollback
```

## 4. Database Backup & Restore
### Automated Daily Backup (`pg_dump`)
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="backup-$(date +%Y%m%d).dump"
```
### Restore (`pg_restore`)
```bash
pg_restore --dbname="$DATABASE_URL" --clean --if-exists backup-YYYYMMDD.dump
```
### Retention & Privacy Policies
- Raw voice audio is **never persisted** (`store_raw_audio = FALSE` by default).
- Soft-deleted documents/decisions preserve audit traceability until purged by org retention policy.
- Conversation transcripts default to `CONVERSATION_RETENTION_DAYS=365`.

