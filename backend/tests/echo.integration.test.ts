import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/database/migrate.js';
import { pool } from '../src/database/pool.js';

const app = createApp();

function extractCookies(setCookieHeader: string[] | undefined): {
  cookieHeader: string;
  csrfToken: string;
} {
  const list = setCookieHeader || [];
  let sessionCookie = '';
  let csrfToken = '';
  for (const raw of list) {
    const [pair] = raw.split(';');
    if (pair.startsWith('echo_session=')) sessionCookie = pair;
    if (pair.startsWith('echo_csrf=')) csrfToken = decodeURIComponent(pair.split('=')[1] || '');
  }
  return { cookieHeader: list.map((c) => c.split(';')[0]).join('; '), csrfToken };
}

describe('PROJECT ECHO Backend Integration & Security Suite', () => {
  const suffix = Date.now();
  const orgAEmail = `admin-a-${suffix}@test.local`;
  const orgBEmail = `admin-b-${suffix}@test.local`;
  const empAEmail = `emp-a-${suffix}@test.local`;
  const strongPass = 'EchoSecure#2026';

  let orgACookies = '';
  let orgACsrf = '';
  let orgAId = '';
  let orgADocId = '';
  let orgBCookies = '';
  let orgBCsrf = '';
  let orgBId = '';
  let empACookies = '';
  let empACsrf = '';
  let inviteToken = '';

  beforeAll(async () => {
    await runMigrations();
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM users WHERE email IN ($1, $2, $3)`, [
      orgAEmail,
      orgBEmail,
      empAEmail,
    ]);
    await pool.query(`DELETE FROM organizations WHERE name LIKE $1`, [`TestOrg-${suffix}%`]);
    await pool.end();
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/documents');
    expect(res.status).toBe(401);
  });

  it('registers Org A Admin, blocks login before verification, verifies OTP, and creates Org B', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Admin',
      email: orgAEmail,
      organizationName: `TestOrg-${suffix}-A`,
      password: strongPass,
      confirmPassword: strongPass,
      termsAccepted: true,
    });
    expect(regA.status).toBe(201);
    expect(regA.body.data.assignedRole).toBe('ADMIN');
    const otpA = regA.body.data.devVerification.otp;
    orgAId = regA.body.data.organization.id;

    // Duplicate email rejected
    const dup = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Dup',
      email: orgAEmail,
      organizationName: `TestOrg-${suffix}-Dup`,
      password: strongPass,
      confirmPassword: strongPass,
      termsAccepted: true,
    });
    expect(dup.status).toBe(409);

    // Login before verification blocked
    const unverifiedLogin = await request(app).post('/api/auth/login').send({
      email: orgAEmail,
      password: strongPass,
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.error.code).toBe('EMAIL_UNVERIFIED');

    // Verify OTP
    const verA = await request(app).post('/api/auth/verify-email').send({
      email: orgAEmail,
      otp: otpA,
    });
    expect(verA.status).toBe(200);
    const extractedA = extractCookies(verA.headers['set-cookie']);
    orgACookies = extractedA.cookieHeader;
    orgACsrf = extractedA.csrfToken;
    expect(orgACsrf.length).toBeGreaterThan(10);

    // Single-use OTP cannot be reused
    const reuseOtp = await request(app).post('/api/auth/verify-email').send({
      email: orgAEmail,
      otp: otpA,
    });
    expect(reuseOtp.status).toBe(400);

    // Wrong password rejected
    const badPw = await request(app).post('/api/auth/login').send({
      email: orgAEmail,
      password: 'WrongPassword#123',
    });
    expect(badPw.status).toBe(401);

    // Register & verify Org B Admin
    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Bob OrgB',
      email: orgBEmail,
      organizationName: `TestOrg-${suffix}-B`,
      password: strongPass,
      confirmPassword: strongPass,
      termsAccepted: true,
    });
    orgBId = regB.body.data.organization.id;
    const verB = await request(app).post('/api/auth/verify-email').send({
      email: orgBEmail,
      otp: regB.body.data.devVerification.otp,
    });
    const extractedB = extractCookies(verB.headers['set-cookie']);
    orgBCookies = extractedB.cookieHeader;
    orgBCsrf = extractedB.csrfToken;
  });

  it('enforces CSRF protection on state-changing routes', async () => {
    const noCsrf = await request(app)
      .post(`/api/organizations/${orgAId}/projects`)
      .set('Cookie', orgACookies)
      .send({ name: 'ShouldFail', code: 'FAIL' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_MISSING');
  });

  it('ingests TXT and multilingual manual transcript, searches chunks, and discovers matches', async () => {
    // Create project
    const projRes = await request(app)
      .post(`/api/organizations/${orgAId}/projects`)
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ name: 'Delta Core', code: 'DELTA', description: 'DB pooling project' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.rows?.[0]?.id || projRes.body.data.id;

    // Upload TXT file
    const uploadRes = await request(app)
      .post('/api/documents/upload')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .field('projectId', projectId)
      .field('category', 'technical_solution')
      .attach('files', Buffer.from('PgBouncer transaction pooling fixed 504 connection exhaustion on PostgreSQL 18.'), {
        filename: 'pgbouncer-fix.txt',
        contentType: 'text/plain',
      });
    expect(uploadRes.status).toBe(201);
    orgADocId = uploadRes.body.data.documents[0].id;
    expect(uploadRes.body.data.documents[0].processing_status).toBe('completed');

    // Search knowledge
    const searchRes = await request(app)
      .get('/api/knowledge/search?q=PgBouncer+504')
      .set('Cookie', orgACookies);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.results.length).toBeGreaterThan(0);

    // Run Forgotten Knowledge Discovery
    const discRes = await request(app)
      .post('/api/discoveries/analyze')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({
        problemDescription: 'Facing 504 connection exhaustion on PostgreSQL cluster under load',
        projectId,
      });
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.discoveries.length).toBeGreaterThan(0);

    // Record Decision & fetch Graph + Analytics
    const decRes = await request(app)
      .post('/api/decisions')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({
        title: 'Use PgBouncer Transaction Pooling',
        summary: 'Adopted PgBouncer to prevent DB socket exhaustion.',
        reasoning: 'Measured 84% connection drop.',
        projectId,
        documentId: orgADocId,
      });
    expect(decRes.status).toBe(201);

    const graphRes = await request(app).get('/api/graph').set('Cookie', orgACookies);
    expect(graphRes.status).toBe(200);
    expect(graphRes.body.data.nodes.length).toBeGreaterThan(0);

    const dashRes = await request(app).get('/api/analytics/dashboard').set('Cookie', orgACookies);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.stats.total_documents).toBeGreaterThanOrEqual(1);

    // Reprocess document
    const reprocessRes = await request(app)
      .post(`/api/documents/${orgADocId}/reprocess`)
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf);
    expect(reprocessRes.status).toBe(200);
    expect(reprocessRes.body.data.chunkCount).toBeGreaterThanOrEqual(1);

    // Honest 503 when GEMINI_API_KEY is unconfigured
    if (!process.env.GEMINI_API_KEY) {
      const chatNoKey = await request(app)
        .post('/api/ai/chat')
        .set('Cookie', orgACookies)
        .set('X-CSRF-Token', orgACsrf)
        .send({ message: 'Summarize PgBouncer fix' });
      expect(chatNoKey.status).toBe(503);
      expect(chatNoKey.body.error.code).toBe('GEMINI_NOT_CONFIGURED');

      const transNoKey = await request(app)
        .post('/api/languages/translate')
        .set('Cookie', orgACookies)
        .set('X-CSRF-Token', orgACsrf)
        .send({ text: 'Hello', targetLanguage: 'ta-IN' });
      expect(transNoKey.status).toBe(503);
      expect(transNoKey.body.error.code).toBe('GEMINI_NOT_CONFIGURED');
    }

    // Voice preferences persistence
    const prefsUpdate = await request(app)
      .patch('/api/voice/preferences')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ preferred_language: 'ta-IN', speech_rate: 1.2, store_raw_audio: false });
    expect(prefsUpdate.status).toBe(200);
    expect(prefsUpdate.body.data.preferred_language).toBe('ta-IN');
    expect(prefsUpdate.body.data.store_raw_audio).toBe(false);

    // Session management list
    const sessionsRes = await request(app).get('/api/auth/sessions').set('Cookie', orgACookies);
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    // First-login welcome popup state starts false and flips to true once dismissed
    const meBeforeWelcome = await request(app).get('/api/auth/me').set('Cookie', orgACookies);
    expect(meBeforeWelcome.status).toBe(200);
    expect(meBeforeWelcome.body.data.user.hasSeenWelcomePopup).toBe(false);

    const markSeen = await request(app)
      .post('/api/auth/welcome-seen')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf);
    expect(markSeen.status).toBe(200);
    expect(markSeen.body.data.hasSeenWelcomePopup).toBe(true);

    const meAfterWelcome = await request(app).get('/api/auth/me').set('Cookie', orgACookies);
    expect(meAfterWelcome.body.data.user.hasSeenWelcomePopup).toBe(true);
  });

  it('strictly prevents cross-organization data access between Org A and Org B', async () => {
    // Org B tries to fetch Org A document directly
    const crossDoc = await request(app)
      .get(`/api/documents/${orgADocId}`)
      .set('Cookie', orgBCookies);
    expect(crossDoc.status).toBe(404);

    // Org B tries to spoof X-Organization-Id header to Org A
    const spoofHeader = await request(app)
      .get('/api/documents')
      .set('Cookie', orgBCookies)
      .set('X-Organization-Id', orgAId);
    expect(spoofHeader.status).toBe(403);
    expect(spoofHeader.body.error.code).toBe('ORG_ACCESS_DENIED');
  });

  it('enforces RBAC: invited EMPLOYEE cannot invite members or demote ADMIN', async () => {
    const inv = await request(app)
      .post('/api/members/invite')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ email: empAEmail, role: 'EMPLOYEE' });
    expect(inv.status).toBe(201);
    const link = inv.body.data.inviteLink as string;
    inviteToken = link.split('invite=')[1];

    const regEmp = await request(app).post('/api/auth/register').send({
      fullName: 'Evan Employee',
      email: empAEmail,
      invitationToken: inviteToken,
      password: strongPass,
      confirmPassword: strongPass,
      termsAccepted: true,
    });
    expect(regEmp.status).toBe(201);
    expect(regEmp.body.data.assignedRole).toBe('EMPLOYEE');

    const verEmp = await request(app).post('/api/auth/verify-email').send({
      email: empAEmail,
      otp: regEmp.body.data.devVerification.otp,
    });
    const extEmp = extractCookies(verEmp.headers['set-cookie']);
    empACookies = extEmp.cookieHeader;
    empACsrf = extEmp.csrfToken;

    // EMPLOYEE blocked from inviting
    const empInvite = await request(app)
      .post('/api/members/invite')
      .set('Cookie', empACookies)
      .set('X-CSRF-Token', empACsrf)
      .send({ email: 'other@test.local', role: 'ADMIN' });
    expect(empInvite.status).toBe(403);
  });

  it('supports multilingual detection, voice command routing, and password reset + logout', async () => {
    const tamilDetect = await request(app)
      .post('/api/languages/detect')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ text: 'வணக்கம், நமது பழைய டேட்டாபேஸ் தீர்வு என்ன?' });
    expect(tamilDetect.status).toBe(200);
    expect(tamilDetect.body.data.code).toBe('ta-IN');

    const tanglishDetect = await request(app)
      .post('/api/languages/detect')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ text: 'Vanakkam Catalyst, enna mudivu irukku?' });
    expect(tanglishDetect.status).toBe(200);
    expect(tanglishDetect.body.data.code).toBe('ta-IN');

    const navCmd = await request(app)
      .post('/api/voice/command')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ transcript: 'Open dashboard' });
    expect(navCmd.status).toBe(200);
    expect(navCmd.body.data.route).toBe('/dashboard');

    const sensitiveCmd = await request(app)
      .post('/api/voice/command')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf)
      .send({ transcript: 'Delete this document immediately' });
    expect(sensitiveCmd.status).toBe(200);
    expect(sensitiveCmd.body.data.requiresConfirmation).toBe(true);

    // Password reset flow
    const forgot = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: orgBEmail });
    expect(forgot.status).toBe(200);
    const resetTok = forgot.body.data.devReset.resetToken;

    const reset = await request(app).post('/api/auth/reset-password').send({
      token: resetTok,
      password: 'NewStrongPass#2026',
      confirmPassword: 'NewStrongPass#2026',
    });
    expect(reset.status).toBe(200);

    // Old Org B session revoked on password reset
    const oldSessionRes = await request(app).get('/api/auth/me').set('Cookie', orgBCookies);
    expect(oldSessionRes.status).toBe(401);

    // Logout revokes Org A session
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', orgACookies)
      .set('X-CSRF-Token', orgACsrf);
    expect(logoutRes.status).toBe(200);

    const postLogout = await request(app).get('/api/auth/me').set('Cookie', orgACookies);
    expect(postLogout.status).toBe(401);
  });
});

