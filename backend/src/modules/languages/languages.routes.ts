import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env, isGeminiConfigured } from '../../config/env.js';
import { query } from '../../database/pool.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { AppError } from '../../utils/errors.js';
import { getGeminiClient } from '../embeddings/embeddings.service.js';
import { detectLanguageHeuristic } from '../extraction/extraction.service.js';

const router = Router();

const detectSchema = z.object({
  text: z.string().trim().min(1).max(10000),
});

const translateSchema = z.object({
  text: z.string().trim().min(1).max(12000),
  targetLanguage: z.string().trim().min(2).max(40),
  sourceLanguage: z.string().trim().max(40).optional(),
});

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await query(
      `SELECT code, base_code, name, native_name, script, rtl,
              ai_supported, stt_web_supported, tts_web_supported, embedding_supported
       FROM supported_languages
       ORDER BY sort_order ASC, name ASC`
    );
    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/supported', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await query(
      `SELECT code, base_code, name, native_name, script, rtl,
              ai_supported, stt_web_supported, tts_web_supported, embedding_supported
       FROM supported_languages
       ORDER BY sort_order ASC`
    );
    res.status(200).json({
      success: true,
      data: {
        autoOption: {
          code: 'auto',
          name: 'Automatic (Detect & Match User Language)',
          native_name: 'Auto-Detect',
        },
        languages: rows.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/voice-capabilities', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await query(
      `SELECT code, base_code, name, native_name, script, rtl,
              ai_supported, stt_web_supported, tts_web_supported, embedding_supported
       FROM supported_languages
       ORDER BY sort_order ASC`
    );
    res.status(200).json({
      success: true,
      data: {
        providers: {
          ai: {
            provider: 'Google Gemini',
            configured: isGeminiConfigured(),
            model: env.geminiChatModel,
            embeddingModel: env.geminiEmbeddingModel,
          },
          speechRecognition: {
            primary: 'Browser Web Speech API (SpeechRecognition)',
            fallback: 'Text input + server command intent parser',
            platformLimitation:
              'Continuous background wake-word detection is only active while the browser tab is open and microphone permission is granted.',
          },
          textToSpeech: {
            primary: 'Browser SpeechSynthesis API',
            fallback: 'Visual text display with citations when browser lacks a voice for the chosen locale',
          },
        },
        languages: rows.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/detect', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = detectSchema.parse(req.body);
    const heuristic = detectLanguageHeuristic(parsed.text);
    const ai = getGeminiClient();

    if (!ai) {
      res.status(200).json({
        success: true,
        data: {
          ...heuristic,
          method: 'script_and_lexical_heuristic',
          aiConfigured: false,
        },
      });
      return;
    }

    try {
      const result = await ai.models.generateContent({
        model: env.geminiChatModel,
        contents: `Identify the primary language (BCP-47 code like en-US, ta-IN, hi-IN, fr-FR) and whether it is code-mixed (like Tanglish). Return JSON only: {"code":"...","name":"...","mixedWithEnglish":boolean,"confidence":number}.\nText: """${parsed.text.slice(0, 1500)}"""`,
      });
      const raw = result.text?.trim() || '';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const detected = JSON.parse(jsonMatch[0]);
        res.status(200).json({
          success: true,
          data: { ...detected, method: 'gemini', aiConfigured: true },
        });
        return;
      }
    } catch {
      // Fallback cleanly to heuristic
    }

    res.status(200).json({
      success: true,
      data: { ...heuristic, method: 'heuristic_fallback', aiConfigured: true },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/translate', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = translateSchema.parse(req.body);
    const ai = getGeminiClient();
    if (!ai) {
      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'GEMINI_API_KEY is required on the backend for AI-powered multilingual translation.'
      );
    }

    const start = Date.now();
    const response = await ai.models.generateContent({
      model: env.geminiChatModel,
      contents: `Translate the following text accurately into ${parsed.targetLanguage}${
        parsed.sourceLanguage ? ` from ${parsed.sourceLanguage}` : ''
      }. Preserve technical terms, document titles, and citations accurately. Return ONLY the translated text.\n\nText:\n${parsed.text}`,
    });

    const translatedText = response.text?.trim();
    if (!translatedText) {
      throw new AppError(502, 'TRANSLATION_FAILED', 'Gemini returned an empty translation.');
    }

    if (req.auth!.activeOrganizationId) {
      await query(
        `INSERT INTO ai_usage_logs (organization_id, user_id, operation_type, model_name, language_code, latency_ms, success)
         VALUES ($1, $2, 'translate', $3, $4, $5, TRUE)`,
        [
          req.auth!.activeOrganizationId,
          req.auth!.userId,
          env.geminiChatModel,
          parsed.targetLanguage,
          Date.now() - start,
        ]
      );
    }

    res.status(200).json({
      success: true,
      data: {
        translatedText,
        targetLanguage: parsed.targetLanguage,
        model: env.geminiChatModel,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

