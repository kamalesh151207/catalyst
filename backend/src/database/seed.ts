import crypto from 'node:crypto';
import { pool, withTransaction } from './pool.js';
import { hashPassword } from '../utils/crypto.js';
import { chunkTextWithMetadata } from '../modules/extraction/extraction.service.js';
import { storeChunkEmbeddings } from '../modules/embeddings/embeddings.service.js';

const DEMO_ORG_SLUG = 'trivora-demo-org';

export async function seedDemoData() {
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM organizations WHERE slug = $1`,
    [DEMO_ORG_SLUG]
  );
  if (existing.rows.length > 0) {
    console.log('[Seed] Sample organization already seeded.');
    return { skipped: true, organizationId: existing.rows[0].id };
  }

  const demoPasswordHash = await hashPassword('EchoDemo#2026');
  const now = new Date();
  const monthsAgo = (m: number) => new Date(now.getTime() - m * 30 * 24 * 60 * 60 * 1000);

  const seeded = await withTransaction(async (client) => {
    // 1. Sample Users
    const adminRes = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, password_hash, email_verified, is_active, preferred_language)
       VALUES ('Ananya Ramanathan [Demo Admin]', 'ananya@trivora-demo.local', $1, TRUE, TRUE, 'en-US')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [demoPasswordHash]
    );
    const managerRes = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, password_hash, email_verified, is_active, preferred_language)
       VALUES ('Karthik Subramanian [Demo Manager]', 'karthik@trivora-demo.local', $1, TRUE, TRUE, 'ta-IN')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [demoPasswordHash]
    );
    const empRes = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, password_hash, email_verified, is_active, preferred_language)
       VALUES ('Priya Nair [Demo Employee]', 'priya@trivora-demo.local', $1, TRUE, TRUE, 'hi-IN')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [demoPasswordHash]
    );

    const adminId = adminRes.rows[0].id;
    const managerId = managerRes.rows[0].id;
    const empId = empRes.rows[0].id;

    for (const uid of [adminId, managerId, empId]) {
      await client.query(
        `INSERT INTO user_voice_preferences (user_id, store_raw_audio) VALUES ($1, FALSE) ON CONFLICT (user_id) DO NOTHING`,
        [uid]
      );
    }

    // 2. Sample Organization
    const orgRes = await client.query<{ id: string }>(
      `INSERT INTO organizations (name, slug, description, industry, settings, created_by)
       VALUES (
         'Trivora Engineering [Sample Demo]',
         $1,
         'Clearly labelled sample demonstration workspace showcasing Forgotten Knowledge Discovery, Multilingual CATALYST AI, Decisions, and Conflict Detection.',
         'Enterprise Software & AI Infrastructure',
         '{"isSampleDemo": true}'::jsonb,
         $2
       )
       RETURNING id`,
      [DEMO_ORG_SLUG, adminId]
    );
    const orgId = orgRes.rows[0].id;

    await client.query(
      `INSERT INTO organization_members (organization_id, user_id, role, job_title, department)
       VALUES
         ($1, $2, 'ADMIN', 'VP of Platform Engineering', 'Core Infrastructure'),
         ($1, $3, 'MANAGER', 'Staff Reliability Lead', 'Payments & Checkout'),
         ($1, $4, 'EMPLOYEE', 'Senior Backend Engineer', 'Global Localization')`,
      [orgId, adminId, managerId, empId]
    );

    // 3. Projects
    const projOrion = (
      await client.query<{ id: string }>(
        `INSERT INTO projects (organization_id, name, code, description, status, lead_user_id, is_sample, created_by)
         VALUES ($1, 'Orion Telemetry Core [Sample]', 'ORION', 'High-throughput telemetry ingestion pipeline and database pooling layer.', 'completed', $2, TRUE, $2)
         RETURNING id`,
        [orgId, adminId]
      )
    ).rows[0].id;

    const projAtlas = (
      await client.query<{ id: string }>(
        `INSERT INTO projects (organization_id, name, code, description, status, lead_user_id, is_sample, created_by)
         VALUES ($1, 'Atlas Checkout Engine [Sample]', 'ATLAS', 'Distributed checkout API and payment ledger service.', 'active', $2, TRUE, $2)
         RETURNING id`,
        [orgId, managerId]
      )
    ).rows[0].id;

    const projVega = (
      await client.query<{ id: string }>(
        `INSERT INTO projects (organization_id, name, code, description, status, lead_user_id, is_sample, created_by)
         VALUES ($1, 'Vega Multilingual Gateway [Sample]', 'VEGA', 'Regional language routing for Tamil, Hindi, and European enterprise tenants.', 'active', $2, TRUE, $3)
         RETURNING id`,
        [orgId, empId, adminId]
      )
    ).rows[0].id;

    // 4. Sample Documents (Historical + Current)
    const sampleDocs = [
      {
        projectId: projOrion,
        uploadedBy: adminId,
        title: '[SAMPLE] Orion Postmortem: PgBouncer Connection Pool Exhaustion & 504 Timeouts',
        filename: 'sample-orion-pgbouncer-postmortem.txt',
        category: 'technical_solution',
        sourceType: 'upload',
        language: 'en-US',
        date: monthsAgo(6),
        content: `ORION TELEMETRY POSTMORTEM (6 MONTHS AGO)
Incident ID: INC-2026-041
Severity: SEV-1

SYMPTOMS OBSERVED:
During peak traffic bursts (>4,500 req/sec), Orion API pods experienced intermittent 504 Gateway Timeouts and PostgreSQL "FATAL: remaining connection slots are reserved for non-replication superuser connections" errors, even when overall CPU stayed below 35%.

ROOT CAUSE:
1. Node.js microservices opened independent pg.Pool instances of max=25 per replica without a central pooler, exhausting max_connections=200 under autoscaling.
2. Long-lived idle transactions held backend sockets open while ephemeral TCP ports entered TIME_WAIT exhaustion.

DOCUMENTED SOLUTION:
1. Deployed PgBouncer in transaction pooling mode (default_pool_size = 40, max_client_conn = 2000).
2. Disabled prepared statements on client pools (prepare: false) to ensure PgBouncer transaction-mode compatibility.
3. Reduced application-side idleTimeoutMillis to 10000ms and statement_timeout to 8000ms.
4. Added Prometheus alerts on pgbouncer_pools_cl_waiting > 5.

OUTCOME:
Database connection count dropped by 84% and 504 timeouts fell to zero across subsequent load tests.`,
      },
      {
        projectId: projAtlas,
        uploadedBy: managerId,
        title: '[SAMPLE] Atlas API SLA & Timeout Specification v1.2',
        filename: 'sample-atlas-sla-v1.2.txt',
        category: 'architecture_spec',
        sourceType: 'upload',
        language: 'en-US',
        date: monthsAgo(4),
        content: `ATLAS CHECKOUT ENGINE - SPECIFICATION v1.2
Target Production Launch Date: October 15, 2026 (Q4 Milestone)
Gateway Upstream Timeout: 30 seconds (30000ms) for synchronous bank settlement calls.
Retry Policy: 3 exponential retries with idempotency keys stored in Redis for 24 hours.
Database Connection Strategy: Direct PostgreSQL TLS connections per service pod with pool size 20.`,
      },
      {
        projectId: projAtlas,
        uploadedBy: managerId,
        title: '[SAMPLE] Atlas Gateway Production Config Memo v2.0',
        filename: 'sample-atlas-gateway-memo-v2.txt',
        category: 'architecture_spec',
        sourceType: 'upload',
        language: 'en-US',
        date: monthsAgo(1),
        content: `ATLAS GATEWAY PRODUCTION MEMO v2.0
Revised Production Launch Date: December 20, 2026
Gateway Upstream Timeout: Strictly capped at 8 seconds (8000ms) to prevent worker thread starvation; asynchronous webhooks must handle slow bank callbacks.
Note: Direct DB connection pool per pod remains unpooled; intermittent 504 errors noticed during load tests.`,
      },
      {
        projectId: projVega,
        uploadedBy: empId,
        title: '[SAMPLE] Vega Multilingual Support & Tamil Localization Meeting Transcript',
        filename: 'sample-vega-tamil-transcript.txt',
        category: 'meeting_transcript',
        sourceType: 'transcript',
        language: 'ta-IN',
        date: monthsAgo(2),
        content: `VEGA MULTILINGUAL WORKING GROUP TRANSCRIPT
Date: 2 months ago
Participants: Karthik, Priya, Ananya

Karthik: நமது வாடிக்கையாளர்கள் தமிழ் மற்றும் Tanglish-ல் கேள்விகள் கேட்கும்போது CATALYST துல்லியமாக ஆங்கில ஆவணங்களிலிருந்து பதிலளிக்க வேண்டும்.
Priya: Yes, cross-lingual retrieval must preserve the original English document title and page citations, while explaining the solution clearly in Tamil or Hindi.
Decision: Always use BCP-47 language codes (ta-IN, hi-IN, en-US) and never translate original source document filenames.`,
      },
      {
        projectId: projAtlas,
        uploadedBy: managerId,
        title: '[SAMPLE] Current Atlas Incident Note: Intermittent 504 & DB Connection Exhaustion',
        filename: 'sample-atlas-current-504-issue.txt',
        category: 'incident_report',
        sourceType: 'manual',
        language: 'en-US',
        date: now,
        content: `CURRENT PROBLEM REPORT - ATLAS CHECKOUT ENGINE
Observed Today:
Under Black Friday load simulation, Atlas Checkout pods are throwing 504 Gateway Timeouts and PostgreSQL "remaining connection slots are reserved" errors when autoscaling past 12 replicas. CPU is only 30%. Team Atlas is investigating whether to upgrade RDS instance size or redesign connection pooling.`,
      },
    ];

    const docIds: string[] = [];
    const chunkIdsByDoc: Array<Array<{ id: string; content: string }>> = [];

    for (const d of sampleDocs) {
      const res = await client.query<{ id: string }>(
        `INSERT INTO documents
           (organization_id, project_id, uploaded_by, title, original_filename, mime_type,
            file_extension, file_size_bytes, category, source_type, detected_language,
            processing_status, extraction_status, page_count, raw_text, is_sample, document_date)
         VALUES ($1, $2, $3, $4, $5, 'text/plain', 'txt', $6, $7, $8, $9, 'completed', 'extracted_sample', 1, $10, TRUE, $11)
         RETURNING id`,
        [
          orgId,
          d.projectId,
          d.uploadedBy,
          d.title,
          d.filename,
          Buffer.byteLength(d.content, 'utf8'),
          d.category,
          d.sourceType,
          d.language,
          d.content,
          d.date,
        ]
      );
      const docId = res.rows[0].id;
      docIds.push(docId);

      const chunks = chunkTextWithMetadata([{ pageNumber: 1, text: d.content }], d.language);
      const insertedChunks: Array<{ id: string; content: string }> = [];
      for (const c of chunks) {
        const cRes = await client.query<{ id: string }>(
          `INSERT INTO document_chunks
             (organization_id, document_id, chunk_index, page_number, section_title, content, token_count, language_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [orgId, docId, c.chunkIndex, c.pageNumber, c.sectionTitle, c.content, c.tokenCount, c.languageCode]
        );
        insertedChunks.push({ id: cRes.rows[0].id, content: c.content });
      }
      await client.query(`UPDATE documents SET chunk_count = $1 WHERE id = $2`, [
        insertedChunks.length,
        docId,
      ]);
      chunkIdsByDoc.push(insertedChunks);
    }

    // 5. Decisions
    const dec1 = (
      await client.query<{ id: string }>(
        `INSERT INTO decisions
           (organization_id, project_id, document_id, owner_id, title, summary, reasoning, alternatives, outcome, status, decision_date, is_sample)
         VALUES (
           $1, $2, $3, $4,
           '[SAMPLE] Standardize on PgBouncer Transaction Pooling for High-Concurrency Microservices',
           'Adopted PgBouncer in transaction pooling mode with prepared statements disabled instead of vertical DB scaling.',
           'Vertical DB upgrades raised max_connections only marginally while wasting RAM per idle connection. PgBouncer reduced active Postgres sockets by 84%.',
           '["Upgrade PostgreSQL instance to 32 vCPU", "Use application-side static pool reduction only"]'::jsonb,
           'Zero connection exhaustion incidents on Orion Telemetry Core over 6 months.',
           'approved',
           $5,
           TRUE
         )
         RETURNING id`,
        [orgId, projOrion, docIds[0], adminId, monthsAgo(6)]
      )
    ).rows[0].id;

    const dec2 = (
      await client.query<{ id: string }>(
        `INSERT INTO decisions
           (organization_id, project_id, document_id, owner_id, title, summary, reasoning, alternatives, outcome, status, decision_date, is_sample)
         VALUES (
           $1, $2, $3, $4,
           '[SAMPLE] Cross-Lingual Citation Integrity Standard (Preserve Source Language Titles)',
           'CATALYST responds in the user''s spoken language (e.g., Tamil, Hindi, Tanglish) while keeping original source document titles untranslated.',
           'Translating source filenames or spec titles breaks audit traceability across multinational engineering teams.',
           '["Translate all citation titles into user locale"]'::jsonb,
           'Adopted across Vega Multilingual Gateway.',
           'approved',
           $5,
           TRUE
         )
         RETURNING id`,
        [orgId, projVega, docIds[3], empId, monthsAgo(2)]
      )
    ).rows[0].id;

    // 6. Events
    await client.query(
      `INSERT INTO events (organization_id, project_id, document_id, created_by, title, event_type, description, event_date, is_sample)
       VALUES
         ($1, $2, $3, $4, '[SAMPLE] Orion SEV-1 Connection Pool Recovery', 'incident_resolved', 'PgBouncer transaction pooling deployed and verified under 4,500 req/s.', $5, TRUE),
         ($1, $6, $7, $8, '[SAMPLE] Atlas Black Friday Load Simulation Failure', 'incident_open', 'Atlas pods hit 504 timeouts & connection slot exhaustion at 12 replicas.', $9, TRUE)`,
      [orgId, projOrion, docIds[0], adminId, monthsAgo(6), projAtlas, docIds[4], managerId, now]
    );

    // 7. Relationships for Knowledge Graph
    await client.query(
      `INSERT INTO relationships
         (organization_id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, evidence, is_sample)
       VALUES
         ($1, 'document', $2, 'Current Atlas 504 Issue', 'document', $3, 'Orion PgBouncer Postmortem', 'solved_by', '6-month-old Orion postmortem documents PgBouncer fix for identical Postgres connection exhaustion.', TRUE),
         ($1, 'decision', $4, 'PgBouncer Transaction Pooling Decision', 'project', $5, 'Atlas Checkout Engine', 'connected_to', 'Relevant architectural precedent for Atlas scaling issue.', TRUE),
         ($1, 'decision', $6, 'Cross-Lingual Citation Standard', 'project', $7, 'Vega Multilingual Gateway', 'decided_in', 'Approved during Vega multilingual working group.', TRUE)`,
      [orgId, docIds[4], docIds[0], dec1, projAtlas, dec2, projVega]
    );

    // 8. Pre-populated Sample Forgotten Knowledge Discovery
    const fp = crypto.createHash('sha256').update(`${orgId}:sample-orion-atlas`).digest('hex').slice(0, 64);
    await client.query(
      `INSERT INTO discoveries
         (organization_id, project_id, query_context, discovery_type, title, explanation, relevance_score,
          source_document_id, source_chunk_id, historical_date, evidence_excerpt, status, fingerprint, is_sample)
       VALUES (
         $1, $2,
         'Atlas Checkout pods experiencing 504 Gateway Timeouts and PostgreSQL connection slot exhaustion at 12 replicas',
         'forgotten_solution',
         '[SAMPLE] Orion Team Solved Identical PostgreSQL Connection Exhaustion 6 Months Ago via PgBouncer',
         'Six months ago, the Orion Telemetry Core team hit the exact same symptom ("remaining connection slots are reserved" + 504 timeouts with low CPU) during autoscaling. They resolved it without upgrading DB hardware by deploying PgBouncer in transaction pooling mode with prepared statements disabled. Note: verify Atlas long-running transactions before enabling transaction pooling.',
         0.94,
         $3,
         $4,
         $5,
         'Deployed PgBouncer in transaction pooling mode (default_pool_size = 40, max_client_conn = 2000). Disabled prepared statements on client pools (prepare: false). Database connection count dropped by 84%.',
         'new',
         $6,
         TRUE
       )`,
      [
        orgId,
        projAtlas,
        docIds[0],
        chunkIdsByDoc[0]?.[0]?.id ?? null,
        monthsAgo(6),
        fp,
      ]
    );

    // 9. Pre-populated Sample Conflicts
    await client.query(
      `INSERT INTO conflicts
         (organization_id, project_id, conflict_type, title, statement_a, source_a_document_id, source_a_date,
          statement_b, source_b_document_id, source_b_date, explanation, severity, status, is_sample)
       VALUES
         (
           $1, $2, 'requirement_conflict',
           '[SAMPLE] Conflicting Atlas Gateway Timeout: 30s (v1.2) vs 8s (v2.0)',
           'Gateway Upstream Timeout: 30 seconds (30000ms) for synchronous bank settlement calls.',
           $3, $4,
           'Gateway Upstream Timeout: Strictly capped at 8 seconds (8000ms) to prevent worker thread starvation.',
           $5, $6,
           'Atlas Specification v1.2 mandates a 30s synchronous gateway timeout, whereas Production Config Memo v2.0 caps timeouts at 8s and requires async webhooks. Both documents remain active without deprecation.',
           'high', 'open', TRUE
         ),
         (
           $1, $2, 'date_mismatch',
           '[SAMPLE] Conflicting Atlas Production Launch Dates: Oct 15 vs Dec 20, 2026',
           'Target Production Launch Date: October 15, 2026 (Q4 Milestone)',
           $3, $4,
           'Revised Production Launch Date: December 20, 2026',
           $5, $6,
           'v1.2 spec still lists October 15, 2026 while Memo v2.0 pushed the launch date to December 20, 2026.',
           'medium', 'open', TRUE
         )`,
      [orgId, projAtlas, docIds[1], monthsAgo(4), docIds[2], monthsAgo(1)]
    );

    // 10. Activities & Notification
    await client.query(
      `INSERT INTO activities (organization_id, user_id, action, entity_type, summary)
       VALUES
         ($1, $2, 'seed.demo', 'organization', '[SAMPLE] Seeded Trivora Engineering demo memory dataset'),
         ($1, $3, 'document.upload', 'document', '[SAMPLE] Logged Atlas 504 & DB connection exhaustion incident')`,
      [orgId, adminId, managerId]
    );

    await client.query(
      `INSERT INTO notifications (organization_id, user_id, type, title, message, link)
       VALUES
         ($1, $2, 'discovery', '[SAMPLE] Forgotten Solution Discovered for Atlas', 'Orion team solved a similar PostgreSQL connection exhaustion issue 6 months ago.', '/discovery'),
         ($1, $2, 'conflict', '[SAMPLE] 2 Spec Conflicts Detected in Atlas', 'Gateway timeout (30s vs 8s) and launch dates differ across active docs.', '/conflicts')`,
      [orgId, adminId]
    );

    return { skipped: false, organizationId: orgId, docIds, chunkIdsByDoc };
  });

  // Generate Gemini embeddings for sample chunks if GEMINI_API_KEY is configured
  if (!seeded.skipped && seeded.docIds && seeded.chunkIdsByDoc) {
    for (let i = 0; i < seeded.docIds.length; i++) {
      await storeChunkEmbeddings({
        organizationId: seeded.organizationId,
        documentId: seeded.docIds[i],
        chunks: seeded.chunkIdsByDoc[i],
      }).catch(() => {});
    }
  }

  console.log('[Seed] Sample organization seeded successfully.');
  return seeded;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDemoData()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error('[Seed] Failed:', err);
      await pool.end();
      process.exit(1);
    });
}

