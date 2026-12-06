import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
// @ts-expect-error pdf-parse internal lib avoids test-file auto-read bug in index.js
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { extractPdfTextWithGeminiOcr } from '../../services/gemini.service.js';
import { AppError } from '../../utils/errors.js';

export interface ExtractedChunk {
  chunkIndex: number;
  pageNumber: number;
  sectionTitle: string | null;
  content: string;
  tokenCount: number;
  languageCode: string;
}

export interface ExtractionResult {
  rawText: string;
  pageCount: number;
  detectedLanguage: string;
  chunks: ExtractedChunk[];
}

export function detectLanguageHeuristic(text: string): {
  code: string;
  name: string;
  mixedWithEnglish: boolean;
  confidence: number;
} {
  const sample = text.slice(0, 4000);
  const counts: Array<{ regex: RegExp; code: string; name: string }> = [
    { regex: /[\u0B80-\u0BFF]/g, code: 'ta-IN', name: 'Tamil' },
    { regex: /[\u0900-\u097F]/g, code: 'hi-IN', name: 'Hindi' },
    { regex: /[\u0C00-\u0C7F]/g, code: 'te-IN', name: 'Telugu' },
    { regex: /[\u0D00-\u0D7F]/g, code: 'ml-IN', name: 'Malayalam' },
    { regex: /[\u0C80-\u0CFF]/g, code: 'kn-IN', name: 'Kannada' },
    { regex: /[\u0980-\u09FF]/g, code: 'bn-IN', name: 'Bengali' },
    { regex: /[\u0A80-\u0AFF]/g, code: 'gu-IN', name: 'Gujarati' },
    { regex: /[\u0A00-\u0A7F]/g, code: 'pa-IN', name: 'Punjabi' },
    { regex: /[\u0600-\u06FF]/g, code: 'ar-SA', name: 'Arabic' },
    { regex: /[\u0590-\u05FF]/g, code: 'he-IL', name: 'Hebrew' },
    { regex: /[\u3040-\u30FF]/g, code: 'ja-JP', name: 'Japanese' },
    { regex: /[\uAC00-\uD7AF]/g, code: 'ko-KR', name: 'Korean' },
    { regex: /[\u4E00-\u9FFF]/g, code: 'zh-CN', name: 'Chinese (Simplified)' },
    { regex: /[\u0400-\u04FF]/g, code: 'ru-RU', name: 'Russian' },
    { regex: /[\u0370-\u03FF]/g, code: 'el-GR', name: 'Greek' },
    { regex: /[\u0E00-\u0E7F]/g, code: 'th-TH', name: 'Thai' },
  ];

  const latinMatches = sample.match(/[A-Za-z]/g)?.length ?? 0;

  let best = { code: 'en-US', name: 'English', count: 0 };
  for (const item of counts) {
    const matchCount = sample.match(item.regex)?.length ?? 0;
    if (matchCount > best.count) {
      best = { code: item.code, name: item.name, count: matchCount };
    }
  }

  if (best.count >= 3) {
    return {
      code: best.code,
      name: best.name,
      mixedWithEnglish: latinMatches > 10,
      confidence: 0.92,
    };
  }

  // Tanglish (Romanized Tamil + English) detection
  const lower = ` ${sample.toLowerCase()} `;
  const tanglishMarkers = [
    ' vanakkam ',
    ' eppadi ',
    ' enna ',
    ' sollunga ',
    ' irukku ',
    ' pannunga ',
    ' mudivu ',
    ' thevai ',
    ' nandri ',
    ' venum ',
    ' illa ',
    ' panni ',
  ];
  const tanglishHits = tanglishMarkers.filter((w) => lower.includes(w)).length;
  if (tanglishHits >= 1) {
    return {
      code: 'ta-IN',
      name: 'Tamil (Tanglish)',
      mixedWithEnglish: true,
      confidence: 0.78,
    };
  }

  // Basic Latin-script European language heuristics
  if (/[ñáéíóúü¿¡]/i.test(sample) && /\b(el|la|los|las|que|para|con|por)\b/i.test(lower)) {
    return { code: 'es-ES', name: 'Spanish', mixedWithEnglish: false, confidence: 0.8 };
  }
  if (/[àâçéèêëîïôûùüÿœ]/i.test(sample) && /\b(le|la|les|des|est|pour|avec|dans)\b/i.test(lower)) {
    return { code: 'fr-FR', name: 'French', mixedWithEnglish: false, confidence: 0.8 };
  }
  if (/[äöüß]/i.test(sample) && /\b(der|die|das|und|ist|für|mit)\b/i.test(lower)) {
    return { code: 'de-DE', name: 'German', mixedWithEnglish: false, confidence: 0.8 };
  }

  return {
    code: 'en-US',
    name: 'English',
    mixedWithEnglish: false,
    confidence: 0.85,
  };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.3));
}

function extractSectionHeading(block: string): string | null {
  const firstLine = block.split('\n')[0]?.trim() || '';
  if (!firstLine) return null;
  if (firstLine.startsWith('#')) {
    return firstLine.replace(/^#+\s*/, '').slice(0, 140);
  }
  if (
    firstLine.length <= 90 &&
    (/^[A-Z0-9][A-Za-z0-9\s\-:&/]{2,80}$/.test(firstLine) || firstLine.endsWith(':'))
  ) {
    return firstLine.replace(/:$/, '').slice(0, 140);
  }
  return null;
}

export function chunkTextWithMetadata(
  pages: Array<{ pageNumber: number; text: string }>,
  languageCode: string,
  maxChars = 1100,
  overlapChars = 150
): ExtractedChunk[] {
  const chunks: ExtractedChunk[] = [];
  let currentSection: string | null = null;
  let idx = 0;

  for (const page of pages) {
    const clean = page.text.replace(/\r\n/g, '\n').trim();
    if (!clean) continue;

    const paragraphs = clean.split(/\n{2,}/);
    let buffer = '';

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;

      const maybeHeading = extractSectionHeading(trimmed);
      if (maybeHeading && trimmed.length < 100) {
        currentSection = maybeHeading;
      }

      if (buffer.length + trimmed.length + 2 <= maxChars) {
        buffer = buffer ? `${buffer}\n\n${trimmed}` : trimmed;
      } else {
        if (buffer) {
          chunks.push({
            chunkIndex: idx++,
            pageNumber: page.pageNumber,
            sectionTitle: currentSection,
            content: buffer,
            tokenCount: estimateTokens(buffer),
            languageCode,
          });
          const tail = buffer.slice(Math.max(0, buffer.length - overlapChars));
          buffer = `${tail}\n\n${trimmed}`.slice(0, maxChars * 2);
        } else {
          // Single very long paragraph: split by sentence/window
          for (let start = 0; start < trimmed.length; start += maxChars - overlapChars) {
            const slice = trimmed.slice(start, start + maxChars).trim();
            if (slice) {
              chunks.push({
                chunkIndex: idx++,
                pageNumber: page.pageNumber,
                sectionTitle: currentSection,
                content: slice,
                tokenCount: estimateTokens(slice),
                languageCode,
              });
            }
          }
          buffer = '';
        }
      }
    }

    if (buffer.trim()) {
      chunks.push({
        chunkIndex: idx++,
        pageNumber: page.pageNumber,
        sectionTitle: currentSection,
        content: buffer.trim(),
        tokenCount: estimateTokens(buffer),
        languageCode,
      });
    }
  }

  return chunks;
}

export function cleanExtractedText(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/([A-Za-z])-\n([A-Za-z])/g, '$1$2')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countMeaningfulChars(text: string): number {
  return text.replace(/[\s\p{P}\p{S}]/gu, '').length;
}

async function extractPdfPages(buffer: Buffer): Promise<{
  pages: Array<{ pageNumber: number; text: string }>;
  pageCount: number;
  usedOcr: boolean;
}> {
  if (!buffer || buffer.length < 8) {
    throw new AppError(422, 'UNREADABLE_PDF', 'The uploaded PDF file is empty or corrupted.');
  }

  let pageCount = 1;
  let pages: Array<{ pageNumber: number; text: string }> = [];
  let parseFailed = false;

  try {
    const pageTexts: string[] = [];
    const parsed = await pdfParse(buffer, {
      pagerender: (pageData: {
        getTextContent: () => Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }>;
      }) =>
        pageData.getTextContent().then((tc) => {
          let pageText = '';
          for (const item of tc.items) {
            const str = item.str ?? '';
            pageText += str;
            pageText += item.hasEOL ? '\n' : ' ';
          }
          const cleaned = cleanExtractedText(pageText);
          pageTexts.push(cleaned);
          return cleaned;
        }),
    });

    pageCount = parsed.numpages || Math.max(1, pageTexts.length);
    if (pageTexts.length > 0) {
      pages = pageTexts.map((t, i) => ({ pageNumber: i + 1, text: t }));
    } else if (parsed.text) {
      pages = [{ pageNumber: 1, text: cleanExtractedText(parsed.text) }];
    }
  } catch (err) {
    parseFailed = true;
    console.warn('[PDF Extraction] pdf-parse failed, attempting OCR fallback:', err instanceof Error ? err.message : err);
  }

  const totalMeaningfulChars = pages.reduce((sum, p) => sum + countMeaningfulChars(p.text), 0);
  const emptyPageCount = pages.filter((p) => countMeaningfulChars(p.text) < 15).length;
  const needsOcr =
    parseFailed ||
    pages.length === 0 ||
    totalMeaningfulChars < 20 ||
    emptyPageCount > Math.floor(pages.length / 2);

  let usedOcr = false;
  if (needsOcr) {
    try {
      const ocrPages = await extractPdfTextWithGeminiOcr(buffer, pageCount);
      if (ocrPages.length > 0) {
        usedOcr = true;
        if (pages.length === 0) {
          pages = ocrPages.map((p) => ({
            pageNumber: p.pageNumber,
            text: cleanExtractedText(p.text),
          }));
          pageCount = Math.max(pageCount, pages.length);
        } else {
          // Merge OCR text into pages that had little or no text
          const ocrMap = new Map(ocrPages.map((p) => [p.pageNumber, cleanExtractedText(p.text)]));
          pages = pages.map((p) => {
            const ocrText = ocrMap.get(p.pageNumber);
            if (countMeaningfulChars(p.text) < 15 && ocrText) {
              return { pageNumber: p.pageNumber, text: ocrText };
            }
            return p;
          });
          // Append any extra pages detected by OCR
          for (const op of ocrPages) {
            if (!pages.some((p) => p.pageNumber === op.pageNumber) && countMeaningfulChars(op.text) > 0) {
              pages.push({ pageNumber: op.pageNumber, text: cleanExtractedText(op.text) });
            }
          }
          pages.sort((a, b) => a.pageNumber - b.pageNumber);
          pageCount = Math.max(pageCount, pages.length);
        }
      }
    } catch (ocrErr) {
      if (totalMeaningfulChars === 0) {
        if (ocrErr instanceof AppError) throw ocrErr;
        throw new AppError(
          422,
          'UNREADABLE_PDF',
          'This PDF appears to be scanned or unreadable, and OCR could not extract any text.'
        );
      }
    }
  }

  const finalMeaningfulChars = pages.reduce((sum, p) => sum + countMeaningfulChars(p.text), 0);
  if (finalMeaningfulChars === 0) {
    throw new AppError(
      422,
      'EMPTY_PDF',
      'This PDF is genuinely empty or contains no readable text or images even after OCR.'
    );
  }

  return { pages, pageCount, usedOcr };
}

export async function extractDocumentContent(params: {
  filePath?: string | null;
  rawTextInput?: string;
  extension: string;
}): Promise<ExtractionResult> {
  let pages: Array<{ pageNumber: number; text: string }> = [];
  let pageCount = 1;

  if (params.rawTextInput && params.rawTextInput.trim()) {
    const text = cleanExtractedText(params.rawTextInput);
    pages = [{ pageNumber: 1, text }];
  } else if (params.filePath) {
    const ext = params.extension.toLowerCase().replace(/^\./, '');
    const buffer = await fs.readFile(params.filePath);

    if (ext === 'pdf') {
      const pdfResult = await extractPdfPages(buffer);
      pages = pdfResult.pages;
      pageCount = pdfResult.pageCount;
    } else if (ext === 'docx') {
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value || '';
      // Split roughly by form-feeds
      const parts = text.includes('\f') ? text.split('\f') : [text];
      pageCount = Math.max(1, parts.length);
      pages = parts.map((t, i) => ({ pageNumber: i + 1, text: cleanExtractedText(t) }));
    } else if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json') {
      const text = buffer.toString('utf8');
      const parts = text.includes('\f') ? text.split('\f') : [text];
      pageCount = Math.max(1, parts.length);
      pages = parts.map((t, i) => ({ pageNumber: i + 1, text: cleanExtractedText(t) }));
    } else {
      throw new AppError(400, 'UNSUPPORTED_EXTENSION', `Unsupported file extension: ${path.extname(params.filePath)}`);
    }
  } else {
    throw new AppError(400, 'NO_CONTENT', 'No document file or text content provided for extraction.');
  }

  const nonEmptyPages = pages.filter((p) => countMeaningfulChars(p.text) > 0);
  if (nonEmptyPages.length === 0) {
    throw new AppError(
      422,
      'EMPTY_DOCUMENT',
      'Document contained no extractable text. Please upload a readable PDF, DOCX, or TXT file.'
    );
  }

  const rawText = nonEmptyPages
    .map((p) => (pageCount > 1 ? `[Page ${p.pageNumber}]\n${p.text.trim()}` : p.text.trim()))
    .join('\n\n')
    .trim();

  const lang = detectLanguageHeuristic(rawText);
  const chunks = chunkTextWithMetadata(nonEmptyPages, lang.code);

  if (chunks.length === 0) {
    throw new AppError(
      422,
      'EMPTY_DOCUMENT',
      'Document contained no extractable text chunks.'
    );
  }

  return {
    rawText,
    pageCount,
    detectedLanguage: lang.code,
    chunks,
  };
}

