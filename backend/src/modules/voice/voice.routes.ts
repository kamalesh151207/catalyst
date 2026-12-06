import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env, isGeminiConfigured } from '../../config/env.js';
import { query, queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { AppError } from '../../utils/errors.js';
import { getGeminiClient } from '../embeddings/embeddings.service.js';
import { detectLanguageHeuristic } from '../extraction/extraction.service.js';

const router = Router();
router.use(requireAuth);

const prefsSchema = z.object({
  wake_word_enabled: z.boolean().optional(),
  mic_permission_granted: z.boolean().optional(),
  preferred_language: z.string().trim().min(2).max(20).optional(),
  auto_detect_language: z.boolean().optional(),
  voice_response_enabled: z.boolean().optional(),
  voice_name: z.string().trim().max(150).optional(),
  voice_gender: z.enum(['neutral', 'female', 'male']).optional(),
  speech_rate: z.number().min(0.5).max(2.0).optional(),
  speech_volume: z.number().min(0.0).max(1.0).optional(),
  wake_word_sensitivity: z.number().min(0.1).max(1.0).optional(),
  save_conversation_history: z.boolean().optional(),
  store_raw_audio: z.boolean().optional(),
});

const commandSchema = z.object({
  transcript: z.string().trim().min(1).max(2000),
  currentRoute: z.string().trim().optional(),
  activeDocumentId: z.string().uuid().optional().nullable(),
});

const sessionCreateSchema = z.object({
  languageCode: z.string().trim().max(20).optional().default('auto'),
  wakePhraseUsed: z.string().trim().max(80).optional().default('HEY CATALYST'),
  conversationId: z.string().uuid().optional().nullable(),
});

const transcribeSchema = z.object({
  transcript: z.string().trim().optional(),
  audioBase64: z.string().optional(),
  mimeType: z.string().optional().default('audio/webm'),
  languageHint: z.string().trim().max(20).optional(),
});

const speakSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  languageCode: z.string().trim().max(20).optional().default('en-US'),
});

router.get('/preferences', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const resRow = await query(
      `SELECT * FROM user_voice_preferences WHERE user_id = $1`,
      [req.auth!.userId]
    );
    res.status(200).json({ success: true, data: resRow.rows[0] ?? null });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = prefsSchema.parse(req.body);
    const updated = await query(
      `INSERT INTO user_voice_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET
         wake_word_enabled = COALESCE($2, user_voice_preferences.wake_word_enabled),
         mic_permission_granted = COALESCE($3, user_voice_preferences.mic_permission_granted),
         preferred_language = COALESCE($4, user_voice_preferences.preferred_language),
         auto_detect_language = COALESCE($5, user_voice_preferences.auto_detect_language),
         voice_response_enabled = COALESCE($6, user_voice_preferences.voice_response_enabled),
         voice_name = COALESCE($7, user_voice_preferences.voice_name),
         voice_gender = COALESCE($8, user_voice_preferences.voice_gender),
         speech_rate = COALESCE($9, user_voice_preferences.speech_rate),
         speech_volume = COALESCE($10, user_voice_preferences.speech_volume),
         wake_word_sensitivity = COALESCE($11, user_voice_preferences.wake_word_sensitivity),
         save_conversation_history = COALESCE($12, user_voice_preferences.save_conversation_history),
         store_raw_audio = COALESCE($13, user_voice_preferences.store_raw_audio)
       RETURNING *`,
      [
        req.auth!.userId,
        parsed.wake_word_enabled ?? null,
        parsed.mic_permission_granted ?? null,
        parsed.preferred_language ?? null,
        parsed.auto_detect_language ?? null,
        parsed.voice_response_enabled ?? null,
        parsed.voice_name ?? null,
        parsed.voice_gender ?? null,
        parsed.speech_rate ?? null,
        parsed.speech_volume ?? null,
        parsed.wake_word_sensitivity ?? null,
        parsed.save_conversation_history ?? null,
        parsed.store_raw_audio ?? null,
      ]
    );

    res.status(200).json({ success: true, data: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/session',
  requireOrganization,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = sessionCreateSchema.parse(req.body);
      const orgId = req.auth!.activeOrganizationId!;
      const created = await queryOrg(
        orgId,
        `INSERT INTO voice_sessions (organization_id, user_id, conversation_id, language_code, wake_phrase_used, state)
         VALUES ($1, $2, $3, $4, $5, 'activated')
         RETURNING id, organization_id, user_id, conversation_id, language_code, wake_phrase_used, state, started_at`,
        [
          orgId,
          req.auth!.userId,
          parsed.conversationId ?? null,
          parsed.languageCode,
          parsed.wakePhraseUsed,
        ]
      );
      res.status(201).json({ success: true, data: created.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/session/:id',
  requireOrganization,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.activeOrganizationId!;
      await queryOrg(
        orgId,
        `UPDATE voice_sessions SET state = 'ended', ended_at = NOW()
         WHERE id = $1 AND organization_id = $2 AND user_id = $3`,
        [String(req.params.id), orgId, req.auth!.userId]
      );
      res.status(200).json({ success: true, data: { ended: true } });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Voice Command Intent Recognition & Routing Layer
 */
router.post('/command', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = commandSchema.parse(req.body);
    const text = parsed.transcript.trim();
    const lower = text.toLowerCase();

    // Sensitive actions ALWAYS require explicit confirmation and RBAC checks
    if (/\b(delete|remove|revoke|invite|change role|permission)\b/i.test(lower)) {
      res.status(200).json({
        success: true,
        data: {
          type: 'confirmation_required',
          intent: 'sensitive_action',
          requiresConfirmation: true,
          message:
            'This is a sensitive administrative action. Please confirm explicitly in the UI before executing.',
          originalTranscript: text,
        },
      });
      return;
    }

    const navRules: Array<{ regex: RegExp; route: string; label: string }> = [
      { regex: /\b(open|go to|go back to|show)\s+(the\s+)?dashboard\b/i, route: '/dashboard', label: 'Dashboard' },
      { regex: /\b(show|open|view)\s+(my\s+)?documents?\b|\bdocument library\b/i, route: '/documents', label: 'Document Library' },
      { regex: /\b(upload|ingest|add)\s+(a\s+)?(document|knowledge|transcript)\b/i, route: '/ingest', label: 'Knowledge Ingestion' },
      { regex: /\b(forgotten knowledge|show discoveries|discovery)\b/i, route: '/discovery', label: 'Forgotten Knowledge Discovery' },
      { regex: /\b(knowledge graph|open graph|show graph)\b/i, route: '/graph', label: 'Knowledge Graph' },
      { regex: /\b(previous decisions?|decision intelligence|show decisions?)\b/i, route: '/decisions', label: 'Decision Intelligence' },
      { regex: /\b(conflict|contradiction)\b/i, route: '/conflicts', label: 'Conflict Detection' },
      { regex: /\b(analytics|metrics|trends)\b/i, route: '/analytics', label: 'Knowledge Analytics' },
      { regex: /\b(team|organization|members)\b/i, route: '/team', label: 'Team & Organization' },
      { regex: /\b(voice settings|language settings)\b/i, route: '/voice-settings', label: 'Voice & Language Settings' },
    ];

    for (const rule of navRules) {
      if (rule.regex.test(lower)) {
        res.status(200).json({
          success: true,
          data: {
            type: 'navigate',
            intent: 'navigation',
            route: rule.route,
            label: rule.label,
            requiresConfirmation: false,
            spokenFeedback: `Opening ${rule.label}.`,
          },
        });
        return;
      }
    }

    if (/\b(stop speaking|be quiet|silence|mute|stop talking)\b/i.test(lower)) {
      res.status(200).json({
        success: true,
        data: {
          type: 'speech_control',
          intent: 'stop_speaking',
          requiresConfirmation: false,
          spokenFeedback: '',
        },
      });
      return;
    }

    if (/\b(read this answer aloud|read aloud|speak answer)\b/i.test(lower)) {
      res.status(200).json({
        success: true,
        data: {
          type: 'speech_control',
          intent: 'read_aloud',
          requiresConfirmation: false,
        },
      });
      return;
    }

    const langSwitchMatch = lower.match(
      /\b(?:explain|answer|respond|switch|translate(?:\s+this\s+answer)?)\s+(?:in|into|to)\s+([a-z]+)/i
    );
    if (langSwitchMatch) {
      const targetName = langSwitchMatch[1].toLowerCase();
      const langRow = await query<{ code: string; name: string }>(
        `SELECT code, name FROM supported_languages
         WHERE LOWER(name) LIKE $1 OR LOWER(base_code) = $2
         LIMIT 1`,
        [`%${targetName}%`, targetName]
      );
      if (langRow.rows[0]) {
        const isTranslate = /\btranslate\b/i.test(lower);
        res.status(200).json({
          success: true,
          data: {
            type: isTranslate ? 'translate_last' : 'switch_language',
            intent: isTranslate ? 'translate_answer' : 'language_switch',
            languageCode: langRow.rows[0].code,
            languageName: langRow.rows[0].name,
            requiresConfirmation: false,
            spokenFeedback: `Switching response language to ${langRow.rows[0].name}.`,
          },
        });
        return;
      }
    }

    if (/\b(summarize this document|summarize document)\b/i.test(lower)) {
      res.status(200).json({
        success: true,
        data: {
          type: 'ai_query',
          intent: 'summarize_document',
          prompt: text,
          activeDocumentId: parsed.activeDocumentId ?? null,
          requiresConfirmation: false,
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        type: 'ai_query',
        intent: 'conversational_query',
        prompt: text,
        detectedLanguage: detectLanguageHeuristic(text),
        requiresConfirmation: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/transcribe', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = transcribeSchema.parse(req.body);
    if (parsed.transcript) {
      const detected = detectLanguageHeuristic(parsed.transcript);
      res.status(200).json({
        success: true,
        data: {
          transcript: parsed.transcript,
          detectedLanguage: detected,
          provider: 'browser_web_speech_api',
          rawAudioStored: false,
        },
      });
      return;
    }

    if (parsed.audioBase64) {
      const ai = getGeminiClient();
      if (!ai) {
        throw new AppError(
          503,
          'GEMINI_NOT_CONFIGURED',
          'Server-side audio transcription requires GEMINI_API_KEY in backend/.env. Browser Web Speech API can be used when supported.'
        );
      }
      const result = await ai.models.generateContent({
        model: env.geminiChatModel,
        contents: [
          {
            inlineData: {
              mimeType: parsed.mimeType,
              data: parsed.audioBase64,
            },
          },
          `Transcribe this audio accurately in its spoken language${
            parsed.languageHint ? ` (hint: ${parsed.languageHint})` : ''
          }. Return ONLY the verbatim transcript.`,
        ],
      });
      const transcript = result.text?.trim() || '';
      res.status(200).json({
        success: true,
        data: {
          transcript,
          detectedLanguage: detectLanguageHeuristic(transcript),
          provider: 'gemini_audio_transcription',
          rawAudioStored: false,
        },
      });
      return;
    }

    throw new AppError(400, 'NO_AUDIO_OR_TRANSCRIPT', 'Provide transcript or audio payload.');
  } catch (err) {
    next(err);
  }
});

router.post('/speak', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = speakSchema.parse(req.body);
    const langRes = await query<{ code: string; name: string; tts_web_supported: boolean }>(
      `SELECT code, name, tts_web_supported FROM supported_languages
       WHERE code = $1 OR base_code = $1 LIMIT 1`,
      [parsed.languageCode]
    );
    const lang = langRes.rows[0];
    res.status(200).json({
      success: true,
      data: {
        provider: 'browser_speech_synthesis',
        languageCode: lang?.code || parsed.languageCode,
        ttsWebSupported: lang?.tts_web_supported ?? true,
        text: parsed.text,
        geminiConfigured: isGeminiConfigured(),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

