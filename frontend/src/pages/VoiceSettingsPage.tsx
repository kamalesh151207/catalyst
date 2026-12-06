import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Globe, Mic, ShieldCheck, Trash2, UserCheck, Volume2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useVoice } from '../context/VoiceContext';
import { getAvailableVoices, getSpeechRecognitionConstructor, isWakePhraseMatch } from '../voice/speechEngine';

interface VoiceProfile {
  ownerName: string;
  avgFreqBin: number;
  avgEnergy: number;
  enrolledAt: string;
}

export function VoiceSettingsPage() {
  const { user, voicePreferences, refreshAuth } = useAuth();
  const { languages, selectedLanguage, setSelectedLanguage } = useLanguage();
  const { micSupported, ttsSupported, wakeWordEnabled, toggleWakeWord, speakResponse } = useVoice();

  const profileKey = `catalyst_voice_profile_${user?.id || 'default'}`;
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile | null>(() => {
    try {
      const raw = localStorage.getItem(`catalyst_voice_profile_${user?.id || 'default'}`);
      return raw ? (JSON.parse(raw) as VoiceProfile) : null;
    } catch {
      return null;
    }
  });
  const [enrolling, setEnrolling] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceMatchMsg, setVoiceMatchMsg] = useState<string | null>(null);
  const enrollTimerRef = useRef<number | null>(null);

  const [wakeEnabled, setWakeEnabled] = useState(wakeWordEnabled);
  const [autoDetect, setAutoDetect] = useState(true);
  const [voiceRespEnabled, setVoiceRespEnabled] = useState(true);
  const [voiceName, setVoiceName] = useState('');
  const [voiceGender, setVoiceGender] = useState<'neutral' | 'female' | 'male'>('neutral');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechVolume, setSpeechVolume] = useState(1.0);
  const [sensitivity, setSensitivity] = useState(0.7);
  const [saveHistory, setSaveHistory] = useState(true);
  const [langFilter, setLangFilter] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (voicePreferences) {
      setWakeEnabled(voicePreferences.wake_word_enabled);
      setAutoDetect(voicePreferences.auto_detect_language);
      setVoiceRespEnabled(voicePreferences.voice_response_enabled);
      setVoiceName(voicePreferences.voice_name || '');
      setVoiceGender(voicePreferences.voice_gender || 'neutral');
      setSpeechRate(voicePreferences.speech_rate ?? 1.0);
      setSpeechVolume(voicePreferences.speech_volume ?? 1.0);
      setSensitivity(voicePreferences.wake_word_sensitivity ?? 0.7);
      setSaveHistory(voicePreferences.save_conversation_history ?? true);
    }
  }, [voicePreferences]);

  useEffect(() => {
    const loadVoices = () => setVoices(getAvailableVoices(selectedLanguage));
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, [selectedLanguage]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(profileKey);
      setVoiceProfile(raw ? (JSON.parse(raw) as VoiceProfile) : null);
    } catch {
      setVoiceProfile(null);
    }
  }, [profileKey]);

  useEffect(() => {
    return () => {
      if (enrollTimerRef.current) window.clearTimeout(enrollTimerRef.current);
    };
  }, []);

  const captureVoiceSignature = async (mode: 'enroll' | 'test') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice('Microphone access is not supported in this browser.');
      return;
    }
    setVoiceMatchMsg(null);
    setNotice(null);
    if (mode === 'enroll') setEnrolling(true);
    else setTestingVoice(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const freqSamples: number[] = [];
      const energySamples: number[] = [];
      let heardWakePhrase = false;
      let heardTranscript = '';

      const RecCtor = getSpeechRecognitionConstructor();
      const rec = RecCtor ? new RecCtor() : null;
      if (rec) {
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = selectedLanguage === 'auto' ? 'en-US' : selectedLanguage;
        rec.onresult = (ev) => {
          let txt = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            txt += ev.results[i][0].transcript + ' ';
          }
          heardTranscript = txt.trim();
          if (isWakePhraseMatch(heardTranscript, 0.7)) {
            heardWakePhrase = true;
            finishCapture();
          }
        };
        try {
          rec.start();
        } catch {
          // ignore if another recognition is active
        }
      }

      const interval = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        let maxVal = 0;
        let maxBin = 0;
        for (let i = 2; i < data.length / 2; i++) {
          sum += data[i];
          if (data[i] > maxVal) {
            maxVal = data[i];
            maxBin = i;
          }
        }
        const avg = sum / (data.length / 2);
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        if (avg > 10) {
          freqSamples.push(maxBin);
          energySamples.push(avg);
        }
      }, 80);

      let finished = false;
      const finishCapture = () => {
        if (finished) return;
        finished = true;
        if (enrollTimerRef.current) {
          window.clearTimeout(enrollTimerRef.current);
          enrollTimerRef.current = null;
        }
        window.clearInterval(interval);
        if (rec) {
          try {
            rec.abort();
          } catch {
            // ignore
          }
        }
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
        setMicLevel(0);

        if (energySamples.length < 3 || (RecCtor && !heardWakePhrase)) {
          setEnrolling(false);
          setTestingVoice(false);
          setVoiceMatchMsg(
            heardTranscript
              ? `Heard "${heardTranscript}", but did not hear "Hey Catalyst". Please try again.`
              : 'Could not recognize "Hey Catalyst". Please speak clearly and try again.'
          );
          return;
        }

        const avgFreqBin = Math.round(freqSamples.reduce((a, b) => a + b, 0) / freqSamples.length);
        const avgEnergy = Math.round(energySamples.reduce((a, b) => a + b, 0) / energySamples.length);

        if (mode === 'enroll') {
          const profile: VoiceProfile = {
            ownerName: user?.fullName || 'Operator',
            avgFreqBin,
            avgEnergy,
            enrolledAt: new Date().toISOString(),
          };
          localStorage.setItem(profileKey, JSON.stringify(profile));
          setVoiceProfile(profile);
          setEnrolling(false);
          setVoiceMatchMsg(`Voice recognized & enrolled for ${profile.ownerName}! Say "Hey Catalyst" anytime.`);
          speakResponse(`Voice recognized and enrolled for ${profile.ownerName}.`, selectedLanguage);
        } else {
          setTestingVoice(false);
          if (voiceProfile && Math.abs(avgFreqBin - voiceProfile.avgFreqBin) <= 35) {
            const msg = `Voice Recognized! Matched ${voiceProfile.ownerName}'s voice profile.`;
            setVoiceMatchMsg(msg);
            speakResponse(`Voice recognized! Welcome back, ${voiceProfile.ownerName}.`, selectedLanguage);
          } else {
            setVoiceMatchMsg('Voice did not match the enrolled profile. Please try again.');
          }
        }
      };

      enrollTimerRef.current = window.setTimeout(finishCapture, 6000);
    } catch {
      setEnrolling(false);
      setTestingVoice(false);
      setNotice('Microphone permission was denied. Please allow microphone access to enroll your voice.');
    }
  };

  const handleClearVoiceProfile = () => {
    localStorage.removeItem(profileKey);
    setVoiceProfile(null);
    setVoiceMatchMsg('Voice recognition profile cleared.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/voice/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          wake_word_enabled: wakeEnabled,
          preferred_language: selectedLanguage,
          auto_detect_language: autoDetect,
          voice_response_enabled: voiceRespEnabled,
          voice_name: voiceName,
          voice_gender: voiceGender,
          speech_rate: speechRate,
          speech_volume: speechVolume,
          wake_word_sensitivity: sensitivity,
          save_conversation_history: saveHistory,
          store_raw_audio: false,
        }),
      });
      await toggleWakeWord(wakeEnabled);
      await refreshAuth();
      setNotice('Voice and language preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  const filteredLanguages = languages.filter(
    (l) =>
      !langFilter.trim() ||
      l.name.toLowerCase().includes(langFilter.toLowerCase()) ||
      l.native_name.toLowerCase().includes(langFilter.toLowerCase()) ||
      l.code.toLowerCase().includes(langFilter.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Mic className="h-6 w-6 text-emerald-400" />
          <span>Voice & Global Language Settings</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure &quot;HEY CATALYST&quot; wake-word, speech synthesis, BCP-47 languages, and
          privacy controls
        </p>
      </div>

      {/* Browser & Platform Capability Truth Card */}
      <div className="echo-surface rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-1">
          <div className="text-slate-400">Browser Speech Recognition</div>
          <div className={micSupported ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
            {micSupported ? 'Supported (Web Speech API)' : 'Not Supported in This Browser'}
          </div>
        </div>
        <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-1">
          <div className="text-slate-400">Browser Text-to-Speech</div>
          <div className={ttsSupported ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
            {ttsSupported ? `Supported (${voices.length} voice(s))` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-1">
          <div className="text-slate-400">Web Wake-Word Limitation</div>
          <div className="text-slate-300">
            Active only while this tab is open & microphone consent is granted.
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* Personal Voice Recognition Enrollment Card */}
      <div className="echo-surface rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Recognize My Voice (Personal Voice Profile)
              </h2>
              <p className="text-xs text-zinc-400">
                Enroll your voice by saying &quot;Hey Catalyst&quot; for 3 seconds so CATALYST recognizes you personally.
              </p>
            </div>
          </div>

          {voiceProfile && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Enrolled ({voiceProfile.ownerName})
            </span>
          )}
        </div>

        {(enrolling || testingVoice) && (
          <div className="rounded-xl bg-black border border-emerald-500/40 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span>{enrolling ? 'Recording your voice... Say "Hey Catalyst"' : 'Listening to verify your voice...'}</span>
              <span className="font-mono">{micLevel}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-emerald-950 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-green-500 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>
        )}

        {voiceMatchMsg && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
            {voiceMatchMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={enrolling || testingVoice}
            onClick={() => captureVoiceSignature('enroll')}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <Mic className="h-3.5 w-3.5" />
            {enrolling ? 'Recording (3s)...' : voiceProfile ? 'Re-Enroll My Voice' : 'Record & Recognize My Voice'}
          </button>

          {voiceProfile && (
            <>
              <button
                type="button"
                disabled={enrolling || testingVoice}
                onClick={() => captureVoiceSignature('test')}
                className="px-4 py-2 rounded-lg bg-black border border-emerald-500/50 text-emerald-200 font-semibold text-xs hover:bg-emerald-500/10 disabled:opacity-50"
              >
                {testingVoice ? 'Verifying (3s)...' : 'Test My Voice'}
              </button>
              <button
                type="button"
                onClick={handleClearVoiceProfile}
                className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-1"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="echo-surface rounded-2xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#040905] border border-emerald-950/70 cursor-pointer">
            <div>
              <div className="font-semibold text-white">Enable &quot;Hey Catalyst&quot; Wake Phrase</div>
              <div className="text-slate-400 mt-0.5">
                Local foreground wake-word detection after microphone consent
              </div>
            </div>
            <input
              type="checkbox"
              checked={wakeEnabled}
              onChange={(e) => setWakeEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>

          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#040905] border border-emerald-950/70 cursor-pointer">
            <div>
              <div className="font-semibold text-white">Automatic Language Detection</div>
              <div className="text-slate-400 mt-0.5">
                Automatically reply in the language you speak or type (including Tanglish)
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoDetect}
              onChange={(e) => setAutoDetect(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>

          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#040905] border border-emerald-950/70 cursor-pointer">
            <div>
              <div className="font-semibold text-white">Spoken Voice Responses</div>
              <div className="text-slate-400 mt-0.5">Speak CATALYST answers aloud automatically</div>
            </div>
            <input
              type="checkbox"
              checked={voiceRespEnabled}
              onChange={(e) => setVoiceRespEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>

          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#040905] border border-emerald-950/70 cursor-pointer">
            <div>
              <div className="font-semibold text-white">Save Conversation History</div>
              <div className="text-slate-400 mt-0.5">
                Text transcripts saved securely; raw audio is NEVER stored
              </div>
            </div>
            <input
              type="checkbox"
              checked={saveHistory}
              onChange={(e) => setSaveHistory(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-300 mb-1">Preferred Language (BCP-47)</label>
            <select
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="auto">Automatic (Match Spoken/Typed Language)</option>
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.native_name}) · {l.code}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Browser Voice Selection</label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="">System Default Voice</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Speech Rate ({speechRate.toFixed(1)}x)
            </label>
            <input
              type="range"
              min="0.6"
              max="1.8"
              step="0.1"
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Speech Volume ({Math.round(speechVolume * 100)}%)
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={speechVolume}
              onChange={(e) => setSpeechVolume(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Wake-Word Sensitivity ({Math.round(sensitivity * 100)}%)
            </label>
            <input
              type="range"
              min="0.3"
              max="1.0"
              step="0.05"
              value={sensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Voice Gender Preference</label>
            <select
              value={voiceGender}
              onChange={(e) => setVoiceGender(e.target.value as 'neutral' | 'female' | 'male')}
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="neutral">Neutral</option>
              <option value="female">Female (where browser provides)</option>
              <option value="male">Male (where browser provides)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
          <button
            type="button"
            onClick={() =>
              speakResponse("Hello! I'm Catalyst. How can I help you today?", selectedLanguage)
            }
            className="px-4 py-2.5 rounded-lg bg-zinc-950 border border-emerald-900/60 text-xs text-emerald-300 flex items-center gap-1.5"
          >
            <Volume2 className="h-3.5 w-3.5" /> Test CATALYST Greeting
          </button>
        </div>

        <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 text-xs text-slate-400 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Privacy Guarantee: CATALYST does not silently record users or send continuous background
            audio to Gemini. Audio is processed only after explicit wake-word activation or manual
            microphone press.
          </span>
        </div>
      </form>

      {/* Supported World Languages Matrix */}
      <div className="echo-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-400" />
            Supported World Languages Registry ({languages.length} BCP-47 Locales)
          </h2>
          <input
            type="text"
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            placeholder="Search language or BCP-47 code..."
            className="px-3 py-1.5 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {filteredLanguages.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setSelectedLanguage(l.code)}
              className={`text-left rounded-xl p-3 border transition-colors ${
                selectedLanguage === l.code
                  ? 'bg-emerald-500/15 border-emerald-400/50'
                  : 'bg-[#040905] border-emerald-950/70 hover:border-emerald-900/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{l.name}</span>
                <span className="font-mono text-[10px] text-emerald-300">{l.code}</span>
              </div>
              <div className="text-slate-400 mt-0.5">{l.native_name}</div>
              <div className="flex gap-1.5 mt-2 text-[10px]">
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  AI RAG
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded ${
                    l.stt_web_supported
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-emerald-950/70 text-slate-500'
                  }`}
                >
                  STT {l.stt_web_supported ? '✓' : 'Text Fallback'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded ${
                    l.tts_web_supported
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-emerald-950/70 text-slate-500'
                  }`}
                >
                  TTS {l.tts_web_supported ? '✓' : 'Text Only'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

