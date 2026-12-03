import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type { NotebookAudioBrief, NotebookDialogueTurn } from '../types/index.ts';
import { generateStructuredJson, transcribeAudioWithCloudflare } from './aiService.ts';

export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const GEMINI_BRIEF_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TTS_PODCAST_MODEL = 'gemini-3.8-flash-tts';
export const GEMINI_TTS_SINGLE_MODEL = 'gemini-3.8-flash-lite-tts';

// Key-scoped short cooldown when Gemini returns 403 PERMISSION_DENIED / API_KEY_INVALID
// so requests immediately use the configured Cloudflare fallback without repeated 403 failures.
let geminiAuthCooldown: { keyHash: string; until: number; message: string } | null = null;
const GEMINI_AUTH_COOLDOWN_MS = 3 * 60 * 1000;

function getCurrentGeminiKeyHash(): string {
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  if (!key) return '';
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function getActiveGeminiAuthCooldownMessage(): string | null {
  if (!geminiAuthCooldown) return null;
  if (Date.now() > geminiAuthCooldown.until) {
    geminiAuthCooldown = null;
    return null;
  }
  const currentHash = getCurrentGeminiKeyHash();
  if (!currentHash || currentHash !== geminiAuthCooldown.keyHash) {
    geminiAuthCooldown = null;
    return null;
  }
  return geminiAuthCooldown.message;
}

function noteGeminiAuthCooldownIfApplicable(formatted: { code: string; message: string }) {
  if (formatted.code !== 'AUTH_ERROR') return;
  const keyHash = getCurrentGeminiKeyHash();
  if (!keyHash) return;
  geminiAuthCooldown = {
    keyHash,
    until: Date.now() + GEMINI_AUTH_COOLDOWN_MS,
    message: formatted.message,
  };
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp3',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB decoded
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB decoded

export class GeminiAudioError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'GEMINI_AUDIO_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isGeminiAudioConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiAudioCapabilities() {
  return {
    geminiAudioReady: isGeminiAudioConfigured(),
    transcribeModel: GEMINI_TRANSCRIBE_MODEL,
    notebookBriefModel: GEMINI_BRIEF_MODEL,
    ttsPodcastModel: GEMINI_TTS_PODCAST_MODEL,
    ttsSingleModel: GEMINI_TTS_SINGLE_MODEL,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiAudioError(
      503,
      'Gemini audio transcription and speech synthesis require GEMINI_API_KEY in Settings > Secrets.',
      'MISSING_KEY'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeAudioMime(rawMime?: string): string {
  const base = String(rawMime || 'audio/webm')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a') return 'audio/m4a';
  if (!ALLOWED_AUDIO_MIMES.has(base)) {
    throw new GeminiAudioError(
      400,
      `Unsupported audio format "${base}". Please record with your microphone or upload MP3, WAV, WebM, OGG, or M4A audio.`,
      'INVALID_AUDIO_MIME'
    );
  }
  return base;
}

function normalizeImageMime(rawMime?: string): string {
  const base = String(rawMime || 'image/jpeg')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  if (!ALLOWED_IMAGE_MIMES.has(base)) {
    throw new GeminiAudioError(
      400,
      `Unsupported image format "${base}". Please upload a PNG, JPEG, or WebP image.`,
      'INVALID_IMAGE_MIME'
    );
  }
  return base;
}

function stripDataUrlPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx > 0) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

export function formatGeminiAudioError(err: unknown, fallback = 'Gemini audio service failed.'): {
  status: number;
  message: string;
  code: string;
  upstreamReason?: string;
} {
  if (err instanceof GeminiAudioError) {
    return { status: err.status, message: err.message, code: err.code };
  }
  const rawMsg = err instanceof Error ? err.message : String(err || fallback);
  const redactedMsg = rawMsg.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]');
  let parsedDetail = '';
  try {
    const jsonStart = redactedMsg.indexOf('{');
    if (jsonStart >= 0) {
      const parsed = JSON.parse(redactedMsg.slice(jsonStart)) as {
        error?: { status?: string; message?: string; code?: number };
      };
      if (parsed?.error?.message) {
        parsedDetail = [parsed.error.status, parsed.error.message].filter(Boolean).join(': ');
      }
    }
  } catch {
    // ignore JSON parse errors
  }
  const diagnostic = (parsedDetail || redactedMsg).slice(0, 260);
  console.error('[GeminiAudioService]', diagnostic);

  const lower = redactedMsg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Please check your GEMINI_API_KEY in Settings > Secrets and try again.',
      code: 'AUTH_ERROR',
      upstreamReason: diagnostic,
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Voice service quota is temporarily busy. Please wait a moment and retry.',
      code: 'RATE_LIMIT',
      upstreamReason: diagnostic,
    };
  }
  if (lower.includes('unavailable') || lower.includes('503') || lower.includes('high demand') || lower.includes('overloaded')) {
    return {
      status: 503,
      message: 'Voice synthesis service is temporarily experiencing high demand. Please wait a moment and tap Retry.',
      code: 'SERVICE_BUSY',
      upstreamReason: diagnostic,
    };
  }
  const safeMsg = redactedMsg.trim().startsWith('{') ? fallback : redactedMsg;
  return { status: 502, message: safeMsg || fallback, code: 'UPSTREAM_ERROR', upstreamReason: diagnostic };
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('deadline_exceeded')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientGeminiError(err)) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

/**
 * Transcribe pre-recorded microphone or uploaded audio using gemini-3.5-transcribe.
 */
export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType?: string;
  languageHint?: string;
}): Promise<{ transcript: string; modelUsed: string }> {
  const mimeType = normalizeAudioMime(params.mimeType);
  const cleanedBase64 = stripDataUrlPrefix(params.audioBase64 || '');
  const audioBuf = Buffer.from(cleanedBase64, 'base64');

  if (audioBuf.length < 100) {
    throw new GeminiAudioError(
      400,
      'The recorded audio clip was empty or too short. Please speak clearly for at least 1 second and try again.',
      'AUDIO_TOO_SHORT'
    );
  }
  if (audioBuf.length > MAX_AUDIO_BYTES) {
    throw new GeminiAudioError(
      400,
      'Audio file exceeds the 10 MB limit. Please record or upload a shorter clip.',
      'AUDIO_TOO_LARGE'
    );
  }

  const langLabel =
    params.languageHint === 'or-IN'
      ? 'Odia (ଓଡ଼ିଆ), Hindi, or English'
      : params.languageHint === 'hi-IN'
        ? 'Hindi (हिन्दी), Odia, or English'
        : 'English, Odia (ଓଡ଼ିଆ), or Hindi (हिन्दी)';

  if (isGeminiAudioConfigured() && !getActiveGeminiAuthCooldownMessage()) {
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_TRANSCRIBE_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            {
              text: `Transcribe this audio accurately in its spoken language (${langLabel}). Preserve Odisha craft names such as Sambalpuri, Saura, Pattachitra, Bomkai, Tussar, Ikat, Dhokra, Pipili, Terracotta, and Sabai accurately. Return only the clean transcript text without timestamps or extra commentary.`,
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      if (!transcript) {
        throw new GeminiAudioError(
          422,
          'No clear speech was detected in the audio clip. Please speak closer to the microphone and try again.',
          'EMPTY_TRANSCRIPT'
        );
      }

      return {
        transcript,
        modelUsed: GEMINI_TRANSCRIBE_MODEL,
      };
    } catch (err) {
      if (err instanceof GeminiAudioError && err.code === 'EMPTY_TRANSCRIPT') {
        throw err;
      }
      const formatted = formatGeminiAudioError(
        err,
        'Gemini transcription failed; trying Cloudflare Whisper fallback.'
      );
      noteGeminiAuthCooldownIfApplicable(formatted);
    }
  }

  // Fallback to configured Cloudflare Workers AI Whisper neural transcription
  try {
    return await transcribeAudioWithCloudflare({
      audioBase64: cleanedBase64,
      languageHint: params.languageHint,
    });
  } catch (cfErr) {
    if (cfErr instanceof Error && cfErr.message.includes('No clear speech')) {
      throw new GeminiAudioError(422, cfErr.message, 'EMPTY_TRANSCRIPT');
    }
    throw cfErr;
  }
}

interface RawBriefPayload {
  title: string;
  englishSummary: string;
  odiaTranslation: string;
  hindiTranslation: string;
  artisanChecklistOdia: string[];
  artisanChecklistHindi: string[];
  spokenScript: string;
  notebookDialogue: Array<{ speaker: string; text: string }>;
}

/**
 * Generates an English -> Odia (ଓଡ଼ିଆ) & Hindi (हिन्दी) craft / customization brief
 * from an image and/or English description, plus a NotebookLM-style spoken Audio Overview
 * rendered with Gemini TTS (gemini-3.8-flash-tts for 2-host podcast or gemini-3.8-flash-lite-tts for single voice).
 */
export async function createNotebookCraftBrief(params: {
  sourceText?: string;
  sourceTitle?: string;
  imageBase64?: string;
  imageMime?: string;
  targetLanguage?: 'odia' | 'hindi' | 'english';
  audioMode?: 'podcast' | 'single';
}): Promise<NotebookAudioBrief> {
  const sourceText = String(params.sourceText || '').trim().slice(0, 4000);
  const sourceTitle = String(params.sourceTitle || '').trim().slice(0, 180);
  const targetLanguage: 'odia' | 'hindi' | 'english' =
    params.targetLanguage === 'hindi'
      ? 'hindi'
      : params.targetLanguage === 'english'
        ? 'english'
        : 'odia';
  const audioMode: 'podcast' | 'single' = params.audioMode === 'single' ? 'single' : 'podcast';

  let cleanedImageBase64: string | undefined;
  let normalizedImageMime: string | undefined;
  if (params.imageBase64) {
    cleanedImageBase64 = stripDataUrlPrefix(params.imageBase64);
    normalizedImageMime = normalizeImageMime(params.imageMime);
    const imgBuf = Buffer.from(cleanedImageBase64, 'base64');
    if (imgBuf.length > MAX_IMAGE_BYTES) {
      throw new GeminiAudioError(
        400,
        'Uploaded craft image exceeds the 6 MB limit. Please choose a smaller image.',
        'IMAGE_TOO_LARGE'
      );
    }
  }

  if (!sourceText && !cleanedImageBase64) {
    throw new GeminiAudioError(
      400,
      'Please provide a customisation description, record/transcribe voice notes, or attach a product/design image.',
      'MISSING_INPUT'
    );
  }

  const targetLangInstruction =
    targetLanguage === 'odia'
      ? 'Odia (ଓଡ଼ିଆ Unicode script — natural, warm everyday Odia understood easily by Odisha artisans)'
      : targetLanguage === 'hindi'
        ? 'Hindi (हिन्दी Devanagari script — natural, warm everyday Hindi)'
        : 'English (clear, warm studio English)';

  const systemPrompt = `You are RUPANTARA's NotebookLM Craft & Customization Translator built for Odisha artisans.
Inspect any uploaded craft / customisation design image AND/OR English product/customisation description, and translate key actionable craft details clearly from English into authentic Odia (ଓଡ଼ିଆ) and Hindi (हिन्दी).

Requirements (keep every field compact and crisp so artisans can read and listen quickly):
1. "title": Concise piece title in English (3-6 words).
2. "englishSummary": 1-2 crisp sentences describing product type, craft, colours, motifs, and buyer customisation notes.
3. "odiaTranslation": 1-2 clear, natural sentences in authentic Odia script (ଓଡ଼ିଆ).
4. "hindiTranslation": 1-2 clear, natural sentences in Devanagari Hindi (हिन्दी).
5. "artisanChecklistOdia": Array of 3 very short crafting steps (4-8 words each) in Odia (ଓଡ଼ିଆ).
6. "artisanChecklistHindi": Array of 3 very short crafting steps (4-8 words each) in Hindi (हिन्दी).
7. "spokenScript": A warm, concise 25-35 word read-aloud summary strictly in ${targetLangInstruction}.
8. "notebookDialogue": A crisp 3-turn dialogue strictly in ${targetLangInstruction} between "Ananya" and "Rohan" (1 short sentence per turn).`;

  const userPromptText = [
    sourceTitle ? `Piece Title: ${sourceTitle}` : '',
    sourceText
      ? `Description / Customization Notes:\n${sourceText}`
      : 'Please carefully analyze the attached craft / customisation piece image and explain every visible craft detail for an Odisha artisan in English, Odia (ଓଡ଼ିଆ), and Hindi (हिन्दी).',
    `Preferred Audio Narration & NotebookLM Dialogue Language: ${targetLangInstruction}.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  let parsed: RawBriefPayload | null = null;
  let textModelUsed = GEMINI_BRIEF_MODEL;
  let geminiTextError: unknown = null;
  const activeCooldownMsg = getActiveGeminiAuthCooldownMessage();

  if (isGeminiAudioConfigured() && !activeCooldownMsg) {
    try {
      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (cleanedImageBase64 && normalizedImageMime) {
        parts.push({
          inlineData: {
            mimeType: normalizedImageMime,
            data: cleanedImageBase64,
          },
        });
      }
      parts.push({ text: userPromptText });

      const response = await ai.models.generateContent({
        model: GEMINI_BRIEF_MODEL,
        contents: { parts },
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              englishSummary: { type: Type.STRING },
              odiaTranslation: { type: Type.STRING },
              hindiTranslation: { type: Type.STRING },
              artisanChecklistOdia: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              artisanChecklistHindi: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              spokenScript: { type: Type.STRING },
              notebookDialogue: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    speaker: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ['speaker', 'text'],
                },
              },
            },
            required: [
              'title',
              'englishSummary',
              'odiaTranslation',
              'hindiTranslation',
              'artisanChecklistOdia',
              'artisanChecklistHindi',
              'spokenScript',
              'notebookDialogue',
            ],
          },
        },
      });

      const jsonText = (response.text ?? '').trim();
      parsed = JSON.parse(jsonText) as RawBriefPayload;
    } catch (err) {
      geminiTextError = err;
      const formatted = formatGeminiAudioError(
        err,
        'Gemini brief generation failed; falling back to OpenRouter/Cloudflare.'
      );
      noteGeminiAuthCooldownIfApplicable(formatted);
    }
  }

  if (!parsed) {
    // Fallback to configured Cloudflare / OpenRouter text provider for written translation
    const fallbackRes = await generateStructuredJson<RawBriefPayload>({
      conversation: {
        messages: [
          {
            role: 'user',
            content: userPromptText,
          },
        ],
        latestImage:
          cleanedImageBase64 && normalizedImageMime
            ? { base64: cleanedImageBase64, mime: normalizedImageMime }
            : undefined,
      },
      moduleVisionHint: 'Odisha traditional craft or customisation design piece for artisan brief',
      systemInstruction: systemPrompt,
      jsonSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          englishSummary: { type: 'string' },
          odiaTranslation: { type: 'string' },
          hindiTranslation: { type: 'string' },
          artisanChecklistOdia: { type: 'array', items: { type: 'string' } },
          artisanChecklistHindi: { type: 'array', items: { type: 'string' } },
          spokenScript: { type: 'string' },
          notebookDialogue: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                speaker: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['speaker', 'text'],
            },
          },
        },
        required: [
          'title',
          'englishSummary',
          'odiaTranslation',
          'hindiTranslation',
          'artisanChecklistOdia',
          'artisanChecklistHindi',
          'spokenScript',
          'notebookDialogue',
        ],
      },
    });
    parsed = fallbackRes.data;
    textModelUsed = fallbackRes.modelUsed;
  }

  const normalizedDialogue: NotebookDialogueTurn[] = (parsed.notebookDialogue || [])
    .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
    .slice(0, 8)
    .map((t, idx) => ({
      speaker:
        String(t.speaker || '').toLowerCase().includes('rohan') || idx % 2 === 1
          ? 'Rohan'
          : 'Ananya',
      text: t.text.trim(),
    }));

  // Step B: Synthesize playable WAV audio with Gemini TTS
  let audioDataUrl: string | null = null;
  let audioModelUsed: string | null = null;
  let audioError: string | null = null;

  const geminiTextFormatted = geminiTextError
    ? formatGeminiAudioError(geminiTextError, 'Gemini service failed.')
    : null;
  const cooldownMsgAfterText = getActiveGeminiAuthCooldownMessage();

  if (!isGeminiAudioConfigured()) {
    audioError =
      'Written Odia & Hindi translations are ready. Add GEMINI_API_KEY in Settings > Secrets to generate spoken NotebookLM WAV audio.';
  } else if (cooldownMsgAfterText) {
    audioError = cooldownMsgAfterText;
  } else if (geminiTextFormatted && geminiTextFormatted.code === 'AUTH_ERROR') {
    audioError = geminiTextFormatted.message;
  } else {
    try {
      const ttsResult = await synthesizeNotebookAudio({
        audioMode,
        targetLanguage,
        spokenScript: parsed.spokenScript || parsed.odiaTranslation || parsed.englishSummary,
        dialogue: normalizedDialogue,
      });
      audioDataUrl = ttsResult.audioDataUrl;
      audioModelUsed = ttsResult.modelUsed;
    } catch (ttsErr) {
      const formatted = formatGeminiAudioError(
        ttsErr,
        'Spoken audio synthesis failed, but your Odia and Hindi translations are ready below.'
      );
      noteGeminiAuthCooldownIfApplicable(formatted);
      audioError = formatted.message;
    }
  }

  return {
    title: parsed.title || sourceTitle || 'Custom Odisha Craft Brief',
    targetLanguage,
    audioMode,
    englishSummary: parsed.englishSummary || sourceText,
    odiaTranslation: parsed.odiaTranslation || '',
    hindiTranslation: parsed.hindiTranslation || '',
    artisanChecklistOdia: Array.isArray(parsed.artisanChecklistOdia)
      ? parsed.artisanChecklistOdia
      : [],
    artisanChecklistHindi: Array.isArray(parsed.artisanChecklistHindi)
      ? parsed.artisanChecklistHindi
      : [],
    spokenScript: parsed.spokenScript || '',
    notebookDialogue: normalizedDialogue,
    audioDataUrl,
    audioModelUsed,
    textModelUsed,
    audioError,
  };
}

async function synthesizeNotebookAudio(params: {
  audioMode: 'podcast' | 'single';
  targetLanguage: 'odia' | 'hindi' | 'english';
  spokenScript: string;
  dialogue: NotebookDialogueTurn[];
}): Promise<{ audioDataUrl: string; modelUsed: string }> {
  const ai = getGeminiClient();

  if (params.audioMode === 'podcast' && params.dialogue.length >= 2) {
    const response = await ai.models.generateContent({
      model: GEMINI_TTS_PODCAST_MODEL,
      contents: [
        {
          role: 'user',
          parts: params.dialogue.map((turn) => ({
            text: `${turn.speaker}: ${turn.text}`,
            speechMetadata: {
              speaker: turn.speaker,
              style:
                turn.speaker === 'Ananya'
                  ? 'Warm, articulate Odisha craft studio host'
                  : 'Friendly, knowledgeable artisan studio coordinator',
            },
          })),
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: 'Ananya',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
              {
                speaker: 'Rohan',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Puck' },
                },
              },
            ],
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio || Buffer.from(base64Audio, 'base64').length <= 44) {
      throw new GeminiAudioError(
        502,
        'NotebookLM two-host audio overview returned empty audio data.',
        'EMPTY_AUDIO'
      );
    }

    return {
      audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
      modelUsed: GEMINI_TTS_PODCAST_MODEL,
    };
  }

  // Single-speaker narration via gemini-3.8-flash-lite-tts
  const response = await ai.models.generateContent({
    model: GEMINI_TTS_SINGLE_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.spokenScript.trim(),
            speechMetadata: {
              style: 'Warm, clear, respectful Odisha craft studio narrator',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio || Buffer.from(base64Audio, 'base64').length <= 44) {
    throw new GeminiAudioError(
      502,
      'Single-voice audio narration returned empty audio data.',
      'EMPTY_AUDIO'
    );
  }

  return {
    audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
    modelUsed: GEMINI_TTS_SINGLE_MODEL,
  };
}

function hasAuthenticOdiaScript(text: string): boolean {
  const matches = text.match(/[\u0B00-\u0B7F]/g);
  return Boolean(matches && matches.length >= 16);
}

function hasAuthenticHindiScript(text: string): boolean {
  const matches = text.match(/[\u0900-\u097F]/g);
  return Boolean(matches && matches.length >= 16);
}

async function translateCraftNarration(params: {
  language: 'en' | 'or' | 'hi';
  englishFactsScript: string;
  itemTitle: string;
  strictRetry?: boolean;
}): Promise<{ script: string; modelUsed: string }> {
  const { language, englishFactsScript, itemTitle, strictRetry } = params;

  if (language === 'en') {
    if (!isGeminiAudioConfigured() || getActiveGeminiAuthCooldownMessage()) {
      return { script: englishFactsScript, modelUsed: 'grounded-template' };
    }
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_BRIEF_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Rewrite the following verified product/craft details for "${itemTitle}" into one warm, natural, museum-quality spoken English narration (85 to 135 words) suitable for audio playback.

STRICT RULES:
- Include EVERY fact provided below: the product/craft name, what it is and what it is made from, materials and techniques, verified cultural significance, region/village, the exact artisan name (or the exact statement that no individual artisan is assigned yet), and the artisan's work/contribution.
- NEVER invent artisan names, villages, GI tags, historical dates, or claims that are not in the facts below.
- Write plain spoken prose only (no bullet points, no markdown, no asterisks, no headings).

VERIFIED FACTS:
${englishFactsScript}`,
              },
            ],
          },
        ],
      });
      const polished = (response.text ?? '').replace(/[*#_`]/g, '').trim();
      if (polished.length >= 40) {
        return { script: polished, modelUsed: GEMINI_BRIEF_MODEL };
      }
    } catch (err) {
      noteGeminiAuthCooldownIfApplicable(formatGeminiAudioError(err, 'Gemini English polish skipped.'));
      // Fall back to the grounded English script directly before TTS
    }
    return { script: englishFactsScript, modelUsed: 'grounded-template' };
  }

  const isOdia = language === 'or';
  const langName = isOdia ? 'Odia (ଓଡ଼ିଆ)' : 'Hindi (हिन्दी)';
  const scriptRequirement = isOdia
    ? 'Write EXCLUSIVELY in authentic Odia Unicode script (ଓଡ଼ିଆ, e.g., ନମସ୍କାର, ମୟୂରଭଞ୍ଜ, ସବାଇ ଘାସ, କାରିଗର). Do NOT write English sentences or Romanized Odia.'
    : 'Write EXCLUSIVELY in authentic Hindi Devanagari script (हिन्दी, e.g., नमस्कार, मयूरभंज, कारीगर, पारंपरिक शिल्प). Do NOT write English sentences or Romanized Hinglish.';

  const prompt = `You are a native ${langName} cultural curator for RUPANTARA in Mayurbhanj, Odisha.
Translate and adapt the following verified craft/product description for "${itemTitle}" into warm, natural, spoken ${langName} narration (85 to 140 words) meant to be read aloud to buyers.

STRICT RULES:
1. ${scriptRequirement}
2. Preserve EVERY verified fact accurately: the product/craft name, what it is made from, materials and techniques, cultural significance, village/region, the exact real artisan name (transliterate their real name naturally into ${langName} script — or clearly state in ${langName} that no individual artisan is assigned yet if the facts say so), and the artisan's contribution.
3. NEVER invent artisan names, villages, certifications, or cultural claims not present in the verified facts.
4. Output ONLY the clean spoken ${langName} narration text — no English translation, no headings, no bullet points, no markdown symbols.${
    strictRetry
      ? `\n5. CRITICAL RETRY INSTRUCTION: Your previous response did not contain full ${langName} Unicode script. You MUST write the ENTIRE narration in natural ${langName} script now.`
      : ''
  }

VERIFIED ENGLISH FACTS:
${englishFactsScript}`;

  if (isGeminiAudioConfigured() && !getActiveGeminiAuthCooldownMessage()) {
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_BRIEF_MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      });
      const text = (response.text ?? '').replace(/[*#_`]/g, '').trim();
      if (text.length >= 20) {
        return { script: text, modelUsed: GEMINI_BRIEF_MODEL };
      }
    } catch (err) {
      noteGeminiAuthCooldownIfApplicable(formatGeminiAudioError(err, 'Gemini translation fallback.'));
    }
  }

  // Fallback to configured Cloudflare / OpenRouter text provider
  const fallback = await generateStructuredJson<{ narration: string }>({
    conversation: { messages: [{ role: 'user', content: prompt }] },
    systemInstruction: `Return JSON with a single field "narration" containing natural spoken ${langName} script.`,
    preferFastModel: true,
    jsonSchema: {
      type: 'object',
      properties: { narration: { type: 'string' } },
      required: ['narration'],
    },
  });
  return {
    script: String(fallback.data?.narration || '').replace(/[*#_`]/g, '').trim(),
    modelUsed: fallback.modelUsed,
  };
}

/**
 * Generates an authentic, grounded spoken voice description in English ('en'), Odia ('or'),
 * or Hindi ('hi'). Always returns the real translated script; synthesizes studio WAV audio
 * via Gemini TTS when GEMINI_API_KEY has service access, or returns audioError cleanly so
 * the player can offer device voice playback without failing with HTTP 403.
 */
export async function generateCraftVoiceDescription(params: {
  language: 'en' | 'or' | 'hi';
  englishFactsScript: string;
  customScriptOverride?: string;
  itemTitle: string;
}): Promise<{
  script: string;
  wavBuffer: Buffer | null;
  modelUsed: string | null;
  translationModelUsed: string;
  audioError: string | null;
}> {
  const language = params.language;
  const override = String(params.customScriptOverride || '').trim();
  let finalScript = override;
  let translationModelUsed = override ? 'admin-override' : 'grounded-template';

  if (!finalScript) {
    const firstAttempt = await withTransientRetry(() =>
      translateCraftNarration({
        language,
        englishFactsScript: params.englishFactsScript,
        itemTitle: params.itemTitle,
      })
    );
    finalScript = firstAttempt.script;
    translationModelUsed = firstAttempt.modelUsed;

    // Strict verification that Odia is genuine Odia Unicode and Hindi is genuine Devanagari
    if (language === 'or' && !hasAuthenticOdiaScript(finalScript)) {
      const retryAttempt = await withTransientRetry(() =>
        translateCraftNarration({
          language: 'or',
          englishFactsScript: params.englishFactsScript,
          itemTitle: params.itemTitle,
          strictRetry: true,
        })
      );
      finalScript = retryAttempt.script;
      translationModelUsed = retryAttempt.modelUsed;
      if (!hasAuthenticOdiaScript(finalScript)) {
        throw new GeminiAudioError(
          502,
          'Could not generate an authentic Odia script translation. Please retry.',
          'ODIA_TRANSLATION_FAILED'
        );
      }
    }

    if (language === 'hi' && !hasAuthenticHindiScript(finalScript)) {
      const retryAttempt = await withTransientRetry(() =>
        translateCraftNarration({
          language: 'hi',
          englishFactsScript: params.englishFactsScript,
          itemTitle: params.itemTitle,
          strictRetry: true,
        })
      );
      finalScript = retryAttempt.script;
      translationModelUsed = retryAttempt.modelUsed;
      if (!hasAuthenticHindiScript(finalScript)) {
        throw new GeminiAudioError(
          502,
          'Could not generate an authentic Hindi script translation. Please retry.',
          'HINDI_TRANSLATION_FAILED'
        );
      }
    }
  }

  if (!finalScript || finalScript.length < 10) {
    throw new GeminiAudioError(
      422,
      'Unable to prepare a voice script for this item.',
      'EMPTY_SCRIPT'
    );
  }

  if (!isGeminiAudioConfigured()) {
    return {
      script: finalScript,
      wavBuffer: null,
      modelUsed: null,
      translationModelUsed,
      audioError:
        'Add GEMINI_API_KEY in Settings > Secrets for studio WAV audio. Device voice playback is ready below.',
    };
  }

  const cooldownMsg = getActiveGeminiAuthCooldownMessage();
  if (cooldownMsg) {
    return {
      script: finalScript,
      wavBuffer: null,
      modelUsed: null,
      translationModelUsed,
      audioError: cooldownMsg,
    };
  }

  const styleByLang: Record<'en' | 'or' | 'hi', string> = {
    en: 'Warm, articulate, respectful cultural heritage museum narrator in clear English',
    or: 'Warm, natural, clear Odia narrator speaking authentic, fluent Odia with gentle cultural storytelling tone',
    hi: 'Warm, natural, clear Hindi narrator speaking authentic, fluent Hindi with gentle cultural storytelling tone',
  };

  try {
    const ai = getGeminiClient();
    const synthesizeWithModel = async (ttsModel: string) =>
      withTransientRetry(
        () =>
          ai.models.generateContent({
            model: ttsModel,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: finalScript,
                    speechMetadata: {
                      style: styleByLang[language],
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            },
          }),
        2
      );

    let usedTtsModel: string = GEMINI_TTS_SINGLE_MODEL;
    let response;
    try {
      response = await synthesizeWithModel(GEMINI_TTS_SINGLE_MODEL);
    } catch (err) {
      if (isTransientGeminiError(err)) {
        usedTtsModel = GEMINI_TTS_PODCAST_MODEL;
        response = await synthesizeWithModel(GEMINI_TTS_PODCAST_MODEL);
      } else {
        throw err;
      }
    }

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new GeminiAudioError(
        502,
        'Speech synthesis did not return audio data. Please retry.',
        'EMPTY_AUDIO'
      );
    }

    const wavBuffer = Buffer.from(base64Audio, 'base64');
    // Unary gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts returns a complete RIFF WAV file (>44 bytes)
    if (wavBuffer.length <= 128 || wavBuffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
      throw new GeminiAudioError(
        502,
        'Speech synthesis returned an invalid or empty WAV audio stream. Please retry.',
        'INVALID_WAV'
      );
    }

    return {
      script: finalScript,
      wavBuffer,
      modelUsed: usedTtsModel,
      translationModelUsed,
      audioError: null,
    };
  } catch (ttsErr) {
    const formatted = formatGeminiAudioError(
      ttsErr,
      'Studio WAV audio synthesis is temporarily unavailable. Device voice playback is ready below.'
    );
    noteGeminiAuthCooldownIfApplicable(formatted);
    return {
      script: finalScript,
      wavBuffer: null,
      modelUsed: null,
      translationModelUsed,
      audioError: formatted.message,
    };
  }
}

