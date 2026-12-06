import { Router } from 'express';
import { isGeminiConfigured, isSmtpConfigured } from '../config/env.js';
import { hasPgVector } from '../database/pool.js';
import aiRoutes from '../modules/ai/ai.routes.js';
import analyticsRoutes from '../modules/analytics/analytics.routes.js';
import authRoutes from '../modules/auth/auth.routes.js';
import { ensurePoolHealth } from '../modules/auth/auth.service.js';
import conflictsRoutes from '../modules/conflicts/conflicts.routes.js';
import decisionsRoutes from '../modules/decisions/decisions.routes.js';
import discoveryRoutes from '../modules/discovery/discovery.routes.js';
import documentsRoutes from '../modules/documents/documents.routes.js';
import graphRoutes from '../modules/graph/graph.routes.js';
import knowledgeRoutes from '../modules/knowledge/knowledge.routes.js';
import languagesRoutes from '../modules/languages/languages.routes.js';
import membersRoutes from '../modules/members/members.routes.js';
import notificationsRoutes from '../modules/notifications/notifications.routes.js';
import organizationsRoutes from '../modules/organizations/organizations.routes.js';
import voiceRoutes from '../modules/voice/voice.routes.js';

const router = Router();

router.get('/health', async (_req, res) => {
  let dbOk = false;
  let pgvectorEnabled = false;
  try {
    dbOk = await ensurePoolHealth();
    pgvectorEnabled = await hasPgVector();
  } catch {
    dbOk = false;
  }

  res.status(dbOk ? 200 : 503).json({
    success: dbOk,
    data: {
      service: 'PROJECT ECHO · CATALYST API',
      status: dbOk ? 'healthy' : 'degraded',
      database: dbOk ? 'connected' : 'disconnected',
      pgvectorExtension: pgvectorEnabled,
      vectorSearchMode: pgvectorEnabled ? 'pgvector_hnsw' : 'postgresql_cosine_sql',
      geminiConfigured: isGeminiConfigured(),
      smtpConfigured: isSmtpConfigured(),
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/organizations', organizationsRoutes);
router.use('/members', membersRoutes);
router.use('/documents', documentsRoutes);
router.use('/knowledge', knowledgeRoutes);
router.use('/ai', aiRoutes);
router.use('/voice', voiceRoutes);
router.use('/languages', languagesRoutes);
router.use('/discoveries', discoveryRoutes);
router.use('/graph', graphRoutes);
router.use('/decisions', decisionsRoutes);
router.use('/conflicts', conflictsRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/notifications', notificationsRoutes);

export default router;

