import { useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  X,
} from 'lucide-react';
import {
  formatRecordingTime,
  useGeminiAudioRecorder,
} from '../../hooks/useGeminiAudioRecorder';
import { ImageLightboxModal } from '../ImageLightboxModal';
import type { AiChatMessage } from '../../types';

export interface PendingImageAttachment {
  dataUrl: string;
  base64: string;
  mime: string;
  fileName: string;
}

interface AiChatPanelProps {
  moduleCode: string;
  title: string;
  subtitle: string;
  accentColor?: string;
  messages: AiChatMessage[];
  loading: boolean;
  error?: string | null;
  placeholder: string;
  allowImageUpload?: boolean;
  imageUploadLabel?: string;
  allowVoiceInput?: boolean;
  useGeminiTranscribe?: boolean;
  voiceLangOptions?: Array<{ code: string; label: string }>;
  starterPrompts: string[];
  onSendMessage: (text: string, attachment?: PendingImageAttachment) => Promise<void> | void;
  onResetConversation?: () => void;
  headerExtra?: React.ReactNode;
  externalDraftPrompt?: string;
  onDraftConsumed?: () => void;
  onViewImageLarge?: (imageUrl: string, title?: string) => void;
}

export function AiChatPanel({
  moduleCode,
  title,
  subtitle,
  accentColor = '#A64B35',
  messages,
  loading,
  error,
  placeholder,
  allowImageUpload = true,
  imageUploadLabel = 'Attach Photo',
  allowVoiceInput = false,
  useGeminiTranscribe = false,
  voiceLangOptions,
  starterPrompts,
  onSendMessage,
  onResetConversation,
  headerExtra,
  externalDraftPrompt,
  onDraftConsumed,
  onViewImageLarge,
}: AiChatPanelProps) {
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<PendingImageAttachment | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState(voiceLangOptions?.[0]?.code || 'en-IN');
  const [localLightboxUrl, setLocalLightboxUrl] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  const geminiRecorder = useGeminiAudioRecorder({
    languageHint: voiceLang,
    onTranscribed: (transcript) => {
      setUploadError(null);
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    },
    onError: (msg) => {
      setUploadError(msg);
    },
  });

  useEffect(() => {
    if (externalDraftPrompt && externalDraftPrompt.trim()) {
      setInput(externalDraftPrompt.trim());
      onDraftConsumed?.();
    }
  }, [externalDraftPrompt, onDraftConsumed]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (!/^image\/(png|jpeg|jpg|webp)$/.test(file.type)) {
      setUploadError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 3_500_000) {
      setUploadError('Please choose an image smaller than 3.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const [, b64] = reader.result.split(',');
        setAttachment({
          dataUrl: reader.result,
          base64: b64 || '',
          mime: file.type || 'image/jpeg',
          fileName: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleVoiceDictation() {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      setUploadError('Browser speech dictation is not supported here. Please type directly.');
      return;
    }
    setUploadError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const recognition = new (SpeechRec as any)();
      recognition.lang = voiceLang;
      recognition.interimResults = false;
      recognition.onstart = () => setListening(true);
      recognition.onend = () => setListening(false);
      recognition.onerror = () => {
        setListening(false);
        setUploadError('Could not capture microphone input. Check microphone permissions or type below.');
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        }
      };
      recognition.start();
    } catch {
      setListening(false);
      setUploadError('Unable to start browser voice dictation.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !attachment) || loading) return;
    const textToSend = trimmed || 'Please analyze this uploaded image.';
    const att = attachment || undefined;
    setInput('');
    setAttachment(null);
    setUploadError(null);
    await onSendMessage(textToSend, att);
  }

  async function handleQuickPrompt(promptText: string) {
    if (loading) return;
    setUploadError(null);
    await onSendMessage(promptText);
  }

  const latestAssistantSuggestions =
    [...messages].reverse().find((m) => m.role === 'assistant' && m.followUpSuggestions?.length)
      ?.followUpSuggestions || [];

  return (
    <div className="bg-[#FBF8F2] border border-[#29251F]/15 flex flex-col h-[700px] lg:h-[760px]">
      {/* Specialist Header */}
      <div className="p-5 border-b border-[#29251F]/12 flex items-start justify-between gap-3 bg-[#F7F1E6]/70">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em]" style={{ color: accentColor }}>
            {moduleCode}
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl text-[#29251F] leading-tight">{title}</h2>
          <p className="text-xs text-[#665D52] leading-relaxed">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {headerExtra}
          {onResetConversation && messages.length > 1 && (
            <button
              type="button"
              onClick={onResetConversation}
              title="Start new conversation"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] border border-[#29251F]/20 text-[#665D52] hover:text-[#29251F] hover:border-[#29251F]"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Conversation Thread */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FBF8F2]">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#665D52] mb-1">
                {isUser ? 'You' : title}
              </span>
              <div
                className={`max-w-[92%] p-4 text-sm leading-relaxed space-y-2.5 ${
                  isUser
                    ? 'bg-[#EFE7D8] text-[#29251F] border border-[#A64B35]/30'
                    : 'bg-[#F7F1E6] text-[#29251F] border border-[#29251F]/12'
                }`}
              >
                {msg.imageDataUrl && (
                  <img
                    src={msg.imageDataUrl}
                    alt="Uploaded reference"
                    className="max-h-44 w-auto border border-[#29251F]/15 object-cover"
                  />
                )}
                <p className="whitespace-pre-wrap">{msg.text}</p>
                {msg.generatedImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!msg.generatedImageUrl) return;
                      if (onViewImageLarge) {
                        onViewImageLarge(msg.generatedImageUrl, `${title} Generated Design`);
                      } else {
                        setLocalLightboxUrl(msg.generatedImageUrl);
                      }
                    }}
                    className="block w-full text-left group border border-[#29251F]/15 overflow-hidden bg-[#EFE7D8] mt-1"
                  >
                    <img
                      src={msg.generatedImageUrl}
                      alt="AI generated visual"
                      className="max-h-60 w-full object-contain bg-[#F7F1E6] group-hover:scale-[1.01] transition-transform"
                    />
                    <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#FBF8F2] border-t border-[#29251F]/10 text-[11px]">
                      <span className="font-mono text-[#665D52] truncate">
                        Generated via Cloudflare FLUX
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#A64B35] font-medium whitespace-nowrap shrink-0">
                        <Maximize2 className="w-3 h-3" />
                        View Large
                      </span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-start gap-2.5 text-xs text-[#665D52] bg-[#F7F1E6] border border-[#29251F]/10 p-3.5 max-w-[85%]">
            <Loader2 className="w-4 h-4 animate-spin text-[#A64B35] shrink-0 mt-0.5" />
            <span>{title} is analyzing context and crafting your response...</span>
          </div>
        )}

        {(error || uploadError) && (
          <div className="p-3.5 bg-[#692C36]/10 border border-[#692C36]/30 text-xs text-[#692C36]">
            {error || uploadError}
          </div>
        )}
      </div>

      {/* Follow-Up or Starter Prompts */}
      <div className="px-4 py-2.5 border-t border-[#29251F]/10 bg-[#F7F1E6]/50 space-y-1.5">
        <p className="text-[10px] uppercase tracking-widest text-[#665D52]">
          {latestAssistantSuggestions.length > 0 ? 'Suggested Follow-Ups' : 'Try Asking'}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(latestAssistantSuggestions.length > 0 ? latestAssistantSuggestions : starterPrompts)
            .slice(0, 3)
            .map((promptText) => (
              <button
                key={promptText}
                type="button"
                disabled={loading}
                onClick={() => void handleQuickPrompt(promptText)}
                className="text-left text-[11px] px-2.5 py-1.5 bg-[#FBF8F2] border border-[#29251F]/15 text-[#29251F] hover:border-[#A64B35] hover:text-[#A64B35] transition-colors disabled:opacity-50"
              >
                {promptText}
              </button>
            ))}
        </div>
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-4 border-t border-[#29251F]/15 bg-[#FBF8F2] space-y-2.5">
        {attachment && (
          <div className="flex items-center justify-between gap-2 p-2 bg-[#F7F1E6] border border-[#29251F]/15">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={attachment.dataUrl}
                alt={attachment.fileName}
                className="w-10 h-10 object-cover border border-[#29251F]/15 shrink-0"
              />
              <span className="text-xs text-[#29251F] truncate">{attachment.fileName}</span>
            </div>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              className="p-1 text-[#665D52] hover:text-[#692C36]"
              aria-label="Remove attached image"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          {allowImageUpload && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#29251F]/20 bg-[#F7F1E6] text-[#29251F] hover:border-[#A64B35] shrink-0"
                title={imageUploadLabel}
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#A64B35]" />
                <span className="hidden sm:inline">{imageUploadLabel}</span>
              </button>
            </>
          )}

          {allowVoiceInput && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {voiceLangOptions && (
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="px-2 py-2 text-[11px] bg-[#F7F1E6] border border-[#29251F]/20 text-[#29251F]"
                  aria-label="Voice transcription language"
                >
                  {voiceLangOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              {useGeminiTranscribe ? (
                <>
                  <button
                    type="button"
                    disabled={loading || geminiRecorder.transcribing}
                    onClick={() => {
                      setUploadError(null);
                      geminiRecorder.toggleRecording();
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs border shrink-0 whitespace-nowrap transition-colors ${
                      geminiRecorder.recording
                        ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                        : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/20 hover:border-[#A64B35]'
                    } disabled:opacity-50`}
                    title="Record microphone audio and transcribe with gemini-3.5-transcribe"
                  >
                    {geminiRecorder.transcribing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A64B35]" />
                        <span>Transcribing...</span>
                      </>
                    ) : geminiRecorder.recording ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span className="font-mono tabular-nums">
                          Stop ({formatRecordingTime(geminiRecorder.elapsedSeconds)})
                        </span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-[#A64B35]" />
                        <span>Record & Transcribe</span>
                      </>
                    )}
                  </button>

                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/webm,audio/wav,audio/mp3,audio/mpeg,audio/ogg,audio/mp4,audio/m4a"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setUploadError(null);
                        void geminiRecorder.transcribeFile(file);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={loading || geminiRecorder.recording || geminiRecorder.transcribing}
                    onClick={() => audioFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs border border-[#29251F]/20 bg-[#F7F1E6] text-[#29251F] hover:border-[#A64B35] shrink-0 whitespace-nowrap disabled:opacity-50"
                    title="Upload an audio clip to transcribe with gemini-3.5-transcribe"
                  >
                    <FileAudio className="w-3.5 h-3.5 text-[#692C36]" />
                    <span className="hidden sm:inline">Audio</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleVoiceDictation}
                  className={`inline-flex items-center gap-1 px-3 py-2 text-xs border shrink-0 ${
                    listening
                      ? 'bg-[#A64B35] text-[#FBF8F2] border-[#A64B35]'
                      : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/20 hover:border-[#A64B35]'
                  }`}
                >
                  {listening ? (
                    <MicOff className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-[#A64B35]" />
                  )}
                  <span>{listening ? 'Listening...' : 'Speak'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            disabled={loading}
            className="flex-1 px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm text-[#29251F] focus:outline-none focus:border-[#A64B35]"
          />
          <button
            type="submit"
            disabled={loading || (!input.trim() && !attachment)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium uppercase tracking-wider hover:bg-[#8A3B28] disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </div>
      </form>

      <ImageLightboxModal
        isOpen={Boolean(localLightboxUrl)}
        imageUrl={localLightboxUrl}
        title={`${title} Generated Visual`}
        subtitle="Cloudflare Workers AI"
        onClose={() => setLocalLightboxUrl(null)}
      />
    </div>
  );
}
