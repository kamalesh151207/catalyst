import { AlertCircle, Mic, MicOff, Square, Volume2 } from 'lucide-react';
import { useVoice } from '../context/VoiceContext';

const STATE_BADGE: Record<string, { label: string; style: string }> = {
  idle: { label: 'Voice Off', style: 'text-zinc-400 border-emerald-900/60 bg-black' },
  wake_listening: {
    label: 'Listening for "Heyy / Hello Catalyst"...',
    style: 'text-emerald-300 border-emerald-500/50 bg-emerald-500/15',
  },
  activated: {
    label: 'Catalyst Activated!',
    style: 'text-green-300 border-green-400/60 bg-green-500/20',
  },
  listening: {
    label: 'Listening to your question...',
    style: 'text-emerald-300 border-emerald-400/60 bg-emerald-500/20',
  },
  processing: {
    label: 'Thinking...',
    style: 'text-lime-300 border-lime-500/40 bg-lime-500/15',
  },
  speaking: {
    label: 'Speaking response...',
    style: 'text-emerald-200 border-emerald-400/60 bg-emerald-500/20',
  },
  paused: { label: 'Paused', style: 'text-amber-300 border-amber-500/40 bg-amber-500/10' },
  error: { label: 'Voice Notice', style: 'text-rose-300 border-rose-500/40 bg-rose-500/10' },
};

export function VoiceOrbPanel() {
  const {
    voiceState,
    wakeWordEnabled,
    micSupported,
    liveTranscript,
    voiceError,
    pendingConfirmation,
    toggleWakeWord,
    stopSpeaking,
    dismissConfirmation,
  } = useVoice();

  const badge = STATE_BADGE[voiceState] || STATE_BADGE.idle;

  return (
    <div className="echo-surface rounded-xl px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => toggleWakeWord(!wakeWordEnabled)}
            disabled={!micSupported}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 border transition-colors disabled:opacity-40 ${
              wakeWordEnabled
                ? 'bg-emerald-500 text-black border-emerald-400'
                : 'bg-black border-emerald-900/60 text-emerald-100 hover:border-emerald-500/60'
            }`}
          >
            {wakeWordEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            {wakeWordEnabled ? 'Hey Catalyst: ON' : 'Enable "Hey Catalyst"'}
          </button>

          <div className="text-xs text-slate-400 truncate">
            {liveTranscript ? (
              <span className="text-emerald-300">Heard: &quot;{liveTranscript}&quot;</span>
            ) : wakeWordEnabled ? (
              <span>Say &quot;Heyy Catalyst&quot; or &quot;Hello Catalyst&quot; anytime.</span>
            ) : (
              <span>Click to turn on &quot;Heyy / Hello Catalyst&quot; wake phrase, or use the Speak button below.</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {voiceState === 'speaking' && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1"
            >
              <Square className="h-3 w-3" /> Stop
            </button>
          )}
          <span className={`text-[11px] font-medium px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${badge.style}`}>
            {voiceState === 'speaking' && <Volume2 className="h-3 w-3" />}
            {badge.label}
          </span>
        </div>
      </div>

      {voiceError && (
        <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{voiceError}</span>
        </div>
      )}

      {pendingConfirmation && (
        <div className="flex items-center justify-between gap-3 text-xs bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200">
          <span>{pendingConfirmation.message}</span>
          <button
            type="button"
            onClick={dismissConfirmation}
            className="px-2 py-0.5 rounded bg-slate-800 border border-slate-600 text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
