import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import type { VoiceDescriptionEntry, VoiceLanguage } from '../types';

type PlayerVoiceEntry = Omit<VoiceDescriptionEntry, 'audioUrl' | 'modelUsed'> & {
  audioUrl: string | null;
  modelUsed: string | null;
  audioError?: string | null;
  cached?: boolean;
};

interface ListenToCraftPlayerProps {
  targetType: 'product' | 'craft';
  targetId: string;
  itemName: string;
  artisanLabel?: string;
  contentUpdatedAt?: string;
  compact?: boolean;
}

const LANGUAGE_OPTIONS: Array<{
  code: VoiceLanguage;
  buttonLabel: string;
  name: string;
  loadingText: string;
}> = [
  {
    code: 'en',
    buttonLabel: 'Listen in English',
    name: 'English',
    loadingText: 'Preparing English voice narration...',
  },
  {
    code: 'or',
    buttonLabel: 'ଓଡ଼ିଆରେ ଶୁଣନ୍ତୁ',
    name: 'Odia',
    loadingText: 'ଓଡ଼ିଆରେ ବିବରଣୀ ପ୍ରସ୍ତୁତ ହେଉଛି...',
  },
  {
    code: 'hi',
    buttonLabel: 'हिंदी में सुनें',
    name: 'Hindi',
    loadingText: 'हिंदी में ऑडियो विवरण तैयार हो रहा है...',
  },
];

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function ListenToCraftPlayer({
  targetType,
  targetId,
  itemName,
  artisanLabel,
  contentUpdatedAt,
  compact = false,
}: ListenToCraftPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [selectedLang, setSelectedLang] = useState<VoiceLanguage | null>(null);
  const [entriesByLang, setEntriesByLang] = useState<
    Partial<Record<VoiceLanguage, PlayerVoiceEntry>>
  >({});
  const [loadingLang, setLoadingLang] = useState<VoiceLanguage | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [deviceSpeaking, setDeviceSpeaking] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showScript, setShowScript] = useState(false);

  const stopDeviceSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setDeviceSpeaking(false);
  }, []);

  const speakWithDeviceVoice = useCallback((text: string, lang: VoiceLanguage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langCode = lang === 'or' ? 'or-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.lang = langCode;
    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.lang.toLowerCase().startsWith(langCode.toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langCode.slice(0, 2))) ||
      voices.find((v) => v.lang.toLowerCase().includes('in'));
    if (matched) utterance.voice = matched;
    utterance.onend = () => setDeviceSpeaking(false);
    utterance.onerror = () => setDeviceSpeaking(false);
    setDeviceSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Reset player cleanly whenever product/craft changes or admin refreshes content
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    stopDeviceSpeech();
    setSelectedLang(null);
    setEntriesByLang({});
    setLoadingLang(null);
    setErrorMsg(null);
    setAudioReady(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setShowScript(false);
  }, [targetType, targetId, contentUpdatedAt, stopDeviceSpeech]);

  const activeEntry = selectedLang ? entriesByLang[selectedLang] : undefined;

  const loadAndSelectLanguage = useCallback(
    async (lang: VoiceLanguage, forceRegenerate = false) => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      stopDeviceSpeech();
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setErrorMsg(null);
      setSelectedLang(lang);

      const existing = entriesByLang[lang];
      if (!forceRegenerate && existing && existing.audioUrl) {
        setAudioReady(true);
        // Play on explicit user click
        requestAnimationFrame(() => {
          if (audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          }
        });
        return;
      }

      if (!forceRegenerate && existing && existing.script && !existing.audioUrl) {
        setAudioReady(false);
        setShowScript(true);
        speakWithDeviceVoice(existing.script, lang);
        return;
      }

      setAudioReady(false);
      setLoadingLang(lang);

      try {
        const res = await fetch('/api/voice-description', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType,
            targetId,
            language: lang,
            forceRegenerate,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<
          PlayerVoiceEntry & { error?: string }
        >;

        if (!res.ok || !data.script) {
          throw new Error(
            data.error || 'Could not generate voice narration right now. Please try again.'
          );
        }

        const entry: PlayerVoiceEntry = {
          language: lang,
          script: data.script,
          audioUrl: data.audioUrl || null,
          modelUsed: data.modelUsed || null,
          translationModelUsed: data.translationModelUsed,
          contentVersion: data.contentVersion || '',
          artisanNameUsed: data.artisanNameUsed || artisanLabel || 'Unassigned',
          generatedAt: data.generatedAt || new Date().toISOString(),
          customScript: data.customScript,
          audioError: data.audioError || null,
          cached: data.cached,
        };

        setEntriesByLang((prev) => ({ ...prev, [lang]: entry }));

        if (entry.audioUrl) {
          setAudioReady(true);
          // Start playback after user explicitly selected this language (never on page load)
          requestAnimationFrame(() => {
            if (audioRef.current) {
              audioRef.current.load();
              audioRef.current
                .play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
            }
          });
        } else {
          setAudioReady(false);
          setShowScript(true);
          speakWithDeviceVoice(entry.script, lang);
        }
      } catch (err) {
        setAudioReady(false);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load spoken description. Please retry.'
        );
      } finally {
        setLoadingLang(null);
      }
    },
    [artisanLabel, entriesByLang, speakWithDeviceVoice, stopDeviceSpeech, targetId, targetType]
  );

  function togglePlayPause() {
    const audio = audioRef.current;
    if (!audio || !audioReady) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setErrorMsg('Playback was blocked by the browser. Click Play to listen.'));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }

  function handleReplay() {
    const audio = audioRef.current;
    if (!audio || !audioReady) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const audio = audioRef.current;
    const nextTime = Number(e.target.value);
    if (audio && Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  }

  const activeOption = LANGUAGE_OPTIONS.find((o) => o.code === selectedLang);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section
      aria-label={`Listen to ${itemName}`}
      className={`bg-[#FBF8F2] border border-[#29251F]/14 rounded-xl ${
        compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1B3B2F] text-[#FBF8F2] flex items-center justify-center shrink-0">
            <Volume2 className="w-4 h-4 text-[#E7C986]" />
          </div>
          <div>
            <h3 className="font-serif text-lg sm:text-xl text-[#29251F] leading-tight">
              Listen to this Craft
            </h3>
            <p className="text-[11px] text-[#665D52]">
              Authentic voice guide in English, Odia &amp; Hindi · Tap a language to listen
            </p>
          </div>
        </div>
        {artisanLabel && (
          <span className="text-[11px] text-[#53634A] bg-[#1B3B2F]/8 border border-[#1B3B2F]/15 px-2.5 py-1 rounded-md">
            Artisan: <strong className="font-medium text-[#1B3B2F]">{artisanLabel}</strong>
          </span>
        )}
      </div>

      {/* Three Language Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {LANGUAGE_OPTIONS.map((opt) => {
          const isSelected = selectedLang === opt.code;
          const isLoading = loadingLang === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              disabled={loadingLang !== null && loadingLang !== opt.code}
              onClick={() => void loadAndSelectLanguage(opt.code)}
              aria-pressed={isSelected}
              className={`px-3.5 py-2.5 rounded-lg text-xs font-medium border transition-all flex items-center justify-center gap-2 ${
                isSelected
                  ? 'bg-[#1B3B2F] text-[#FBF8F2] border-[#1B3B2F] shadow-xs'
                  : 'bg-[#FFFFFF] text-[#29251F] border-[#29251F]/18 hover:border-[#A64B35] hover:text-[#A64B35]'
              } disabled:opacity-55`}
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Volume2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected ? 'text-[#E7C986]' : 'text-[#A64B35]'
                  }`}
                />
              )}
              <span>{opt.buttonLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Loading Indicator */}
      {loadingLang && (
        <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-lg bg-[#EFE7D8]/70 border border-[#29251F]/10 text-xs text-[#29251F]">
          <Loader2 className="w-4 h-4 text-[#A64B35] animate-spin shrink-0" />
          <span>
            {LANGUAGE_OPTIONS.find((o) => o.code === loadingLang)?.loadingText}
          </span>
        </div>
      )}

      {/* Clear Error + Retry (Never displays fake audio player) */}
      {errorMsg && !loadingLang && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#8C2D2D]/8 border border-[#8C2D2D]/25 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8C2D2D]"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {selectedLang && (
            <button
              type="button"
              onClick={() => void loadAndSelectLanguage(selectedLang, true)}
              className="px-3 py-1.5 rounded-md bg-[#8C2D2D] text-white font-medium hover:bg-[#6E2222] transition-colors shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Real Audio Controls (ONLY rendered when real generated audio URL is loaded & valid) */}
      {activeEntry && activeEntry.audioUrl && audioReady && !loadingLang && !errorMsg && (
        <div className="p-3.5 rounded-lg bg-[#FFFFFF] border border-[#29251F]/12 space-y-3">
          <audio
            ref={audioRef}
            src={activeEntry.audioUrl}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration)) setDuration(el.duration);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              setCurrentTime(duration);
            }}
            onError={() => {
              setAudioReady(false);
              setIsPlaying(false);
              setErrorMsg(
                'The generated audio file could not be played. Click Retry to regenerate.'
              );
            }}
          />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause narration' : 'Play narration'}
              className="w-9 h-9 rounded-full bg-[#A64B35] text-[#FBF8F2] hover:bg-[#8A3B28] transition-colors flex items-center justify-center shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay from start"
              title="Replay"
              className="w-8 h-8 rounded-lg border border-[#29251F]/18 text-[#29251F] hover:border-[#A64B35] hover:text-[#A64B35] transition-colors flex items-center justify-center shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#665D52]">
                <span className="font-medium text-[#29251F] truncate">
                  {activeOption?.name} Audio Guide
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(currentTime, duration || 1)}
                onChange={handleSeek}
                aria-label="Audio playback progress"
                className="w-full h-1.5 accent-[#A64B35] cursor-pointer"
                style={{
                  background: `linear-gradient(to right, #A64B35 ${progressPct}%, #E8DFD0 ${progressPct}%)`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#29251F]/8 text-[11px] text-[#665D52]">
            <span>
              {activeEntry.artisanNameUsed === 'Unassigned'
                ? 'Individual artisan studio not yet assigned'
                : `Includes artisan story: ${activeEntry.artisanNameUsed}`}
            </span>
            <button
              type="button"
              onClick={() => setShowScript((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[#1B3B2F] font-medium hover:text-[#A64B35]"
            >
              <span>{showScript ? 'Hide Script' : 'Read Script'}</span>
              {showScript ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showScript && (
            <p className="text-xs text-[#29251F]/90 bg-[#FBF8F2] border border-[#29251F]/10 rounded-lg p-3 leading-relaxed">
              {activeEntry.script}
            </p>
          )}
        </div>
      )}

      {/* Device Voice & Translated Script Fallback when Studio WAV Audio is unavailable */}
      {activeEntry && !activeEntry.audioUrl && !loadingLang && !errorMsg && (
        <div className="p-3.5 rounded-lg bg-[#FFFFFF] border border-[#29251F]/12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (deviceSpeaking) {
                    stopDeviceSpeech();
                  } else if (selectedLang) {
                    speakWithDeviceVoice(activeEntry.script, selectedLang);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors"
              >
                {deviceSpeaking ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    Stop Voice
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    Play {activeOption?.name} Voice
                  </>
                )}
              </button>
              <span className="text-[11px] font-medium text-[#29251F]">
                {activeOption?.name} Guide (Device Voice)
              </span>
            </div>
            {selectedLang && (
              <button
                type="button"
                onClick={() => void loadAndSelectLanguage(selectedLang, true)}
                className="text-[11px] text-[#1B3B2F] hover:text-[#A64B35] underline"
              >
                Retry Studio Audio
              </button>
            )}
          </div>

          <p className="text-xs text-[#29251F]/90 bg-[#FBF8F2] border border-[#29251F]/10 rounded-lg p-3 leading-relaxed">
            {activeEntry.script}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#29251F]/8 text-[11px] text-[#665D52]">
            <span>
              {activeEntry.artisanNameUsed === 'Unassigned'
                ? 'Individual artisan studio not yet assigned'
                : `Includes artisan story: ${activeEntry.artisanNameUsed}`}
            </span>
            {activeEntry.audioError && (
              <span className="text-[#8A5D12]">Studio WAV note: {activeEntry.audioError}</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
