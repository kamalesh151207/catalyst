import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';
import {
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  isWakePhraseMatch,
  playActivationChime,
  speakWithBrowserTts,
  SpeechRecognitionInstance,
  stopBrowserTts,
  stripWakePhrase,
} from '../voice/speechEngine';

export type VoiceState =
  | 'idle'
  | 'wake_listening'
  | 'activated'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'paused'
  | 'error';

export interface VoiceExchange {
  id: string;
  conversationId: string | null;
  transcript: string;
  responseText: string;
  citations: Array<{
    index?: number;
    documentId: string;
    documentTitle: string;
    originalFilename?: string;
    pageNumber: number;
    sectionTitle?: string | null;
    documentDate?: string;
    detectedLanguage?: string;
    score?: number;
    excerpt?: string;
    isSample?: boolean;
  }>;
  languageCode: string;
}

interface VoiceContextValue {
  voiceState: VoiceState;
  wakeWordEnabled: boolean;
  micSupported: boolean;
  ttsSupported: boolean;
  micMuted: boolean;
  liveTranscript: string;
  lastExchange: VoiceExchange | null;
  voiceError: string | null;
  pendingConfirmation: { message: string; originalTranscript: string } | null;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  toggleWakeWord: (enable: boolean) => Promise<void>;
  startManualListening: () => Promise<void>;
  toggleMute: () => void;
  stopSpeaking: () => void;
  endVoiceSession: () => void;
  speakResponse: (text: string, languageCode?: string) => void;
  submitVoiceQuery: (transcript: string, mode?: 'voice' | 'text') => Promise<void>;
  dismissConfirmation: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const { user, activeOrganizationId, voicePreferences, refreshAuth } = useAuth();
  const { selectedLanguage, setSelectedLanguage } = useLanguage();
  const navigate = useNavigate();

  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lastExchange, setLastExchange] = useState<VoiceExchange | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationIdState] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    message: string;
    originalTranscript: string;
  } | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recognitionActiveRef = useRef(false);
  const recognitionIdRef = useRef(0);
  const activeSessionIdRef = useRef<string | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const modeRef = useRef<'wake' | 'command'>('wake');
  const wakeEnabledRef = useRef(false);
  const mutedRef = useRef(false);
  const handlingWakeRef = useRef(false);

  const micSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();

  const setActiveConversationId = useCallback((id: string | null) => {
    conversationIdRef.current = id;
    setActiveConversationIdState(id);
  }, []);

  // Voice tool stays OFF on login/logout until the user explicitly clicks to turn it ON.
  const userId = user?.id ?? null;
  useEffect(() => {
    setWakeWordEnabled(false);
    wakeEnabledRef.current = false;
  }, [userId]);

  const startRecognitionRef = useRef<(mode: 'wake' | 'command') => void>(() => {});

  const resumeWakeIfEnabled = useCallback(() => {
    handlingWakeRef.current = false;
    if (wakeEnabledRef.current && !mutedRef.current) {
      setVoiceState('wake_listening');
      setTimeout(() => {
        if (wakeEnabledRef.current && !mutedRef.current) {
          startRecognitionRef.current('wake');
        }
      }, 250);
    } else {
      setVoiceState('idle');
    }
  }, []);

  const speakResponse = useCallback(
    (text: string, languageCode?: string) => {
      if (!ttsSupported) {
        resumeWakeIfEnabled();
        return;
      }
      setVoiceState('speaking');
      speakWithBrowserTts({
        text,
        languageCode: languageCode || selectedLanguage || 'en-US',
        voiceName: voicePreferences?.voice_name,
        rate: voicePreferences?.speech_rate ?? 0.98,
        volume: Math.max(0.9, voicePreferences?.speech_volume ?? 1.0),
        onEnd: resumeWakeIfEnabled,
        onError: resumeWakeIfEnabled,
      });
    },
    [resumeWakeIfEnabled, selectedLanguage, ttsSupported, voicePreferences]
  );

  const submitVoiceQuery = useCallback(
    async (transcript: string, mode: 'voice' | 'text' = 'voice') => {
      const cleaned = transcript.trim();
      if (!cleaned) {
        resumeWakeIfEnabled();
        return;
      }

      if (/^(stop|exit|bye|goodbye|cancel|thank you|thanks)\b/i.test(cleaned)) {
        stopBrowserTts();
        resumeWakeIfEnabled();
        return;
      }

      setVoiceState('processing');
      setVoiceError(null);

      try {
        if (!activeOrganizationId) {
          const lower = cleaned.toLowerCase();
          if (lower.includes('dashboard')) {
            navigate('/dashboard');
            speakResponse('Opening Dashboard.');
            return;
          }
          if (lower.includes('setting')) {
            navigate('/settings');
            speakResponse('Opening Settings.');
            return;
          }
          if (lower.includes('catalyst')) {
            navigate('/catalyst');
            speakResponse('Opening Catalyst AI.');
            return;
          }
          navigate(`/catalyst?q=${encodeURIComponent(cleaned)}`);
          speakResponse('Opening Catalyst AI with your question.');
          return;
        }
        const cmd = await apiFetch<{
          type: string;
          intent: string;
          route?: string;
          label?: string;
          languageCode?: string;
          languageName?: string;
          requiresConfirmation?: boolean;
          message?: string;
          spokenFeedback?: string;
          prompt?: string;
        }>('/voice/command', {
          method: 'POST',
          body: JSON.stringify({ transcript: cleaned }),
        });

        if (cmd.requiresConfirmation) {
          setPendingConfirmation({
            message: cmd.message || 'Confirm this sensitive action in the UI.',
            originalTranscript: cleaned,
          });
          speakResponse(cmd.message || 'Please confirm this action on screen.');
          return;
        }

        if (cmd.type === 'speech_control') {
          if (cmd.intent === 'stop_speaking') {
            stopBrowserTts();
            resumeWakeIfEnabled();
            return;
          }
          if (cmd.intent === 'read_aloud' && lastExchange?.responseText) {
            speakResponse(lastExchange.responseText, lastExchange.languageCode);
            return;
          }
        }

        if (cmd.type === 'navigate' && cmd.route) {
          navigate(cmd.route);
          const msg = cmd.spokenFeedback || `Opening ${cmd.label}.`;
          setLastExchange({
            id: `voice-${Date.now()}`,
            conversationId: conversationIdRef.current,
            transcript: cleaned,
            responseText: msg,
            citations: [],
            languageCode: selectedLanguage,
          });
          speakResponse(msg);
          return;
        }

        if (cmd.type === 'switch_language' && cmd.languageCode) {
          setSelectedLanguage(cmd.languageCode);
          const msg = cmd.spokenFeedback || `Switched language to ${cmd.languageName}.`;
          setLastExchange({
            id: `voice-${Date.now()}`,
            conversationId: conversationIdRef.current,
            transcript: cleaned,
            responseText: msg,
            citations: [],
            languageCode: cmd.languageCode,
          });
          speakResponse(msg, cmd.languageCode);
          return;
        }

        if (cmd.type === 'translate_last' && cmd.languageCode && lastExchange?.responseText) {
          const translated = await apiFetch<{ translatedText: string }>('/languages/translate', {
            method: 'POST',
            body: JSON.stringify({
              text: lastExchange.responseText,
              targetLanguage: cmd.languageCode,
            }),
          });
          setSelectedLanguage(cmd.languageCode);
          setLastExchange({
            id: `voice-${Date.now()}`,
            conversationId: conversationIdRef.current,
            transcript: cleaned,
            responseText: translated.translatedText,
            citations: lastExchange.citations,
            languageCode: cmd.languageCode,
          });
          speakResponse(translated.translatedText, cmd.languageCode);
          return;
        }

        // Query CATALYST Gemini backend
        const chatRes = await apiFetch<{
          conversationId: string;
          messageId: string;
          answer: string;
          responseLanguage: string;
          citations: VoiceExchange['citations'];
        }>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: conversationIdRef.current,
            message: cmd.prompt || cleaned,
            languageCode: selectedLanguage,
            mode,
          }),
        });

        setActiveConversationId(chatRes.conversationId);
        setLastExchange({
          id: chatRes.messageId || `voice-${Date.now()}`,
          conversationId: chatRes.conversationId,
          transcript: cleaned,
          responseText: chatRes.answer,
          citations: chatRes.citations || [],
          languageCode: chatRes.responseLanguage,
        });
        speakResponse(chatRes.answer, chatRes.responseLanguage);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Voice processing failed.';
        setVoiceError(msg);
        setVoiceState('error');
        setTimeout(() => {
          resumeWakeIfEnabled();
        }, 1500);
      }
    },
    [
      activeOrganizationId,
      lastExchange,
      navigate,
      resumeWakeIfEnabled,
      selectedLanguage,
      setActiveConversationId,
      setSelectedLanguage,
      speakResponse,
    ]
  );

  const startRecognition = useCallback(
    (mode: 'wake' | 'command') => {
      const Ctor = getSpeechRecognitionConstructor();
      if (!Ctor) {
        setVoiceError(
          'Speech recognition is unavailable in this browser. Use Google Chrome or type in chat.'
        );
        setVoiceState('error');
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      const instanceId = ++recognitionIdRef.current;
      const instanceMode = mode;
      modeRef.current = mode;
      const rec = new Ctor();
      rec.continuous = mode === 'wake';
      rec.interimResults = true;
      // Always use en-US for wake-word detection so "Hey Catalyst" works even when app language is Tamil/Hindi/etc.
      rec.lang = mode === 'wake' ? 'en-US' : selectedLanguage === 'auto' ? 'en-US' : selectedLanguage;

      let commandFinal = '';
      let commandSubmitted = false;
      let commandSilenceTimer: number | null = null;

      const submitCommandNow = (textToSubmit: string) => {
        if (instanceId !== recognitionIdRef.current) return;
        if (commandSubmitted || !textToSubmit.trim()) return;
        commandSubmitted = true;
        if (commandSilenceTimer) {
          window.clearTimeout(commandSilenceTimer);
          commandSilenceTimer = null;
        }
        try {
          rec.stop();
        } catch {
          // ignore
        }
        submitVoiceQuery(textToSubmit.trim(), 'voice');
      };

      rec.onresult = (event) => {
        if (instanceId !== recognitionIdRef.current || mutedRef.current) return;
        let combined = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          combined += res[0].transcript;
          if (res.isFinal) {
            finalText += res[0].transcript;
          }
        }
        const trimmedCombined = combined.trim();
        setLiveTranscript(trimmedCombined);

        if (instanceMode === 'wake') {
          if (handlingWakeRef.current) return;
          const sensitivity = voicePreferences?.wake_word_sensitivity ?? 0.7;
          if (isWakePhraseMatch(combined, sensitivity)) {
            handlingWakeRef.current = true;
            const remainder = stripWakePhrase(finalText || combined);
            stopBrowserTts();
            playActivationChime();
            setVoiceState('activated');

            try {
              rec.stop();
            } catch {
              // ignore
            }

            if (activeOrganizationId) {
              apiFetch<{ id: string }>('/voice/session', {
                method: 'POST',
                body: JSON.stringify({
                  languageCode: selectedLanguage,
                  wakePhraseUsed: 'HEY CATALYST',
                  conversationId: conversationIdRef.current,
                }),
              })
                .then((s) => {
                  activeSessionIdRef.current = s.id;
                })
                .catch(() => {});
            }

            if (remainder && remainder.length > 4 && finalText) {
              submitVoiceQuery(remainder, 'voice');
            } else {
              const greeting = 'Yes?';

              let startedCommand = false;
              const launchCommand = () => {
                if (startedCommand) return;
                startedCommand = true;
                setLiveTranscript('');
                setVoiceState('listening');
                startRecognitionRef.current('command');
              };

              // Safety max 1.4s so user never waits long before speaking
              const fastFallback = window.setTimeout(launchCommand, 1400);

              speakWithBrowserTts({
                text: greeting,
                languageCode: selectedLanguage === 'auto' ? 'en-US' : selectedLanguage,
                voiceName: voicePreferences?.voice_name,
                rate: Math.max(1.05, voicePreferences?.speech_rate ?? 1.0),
                volume: voicePreferences?.speech_volume ?? 1.0,
                onEnd: () => {
                  window.clearTimeout(fastFallback);
                  launchCommand();
                },
                onError: () => {
                  window.clearTimeout(fastFallback);
                  launchCommand();
                },
              });
            }
          }
        } else {
          if (finalText.trim()) {
            commandFinal = finalText.trim();
            submitCommandNow(commandFinal);
          } else if (trimmedCombined.length >= 2) {
            if (commandSilenceTimer) window.clearTimeout(commandSilenceTimer);
            commandSilenceTimer = window.setTimeout(() => {
              submitCommandNow(trimmedCombined);
            }, 700);
          }
        }
      };

      rec.onstart = () => {
        if (instanceId !== recognitionIdRef.current) return;
        recognitionActiveRef.current = true;
      };

      rec.onerror = (ev) => {
        if (instanceId !== recognitionIdRef.current) return;
        recognitionActiveRef.current = false;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceError('Allow Microphone permission in Chrome address bar so "Hey Catalyst" can listen.');
          setVoiceState('idle');
          handlingWakeRef.current = false;
        } else if (instanceMode === 'command') {
          if (ev.error !== 'aborted') {
            resumeWakeIfEnabled();
          }
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setVoiceError(`Speech recognition error: ${ev.error}`);
          handlingWakeRef.current = false;
        }
      };

      rec.onend = () => {
        if (instanceId !== recognitionIdRef.current) return;
        recognitionActiveRef.current = false;
        if (instanceMode === 'command' && !commandSubmitted) {
          resumeWakeIfEnabled();
          return;
        }
        if (
          wakeEnabledRef.current &&
          !mutedRef.current &&
          instanceMode === 'wake' &&
          !handlingWakeRef.current
        ) {
          setTimeout(() => {
            if (
              instanceId === recognitionIdRef.current &&
              wakeEnabledRef.current &&
              !mutedRef.current &&
              !handlingWakeRef.current
            ) {
              try {
                startRecognitionRef.current('wake');
              } catch {
                recognitionActiveRef.current = false;
              }
            }
          }, 250);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        recognitionActiveRef.current = true;
        setVoiceState(mode === 'wake' ? 'wake_listening' : 'listening');
        setVoiceError(null);
      } catch {
        recognitionActiveRef.current = false;
        setVoiceState('idle');
        handlingWakeRef.current = false;
      }
    },
    [
      activeOrganizationId,
      resumeWakeIfEnabled,
      selectedLanguage,
      submitVoiceQuery,
      voicePreferences,
    ]
  );

  useEffect(() => {
    startRecognitionRef.current = startRecognition;
  }, [startRecognition]);

  const toggleWakeWord = useCallback(
    async (enable: boolean) => {
      if (!user) return;
      if (enable && !micSupported) {
        setVoiceError('Wake-word listening requires Chrome or Edge with Web Speech API support.');
        setVoiceState('error');
        return;
      }

      handlingWakeRef.current = false;
      setWakeWordEnabled(enable);
      wakeEnabledRef.current = enable;
      if (enable) {
        localStorage.removeItem('catalyst_wake_disabled');
      } else {
        localStorage.setItem('catalyst_wake_disabled', 'true');
      }

      if (enable) {
        setMicMuted(false);
        mutedRef.current = false;
        startRecognition('wake');
      } else {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {
            // ignore
          }
        }
        setLiveTranscript('');
        setVoiceState('idle');
      }

      await apiFetch('/voice/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          wake_word_enabled: enable,
          mic_permission_granted: enable,
        }),
      }).catch(() => {});
      refreshAuth().catch(() => {});
    },
    [micSupported, refreshAuth, startRecognition, user]
  );

  const startManualListening = useCallback(async () => {
    stopBrowserTts();
    handlingWakeRef.current = true;
    setMicMuted(false);
    mutedRef.current = false;
    setLiveTranscript('');
    startRecognition('command');
  }, [startRecognition]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMicMuted(next);
    if (next) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      setVoiceState('paused');
    } else if (wakeEnabledRef.current) {
      handlingWakeRef.current = false;
      startRecognition('wake');
    } else {
      setVoiceState('idle');
    }
  }, [startRecognition]);

  const stopSpeaking = useCallback(() => {
    stopBrowserTts();
    resumeWakeIfEnabled();
  }, [resumeWakeIfEnabled]);

  const endVoiceSession = useCallback(() => {
    stopBrowserTts();
    handlingWakeRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }
    wakeEnabledRef.current = false;
    setWakeWordEnabled(false);
    setLiveTranscript('');
    setVoiceState('idle');

    if (activeSessionIdRef.current) {
      apiFetch(`/voice/session/${activeSessionIdRef.current}`, { method: 'DELETE' }).catch(() => {});
      activeSessionIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopBrowserTts();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <VoiceContext.Provider
      value={{
        voiceState,
        wakeWordEnabled,
        micSupported,
        ttsSupported,
        micMuted,
        liveTranscript,
        lastExchange,
        voiceError,
        pendingConfirmation,
        activeConversationId,
        setActiveConversationId,
        toggleWakeWord,
        startManualListening,
        toggleMute,
        stopSpeaking,
        endVoiceSession,
        speakResponse,
        submitVoiceQuery,
        dismissConfirmation: () => setPendingConfirmation(null),
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
