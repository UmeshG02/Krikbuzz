import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AiCompletionOptions {
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiCompletionResult {
  text: string;
  provider: string;
  model: string;
}

/**
 * Provider-independent AI abstraction supporting Gemini, Groq, and OpenRouter.
 * Keeps API keys strictly on the backend and enforces timeouts & safe retries.
 */
@Injectable()
export class AiProviderService {
  private readonly logger = new Logger(AiProviderService.name);
  private readonly provider: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private lastError: string | null = null;
  private lastSuccessAt: Date | null = null;
  private totalRequests = 0;
  private totalFailures = 0;

  constructor(private readonly config: ConfigService) {
    this.provider = this.config.get<string>('AI_PROVIDER', 'gemini').toLowerCase();
    this.apiKey = this.config.get<string>('AI_API_KEY', '').trim();
    this.model = this.config.get<string>('AI_MODEL', this.defaultModelFor(this.provider));
    this.timeoutMs = Number(this.config.get<string>('AI_TIMEOUT_MS', '8000')) || 8000;
  }

  private defaultModelFor(provider: string): string {
    if (provider === 'groq') return 'llama-3.1-8b-instant';
    if (provider === 'openrouter') return 'google/gemini-2.0-flash-001';
    return 'gemini-2.0-flash';
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && ['gemini', 'groq', 'openrouter'].includes(this.provider));
  }

  getHealth() {
    return {
      configured: this.isConfigured(),
      provider: this.isConfigured() ? this.provider : 'unconfigured',
      model: this.model,
      totalRequests: this.totalRequests,
      totalFailures: this.totalFailures,
      lastSuccessAt: this.lastSuccessAt?.toISOString() ?? null,
      lastError: this.lastError,
    };
  }

  async complete(options: AiCompletionOptions): Promise<AiCompletionResult> {
    if (!this.isConfigured()) {
      throw new Error(`AI provider "${this.provider}" is not configured (missing AI_API_KEY)`);
    }

    const timeout = options.timeoutMs ?? this.timeoutMs;
    const maxAttempts = 2;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      this.totalRequests += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);

      try {
        const text =
          this.provider === 'gemini'
            ? await this.callGemini(options, controller.signal)
            : await this.callOpenAiCompatible(options, controller.signal);

        clearTimeout(timer);
        this.lastSuccessAt = new Date();
        this.lastError = null;
        return { text, provider: this.provider, model: this.model };
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        this.totalFailures += 1;
        this.lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
        }
      }
    }

    this.logger.warn(`AI completion failed after ${maxAttempts} attempts: ${this.lastError}`);
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  private async callGemini(options: AiCompletionOptions, signal: AbortSignal): Promise<string> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: options.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
      generationConfig: {
        temperature: options.jsonMode ? 0.1 : 0.4,
        maxOutputTokens: options.maxTokens ?? 400,
        ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('Gemini returned empty response');
    }
    return text;
  }

  private async callOpenAiCompatible(
    options: AiCompletionOptions,
    signal: AbortSignal,
  ): Promise<string> {
    const endpoint =
      this.provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : 'https://openrouter.ai/api/v1/chat/completions';

    const body: Record<string, unknown> = {
      model: this.model,
      messages: [
        { role: 'system', content: options.systemPrompt },
        { role: 'user', content: options.userPrompt },
      ],
      temperature: options.jsonMode ? 0.1 : 0.4,
      max_tokens: options.maxTokens ?? 400,
      ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      throw new Error(`${this.provider} HTTP ${res.status}: ${await res.text()}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error(`${this.provider} returned empty response`);
    }
    return text;
  }
}

export function extractJsonObject<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}
