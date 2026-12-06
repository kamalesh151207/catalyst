import { GoogleGenAI } from '@google/genai';
import { env, isGeminiConfigured } from '../config/env.js';
import { AppError } from '../utils/errors.js';

let cachedClient: GoogleGenAI | null = null;
let cachedKeySignature = '';

/**
 * Validates GEMINI_API_KEY during server startup without ever logging secret values.
 */
export function validateGeminiConfiguration(): { configured: boolean; message: string } {
  if (!isGeminiConfigured()) {
    const msg =
      '[ECHO API] CONFIGURATION ERROR: GEMINI_API_KEY is missing or set to a placeholder in backend/.env. ' +
      'CATALYST AI responses, embeddings, and AI translation are disabled until you add a valid GEMINI_API_KEY to backend/.env and restart the backend.';
    console.error(msg);
    return { configured: false, message: msg };
  }

  // Initialize client eagerly to catch SDK setup errors at startup
  getGeminiClient();
  console.log(
    `[ECHO API] Gemini service initialized (chatModel=${env.geminiChatModel}, embeddingModel=${env.geminiEmbeddingModel}, timeoutMs=${env.geminiTimeoutMs}).`
  );
  return { configured: true, message: 'Gemini API key configured and client initialized.' };
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  // Re-initialize safely if key length/prefix changed during hot reload
  const sig = `${env.geminiApiKey.length}:${env.geminiApiKey.slice(0, 4)}`;
  if (!cachedClient || cachedKeySignature !== sig) {
    cachedClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
    cachedKeySignature = sig;
  }
  return cachedClient;
}

export function requireGeminiClient(): GoogleGenAI {
  const client = getGeminiClient();
  if (!client) {
    throw new AppError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the backend. Add GEMINI_API_KEY to backend/.env and restart the backend to enable CATALYST AI responses.'
    );
  }
  return client;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new AppError(
          504,
          'GEMINI_TIMEOUT',
          `${label} timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateGeminiContent(params: {
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
  model?: string;
  timeoutMs?: number;
}): Promise<{ text: string; model: string; latencyMs: number }> {
  const ai = requireGeminiClient();
  const primaryModel = params.model || env.geminiChatModel;
  const timeoutMs = params.timeoutMs || env.geminiTimeoutMs;
  const start = Date.now();

  const candidateModels = Array.from(
    new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-latest'])
  );

  let lastErr: unknown;
  for (const model of candidateModels) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: params.contents,
        }),
        timeoutMs,
        'CATALYST Gemini request'
      );

      const text = response.text?.trim() || '';
      return {
        text,
        model,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      lastErr = err;
      const rawMsg = err instanceof Error ? err.message : 'Unknown Gemini API error';
      console.error(`[Gemini generateContent Error (${model})]:`, rawMsg);
      const isAuthError = /api[_\s]?key|permission|unauthenticated|401|403/i.test(rawMsg);
      if (isAuthError) {
        throw new AppError(
          502,
          'GEMINI_AUTH_ERROR',
          'Google Gemini rejected the configured GEMINI_API_KEY. Verify your key in backend/.env and restart the backend.'
        );
      }
      if (err instanceof AppError && err.code === 'GEMINI_TIMEOUT') {
        throw err;
      }
      // Try next fallback model on 404 / model-unavailable errors
    }
  }

  throw new AppError(
    502,
    'GEMINI_API_ERROR',
    lastErr instanceof Error
      ? `Unable to generate response from Google Gemini right now. (${lastErr.message.slice(0, 120)})`
      : 'Unable to generate response from Google Gemini right now. Please retry shortly.'
  );
}

export async function generateGeminiEmbedding(text: string): Promise<{
  vector: number[];
  modelName: string;
} | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const candidateModels = Array.from(new Set([env.geminiEmbeddingModel, 'gemini-embedding-001']));
  for (const modelName of candidateModels) {
    try {
      const response = await withTimeout(
        ai.models.embedContent({
          model: modelName,
          contents: text.slice(0, 8000),
          config: { outputDimensionality: 768 },
        }),
        env.geminiTimeoutMs,
        'Gemini embedding request'
      );

      const values = response.embeddings?.[0]?.values;
      if (values && values.length > 0) {
        return {
          vector: values,
          modelName,
        };
      }
    } catch (err) {
      console.warn(`[Gemini Embedding Fallback] ${modelName} failed:`, err instanceof Error ? err.message : err);
    }
  }

  return null;
}

/**
 * Performs multilingual OCR on scanned or image-based PDFs using Gemini multimodal vision.
 * Returns per-page extracted text when available.
 */
export async function extractPdfTextWithGeminiOcr(
  pdfBuffer: Buffer,
  totalPagesHint = 1
): Promise<Array<{ pageNumber: number; text: string }>> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AppError(
      503,
      'OCR_UNAVAILABLE',
      'This PDF appears to be scanned/image-based, and GEMINI_API_KEY is not configured for OCR.'
    );
  }

  const base64Pdf = pdfBuffer.toString('base64');
  const prompt = `Perform accurate OCR (Optical Character Recognition) on EVERY page of this PDF document (expected ~${totalPagesHint} page(s)), preserving the original language(s), headings, lists, and tables.
Format your output strictly using page markers like this:
===PAGE 1===
<all text from page 1>
===PAGE 2===
<all text from page 2>

If a page is completely blank or contains no readable text, leave that page's section empty after its ===PAGE N=== marker. Return ONLY the extracted text and page markers.`;

  const res = await generateGeminiContent({
    timeoutMs: Math.max(env.geminiTimeoutMs, 60000),
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'application/pdf', data: base64Pdf } },
          { text: prompt },
        ],
      },
    ],
  });

  const raw = res.text || '';
  if (!raw.trim()) return [];

  const pageMarkerRegex = /===PAGE\s+(\d+)===/gi;
  const matches = Array.from(raw.matchAll(pageMarkerRegex));
  if (matches.length === 0) {
    return [{ pageNumber: 1, text: raw.trim() }];
  }

  const pages: Array<{ pageNumber: number; text: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const pageNum = Number(match[1]) || i + 1;
    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? raw.length) : raw.length;
    const pageText = raw.slice(startIdx, endIdx).trim();
    pages.push({ pageNumber: pageNum, text: pageText });
  }

  return pages;
}

