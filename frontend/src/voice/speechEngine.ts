// Speech Recognition, Wake-Word Matching, and Text-to-Speech Provider Abstraction

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart?: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as
    | (new () => SpeechRecognitionInstance)
    | null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionConstructor());
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isWakePhraseMatch(transcript: string, _sensitivity = 0.7): boolean {
  const rawLower = transcript.toLowerCase().trim();
  if (
    rawLower.includes('கேட்டலிஸ்ட்') ||
    rawLower.includes('கட்டலிஸ்ட்') ||
    rawLower.includes('कैटलिस्ट')
  ) {
    return true;
  }

  const normalized = rawLower
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return (
    /\b(he+y+|ha+y+|he+l+o+|hi+|ok|okay|yo|a|he)\s+[ck]at[aeou]?l[iy]?s[tz]?\b/.test(normalized) ||
    /\b(he+y+|ha+y+|he+l+o+|hi+)\s+cat\b/.test(normalized) ||
    /\b[ck]at[aeou]l[iy]s[tz]?\b/.test(normalized) ||
    normalized.includes('catalyst') ||
    normalized.includes('catalist') ||
    normalized.includes('katalyst') ||
    normalized.includes('catalys') ||
    normalized.includes('catlist')
  );
}

export function stripWakePhrase(transcript: string): string {
  return transcript
    .replace(/\b(?:(?:he+y+|ha+y+|he+l+o+|hi+|ok|okay|yo)\s+)?[ck]at[aeou]?l[iy]?s[tz]?\b[,.!?\s]*/gi, '')
    .trim();
}

export function playActivationChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch {
    // Audio chime is optional feedback
  }
}

export function getAvailableVoices(langCode?: string): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (!langCode || langCode === 'auto') return voices;
  const base = langCode.split('-')[0].toLowerCase();
  const matched = voices.filter(
    (v) => v.lang.toLowerCase() === langCode.toLowerCase() || v.lang.toLowerCase().startsWith(base)
  );
  return matched.length > 0 ? matched : voices;
}

// Keep a strong reference so Chrome GC does not drop the utterance mid-speech
let activeUtterance: SpeechSynthesisUtterance | null = null;

export function speakWithBrowserTts(params: {
  text: string;
  languageCode: string;
  voiceName?: string;
  rate?: number;
  volume?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): boolean {
  if (!isSpeechSynthesisSupported()) {
    params.onError?.();
    return false;
  }

  const cleanText = params.text
    .replace(/\[Source\s+\d+\]/gi, '')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanText) {
    params.onEnd?.();
    return true;
  }

  const startSpeaking = () => {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }

    const effectiveLang = params.languageCode === 'auto' ? 'en-US' : params.languageCode;
    const voices = getAvailableVoices(effectiveLang);

    // Pick a crisp, clear voice (Samantha / Daniel / Google / local natural voice)
    let chosenVoice: SpeechSynthesisVoice | undefined;
    if (params.voiceName) {
      chosenVoice = voices.find((v) => v.name === params.voiceName);
    } else if (effectiveLang.toLowerCase().startsWith('en')) {
      chosenVoice =
        voices.find((v) => /samantha|google us english|daniel|karen|alex/i.test(v.name)) ||
        voices.find((v) => v.localService);
    } else {
      chosenVoice = voices.find((v) => /google/i.test(v.name)) || voices[0];
    }

    // Split long responses into sentence chunks (~180 chars) so macOS Chrome speaks clearly without cutting off
    const sentences = cleanText.match(/[^.!?\n]+[.!?\n]*/g) || [cleanText];
    const chunks: string[] = [];
    let current = '';
    for (const s of sentences) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      if ((current + ' ' + trimmed).trim().length <= 180) {
        current = (current + ' ' + trimmed).trim();
      } else {
        if (current) chunks.push(current);
        current = trimmed;
      }
    }
    if (current) chunks.push(current);
    if (chunks.length === 0) chunks.push(cleanText);

    let settled = false;
    const finish = (cb?: () => void) => {
      if (settled) return;
      settled = true;
      activeUtterance = null;
      clearTimeout(fallbackTimer);
      cb?.();
    };

    const fallbackMs = Math.max(3000, Math.min(35000, cleanText.length * 85));
    const fallbackTimer = setTimeout(() => finish(params.onEnd), fallbackMs);

    let idx = 0;
    const speakNext = () => {
      if (settled || idx >= chunks.length) {
        finish(params.onEnd);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      activeUtterance = utterance;
      utterance.lang = effectiveLang;
      utterance.rate = params.rate ?? 0.98;
      utterance.pitch = 1.0;
      utterance.volume = Math.max(0.85, params.volume ?? 1.0);
      if (chosenVoice) utterance.voice = chosenVoice;

      if (idx === 0) {
        utterance.onstart = () => params.onStart?.();
      }
      utterance.onend = () => {
        idx++;
        speakNext();
      };
      utterance.onerror = () => finish(params.onError);

      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  };

  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
    window.speechSynthesis.cancel();
    setTimeout(startSpeaking, 60);
  } else {
    startSpeaking();
  }

  return true;
}

export function stopBrowserTts() {
  if (activeUtterance) activeUtterance = null;
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
