import { Router, Request, Response, NextFunction } from 'express';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';

const router = Router();
router.use(requireAuth, requireOrganization);

router.get('/dashboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const fromDate = typeof req.query.fromDate === 'string' && req.query.fromDate ? req.query.fromDate : null;
    const toDate = typeof req.query.toDate === 'string' && req.query.toDate ? req.query.toDate : null;
    const search = typeof req.query.search === 'string' && req.query.search.trim() ? `%${req.query.search.trim()}%` : null;

    const [
      countsRes,
      recentDocs,
      recentActivities,
      recommendations,
      importantDecisions,
      growthSeries,
    ] = await Promise.all([
      queryOrg<{
        total_documents: number;
        total_knowledge_units: number;
        total_projects: number;
        total_decisions: number;
        total_relationships: number;
        total_discoveries: number;
        open_conflicts: number;
      }>(
        orgId,
        `SELECT
           (SELECT COUNT(*)::int FROM documents WHERE organization_id = $1 AND deleted_at IS NULL
              AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
              AND ($3::timestamptz IS NULL OR created_at <= $3::timestamptz)) AS total_documents,
           (SELECT COUNT(*)::int FROM document_chunks WHERE organization_id = $1) AS total_knowledge_units,
           (SELECT COUNT(*)::int FROM projects WHERE organization_id = $1 AND deleted_at IS NULL) AS total_projects,
           (SELECT COUNT(*)::int FROM decisions WHERE organization_id = $1 AND deleted_at IS NULL) AS total_decisions,
           (SELECT COUNT(*)::int FROM relationships WHERE organization_id = $1) AS total_relationships,
           (SELECT COUNT(*)::int FROM discoveries WHERE organization_id = $1) AS total_discoveries,
           (SELECT COUNT(*)::int FROM conflicts WHERE organization_id = $1 AND status = 'open') AS open_conflicts`,
        [orgId, fromDate, toDate]
      ),
      queryOrg(
        orgId,
        `SELECT d.id, d.title, d.original_filename, d.file_extension, d.category, d.processing_status,
                d.detected_language, d.chunk_count, d.is_sample, d.created_at,
                p.name AS project_name, u.full_name AS uploaded_by_name
         FROM documents d
         LEFT JOIN projects p ON p.id = d.project_id
         LEFT JOIN users u ON u.id = d.uploaded_by
         WHERE d.organization_id = $1 AND d.deleted_at IS NULL
           AND ($2::text IS NULL OR d.title ILIKE $2 OR d.original_filename ILIKE $2)
           AND ($3::timestamptz IS NULL OR d.created_at >= $3::timestamptz)
           AND ($4::timestamptz IS NULL OR d.created_at <= $4::timestamptz)
         ORDER BY d.created_at DESC
         LIMIT 6`,
        [orgId, search, fromDate, toDate]
      ),
      queryOrg(
        orgId,
        `SELECT a.id, a.action, a.entity_type, a.summary, a.created_at, u.full_name AS actor_name
         FROM activities a
         LEFT JOIN users u ON u.id = a.user_id
         WHERE a.organization_id = $1
         ORDER BY a.created_at DESC
         LIMIT 10`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT disc.id, disc.title, disc.discovery_type, disc.relevance_score, disc.explanation,
                disc.historical_date, disc.status, disc.is_sample,
                d.id AS source_document_id, d.title AS source_document_title
         FROM discoveries disc
         LEFT JOIN documents d ON d.id = disc.source_document_id
         WHERE disc.organization_id = $1 AND disc.status <> 'dismissed'
         ORDER BY disc.relevance_score DESC, disc.created_at DESC
         LIMIT 4`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT dec.id, dec.title, dec.summary, dec.status, dec.decision_date, dec.is_sample,
                p.name AS project_name
         FROM decisions dec
         LEFT JOIN projects p ON p.id = dec.project_id
         WHERE dec.organization_id = $1 AND dec.deleted_at IS NULL
         ORDER BY dec.decision_date DESC
         LIMIT 4`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT TO_CHAR(DATE_TRUNC('month', document_date), 'YYYY-MM') AS period,
                COUNT(*)::int AS documents,
                COALESCE(SUM(chunk_count), 0)::int AS knowledge_units
         FROM documents
         WHERE organization_id = $1 AND deleted_at IS NULL
         GROUP BY 1
         ORDER BY 1 ASC`,
        [orgId]
      ),
    ]);

    res.status(200).json({
      success: true,
      data: {
        stats: countsRes.rows[0],
        recentUploads: recentDocs.rows,
        recentActivities: recentActivities.rows,
        forgottenKnowledgeRecommendations: recommendations.rows,
        importantHistoricalDecisions: importantDecisions.rows,
        knowledgeGrowth: growthSeries.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/knowledge', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const [
      uploadsOverTime,
      mostReferencedDocs,
      popularTopics,
      connectedProjects,
      recurringProblems,
      discoveryStats,
      informationGaps,
      languageBreakdown,
    ] = await Promise.all([
      queryOrg(
        orgId,
        `SELECT TO_CHAR(DATE_TRUNC('month', document_date), 'YYYY-MM') AS month,
                COUNT(*)::int AS document_count,
                COALESCE(SUM(chunk_count), 0)::int AS chunk_count
         FROM documents WHERE organization_id = $1 AND deleted_at IS NULL
         GROUP BY 1 ORDER BY 1 ASC`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT d.id, d.title, d.category, d.chunk_count, d.is_sample,
                (SELECT COUNT(*)::int FROM discoveries disc WHERE disc.source_document_id = d.id) AS discovery_refs,
                (SELECT COUNT(*)::int FROM relationships r WHERE r.source_id = d.id OR r.target_id = d.id) AS graph_refs
         FROM documents d
         WHERE d.organization_id = $1 AND d.deleted_at IS NULL
         ORDER BY (
           (SELECT COUNT(*) FROM discoveries disc WHERE disc.source_document_id = d.id) +
           (SELECT COUNT(*) FROM relationships r WHERE r.source_id = d.id OR r.target_id = d.id)
         ) DESC, d.chunk_count DESC
         LIMIT 8`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT COALESCE(metadata->>'query', summary) AS topic, COUNT(*)::int AS search_count
         FROM activities
         WHERE organization_id = $1 AND action IN ('knowledge.search', 'catalyst.chat')
         GROUP BY 1
         ORDER BY 2 DESC
         LIMIT 8`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT p.id, p.name, p.code, p.is_sample,
                (SELECT COUNT(*)::int FROM documents d WHERE d.project_id = p.id AND d.deleted_at IS NULL) AS document_count,
                (SELECT COUNT(*)::int FROM decisions dec WHERE dec.project_id = p.id AND dec.deleted_at IS NULL) AS decision_count,
                (SELECT COUNT(*)::int FROM relationships r WHERE r.source_id = p.id OR r.target_id = p.id) AS connection_count
         FROM projects p
         WHERE p.organization_id = $1 AND p.deleted_at IS NULL
         ORDER BY connection_count DESC, document_count DESC`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT discovery_type, COUNT(*)::int AS count, AVG(relevance_score)::numeric(4,2) AS avg_score
         FROM discoveries
         WHERE organization_id = $1
         GROUP BY discovery_type`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT status, COUNT(*)::int AS count
         FROM discoveries WHERE organization_id = $1 GROUP BY status`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT p.id, p.name, p.code
         FROM projects p
         WHERE p.organization_id = $1 AND p.deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM decisions dec WHERE dec.project_id = p.id AND dec.deleted_at IS NULL)`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT detected_language AS language, COUNT(*)::int AS count
         FROM documents WHERE organization_id = $1 AND deleted_at IS NULL
         GROUP BY detected_language ORDER BY count DESC`,
        [orgId]
      ),
    ]);

    res.status(200).json({
      success: true,
      data: {
        uploadsOverTime: uploadsOverTime.rows,
        mostReferencedDocs: mostReferencedDocs.rows,
        popularTopics: popularTopics.rows,
        connectedProjects: connectedProjects.rows,
        recurringProblems: recurringProblems.rows,
        discoveryStats: discoveryStats.rows,
        informationGaps: informationGaps.rows,
        languageBreakdown: languageBreakdown.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/activity', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const rows = await queryOrg(
      orgId,
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.summary, a.metadata, a.created_at,
              u.full_name AS actor_name, u.email AS actor_email
       FROM activities a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.organization_id = $1
       ORDER BY a.created_at DESC
       LIMIT 100`,
      [orgId]
    );
    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

export default router;

