import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

export interface AiConfigStatus {
  configured: boolean;
  provider: 'gemini' | 'openai';
  model: string;
  pineconeConfigured: boolean;
  message: string;
}

function getRuntimeAiConfig() {
  const providerRaw = (process.env.AI_PROVIDER || env.AI_PROVIDER) as 'gemini' | 'openai';
  const provider: 'gemini' | 'openai' = providerRaw === 'openai' ? 'openai' : 'gemini';
  const geminiKey = process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY ?? '';
  const openaiKey = process.env.OPENAI_API_KEY ?? env.OPENAI_API_KEY ?? '';
  const geminiModel = process.env.GEMINI_MODEL || env.GEMINI_MODEL || 'gemini-2.5-flash';
  const openaiModel = process.env.OPENAI_MODEL || env.OPENAI_MODEL || 'gpt-4o-mini';
  const pineconeKey = process.env.PINECONE_API_KEY ?? env.PINECONE_API_KEY ?? '';
  const pineconeHost = process.env.PINECONE_HOST ?? env.PINECONE_HOST ?? '';

  return {
    provider,
    geminiKey,
    openaiKey,
    geminiModel,
    openaiModel,
    pineconeKey,
    pineconeHost,
  };
}

export function getAiConfigurationStatus(): AiConfigStatus {
  const cfg = getRuntimeAiConfig();
  const hasProviderKey =
    cfg.provider === 'openai' ? Boolean(cfg.openaiKey.trim()) : Boolean(cfg.geminiKey.trim());
  const pineconeConfigured = Boolean(cfg.pineconeKey.trim() && cfg.pineconeHost.trim());

  return {
    configured: hasProviderKey,
    provider: cfg.provider,
    model: cfg.provider === 'openai' ? cfg.openaiModel : cfg.geminiModel,
    pineconeConfigured,
    message: hasProviderKey
      ? `AI provider (${cfg.provider}) is configured and ready.`
      : `AI credentials are not configured. Set ${
          cfg.provider === 'openai' ? 'OPENAI_API_KEY' : 'GEMINI_API_KEY'
        } in the backend environment to enable AI assistance.`,
  };
}

export function assertAiConfigured(): AiConfigStatus {
  const status = getAiConfigurationStatus();
  if (!status.configured) {
    throw new AppError(status.message, 503, { code: 'AI_NOT_CONFIGURED' });
  }
  return status;
}

export async function generateAiCompletion(options: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  assertAiConfigured();
  const cfg = getRuntimeAiConfig();

  if (cfg.provider === 'openai') {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.openaiKey}`,
      },
      body: JSON.stringify({
        model: cfg.openaiModel,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 700,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      logger.warn('OpenAI completion request failed', { status: response.status });
      throw new AppError('AI service temporarily unavailable', 502);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AppError('AI provider returned an empty response', 502);
    }
    return text;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.geminiModel
  )}:generateContent?key=${encodeURIComponent(cfg.geminiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: options.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        maxOutputTokens: options.maxTokens ?? 700,
      },
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    logger.warn('Gemini completion request failed', { status: response.status });
    throw new AppError('AI service temporarily unavailable', 502);
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new AppError('AI provider returned an empty response', 502);
  }
  return text;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  assertAiConfigured();
  const cfg = getRuntimeAiConfig();
  const normalized = text.slice(0, 4000);

  if (cfg.provider === 'openai') {
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.openaiKey}`,
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: normalized,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      logger.warn('OpenAI embedding request failed', { status: response.status });
      throw new AppError('Embedding service temporarily unavailable', 502);
    }

    const data = (await response.json()) as {
      data?: { embedding?: number[] }[];
    };
    const vector = data.data?.[0]?.embedding;
    if (!vector || vector.length === 0) {
      throw new AppError('Embedding provider returned empty vector', 502);
    }
    return vector;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(
    cfg.geminiKey
  )}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: { parts: [{ text: normalized }] },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    logger.warn('Gemini embedding request failed', { status: response.status });
    throw new AppError('Embedding service temporarily unavailable', 502);
  }

  const data = (await response.json()) as {
    embedding?: { values?: number[] };
  };
  const vector = data.embedding?.values;
  if (!vector || vector.length === 0) {
    throw new AppError('Embedding provider returned empty vector', 502);
  }
  return vector;
}
