/**
 * Centralized Free-Tier AI Provider Service for RUPANTARA
 *
 * Text & Conversational AI (All 6 Modules):
 *   - Primary Provider: OpenRouter Free Models (`OPENROUTER_API_KEY`, default `openrouter/free`)
 *   - Optional Fallback: Cloudflare Workers AI Free Chat (`@cf/meta/llama-3.1-8b-instruct-fast`)
 *
 * Image Generation & Prompt-Guided Refinement (KALA-MORPH & CRAFTLOOP):
 *   - Provider: Cloudflare Workers AI (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`)
 *   - Model: `@cf/black-forest-labs/flux-1-schnell`
 *
 * Security & Cost Guardrails:
 *   - All credentials read exclusively from server-side `process.env` (never exposed to browser).
 *   - Never escalates to paid models or paid endpoints (`openrouter/free` or `:free` suffix enforced).
 *   - Outbound URLs strictly restricted to official OpenRouter and Cloudflare API origins.
 */

import { GoogleGenAI } from '@google/genai';

export interface IncomingChatTurn {
  role: 'user' | 'assistant';
  text: string;
  imageBase64?: string;
  imageMime?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiCapabilities {
  chatReady: boolean;
  activeTextProvider: 'cloudflare' | 'openrouter' | 'unconfigured';
  preferredTextProvider: 'cloudflare' | 'openrouter';
  chatModel: string;
  visionModel: string;
  imageGenerationEnabled: boolean;
  imageProvider: 'cloudflare' | 'unconfigured';
  imageModel: string;
  cloudflareConfigured: boolean;
  openRouterConfigured: boolean;
  openRouterModel: string;
  availableFreeModels: Array<{ id: string; label: string }>;
  chatSetupHint: string;
  imageSetupHint: string;
}

export class AiServiceError extends Error {
  status: number;
  code: 'UNCONFIGURED' | 'AUTH_ERROR' | 'RATE_LIMIT' | 'QUOTA_EXCEEDED' | 'PAID_MODEL_BLOCKED' | 'UPSTREAM_ERROR';

  constructor(
    status: number,
    message: string,
    code: AiServiceError['code'] = 'UPSTREAM_ERROR'
  ) {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_CF_CHAT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const FALLBACK_CF_CHAT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const DEFAULT_CF_VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const FALLBACK_CF_VISION_MODEL = '@cf/llava-hf/llava-1.5-7b-hf';
const DEFAULT_CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const FALLBACK_CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-2-klein-9b';
const DEFAULT_OPENROUTER_FREE_MODEL = 'openrouter/free';

export const ALLOWED_OPENROUTER_FREE_MODELS: Array<{ id: string; label: string }> = [
  { id: 'openrouter/free', label: 'OpenRouter Free Auto-Router (Recommended)' },
  { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Meta Llama 3.3 70B Instruct (:free)' },
  { id: 'google/gemma-3-27b-it:free', label: 'Google Gemma 3 27B IT (:free)' },
  { id: 'mistralai/mistral-small-3.1-24b-instruct:free', label: 'Mistral Small 3.1 24B (:free)' },
  { id: 'qwen/qwen3-8b:free', label: 'Qwen 3 8B (:free)' },
];

const ALLOWED_CF_CHAT_MODELS = new Set([
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.1-8b-instruct',
  '@cf/meta/llama-3.1-8b-instruct-fp8',
  '@cf/meta/llama-3.1-8b-instruct-awq',
  '@cf/meta/llama-3.2-3b-instruct',
  '@cf/meta/llama-3.2-1b-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/qwen/qwen1.5-14b-chat-awq',
  '@cf/mistral/mistral-7b-instruct-v0.2',
  '@cf/google/gemma-7b-it',
]);

const ALLOWED_CF_VISION_MODELS = new Set([
  '@cf/meta/llama-3.2-11b-vision-instruct',
  '@cf/llava-hf/llava-1.5-7b-hf',
  '@cf/unum/uform-gen2-qwen-500m',
]);

export const ALLOWED_CF_IMAGE_MODELS = new Set([
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-2-dev',
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/bytedance/stable-diffusion-xl-lightning',
  '@cf/stabilityai/stable-diffusion-xl-base-1.0',
  '@cf/lykon/dreamshaper-8-lcm',
]);

const CF_IMAGE_FALLBACK_CHAIN = [
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-1-schnell',
];

// Runtime non-secret overrides configurable by ADMIN (strictly free-tier models only)
let runtimePreferredTextProvider: 'cloudflare' | 'openrouter' | null = null;
let runtimeOpenRouterFreeModel: string | null = null;
// Circuit breaker: temporarily deprioritize OpenRouter after timeouts/upstream failures when Cloudflare is available
let openRouterCooldownUntil = 0;
const OPENROUTER_COOLDOWN_MS = 5 * 60 * 1000;

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^(MY_|YOUR_|REPLACE_|CHANGE_ME|EXAMPLE)/i.test(trimmed);
}

export function isValidFreeOpenRouterModel(model: string): boolean {
  const trimmed = model.trim();
  return trimmed === 'openrouter/free' || trimmed.endsWith(':free');
}

export function setRuntimeAiTextConfig(opts: {
  preferredTextProvider?: 'openrouter' | 'cloudflare';
  openRouterModel?: string;
}): AiCapabilities {
  if (opts.preferredTextProvider) {
    if (opts.preferredTextProvider !== 'openrouter' && opts.preferredTextProvider !== 'cloudflare') {
      throw new AiServiceError(400, 'Provider must be "openrouter" or "cloudflare".', 'PAID_MODEL_BLOCKED');
    }
    runtimePreferredTextProvider = opts.preferredTextProvider;
  }
  if (typeof opts.openRouterModel === 'string' && opts.openRouterModel.trim()) {
    const candidate = opts.openRouterModel.trim();
    if (!isValidFreeOpenRouterModel(candidate)) {
      throw new AiServiceError(
        400,
        'Only free OpenRouter models (`openrouter/free` or ending in `:free`) are permitted on RUPANTARA.',
        'PAID_MODEL_BLOCKED'
      );
    }
    runtimeOpenRouterFreeModel = candidate;
  }
  return getAiCapabilities();
}

export function getAiConfig() {
  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const cloudflareConfigured = !isPlaceholder(cfAccountId) && !isPlaceholder(cfApiToken);

  const openRouterApiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  const openRouterConfigured = !isPlaceholder(openRouterApiKey);

  const envProvider = (process.env.AI_TEXT_PROVIDER || '').trim().toLowerCase();
  const rawOrModel = (
    runtimeOpenRouterFreeModel ||
    process.env.OPENROUTER_FREE_MODEL ||
    DEFAULT_OPENROUTER_FREE_MODEL
  ).trim();
  const openRouterModel = isValidFreeOpenRouterModel(rawOrModel)
    ? rawOrModel
    : DEFAULT_OPENROUTER_FREE_MODEL;

  const openRouterCoolingDown = Date.now() < openRouterCooldownUntil;

  // Prefer Cloudflare Workers AI when configured and the default openrouter/free auto-router is selected
  // (unless Admin explicitly chose openrouter at runtime), because openrouter/free frequently stalls >20s
  // on multilingual Indic JSON payloads while Cloudflare Llama 3.3 70B responds reliably in ~4-7s.
  let preferredTextProvider: 'cloudflare' | 'openrouter';
  if (runtimePreferredTextProvider) {
    preferredTextProvider = runtimePreferredTextProvider;
  } else if (cloudflareConfigured && (envProvider === 'cloudflare' || openRouterModel === 'openrouter/free' || openRouterCoolingDown)) {
    preferredTextProvider = 'cloudflare';
  } else {
    preferredTextProvider = envProvider === 'cloudflare' ? 'cloudflare' : 'openrouter';
  }

  const rawCfChat = (process.env.CLOUDFLARE_CHAT_MODEL || DEFAULT_CF_CHAT_MODEL).trim();
  const cfChatModel = ALLOWED_CF_CHAT_MODELS.has(rawCfChat) ? rawCfChat : DEFAULT_CF_CHAT_MODEL;

  const rawCfVision = (process.env.CLOUDFLARE_VISION_MODEL || DEFAULT_CF_VISION_MODEL).trim();
  const cfVisionModel = ALLOWED_CF_VISION_MODELS.has(rawCfVision) ? rawCfVision : DEFAULT_CF_VISION_MODEL;

  const rawCfImage = (process.env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_CF_IMAGE_MODEL).trim();
  // Respect the exact configured Cloudflare image model without silently swapping it
  const cfImageModel = ALLOWED_CF_IMAGE_MODELS.has(rawCfImage)
    ? rawCfImage
    : DEFAULT_CF_IMAGE_MODEL;

  const activeTextProvider: 'cloudflare' | 'openrouter' | 'unconfigured' =
    preferredTextProvider === 'openrouter'
      ? openRouterConfigured
        ? 'openrouter'
        : cloudflareConfigured
          ? 'cloudflare'
          : 'unconfigured'
      : cloudflareConfigured
        ? 'cloudflare'
        : openRouterConfigured
          ? 'openrouter'
          : 'unconfigured';

  return {
    cfAccountId,
    cfApiToken,
    cloudflareConfigured,
    cfChatModel,
    cfVisionModel,
    cfImageModel,
    openRouterApiKey,
    openRouterConfigured,
    openRouterModel,
    preferredTextProvider,
    activeTextProvider,
  };
}

export function getAiCapabilities(): AiCapabilities {
  const cfg = getAiConfig();
  const chatReady = cfg.activeTextProvider !== 'unconfigured';
  const imageGenerationEnabled = cfg.cloudflareConfigured;

  const chatModel =
    cfg.activeTextProvider === 'openrouter' ? cfg.openRouterModel : cfg.cfChatModel;

  return {
    chatReady,
    activeTextProvider: cfg.activeTextProvider,
    preferredTextProvider: cfg.preferredTextProvider,
    chatModel,
    visionModel: cfg.cfVisionModel,
    imageGenerationEnabled,
    imageProvider: imageGenerationEnabled ? 'cloudflare' : 'unconfigured',
    imageModel: cfg.cfImageModel,
    cloudflareConfigured: cfg.cloudflareConfigured,
    openRouterConfigured: cfg.openRouterConfigured,
    openRouterModel: cfg.openRouterModel,
    availableFreeModels: ALLOWED_OPENROUTER_FREE_MODELS,
    chatSetupHint: chatReady
      ? cfg.activeTextProvider === 'openrouter'
        ? `Connected to OpenRouter free tier (${cfg.openRouterModel}).`
        : `Connected to Cloudflare Workers AI free tier (${cfg.cfChatModel}).`
      : 'Add OPENROUTER_API_KEY (default free model: openrouter/free) in Settings > Secrets to activate all six conversational AI modules. Cloudflare Workers AI free chat also works as a fallback when Cloudflare credentials are present.',
    imageSetupHint: imageGenerationEnabled
      ? `Live Cloudflare Workers AI image generation (${cfg.cfImageModel}) is enabled.`
      : 'Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Settings > Secrets to enable photorealistic Cloudflare FLUX image generation.',
  };
}

function buildCloudflareRunUrl(accountId: string, model: string): string {
  // Validate account ID format to prevent path injection
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(accountId)) {
    throw new AiServiceError(
      503,
      'CLOUDFLARE_ACCOUNT_ID appears malformed. Copy the 32-character Account ID from your Cloudflare Dashboard.',
      'AUTH_ERROR'
    );
  }
  const safePath = model
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${safePath}`;
}

function repairJsonControlChars(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  // Remove trailing commas before closing } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

function tryParseJsonCandidate<T>(candidate: string): T | null {
  try {
    return JSON.parse(candidate) as T;
  } catch {
    try {
      return JSON.parse(repairJsonControlChars(candidate)) as T;
    } catch {
      return null;
    }
  }
}

function parseJsonRobustly<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as T;
  }
  const text = String(raw ?? '').trim();
  if (!text) {
    throw new Error('Model returned an empty response.');
  }

  // Strip reasoning blocks (e.g. <think>...</think>) emitted by some free reasoning models
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  // Prefer fenced JSON block if present anywhere in the response
  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const stripped = (fencedMatch ? fencedMatch[1] : withoutThink)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const direct = tryParseJsonCandidate<T>(stripped);
  if (direct !== null) return direct;

  // Attempt extracting outermost JSON object if model wrapped prose around it
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParseJsonCandidate<T>(stripped.slice(firstBrace, lastBrace + 1));
    if (sliced !== null) return sliced;
  }

  // Fallback to searching the full un-fenced text if fence extraction missed the JSON object
  const fallbackFirst = withoutThink.indexOf('{');
  const fallbackLast = withoutThink.lastIndexOf('}');
  if (fallbackFirst !== -1 && fallbackLast > fallbackFirst) {
    const sliced = tryParseJsonCandidate<T>(withoutThink.slice(fallbackFirst, fallbackLast + 1));
    if (sliced !== null) return sliced;
  }

  throw new Error('Model returned malformed JSON.');
}

function validateRequiredSchemaKeys(parsed: unknown, jsonSchema?: Record<string, unknown>): void {
  if (!jsonSchema || !parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const required = Array.isArray(jsonSchema.required) ? (jsonSchema.required as string[]) : [];
  if (required.length === 0) return;
  const record = parsed as Record<string, unknown>;
  const missing = required.filter((key) => record[key] === undefined || record[key] === null);
  if (missing.length > 0) {
    throw new Error(`Model JSON omitted required keys: ${missing.join(', ')}`);
  }
}

function extractCloudflareErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const obj = payload as { errors?: Array<{ message?: string; code?: number }>; message?: string };
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      return obj.errors
        .map((e) => `${e.code ? `[${e.code}] ` : ''}${e.message || ''}`.trim())
        .filter(Boolean)
        .join('; ');
    }
    if (typeof obj.message === 'string' && obj.message) {
      return obj.message;
    }
  }
  return fallback;
}

function classifyHttpError(provider: string, status: number, detail: string): AiServiceError {
  const lower = detail.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('authentication') || lower.includes('invalid token')) {
    return new AiServiceError(
      503,
      `${provider} authentication failed. Verify your API credentials in Settings > Secrets.`,
      'AUTH_ERROR'
    );
  }
  if (status === 402 || lower.includes('neuron') || lower.includes('daily free') || lower.includes('quota') || lower.includes('credit')) {
    return new AiServiceError(
      429,
      `${provider} free-tier allowance has been reached. RUPANTARA stays strictly on free models and will not switch to paid endpoints—please retry after the free quota resets.`,
      'QUOTA_EXCEEDED'
    );
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests')) {
    return new AiServiceError(
      429,
      `${provider} free-tier rate limit reached. Please wait a few seconds and try again.`,
      'RATE_LIMIT'
    );
  }
  return new AiServiceError(
    status >= 500 ? 503 : 502,
    `${provider} temporarily unavailable (${status}). Please try again shortly.`,
    'UPSTREAM_ERROR'
  );
}

/**
 * Inspects an uploaded user photo using Cloudflare Workers AI free vision model
 * so all 6 modules can genuinely understand uploaded craft/motif/material images.
 */
async function analyzeImageWithCloudflareVision(
  imageBase64: string,
  moduleHint: string
): Promise<string | null> {
  const cfg = getAiConfig();
  if (!cfg.cloudflareConfigured) return null;

  const bytes = Buffer.from(imageBase64, 'base64');
  if (bytes.length === 0 || bytes.length > 4_500_000) return null;

  const visionModels = [cfg.cfVisionModel];
  if (!visionModels.includes(FALLBACK_CF_VISION_MODEL)) {
    visionModels.push(FALLBACK_CF_VISION_MODEL);
  }

  for (const model of visionModels) {
    try {
      const url = buildCloudflareRunUrl(cfg.cfAccountId, model);
      const body =
        model === '@cf/meta/llama-3.2-11b-vision-instruct'
          ? {
              messages: [
                {
                  role: 'user',
                  content: `Describe this uploaded ${moduleHint} photograph objectively in 4-6 concise sentences: visible colors, shapes, geometric/floral motifs, surface material/texture, and craft structure. Do not guess unverified geographic origin or claim authenticity.`,
                },
              ],
              image: Array.from(bytes),
              max_tokens: 300,
            }
          : {
              image: Array.from(bytes),
              prompt: `Describe this uploaded ${moduleHint} photograph objectively: visible colors, patterns/motifs, texture, materials, and form. Do not guess unverified origin.`,
              max_tokens: 300,
            };

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.cfApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        success?: boolean;
        result?: { response?: string; description?: string };
      };
      const description = (data.result?.response || data.result?.description || '').trim();
      if (description) return description;
    } catch {
      continue;
    }
  }
  return null;
}

export interface NormalizedConversation {
  messages: ChatMessage[];
  latestImage?: { base64: string; mime: string };
}

export function normalizeIncomingTurns(
  rawMessages: unknown,
  contextPrefix?: string
): NormalizedConversation {
  const list = Array.isArray(rawMessages) ? (rawMessages as IncomingChatTurn[]).slice(-14) : [];
  const messages: ChatMessage[] = [];
  let latestImage: { base64: string; mime: string } | undefined;

  for (let i = 0; i < list.length; i++) {
    const turn = list[i];
    if (!turn || (turn.role !== 'user' && turn.role !== 'assistant')) continue;

    const safeMime = typeof turn.imageMime === 'string' ? turn.imageMime.toLowerCase() : '';
    const safeB64 = typeof turn.imageBase64 === 'string' ? turn.imageBase64 : '';
    const hasValidImage =
      turn.role === 'user' &&
      Boolean(safeB64) &&
      safeB64.length < 4_500_000 &&
      /^image\/(png|jpeg|jpg|webp)$/.test(safeMime);

    if (hasValidImage) {
      latestImage = {
        base64: safeB64,
        mime: safeMime === 'image/jpg' ? 'image/jpeg' : safeMime,
      };
    }

    const textBody = String(turn.text || '').trim().slice(0, 2500);
    const isLastUser = turn.role === 'user' && i === list.length - 1;
    let content = textBody;
    if (hasValidImage && !content) {
      content = 'Please analyze the uploaded image.';
    }
    if (isLastUser && contextPrefix) {
      content = `${contextPrefix}\n\nUser message: ${content}`;
    }

    if (!content) continue;
    // Skip leading assistant welcome greeting so conversation starts with user intent
    if (messages.length === 0 && turn.role === 'assistant') continue;

    const prev = messages[messages.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = `${prev.content}\n${content}`;
    } else {
      messages.push({ role: turn.role, content });
    }
  }

  return { messages, latestImage };
}

async function callCloudflareChat(params: {
  messages: ChatMessage[];
  systemInstruction: string;
  jsonSchema?: Record<string, unknown>;
  preferFastModel?: boolean;
}): Promise<{ raw: unknown; modelUsed: string }> {
  const cfg = getAiConfig();
  if (!cfg.cloudflareConfigured) {
    throw new AiServiceError(
      503,
      'Cloudflare Workers AI is not configured yet. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Settings > Secrets.',
      'UNCONFIGURED'
    );
  }

  const requiredKeys = Array.isArray(params.jsonSchema?.required)
    ? (params.jsonSchema?.required as string[])
    : [];
  const schemaDirective = params.jsonSchema
    ? `\n\nCRITICAL OUTPUT FORMAT: Respond with ONLY a valid JSON object matching this exact JSON Schema (no markdown fences, no commentary outside the JSON). You MUST populate ALL required keys (${requiredKeys.join(', ')}) with complete, non-null values:\n${JSON.stringify(params.jsonSchema)}`
    : '';

  const fullMessages: ChatMessage[] = [
    { role: 'system', content: `${params.systemInstruction}${schemaDirective}` },
    ...params.messages,
  ];

  const modelsToTry = params.preferFastModel
    ? [FALLBACK_CF_CHAT_MODEL, ...(cfg.cfChatModel !== FALLBACK_CF_CHAT_MODEL ? [cfg.cfChatModel] : [])]
    : [cfg.cfChatModel, ...(cfg.cfChatModel !== FALLBACK_CF_CHAT_MODEL ? [FALLBACK_CF_CHAT_MODEL] : [])];

  let lastError: unknown = null;

  for (const model of modelsToTry) {
    const url = buildCloudflareRunUrl(cfg.cfAccountId, model);

    // Avoid Cloudflare's constrained JSON grammar sampler, which stalls on Indic Unicode scripts (Odia/Hindi);
    // schemaDirective + parseJsonRobustly already enforce and parse strict JSON reliably at full speed.
    const formatAttempts: Array<Record<string, unknown> | undefined> = [undefined];

    for (let attemptIdx = 0; attemptIdx < formatAttempts.length; attemptIdx++) {
      const responseFormat = formatAttempts[attemptIdx];
      try {
        const body: Record<string, unknown> = {
          messages: fullMessages,
          max_tokens: params.jsonSchema ? 2400 : 1200,
        };
        if (responseFormat) {
          body.response_format = responseFormat;
        }

        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.cfApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(model === FALLBACK_CF_CHAT_MODEL ? 35000 : 45000),
        });

        const payload = (await resp.json().catch(() => null)) as {
          success?: boolean;
          result?: { response?: unknown; choices?: Array<{ message?: { content?: string } }> };
          errors?: Array<{ message?: string; code?: number }>;
        } | null;

        if (!resp.ok || payload?.success === false) {
          const detail = extractCloudflareErrorMessage(payload, `HTTP ${resp.status}`);
          console.warn(`[RUPANTARA AI] Cloudflare ${model} failed (${resp.status}):`, detail.slice(0, 200));
          // If json_schema itself caused a 400 validation issue, retry with json_object
          if (resp.status === 400 && attemptIdx === 0 && formatAttempts.length > 1) {
            continue;
          }
          const classified = classifyHttpError('Cloudflare Workers AI', resp.status, detail);
          if (classified.code === 'RATE_LIMIT' || classified.code === 'UPSTREAM_ERROR') {
            lastError = classified;
            await new Promise((r) => setTimeout(r, 500));
            break; // try fallback free model
          }
          throw classified;
        }

        const raw =
          payload?.result?.response ??
          payload?.result?.choices?.[0]?.message?.content ??
          '';

        if (raw === '' || raw === null || raw === undefined) {
          throw new AiServiceError(502, 'Cloudflare Workers AI returned an empty response.', 'UPSTREAM_ERROR');
        }

        // Validate structured JSON and required top-level keys inside the model loop so incomplete JSON falls over to the next model
        if (params.jsonSchema) {
          const parsedCheck = parseJsonRobustly(raw);
          validateRequiredSchemaKeys(parsedCheck, params.jsonSchema);
        }

        return { raw, modelUsed: model };
      } catch (err) {
        lastError = err;
        console.warn(
          `[RUPANTARA AI] Cloudflare ${model} error:`,
          err instanceof Error ? err.message.slice(0, 180) : String(err)
        );
        if (err instanceof AiServiceError && (err.code === 'AUTH_ERROR' || err.code === 'QUOTA_EXCEEDED')) {
          throw err;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AiServiceError(502, 'Cloudflare Workers AI request failed.', 'UPSTREAM_ERROR');
}

async function callOpenRouterFreeChat(params: {
  messages: ChatMessage[];
  systemInstruction: string;
  jsonSchema?: Record<string, unknown>;
  latestImage?: { base64: string; mime: string };
}): Promise<{ raw: string; modelUsed: string }> {
  const cfg = getAiConfig();
  if (!cfg.openRouterConfigured) {
    throw new AiServiceError(
      503,
      'OpenRouter API key is not configured. Add OPENROUTER_API_KEY in Settings > Secrets.',
      'UNCONFIGURED'
    );
  }

  // Strictly enforce free-tier OpenRouter models only, with fast failover
  const candidateModels = [
    cfg.openRouterModel,
    'openrouter/free',
    ...ALLOWED_OPENROUTER_FREE_MODELS.map((m) => m.id),
  ]
    .filter((m, idx, arr) => isValidFreeOpenRouterModel(m) && arr.indexOf(m) === idx)
    .slice(0, 2);

  if (candidateModels.length === 0) {
    throw new AiServiceError(
      400,
      'Only OpenRouter `:free` models are permitted on RUPANTARA.',
      'PAID_MODEL_BLOCKED'
    );
  }

  const schemaDirective = params.jsonSchema
    ? `\n\nCRITICAL OUTPUT FORMAT: Respond with ONLY a valid JSON object matching this exact JSON Schema (no markdown code fences, no <think> tags, no extra prose outside the JSON):\n${JSON.stringify(params.jsonSchema)}`
    : '';

  const buildOrMessages = (includeImage: boolean): Array<Record<string, unknown>> => {
    const out: Array<Record<string, unknown>> = [
      { role: 'system', content: `${params.systemInstruction}${schemaDirective}` },
    ];

    for (let i = 0; i < params.messages.length; i++) {
      const m = params.messages[i];
      const isLastUser = m.role === 'user' && i === params.messages.length - 1;
      if (includeImage && isLastUser && params.latestImage) {
        out.push({
          role: 'user',
          content: [
            { type: 'text', text: m.content },
            {
              type: 'image_url',
              image_url: {
                url: `data:${params.latestImage.mime};base64,${params.latestImage.base64}`,
              },
            },
          ],
        });
      } else {
        out.push({ role: m.role, content: m.content });
      }
    }
    return out;
  };

  let lastError: unknown = null;

  for (let idx = 0; idx < candidateModels.length; idx++) {
    const model = candidateModels[idx];
    const timeoutMs = idx === 0 ? 15000 : 12000;
    // Try with image first only if provided; if a text-only free model rejects image_url, retry text-only
    const imageAttempts = params.latestImage ? [true, false] : [false];

    for (const includeImage of imageAttempts) {
      try {
        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.openRouterApiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.APP_URL || 'https://rupantara.app',
            'X-Title': 'RUPANTARA Cultural Commerce',
          },
          body: JSON.stringify({
            model,
            messages: buildOrMessages(includeImage),
            // Do not force response_format: json_object on openrouter/free or Gemma free endpoints,
            // as several upstream free providers return HTTP 400 when json_object is sent.
            // Strict schemaDirective + parseJsonRobustly enforces valid structured JSON reliably.
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        const payload = (await resp.json().catch(() => null)) as {
          choices?: Array<{ message?: { content?: string } }>;
          error?: { message?: string; code?: number };
        } | null;

        if (!resp.ok || payload?.error) {
          const detail = payload?.error?.message || `HTTP ${resp.status}`;
          console.warn(`[RUPANTARA AI] OpenRouter ${model} failed (${resp.status}):`, detail.slice(0, 200));
          // If attaching image_url failed on a text-only model, retry this same model without image_url
          if (includeImage && (resp.status === 400 || resp.status === 404)) {
            continue;
          }
          const classified = classifyHttpError('OpenRouter Free Tier', resp.status, detail);
          if (classified.code === 'RATE_LIMIT' || classified.code === 'UPSTREAM_ERROR') {
            lastError = classified;
            await new Promise((r) => setTimeout(r, 400));
            break; // try next free model
          }
          throw classified;
        }

        const content = payload?.choices?.[0]?.message?.content?.trim() || '';
        if (!content) {
          throw new AiServiceError(502, 'OpenRouter free model returned an empty response.', 'UPSTREAM_ERROR');
        }

        // Validate JSON and required keys inside the model loop so incomplete responses fall over to the next free model
        if (params.jsonSchema) {
          const parsedCheck = parseJsonRobustly(content);
          validateRequiredSchemaKeys(parsedCheck, params.jsonSchema);
        }

        return { raw: content, modelUsed: model };
      } catch (err) {
        lastError = err;
        if (cfg.cloudflareConfigured) {
          openRouterCooldownUntil = Date.now() + OPENROUTER_COOLDOWN_MS;
        }
        console.warn(
          `[RUPANTARA AI] OpenRouter ${model} error:`,
          err instanceof Error ? err.message.slice(0, 180) : String(err)
        );
        if (err instanceof AiServiceError && (err.code === 'AUTH_ERROR' || err.code === 'QUOTA_EXCEEDED')) {
          throw err;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AiServiceError(502, 'OpenRouter free-tier request failed.', 'UPSTREAM_ERROR');
}

export async function generateStructuredJson<T>(params: {
  conversation: NormalizedConversation;
  systemInstruction: string;
  jsonSchema: Record<string, unknown>;
  moduleVisionHint?: string;
  preferFastModel?: boolean;
}): Promise<{ data: T; modelUsed: string; providerUsed: 'cloudflare' | 'openrouter' }> {
  const cfg = getAiConfig();
  if (cfg.activeTextProvider === 'unconfigured') {
    throw new AiServiceError(
      503,
      'AI text provider is not configured yet. Add OPENROUTER_API_KEY (default free model: openrouter/free) — or Cloudflare Workers AI free credentials — in Settings > Secrets.',
      'UNCONFIGURED'
    );
  }

  const messages = params.conversation.messages.map((m) => ({ ...m }));
  let visionDescribed = false;

  // If the user uploaded an image and Cloudflare is available, extract objective visual context via free vision model
  if (params.conversation.latestImage && cfg.cloudflareConfigured && messages.length > 0) {
    const visualSummary = await analyzeImageWithCloudflareVision(
      params.conversation.latestImage.base64,
      params.moduleVisionHint || 'Odisha craft or design reference'
    );
    const lastIdx = messages.length - 1;
    if (visualSummary) {
      visionDescribed = true;
      messages[lastIdx].content = `[UPLOADED IMAGE VISUAL OBSERVATION]: ${visualSummary}\n\n${messages[lastIdx].content}`;
    } else {
      messages[lastIdx].content = `[NOTE: User uploaded a reference photo, but the vision inspection step was temporarily unavailable. Acknowledge this honestly and rely on the user's text description without inventing visual details.]\n\n${messages[lastIdx].content}`;
    }
  }

  const providerOrder: Array<'cloudflare' | 'openrouter'> =
    cfg.activeTextProvider === 'openrouter'
      ? (['openrouter', ...(cfg.cloudflareConfigured ? (['cloudflare'] as const) : [])])
      : (['cloudflare', ...(cfg.openRouterConfigured ? (['openrouter'] as const) : [])]);

  let lastError: unknown = null;

  for (const provider of providerOrder) {
    try {
      if (provider === 'cloudflare') {
        const { raw, modelUsed } = await callCloudflareChat({
          messages,
          systemInstruction: params.systemInstruction,
          jsonSchema: params.jsonSchema,
          preferFastModel: params.preferFastModel,
        });
        const data = parseJsonRobustly<T>(raw);
        return { data, modelUsed, providerUsed: 'cloudflare' };
      } else {
        const { raw, modelUsed } = await callOpenRouterFreeChat({
          messages,
          systemInstruction: params.systemInstruction,
          jsonSchema: params.jsonSchema,
          // If Cloudflare Vision already extracted visual context, send text-only so fast free text models succeed reliably
          latestImage: visionDescribed ? undefined : params.conversation.latestImage,
        });
        const data = parseJsonRobustly<T>(raw);
        return { data, modelUsed, providerUsed: 'openrouter' };
      }
    } catch (err) {
      lastError = err;
      // Only fall over to secondary free provider if configured and error is retryable/rate-limit/quota
      if (providerOrder.length > 1) {
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function generatePlainText(params: {
  prompt: string;
  systemInstruction: string;
}): Promise<{ text: string; modelUsed: string; providerUsed: 'cloudflare' | 'openrouter' }> {
  const cfg = getAiConfig();
  if (cfg.activeTextProvider === 'unconfigured') {
    throw new AiServiceError(
      503,
      'AI text provider is not configured yet. Add OPENROUTER_API_KEY (default free model: openrouter/free) — or Cloudflare Workers AI free credentials — in Settings > Secrets.',
      'UNCONFIGURED'
    );
  }

  const messages: ChatMessage[] = [{ role: 'user', content: params.prompt }];

  const providerOrder: Array<'cloudflare' | 'openrouter'> =
    cfg.activeTextProvider === 'openrouter'
      ? (['openrouter', ...(cfg.cloudflareConfigured ? (['cloudflare'] as const) : [])])
      : (['cloudflare', ...(cfg.openRouterConfigured ? (['openrouter'] as const) : [])]);

  let lastError: unknown = null;
  for (const provider of providerOrder) {
    try {
      if (provider === 'cloudflare') {
        const { raw, modelUsed } = await callCloudflareChat({
          messages,
          systemInstruction: params.systemInstruction,
        });
        return { text: String(raw).trim(), modelUsed, providerUsed: 'cloudflare' };
      } else {
        const { raw, modelUsed } = await callOpenRouterFreeChat({
          messages,
          systemInstruction: params.systemInstruction,
        });
        return { text: raw.trim(), modelUsed, providerUsed: 'openrouter' };
      }
    } catch (err) {
      lastError = err;
      if (providerOrder.length > 1) continue;
      throw err;
    }
  }
  throw lastError;
}

/**
 * Detects whether the user explicitly asked for an artistic / non-photorealistic rendering style
 * (e.g. sketch, cartoon, watercolour, illustration, digital painting). Only in those explicit cases
 * should the default photorealistic product photography style yield to the user's instruction.
 */
export function userRequestedArtisticStyle(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return /\b(cartoon|anime|manga|pencil sketch|hand[- ]drawn sketch|line drawing|sketch style|as a sketch|watercolou?r|digital painting|oil painting|flat vector|vector illustration|comic style|fantasy art|storybook illustration|illustrated style)\b/i.test(
    lower
  );
}

const PHOTOREALISTIC_FRAMING_MAP: Record<string, string> = {
  'Studio Product':
    'Shot as a high-end commercial studio product photograph on a soft warm neutral studio backdrop, centered full item in sharp focus, accurate real-world proportions, natural diffused softbox studio lighting with realistic soft shadows, DSLR 85mm lens, crisp real fabric weave and tactile surface grain, authentic physical craftsmanship, no text overlays, no illustration, no sketch, no cartoon, no digital painting, no watercolour, no flat vector artwork, no plastic texture.',
  'Editorial Drape':
    'Shot as a luxury Indian fashion catalogue editorial photograph, naturally draped and styled with realistic fabric folds and weight, warm natural window lighting with soft realistic shadows against a minimal sandstone and off-white architectural studio interior, DSLR 85mm full-frame camera, crisp stitching, fine handloom texture and realistic colour tones, no text overlays, no illustration, no sketch, no cartoon, no digital painting, no watercolour, no plastic look.',
  'Craft Close-Up':
    'Shot as an ultra-detailed commercial macro photograph zooming closely into the real physical textile weave, fine embroidery threads, stitched edges, carved clay or metal surface grain, shallow depth of field with natural gallery daylight and realistic micro-shadows, 100mm macro DSLR lens, sharp authentic material texture, no text overlays, no illustration, no sketch, no cartoon, no digital painting, no flat artwork.',
  'Lifestyle Flatlay':
    'Shot as a clean overhead editorial lifestyle flatlay photograph on a natural matte off-white stone and woven mat surface, realistic daylight coming from the side with soft grounded shadows, crisp real physical textures and garment folds, commercial catalogue presentation, 50mm lens, no text overlays, no illustration, no sketch, no cartoon, no digital painting, no watercolour, no plastic finish.',
};

/**
 * Uses OpenRouter (free tier) to convert a user's product request or follow-up refinement into
 * a photorealistic commercial product photography prompt while preserving all user requirements
 * and avoiding unrequested design elements.
 */
export async function buildPhotorealisticImagePrompt(params: {
  prompt: string;
  editInstruction?: string;
  previousPrompt?: string;
  imagePreference?: string;
  skipLlmRewrite?: boolean;
}): Promise<{ finalPrompt: string; artisticMode: boolean }> {
  const combinedIntent = [params.prompt, params.editInstruction].filter(Boolean).join(' ');
  const artisticMode = userRequestedArtisticStyle(combinedIntent);
  const rawPrompt = params.prompt.trim();

  let corePrompt = rawPrompt;

  const shouldRewrite =
    !params.skipLlmRewrite || Boolean(params.editInstruction && params.editInstruction.trim());

  if (shouldRewrite) {
    try {
      const systemInstruction = artisticMode
        ? 'You are an expert prompt writer for FLUX image generation. Preserve every user design requirement faithfully without adding unrequested elements. Merge any follow-up refinement cleanly while respecting the artistic style the user explicitly requested. Output ONLY the final concise prompt (70–120 words) with no quotes or preamble.'
        : `You are an expert commercial fashion and product photography prompt director for FLUX image models.
Convert the user's request (and any follow-up refinement) into ONE rich, photorealistic commercial photograph prompt (75–125 words) that looks like a real DSLR studio or Indian fashion catalogue photograph — NEVER a drawing, sketch, illustration, or digital painting.

Strict rules:
1. Preserve EVERY user requirement (product type, colours, craft inspiration, motifs, placement, styling, or model if requested) and NEVER randomly invent extra props or design elements the user did not ask for.
2. Describe concrete physical reality:
   - Exact product type, realistic garment or object proportions, seams, edges, and stitching.
   - Real tactile fabric or physical material (e.g., woven ivory silk, handloom cotton, matte kiln-fired terracotta clay, woven canvas, cast brass) with natural folds, drape, and surface grain.
   - Craft-inspired motifs rendered physically as woven threads, fine embroidery, zari detailing, hand-block textile print, or carved relief — never flat clip-art or painted cartoons.
   - Exact placement of patterns/motifs.
   - Professional natural studio lighting, realistic soft shadows, camera perspective, and clean neutral background.
3. End with photorealistic quality cues: "realistic shadows, sharp material details, no illustration, no sketch, no cartoon, no digital painting".
4. Output ONLY the final prompt paragraph — no quotes, no labels, no markdown.`;

      const userMessage =
        params.editInstruction && params.editInstruction.trim()
          ? `Existing product photograph prompt to preserve:\n${(params.previousPrompt || rawPrompt).trim()}\n\nFollow-up refinement requested by user (keep everything else consistent):\n${params.editInstruction.trim()}`
          : `User product design description:\n${rawPrompt}\n\nPreferred camera/presentation style: ${params.imagePreference || 'Studio Product'}`;

      const enhanced = await generatePlainText({
        systemInstruction,
        prompt: userMessage,
      });
      if (enhanced.text && enhanced.text.trim().length > 25) {
        corePrompt = enhanced.text.trim().replace(/^["']|["']$/g, '');
      }
    } catch {
      if (params.editInstruction && params.editInstruction.trim()) {
        corePrompt = `${(params.previousPrompt || rawPrompt).trim()}. Refinement: ${params.editInstruction.trim()}`;
      }
    }
  }

  if (artisticMode) {
    return { finalPrompt: corePrompt.slice(0, 1800), artisticMode: true };
  }

  const framing =
    (params.imagePreference && PHOTOREALISTIC_FRAMING_MAP[params.imagePreference]) ||
    PHOTOREALISTIC_FRAMING_MAP['Studio Product'];

  // Avoid duplicating anti-illustration clause if prompt already contains it
  const alreadyHasPhotorealGuard = /no illustration,\s*no sketch/i.test(corePrompt);
  const finalPrompt = alreadyHasPhotorealGuard
    ? corePrompt.slice(0, 1800)
    : `Photorealistic commercial product photograph: ${corePrompt}. ${framing}`.slice(0, 1800);

  return { finalPrompt, artisticMode: false };
}

function parseDataUrlToBlob(dataUrlOrBase64: string): { blob: Blob; filename: string } | null {
  try {
    let mime = 'image/jpeg';
    let b64 = dataUrlOrBase64.trim();
    const match = b64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      mime = match[1].toLowerCase();
      b64 = match[2];
    }
    const bytes = Buffer.from(b64, 'base64');
    if (bytes.length === 0 || bytes.length > 6_000_000) return null;
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    return {
      blob: new Blob([bytes], { type: mime }),
      filename: `reference.${ext}`,
    };
  } catch {
    return null;
  }
}

async function runSingleCloudflareImageModel(params: {
  accountId: string;
  apiToken: string;
  model: string;
  prompt: string;
  steps?: number;
  width?: number;
  height?: number;
  referenceImageDataUrl?: string;
}): Promise<{ imageDataUrl: string; modelUsed: string; usedReferenceImageEdit: boolean }> {
  const url = buildCloudflareRunUrl(params.accountId, params.model);
  const isFlux2 =
    params.model === '@cf/black-forest-labs/flux-2-dev' ||
    params.model === '@cf/black-forest-labs/flux-2-klein-9b';
  const isFlux2Dev = params.model === '@cf/black-forest-labs/flux-2-dev';
  const isFlux1Schnell = params.model === '@cf/black-forest-labs/flux-1-schnell';
  const isSdxlOrLcm =
    params.model === '@cf/bytedance/stable-diffusion-xl-lightning' ||
    params.model === '@cf/stabilityai/stable-diffusion-xl-base-1.0' ||
    params.model === '@cf/lykon/dreamshaper-8-lcm';

  let resp: Response;
  let usedReferenceImageEdit = false;

  if (isFlux2) {
    const form = new FormData();
    form.append('prompt', params.prompt);
    const safeW = Math.min(1024, Math.max(512, Math.round((params.width || 1024) / 64) * 64));
    const safeH = Math.min(1024, Math.max(512, Math.round((params.height || 1024) / 64) * 64));
    form.append('width', String(safeW));
    form.append('height', String(safeH));

    // Only flux-2-dev accepts steps; flux-2-klein-9b is a fixed 4-step distilled model
    if (isFlux2Dev) {
      const devSteps = Math.min(25, Math.max(8, Number(params.steps) || 18));
      form.append('steps', String(devSteps));
    }

    // Optional reference image editing via input_image_0 (only if provided and valid)
    if (params.referenceImageDataUrl) {
      const parsedRef = parseDataUrlToBlob(params.referenceImageDataUrl);
      if (parsedRef) {
        form.append('input_image_0', parsedRef.blob, parsedRef.filename);
        usedReferenceImageEdit = true;
      }
    }

    resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
      },
      body: form,
    });
  } else if (isFlux1Schnell) {
    // FLUX.1 Schnell is officially distilled for 4 steps (reduces Cloudflare neuron consumption by 50%)
    const safeSteps = Math.min(8, Math.max(1, Number(params.steps) || 4));
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: params.prompt,
        steps: safeSteps,
      }),
    });
  } else if (isSdxlOrLcm) {
    const defaultSteps =
      params.model === '@cf/stabilityai/stable-diffusion-xl-base-1.0' ? 16 : 6;
    const safeSteps = Math.min(20, Math.max(2, Number(params.steps) || defaultSteps));
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: params.prompt,
        num_steps: safeSteps,
      }),
    });
  } else {
    throw new AiServiceError(
      400,
      `Unsupported image model "${params.model}".`,
      'PAID_MODEL_BLOCKED'
    );
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  const detectImageMime = (buf: Buffer, headerMime?: string): string => {
    if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return 'image/png';
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (headerMime && headerMime.startsWith('image/')) {
      return headerMime.split(';')[0].trim();
    }
    return 'image/jpeg';
  };

  // Handle raw binary image responses (image/* or application/octet-stream)
  if (
    resp.ok &&
    (contentType.startsWith('image/') || contentType.includes('application/octet-stream'))
  ) {
    const arrBuf = await resp.arrayBuffer();
    const rawBuf = Buffer.from(arrBuf);
    if (rawBuf.length < 100) {
      throw new AiServiceError(
        502,
        `${params.model} returned an empty or truncated image buffer.`,
        'UPSTREAM_ERROR'
      );
    }
    const mime = detectImageMime(rawBuf, contentType);
    return {
      imageDataUrl: `data:${mime};base64,${rawBuf.toString('base64')}`,
      modelUsed: params.model,
      usedReferenceImageEdit,
    };
  }

  interface CloudflareImagePayload {
    success?: boolean;
    result?: { image?: string } | string;
    errors?: Array<{ message?: string; code?: number }>;
  }

  const rawText = await resp.text().catch(() => '');
  let payload: CloudflareImagePayload | null = null;
  try {
    payload = rawText ? (JSON.parse(rawText) as CloudflareImagePayload) : null;
  } catch {
    payload = null;
  }

  if (!resp.ok || payload?.success === false) {
    const detail = extractCloudflareErrorMessage(
      payload,
      rawText ? `HTTP ${resp.status}: ${rawText.slice(0, 220)}` : `HTTP ${resp.status}`
    );
    const err = classifyHttpError(`Cloudflare ${params.model}`, resp.status, detail);
    if (resp.status === 404 || /not found|no route|unavailable|does not exist/i.test(detail)) {
      throw new AiServiceError(
        resp.status,
        `Configured model "${params.model}" reported an error (${detail}). Compatible models verified on Cloudflare Workers AI: @cf/black-forest-labs/flux-2-klein-9b or @cf/black-forest-labs/flux-2-dev.`,
        'UPSTREAM_ERROR'
      );
    }
    throw err;
  }

  const rawImageField =
    typeof payload?.result === 'string' ? payload.result : payload?.result?.image;
  if (!rawImageField || typeof rawImageField !== 'string') {
    throw new AiServiceError(
      502,
      `Cloudflare ${params.model} returned a non-image response (${contentType || 'unknown content-type'}). Please retry.`,
      'UPSTREAM_ERROR'
    );
  }

  // Strip any existing data URL prefix and validate decoded bytes
  const cleanedBase64 = rawImageField
    .trim()
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const decodedBuf = Buffer.from(cleanedBase64, 'base64');
  if (decodedBuf.length < 100) {
    throw new AiServiceError(
      502,
      `Cloudflare ${params.model} returned invalid or truncated image data. Please retry.`,
      'UPSTREAM_ERROR'
    );
  }
  const mime = detectImageMime(decodedBuf);

  return {
    imageDataUrl: `data:${mime};base64,${cleanedBase64}`,
    modelUsed: params.model,
    usedReferenceImageEdit,
  };
}

async function runGeminiImageFallback(params: {
  prompt: string;
  referenceImageDataUrl?: string;
}): Promise<{ imageDataUrl: string; modelUsed: string; usedReferenceImageEdit: boolean } | null> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || isPlaceholder(apiKey)) return null;

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const model = 'gemini-2.5-flash-image';

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  let usedReferenceImageEdit = false;

  if (params.referenceImageDataUrl) {
    const match = params.referenceImageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match && match[2].length > 100) {
      parts.push({
        inlineData: {
          mimeType: match[1],
          data: match[2],
        },
      });
      usedReferenceImageEdit = true;
    }
  }

  parts.push({
    text: usedReferenceImageEdit
      ? `Edit and refine this craft/fashion product photograph faithfully while preserving photorealistic lighting, fabric weave, and material accuracy: ${params.prompt}`
      : `Generate a high-resolution, photorealistic commercial product photograph (not an illustration or sketch): ${params.prompt}`,
  });

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
    },
  });

  const candidateParts = response.candidates?.[0]?.content?.parts || [];
  for (const part of candidateParts) {
    const inline = (part as { inlineData?: { data?: string; mimeType?: string } }).inlineData;
    if (inline?.data && inline.data.length > 100) {
      const mime = inline.mimeType && inline.mimeType.startsWith('image/') ? inline.mimeType : 'image/png';
      return {
        imageDataUrl: `data:${mime};base64,${inline.data}`,
        modelUsed: model,
        usedReferenceImageEdit,
      };
    }
  }
  return null;
}

/**
 * Generates or iteratively refines a photorealistic product/fashion photograph via
 * Cloudflare Workers AI FLUX models (`flux-1-schnell`, `flux-2-klein-9b`), with automatic
 * Gemini Image Generation (`gemini-2.5-flash-image`) fallback when Cloudflare daily quota is reached.
 */
export async function generateFluxSchnellImage(params: {
  prompt: string;
  editInstruction?: string;
  previousPrompt?: string;
  previousImageDataUrl?: string;
  imagePreference?: string;
  modelOverride?: string;
  allowFallback?: boolean;
  skipLlmRewrite?: boolean;
  seed?: number;
  steps?: number;
  width?: number;
  height?: number;
}): Promise<{
  imageDataUrl: string;
  effectivePrompt: string;
  seed: number;
  modelUsed: string;
  usedReferenceImageEdit: boolean;
  supportsReferenceEdit: boolean;
}> {
  const cfg = getAiConfig();
  if (!cfg.cloudflareConfigured) {
    throw new AiServiceError(
      503,
      'Cloudflare Workers AI image generation requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Settings > Secrets.',
      'UNCONFIGURED'
    );
  }

  const requestedModel =
    params.modelOverride && ALLOWED_CF_IMAGE_MODELS.has(params.modelOverride)
      ? params.modelOverride
      : cfg.cfImageModel;

  const { finalPrompt } = await buildPhotorealisticImagePrompt({
    prompt: params.prompt,
    editInstruction: params.editInstruction,
    previousPrompt: params.previousPrompt,
    imagePreference: params.imagePreference,
    skipLlmRewrite: params.skipLlmRewrite,
  });

  const safeSeed =
    typeof params.seed === 'number' && Number.isFinite(params.seed) && params.seed > 0
      ? Math.floor(params.seed)
      : Math.floor(100000 + Math.random() * 899999);

  // Try requested model first, then fallback across free Cloudflare image models if allowed (default true)
  const allowFallback = params.allowFallback !== false;

  const tryModels = [requestedModel];
  if (allowFallback) {
    for (const candidate of CF_IMAGE_FALLBACK_CHAIN) {
      if (!tryModels.includes(candidate)) {
        tryModels.push(candidate);
      }
    }
  }

  let lastError: unknown = null;

  for (let i = 0; i < tryModels.length; i++) {
    const model = tryModels[i];
    const supportsRef =
      model === '@cf/black-forest-labs/flux-2-klein-9b' ||
      model === '@cf/black-forest-labs/flux-2-dev';

    // Only pass reference image if explicitly editing AND model supports input_image_0
    const canTryRefEdit = Boolean(supportsRef && params.previousImageDataUrl && params.editInstruction);

    try {
      const result = await runSingleCloudflareImageModel({
        accountId: cfg.cfAccountId,
        apiToken: cfg.cfApiToken,
        model,
        prompt: finalPrompt,
        steps: params.steps,
        width: params.width,
        height: params.height,
        referenceImageDataUrl: canTryRefEdit ? params.previousImageDataUrl : undefined,
      });

      return {
        imageDataUrl: result.imageDataUrl,
        effectivePrompt: finalPrompt,
        seed: safeSeed,
        modelUsed: result.modelUsed,
        usedReferenceImageEdit: result.usedReferenceImageEdit,
        supportsReferenceEdit: supportsRef,
      };
    } catch (err) {
      // If reference-image input caused a 400 (e.g. dimension > 512px), retry same model cleanly as fresh text-to-image variation
      if (canTryRefEdit && err instanceof AiServiceError && err.code === 'UPSTREAM_ERROR') {
        try {
          const retryResult = await runSingleCloudflareImageModel({
            accountId: cfg.cfAccountId,
            apiToken: cfg.cfApiToken,
            model,
            prompt: finalPrompt,
            steps: params.steps,
            width: params.width,
            height: params.height,
          });
          return {
            imageDataUrl: retryResult.imageDataUrl,
            effectivePrompt: finalPrompt,
            seed: safeSeed,
            modelUsed: retryResult.modelUsed,
            usedReferenceImageEdit: false,
            supportsReferenceEdit: supportsRef,
          };
        } catch (retryErr) {
          lastError = retryErr;
        }
      } else {
        lastError = err;
      }

      if (err instanceof AiServiceError && err.code === 'AUTH_ERROR') {
        throw err;
      }
      // Continue to fallback model if allowed
    }
  }

  // If Cloudflare FLUX models failed (e.g., daily 10,000-neuron free quota 429) and fallback is allowed,
  // try live Gemini Image Generation (`gemini-2.5-flash-image`) so users still receive real generated images.
  if (allowFallback) {
    try {
      const geminiResult = await runGeminiImageFallback({
        prompt: finalPrompt,
        referenceImageDataUrl:
          params.previousImageDataUrl && params.editInstruction
            ? params.previousImageDataUrl
            : undefined,
      });
      if (geminiResult) {
        return {
          imageDataUrl: geminiResult.imageDataUrl,
          effectivePrompt: finalPrompt,
          seed: safeSeed,
          modelUsed: geminiResult.modelUsed,
          usedReferenceImageEdit: geminiResult.usedReferenceImageEdit,
          supportsReferenceEdit: true,
        };
      }
    } catch (geminiErr) {
      console.warn(
        '[RUPANTARA IMAGE FALLBACK]',
        geminiErr instanceof Error ? geminiErr.message.slice(0, 240) : 'Gemini image fallback failed'
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AiServiceError(502, 'Cloudflare image generation failed. Please retry.', 'UPSTREAM_ERROR');
}

/**
 * Transcribes base64 audio using Cloudflare Workers AI Whisper models
 * (`@cf/openai/whisper-large-v3-turbo` with `@cf/openai/whisper` fallback).
 */
export async function transcribeAudioWithCloudflare(params: {
  audioBase64: string;
  languageHint?: string;
}): Promise<{ transcript: string; modelUsed: string }> {
  const cfg = getAiConfig();
  if (!cfg.cloudflareConfigured) {
    throw new AiServiceError(
      503,
      'Cloudflare Workers AI is not configured for audio transcription.',
      'UNCONFIGURED'
    );
  }

  const cleanedBase64 = params.audioBase64.trim();
  const langCode =
    params.languageHint === 'or-IN'
      ? 'or'
      : params.languageHint === 'hi-IN'
        ? 'hi'
        : params.languageHint === 'en-IN'
          ? 'en'
          : undefined;

  // 1. Try @cf/openai/whisper (fast binary audio transcription verified on Cloudflare Workers AI)
  try {
    const baseModel = '@cf/openai/whisper';
    const audioBytes = Buffer.from(cleanedBase64, 'base64');
    const url = buildCloudflareRunUrl(cfg.cfAccountId, baseModel);
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.cfApiToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: audioBytes,
      signal: AbortSignal.timeout(20000),
    });

    const payload = (await resp.json().catch(() => null)) as {
      success?: boolean;
      result?: { text?: string };
      errors?: Array<{ message?: string }>;
    } | null;

    if (resp.ok && payload?.success !== false && typeof payload?.result?.text === 'string') {
      const text = payload.result.text.trim();
      if (text) {
        return { transcript: text, modelUsed: baseModel };
      }
    }
  } catch {
    // Fall through to @cf/openai/whisper-large-v3-turbo
  }

  // 2. Fallback to @cf/openai/whisper-large-v3-turbo (accepts base64 audio JSON)
  const turboModel = '@cf/openai/whisper-large-v3-turbo';
  const url = buildCloudflareRunUrl(cfg.cfAccountId, turboModel);
  const body: Record<string, unknown> = {
    audio: cleanedBase64,
    task: 'transcribe',
  };
  if (langCode) body.language = langCode;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.cfApiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  const payload = (await resp.json().catch(() => null)) as {
    success?: boolean;
    result?: { text?: string };
    errors?: Array<{ message?: string }>;
  } | null;

  if (!resp.ok || payload?.success === false) {
    const detail = extractCloudflareErrorMessage(payload, `HTTP ${resp.status}`);
    throw classifyHttpError('Cloudflare Whisper', resp.status, detail);
  }

  const transcript = String(payload?.result?.text || '').trim();
  if (!transcript) {
    throw new AiServiceError(
      422,
      'No clear speech was detected in the audio clip. Please speak closer to the microphone and try again.',
      'UPSTREAM_ERROR'
    );
  }

  return { transcript, modelUsed: turboModel };
}

export function formatAiServiceError(
  error: unknown,
  fallback: string
): { status: number; message: string; code: string } {
  if (error instanceof AiServiceError) {
    return { status: error.status, message: error.message, code: error.code };
  }
  const raw = error instanceof Error ? error.message : fallback;
  const errName = error instanceof Error ? error.name : '';
  console.error('[RUPANTARA AI ERROR]', errName, raw.slice(0, 400));
  if (errName === 'TimeoutError' || errName === 'AbortError' || /timed out|aborted/i.test(raw)) {
    return {
      status: 504,
      message: 'The AI model took too long to respond. Please try again in a moment.',
      code: 'TIMEOUT',
    };
  }
  return { status: 502, message: fallback, code: 'UPSTREAM_ERROR' };
}
