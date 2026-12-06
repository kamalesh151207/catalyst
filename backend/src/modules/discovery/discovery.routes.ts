import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env, isGeminiConfigured } from '../../config/env.js';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { createNotification, logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';
import { getGeminiClient, searchAuthorizedChunks } from '../embeddings/embeddings.service.js';

const router = Router();
router.use(requireAuth, requireOrganization);

const analyzeSchema = z.object({
  problemDescription: z.string().trim().min(10, 'Describe the current problem (at least 10 characters).').max(4000),
  projectId: z.string().uuid().optional().nullable(),
});

const statusSchema = z.object({
  status: z.enum(['new', 'reviewed', 'applied', 'dismissed']),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const discoveryType = typeof req.query.type === 'string' ? req.query.type.trim() : '';

    const conditions = ['disc.organization_id = $1'];
    const params: unknown[] = [orgId];
    let idx = 2;

    if (status) {
      conditions.push(`disc.status = $${idx++}`);
      params.push(status);
    }
    if (discoveryType) {
      conditions.push(`disc.discovery_type = $${idx++}`);
      params.push(discoveryType);
    }

    const rows = await queryOrg(
      orgId,
      `SELECT disc.*, d.title AS source_document_title, d.original_filename, d.category AS source_category,
              d.detected_language AS source_language, p.name AS project_name, p.code AS project_code,
              sp.name AS source_project_name
       FROM discoveries disc
       LEFT JOIN documents d ON d.id = disc.source_document_id
       LEFT JOIN projects p ON p.id = disc.project_id
       LEFT JOIN projects sp ON sp.id = d.project_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY disc.relevance_score DESC, disc.created_at DESC
       LIMIT 50`,
      params
    );

    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const resRow = await queryOrg(
      orgId,
      `SELECT disc.*, d.title AS source_document_title, d.original_filename, d.raw_text AS source_raw_text,
              dc.page_number, dc.section_title, p.name AS project_name
       FROM discoveries disc
       LEFT JOIN documents d ON d.id = disc.source_document_id
       LEFT JOIN document_chunks dc ON dc.id = disc.source_chunk_id
       LEFT JOIN projects p ON p.id = disc.project_id
       WHERE disc.id = $1 AND disc.organization_id = $2`,
      [String(req.params.id), orgId]
    );
    if (!resRow.rows[0]) {
      throw new AppError(404, 'DISCOVERY_NOT_FOUND', 'Discovery not found.');
    }
    res.status(200).json({ success: true, data: resRow.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = analyzeSchema.parse(req.body);
    const orgId = req.auth!.activeOrganizationId!;

    const retrieval = await searchAuthorizedChunks({
      organizationId: orgId,
      queryText: parsed.problemDescription,
      limit: 6,
    });

    if (retrieval.chunks.length === 0) {
      res.status(200).json({
        success: true,
        data: {
          discoveries: [],
          searchMode: retrieval.searchMode,
          geminiConfigured: isGeminiConfigured(),
          message: 'No related historical organizational records were found for this problem.',
        },
      });
      return;
    }

    const ai = getGeminiClient();
    const createdDiscoveries = [];

    for (const chunk of retrieval.chunks) {
      // Cross-project bonus & avoid exact duplicate discovery per org + problem + chunk
      const isCrossProject =
        Boolean(parsed.projectId && chunk.projectId && parsed.projectId !== chunk.projectId);
      const fingerprint = crypto
        .createHash('sha256')
        .update(`${orgId}:${parsed.problemDescription.toLowerCase().slice(0, 120)}:${chunk.documentId}`)
        .digest('hex')
        .slice(0, 64);

      let title = `Historical match in "${chunk.documentTitle}"`;
      let explanation = `Matched historical record from ${chunk.documentDate.slice(0, 10)}${
        chunk.projectName ? ` in project "${chunk.projectName}"` : ''
      }. Review the original source excerpt to verify applicability.`;
      let discoveryType:
        | 'forgotten_solution'
        | 'forgotten_decision'
        | 'recurring_issue'
        | 'unused_knowledge'
        | 'related_project' = isCrossProject ? 'related_project' : 'forgotten_solution';
      let relevanceScore = Math.min(0.98, Math.max(0.45, chunk.score + (isCrossProject ? 0.08 : 0)));

      if (ai) {
        try {
          const analysisPrompt = `Analyze whether this historical organizational record helps solve the current problem.
Do NOT treat similarity alone as proof that both problems share the exact same root cause or solution—explicitly note caveats if contexts differ.
Return JSON only: {"relevant":boolean,"title":string,"discoveryType":"forgotten_solution"|"forgotten_decision"|"recurring_issue"|"unused_knowledge"|"related_project","relevanceScore":number,"explanation":string}

Current Problem:
${parsed.problemDescription}

Historical Source ("${chunk.documentTitle}", Date: ${chunk.documentDate.slice(0, 10)}, Project: ${chunk.projectName || 'General'}, Page: ${chunk.pageNumber}):
${chunk.content}`;

          const gemRes = await ai.models.generateContent({
            model: env.geminiChatModel,
            contents: analysisPrompt,
          });
          const raw = gemRes.text?.trim() || '';
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const info = JSON.parse(match[0]);
            if (info.relevant === false) continue;
            if (info.title) title = String(info.title).slice(0, 240);
            if (info.explanation) explanation = String(info.explanation);
            if (typeof info.relevanceScore === 'number') {
              relevanceScore = Math.min(0.99, Math.max(0.1, info.relevanceScore));
            }
            if (
              [
                'forgotten_solution',
                'forgotten_decision',
                'recurring_issue',
                'unused_knowledge',
                'related_project',
              ].includes(info.discoveryType)
            ) {
              discoveryType = info.discoveryType;
            }
          }
        } catch {
          // Keep retrieval-grounded fallback metadata
        }
      }

      const upserted = await queryOrg<{ id: string; title: string; [key: string]: unknown }>(
        orgId,
        `INSERT INTO discoveries
           (organization_id, project_id, query_context, discovery_type, title, explanation,
            relevance_score, source_document_id, source_chunk_id, historical_date, evidence_excerpt, status, fingerprint)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'new', $12)
         ON CONFLICT (organization_id, fingerprint) DO UPDATE SET
           relevance_score = GREATEST(discoveries.relevance_score, EXCLUDED.relevance_score),
           explanation = EXCLUDED.explanation,
           updated_at = NOW()
         RETURNING *`,
        [
          orgId,
          parsed.projectId ?? chunk.projectId,
          parsed.problemDescription,
          discoveryType,
          title,
          explanation,
          relevanceScore,
          chunk.documentId,
          chunk.chunkId,
          chunk.documentDate,
          chunk.content.slice(0, 420),
          fingerprint,
        ]
      );
      createdDiscoveries.push({
        ...upserted.rows[0],
        source_document_title: chunk.documentTitle,
        original_filename: chunk.originalFilename,
        source_project_name: chunk.projectName,
        page_number: chunk.pageNumber,
        section_title: chunk.sectionTitle,
      });
    }

    if (createdDiscoveries.length > 0) {
      await createNotification({
        organizationId: orgId,
        userId: req.auth!.userId,
        type: 'discovery',
        title: `${createdDiscoveries.length} Forgotten Knowledge Match(es) Found`,
        message: createdDiscoveries[0].title,
        link: '/discovery',
      });
    }

    await logActivity({
      organizationId: orgId,
      userId: req.auth!.userId,
      action: 'discovery.analyze',
      entityType: 'discovery',
      summary: `Ran Forgotten Knowledge Discovery (${createdDiscoveries.length} matches)`,
      ipAddress: req.ip || '',
    });

    res.status(200).json({
      success: true,
      data: {
        discoveries: createdDiscoveries,
        searchMode: retrieval.searchMode,
        geminiConfigured: isGeminiConfigured(),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = statusSchema.parse(req.body);
    const orgId = req.auth!.activeOrganizationId!;
    const updated = await queryOrg(
      orgId,
      `UPDATE discoveries SET status = $1 WHERE id = $2 AND organization_id = $3 RETURNING *`,
      [parsed.status, String(req.params.id), orgId]
    );
    if (!updated.rows[0]) {
      throw new AppError(404, 'DISCOVERY_NOT_FOUND', 'Discovery not found.');
    }
    res.status(200).json({ success: true, data: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;
