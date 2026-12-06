import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env, isGeminiConfigured } from '../../config/env.js';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { generateGeminiContent } from '../../services/gemini.service.js';
import { AppError } from '../../utils/errors.js';
import { searchAuthorizedChunks } from '../embeddings/embeddings.service.js';
import { detectLanguageHeuristic } from '../extraction/extraction.service.js';

const router = Router();
router.use(requireAuth, requireOrganization);

router.get('/status', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      geminiConfigured: isGeminiConfigured(),
      chatModel: env.geminiChatModel,
      embeddingModel: env.geminiEmbeddingModel,
      timeoutMs: env.geminiTimeoutMs,
    },
  });
});

const chatSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().trim().min(1, 'Message is required.').max(6000),
  languageCode: z.string().trim().max(20).optional().default('auto'),
  mode: z.enum(['text', 'voice']).optional().default('text'),
  documentId: z.string().uuid().optional().nullable(),
});

router.post('/chat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = chatSchema.parse(req.body);
    const orgId = req.auth!.activeOrganizationId!;
    const userId = req.auth!.userId;

    if (!isGeminiConfigured()) {
      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured on the backend. Add GEMINI_API_KEY to backend/.env and restart the backend to enable CATALYST AI responses.'
      );
    }

    // Determine effective language
    const detected = detectLanguageHeuristic(parsed.message);
    const responseLanguage =
      parsed.languageCode && parsed.languageCode !== 'auto'
        ? parsed.languageCode
        : detected.code;

    // Resolve or create conversation
    let conversationId = parsed.conversationId || null;
    if (conversationId) {
      const convCheck = await queryOrg(
        orgId,
        `SELECT id FROM conversations
         WHERE id = $1 AND organization_id = $2 AND user_id = $3 AND deleted_at IS NULL`,
        [conversationId, orgId, userId]
      );
      if (convCheck.rows.length === 0) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
    } else {
      const title = parsed.message.slice(0, 72) + (parsed.message.length > 72 ? '...' : '');
      const createdConv = await queryOrg<{ id: string }>(
        orgId,
        `INSERT INTO conversations (organization_id, user_id, title, language_code, mode)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [orgId, userId, title, responseLanguage, parsed.mode]
      );
      conversationId = createdConv.rows[0].id;
    }

    // Load recent conversation history for context
    const historyRes = await queryOrg<{ role: string; content: string }>(
      orgId,
      `SELECT role, content FROM messages
       WHERE conversation_id = $1 AND organization_id = $2
       ORDER BY created_at DESC LIMIT 8`,
      [conversationId, orgId]
    );
    const history = historyRes.rows.reverse();

    // Retrieve relevant authorized chunks
    // If query is non-English and documents might be English, also ask Gemini for English search keywords for cross-lingual retrieval
    let searchQuery = parsed.message;
    if (detected.code !== 'en-US') {
      try {
        const kwRes = await generateGeminiContent({
          model: env.geminiChatModel,
          timeoutMs: 8000,
          contents: `Extract 5-8 concise English search keywords for retrieving relevant technical/organizational documents for this query (keep any English terms too). Return ONLY space-separated keywords.\nQuery: "${parsed.message}"`,
        });
        const englishKeywords = kwRes.text;
        if (englishKeywords) {
          searchQuery = `${parsed.message} ${englishKeywords}`;
        }
      } catch {
        // Proceed with original query
      }
    }

    const retrieval = await searchAuthorizedChunks({
      organizationId: orgId,
      queryText: searchQuery,
      limit: 8,
    });

    // Also check historical decisions for relevant context
    const decisionsRes = await queryOrg<{
      id: string;
      title: string;
      summary: string;
      reasoning: string;
      decision_date: string;
      status: string;
    }>(
      orgId,
      `SELECT id, title, summary, reasoning, decision_date::text, status
       FROM decisions
       WHERE organization_id = $1 AND deleted_at IS NULL
       ORDER BY decision_date DESC
       LIMIT 6`,
      [orgId]
    );

    const evidenceBlock = retrieval.chunks
      .map(
        (c, i) =>
          `[Source ${i + 1}] Document: "${c.documentTitle}" | File: ${c.originalFilename} | Date: ${c.documentDate.slice(0, 10)} | Page: ${c.pageNumber}${c.sectionTitle ? ` | Section: ${c.sectionTitle}` : ''} | Language: ${c.detectedLanguage}${c.isSample ? ' | [SAMPLE DEMO DATA]' : ''}\nExcerpt:\n${c.content}`
      )
      .join('\n\n---\n\n');

    const decisionsBlock = decisionsRes.rows
      .map(
        (d, i) =>
          `[Decision ${i + 1}] ${d.title} (${d.status}, ${d.decision_date.slice(0, 10)}): ${d.summary} | Reasoning: ${d.reasoning}`
      )
      .join('\n');

    const historyBlock = history
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join('\n');

    const systemInstruction = `You are CATALYST, a direct, accurate AI assistant.
RULES:
1. Answer ONLY what the user asked—keep answers clear, direct, and free of unnecessary filler or disclaimers.
2. If relevant organizational sources or decisions are provided below, cite them using [Source N] notation. Never invent document titles, page numbers, or dates.
3. If no organizational documents match (or if the user is using ChatGPT Mode, Gamma Slide Deck Mode, Code Architect Mode, or Translator Mode), answer the user's question directly and helpfully without adding meta-commentary about missing documents.
4. MULTILINGUAL RULE: Respond naturally in the target language (${responseLanguage}${detected.mixedWithEnglish ? ', including natural mixed Tanglish/code-switching if appropriate' : ''}). Keep original source titles intact in citations.`;

    const prompt = `${systemInstruction}

CONVERSATION HISTORY:
${historyBlock || '(New conversation)'}

ORGANIZATIONAL EVIDENCE SOURCES:
${evidenceBlock || '(No matching organizational documents found.)'}

RECENT ORGANIZATIONAL DECISIONS:
${decisionsBlock || '(No recorded decisions.)'}

USER MESSAGE (${detected.name}):
${parsed.message}`;

    let answerText = '';
    let latencyMs = 0;
    try {
      const geminiRes = await generateGeminiContent({
        model: env.geminiChatModel,
        contents: prompt,
      });
      latencyMs = geminiRes.latencyMs;
      answerText =
        geminiRes.text ||
        'I could not generate a verified response from the available organizational records.';
    } catch (aiErr) {
      const errMsg = aiErr instanceof Error ? aiErr.message : 'Gemini call failed';
      await queryOrg(
        orgId,
        `INSERT INTO ai_usage_logs (organization_id, user_id, operation_type, model_name, language_code, success, error_message)
         VALUES ($1, $2, 'chat_rag', $3, $4, FALSE, $5)`,
        [orgId, userId, env.geminiChatModel, responseLanguage, errMsg.slice(0, 500)]
      ).catch(() => {});
      throw aiErr;
    }

    const citations = retrieval.chunks.map((c, i) => ({
      index: i + 1,
      documentId: c.documentId,
      chunkId: c.chunkId,
      documentTitle: c.documentTitle,
      originalFilename: c.originalFilename,
      pageNumber: c.pageNumber,
      sectionTitle: c.sectionTitle,
      documentDate: c.documentDate,
      detectedLanguage: c.detectedLanguage,
      score: c.score,
      excerpt: c.content.slice(0, 240),
      isSample: c.isSample,
    }));

    // Persist messages
    await queryOrg(
      orgId,
      `INSERT INTO messages (organization_id, conversation_id, role, content, language_code, voice_used)
       VALUES ($1, $2, 'user', $3, $4, $5)`,
      [orgId, conversationId, parsed.message, detected.code, parsed.mode === 'voice']
    );

    const savedAssistant = await queryOrg<{ id: string; created_at: Date }>(
      orgId,
      `INSERT INTO messages (organization_id, conversation_id, role, content, language_code, citations, voice_used, metadata)
       VALUES ($1, $2, 'assistant', $3, $4, $5::jsonb, $6, $7::jsonb)
       RETURNING id, created_at`,
      [
        orgId,
        conversationId,
        answerText,
        responseLanguage,
        JSON.stringify(citations),
        parsed.mode === 'voice',
        JSON.stringify({
          model: env.geminiChatModel,
          searchMode: retrieval.searchMode,
          latencyMs,
        }),
      ]
    );

    await queryOrg(
      orgId,
      `UPDATE conversations SET updated_at = NOW(), language_code = $1 WHERE id = $2 AND organization_id = $3`,
      [responseLanguage, conversationId, orgId]
    );

    await queryOrg(
      orgId,
      `INSERT INTO ai_usage_logs (organization_id, user_id, operation_type, model_name, language_code, latency_ms, success)
       VALUES ($1, $2, 'chat_rag', $3, $4, $5, TRUE)`,
      [orgId, userId, env.geminiChatModel, responseLanguage, latencyMs]
    );

    await logActivity({
      organizationId: orgId,
      userId,
      action: 'catalyst.chat',
      entityType: 'conversation',
      entityId: conversationId,
      summary: `Asked CATALYST (${responseLanguage}): "${parsed.message.slice(0, 70)}"`,
      ipAddress: req.ip || '',
    });

    res.status(200).json({
      success: true,
      data: {
        conversationId,
        messageId: savedAssistant.rows[0].id,
        answer: answerText,
        detectedLanguage: detected,
        responseLanguage,
        searchMode: retrieval.searchMode,
        citations,
        latencyMs,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const rows = await queryOrg(
      orgId,
      `SELECT c.id, c.title, c.language_code, c.mode, c.created_at, c.updated_at,
              (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id = c.id) AS message_count
       FROM conversations c
       WHERE c.organization_id = $1 AND c.user_id = $2 AND c.deleted_at IS NULL
       ORDER BY c.updated_at DESC
       LIMIT 50`,
      [orgId, req.auth!.userId]
    );
    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const convId = String(req.params.id);

    const convRes = await queryOrg(
      orgId,
      `SELECT id, title, language_code, mode, created_at, updated_at
       FROM conversations
       WHERE id = $1 AND organization_id = $2 AND user_id = $3 AND deleted_at IS NULL`,
      [convId, orgId, req.auth!.userId]
    );
    if (!convRes.rows[0]) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }

    const msgRes = await queryOrg(
      orgId,
      `SELECT id, role, content, language_code, citations, voice_used, metadata, created_at
       FROM messages
       WHERE conversation_id = $1 AND organization_id = $2
       ORDER BY created_at ASC`,
      [convId, orgId]
    );

    res.status(200).json({
      success: true,
      data: { conversation: convRes.rows[0], messages: msgRes.rows },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const convId = String(req.params.id);
    const resDel = await queryOrg(
      orgId,
      `UPDATE conversations SET deleted_at = NOW()
       WHERE id = $1 AND organization_id = $2 AND user_id = $3 AND deleted_at IS NULL
       RETURNING id`,
      [convId, orgId, req.auth!.userId]
    );
    if (resDel.rowCount === 0) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

export default router;

