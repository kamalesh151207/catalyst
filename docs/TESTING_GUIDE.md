# Testing & Verification Documentation

## Automated Test Suites
Run both suites from the repository root:
```bash
npm run test:backend
npm run test:frontend
```

### Backend Integration Suite (`backend/tests/echo.integration.test.ts`)
Verifies against live PostgreSQL:
1. Unauthenticated request rejection (`401`).
2. User registration, duplicate email rejection (`409`), unverified login block (`403 EMAIL_UNVERIFIED`), single-use OTP verification, invalid password rejection (`401`).
3. CSRF enforcement (`403 CSRF_MISSING`) on state-changing routes.
4. Document ingestion, chunking, knowledge search, Forgotten Knowledge Discovery, Decision recording, Graph generation, and Dashboard analytics.
5. Cross-organization tenant isolation (`403 ORG_ACCESS_DENIED` on spoofed `X-Organization-Id` header, `404` on foreign document IDs).
6. RBAC enforcement (`EMPLOYEE` blocked from inviting members).
7. Multilingual detection (`ta-IN`, Tanglish), voice command routing + sensitive-action confirmation, password reset session revocation, and logout session invalidation.

### Frontend Suite (`frontend/src/tests/app.test.tsx`)
Verifies:
- `"HEY CATALYST"` wake-phrase matching and stripping (`isWakePhraseMatch`, `stripWakePhrase`).
- Login and Registration form rendering and controls.

## Manual Verification Checklist (Live Browser)
1. **Gemini AI**: Add `GEMINI_API_KEY` to `backend/.env` and verify `GET /api/health` returns `"geminiConfigured": true`.
2. **Voice Wake-Word**: Open `/catalyst` in Google Chrome over `http://localhost:5173` (or HTTPS in production), grant microphone permission, toggle **"Enable Hey Catalyst"**, and say *"Hey Catalyst"*. Verify greeting *"Hello! I'm Catalyst. How can I help you today?"* and spoken response.
3. **Multilingual**: Switch language to Tamil (`ta-IN`) or type a Tanglish/Tamil question and verify citations keep original document titles intact.

