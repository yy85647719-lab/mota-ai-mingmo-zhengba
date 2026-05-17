import { fetch as undiciFetch, ProxyAgent } from 'undici'
import { getModelProviderConfig, normalizeModelProvider } from '../shared/modelProviders'
import type { ModelProvider } from '../shared/types'

export interface ChatRequest {
  system: string
  user: string
  model?: string
  temperature?: number
  maxTokens?: number
  timeoutMs?: number
  retries?: number
}

export interface ModelClientSettings {
  provider?: ModelProvider
  baseUrl: string
  apiKey?: string
  defaultModel: string
  proxyUrl?: string
}

export interface ModelSettingsOverride {
  provider?: ModelProvider
  baseUrl?: string
  apiKey?: string
  defaultModel?: string
  proxyUrl?: string
}

let settingsOverride: ModelSettingsOverride = {}

export class ModelClient {
  private readonly provider: ModelProvider
  private readonly baseUrl: string
  private readonly apiKey?: string
  private readonly defaultModel: string
  private readonly proxyUrl?: string

  constructor(settings: ModelClientSettings) {
    this.provider = settings.provider || 'openai-compatible'
    this.baseUrl = settings.baseUrl.replace(/\/+$/, '')
    this.apiKey = settings.apiKey
    this.defaultModel = settings.defaultModel
    this.proxyUrl = settings.proxyUrl?.trim() || undefined
  }

  async chat(request: ChatRequest): Promise<string> {
    if (this.provider !== 'ollama' && !this.apiKey) {
      throw new Error('OPENAI_API_KEY is not set. Set the environment variable, then restart MotaAI.')
    }

    const retries = request.retries ?? 1
    let lastError: unknown

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs ?? 240_000)

      try {
        const modelSelection = parseModelSelection(request.model || this.defaultModel, this.baseUrl)
        const response = await undiciFetch(buildProviderUrl(this.provider, this.baseUrl, modelSelection.model, false), {
          method: 'POST',
          signal: controller.signal,
          dispatcher: this.proxyUrl ? new ProxyAgent(this.proxyUrl) : undefined,
          headers: buildProviderHeaders(this.provider, this.apiKey),
          body: JSON.stringify(buildProviderBody(this.provider, request, modelSelection, false))
        })

        const text = await response.text()
        if (!response.ok) {
          const error = new Error(`Model request failed: HTTP ${response.status} ${trimForError(text)}`)
          if (attempt < retries && isTransientStatus(response.status)) {
            lastError = error
            await sleep(1200 * (attempt + 1))
            continue
          }
          throw error
        }

        const payload = JSON.parse(text) as unknown
        const content = extractProviderContent(this.provider, payload).trim()
        if (!content) {
          throw new Error('Model returned empty content.')
        }
        return content
      } catch (error) {
        if (attempt < retries && isTransientError(error)) {
          lastError = error
          await sleep(1200 * (attempt + 1))
          continue
        }
        throw error
      } finally {
        clearTimeout(timeout)
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Model request failed.')
  }

  async streamChat(request: ChatRequest, onDelta: (delta: string) => void): Promise<string> {
    if (this.provider !== 'ollama' && !this.apiKey) {
      throw new Error('OPENAI_API_KEY is not set. Set the environment variable, then restart MotaAI.')
    }

    const retries = request.retries ?? 1
    let lastError: unknown

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs ?? 240_000)
      let emittedAnyDelta = false
      let fullContent = ''

      try {
        const modelSelection = parseModelSelection(request.model || this.defaultModel, this.baseUrl)
        const response = await undiciFetch(buildProviderUrl(this.provider, this.baseUrl, modelSelection.model, true), {
          method: 'POST',
          signal: controller.signal,
          dispatcher: this.proxyUrl ? new ProxyAgent(this.proxyUrl) : undefined,
          headers: buildProviderHeaders(this.provider, this.apiKey),
          body: JSON.stringify(buildProviderBody(this.provider, request, modelSelection, true))
        })

        if (!response.ok) {
          const text = await response.text()
          const error = new Error(`Model request failed: HTTP ${response.status} ${trimForError(text)}`)
          if (attempt < retries && isTransientStatus(response.status)) {
            lastError = error
            await sleep(1200 * (attempt + 1))
            continue
          }
          throw error
        }

        if (!response.body) {
          throw new Error('Model stream response body is empty.')
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const events = buffer.split(/\n\n/)
          buffer = events.pop() || ''

          for (const eventText of events) {
            for (const delta of extractStreamDeltas(eventText, this.provider)) {
              emittedAnyDelta = true
              fullContent += delta
              onDelta(delta)
            }
          }
        }

        for (const delta of extractStreamDeltas(buffer, this.provider)) {
          emittedAnyDelta = true
          fullContent += delta
          onDelta(delta)
        }

        const content = fullContent.trim()
        if (!content) {
          throw new Error('Model returned empty stream content.')
        }
        return content
      } catch (error) {
        if (attempt < retries && !emittedAnyDelta && isTransientError(error)) {
          lastError = error
          await sleep(1200 * (attempt + 1))
          continue
        }
        throw error
      } finally {
        clearTimeout(timeout)
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Model stream request failed.')
  }
}

export function getModelSettings(): ModelClientSettings {
  const defaultConfig = getModelProviderConfig()
  return {
    provider: settingsOverride.provider || normalizeModelProvider(process.env.MOTA_AI_PROVIDER),
    baseUrl:
      settingsOverride.baseUrl ||
      process.env.MOTA_AI_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      defaultConfig.baseUrl,
    apiKey: settingsOverride.apiKey || process.env.OPENAI_API_KEY,
    defaultModel: settingsOverride.defaultModel || process.env.MOTA_AI_MODEL || defaultConfig.model,
    proxyUrl: settingsOverride.proxyUrl || process.env.MOTA_AI_PROXY_URL || process.env.HTTPS_PROXY || process.env.HTTP_PROXY
  }
}

export function setModelSettingsOverride(next: ModelSettingsOverride): void {
  settingsOverride = {
    provider: next.provider,
    baseUrl: next.baseUrl?.trim() || undefined,
    apiKey: next.apiKey?.trim() || undefined,
    defaultModel: next.defaultModel?.trim() || undefined,
    proxyUrl: next.proxyUrl?.trim() || undefined
  }
}

function trimForError(value: string): string {
  return value.replace(/sk-[a-zA-Z0-9_-]+/g, 'sk-***').slice(0, 800)
}

export function buildProviderUrl(provider: ModelProvider, baseUrl: string, model: string, stream: boolean): string {
  const normalized = baseUrl.replace(/\/+$/, '')
  if (provider === 'anthropic') {
    return /\/v1\/messages$/i.test(normalized) ? normalized : `${normalized}/v1/messages`
  }
  if (provider === 'gemini') {
    if (/\/models\/[^/]+:(?:generateContent|streamGenerateContent)$/i.test(normalized)) {
      return stream
        ? normalized.replace(/:generateContent$/i, ':streamGenerateContent?alt=sse')
        : normalized.replace(/:streamGenerateContent(?:\?alt=sse)?$/i, ':generateContent')
    }
    const apiRoot = /\/v1(?:beta)?$/i.test(normalized)
      ? normalized
      : /\/v1(?:beta)?\/openai$/i.test(normalized)
        ? normalized.replace(/\/openai$/i, '')
        : `${normalized}/v1beta`
    return `${apiRoot}/models/${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`
  }
  if (provider === 'ollama') {
    if (/\/api\/chat$/i.test(normalized)) return normalized
    return `${normalized}/api/chat`
  }
  void stream
  return buildChatCompletionsUrl(baseUrl)
}

function buildChatCompletionsUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, '')

  if (/\/chat\/completions$/i.test(normalized)) {
    return normalized
  }

  if (/generativelanguage\.googleapis\.com/i.test(normalized)) {
    if (/\/v1beta\/openai$/i.test(normalized) || /\/v1\/openai$/i.test(normalized)) {
      return `${normalized}/chat/completions`
    }
    return `${normalized}/v1beta/openai/chat/completions`
  }

  if (/\/v\d+(?:beta)?(?:\/openai)?$/i.test(normalized)) {
    return `${normalized}/chat/completions`
  }

  return `${normalized}/v1/chat/completions`
}

function buildProviderHeaders(provider: ModelProvider, apiKey?: string): Record<string, string> {
  if (provider === 'anthropic') {
    return {
      'Content-Type': 'application/json',
      'x-api-key': apiKey || '',
      'anthropic-version': '2023-06-01'
    }
  }
  if (provider === 'ollama') {
    return { 'Content-Type': 'application/json' }
  }
  if (provider === 'gemini') {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey || ''
    }
  }
  return {
    Authorization: `Bearer ${apiKey || ''}`,
    'Content-Type': 'application/json'
  }
}

export function buildProviderBody(
  provider: ModelProvider,
  request: ChatRequest,
  modelSelection: { model: string; reasoningEffort?: string },
  stream: boolean
): unknown {
  if (provider === 'anthropic') {
    return {
      model: modelSelection.model,
      system: request.system,
      messages: [{ role: 'user', content: request.user }],
      temperature: request.temperature ?? 0.4,
      max_tokens: request.maxTokens ?? 4096,
      stream
    }
  }
  if (provider === 'ollama') {
    return {
      model: modelSelection.model,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user }
      ],
      options: { temperature: request.temperature ?? 0.4 },
      stream
    }
  }
  if (provider === 'gemini') {
    return {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: [{ text: request.user }] }],
      generationConfig: {
        temperature: request.temperature ?? 0.4,
        maxOutputTokens: request.maxTokens ?? 4096
      }
    }
  }
  return {
    model: modelSelection.model,
    messages: [
      { role: 'system', content: request.system },
      { role: 'user', content: request.user }
    ],
    temperature: request.temperature ?? 0.4,
    max_tokens: request.maxTokens ?? 4096,
    stream,
    ...(modelSelection.reasoningEffort ? { reasoning_effort: modelSelection.reasoningEffort } : {})
  }
}

function extractProviderContent(provider: ModelProvider, payload: unknown): string {
  if (provider === 'anthropic') {
    const message = payload as { content?: Array<{ type?: string; text?: string }> }
    return message.content?.map((item) => item.text || '').join('').trim() || ''
  }
  if (provider === 'ollama') {
    const message = payload as { message?: { content?: string }; response?: string }
    return message.message?.content || message.response || ''
  }
  if (provider === 'gemini') {
    const message = payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
    return message.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || ''
  }
  const message = payload as { choices?: Array<{ message?: { content?: string } }> }
  return message.choices?.[0]?.message?.content || ''
}

export function extractStreamDeltas(eventText: string, provider: ModelProvider): string[] {
  if (provider === 'ollama') return extractOllamaStreamDeltas(eventText)
  const deltas: string[] = []
  const dataLines = eventText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim())

  for (const data of dataLines) {
    if (!data || data === '[DONE]') continue
    try {
      const payload = JSON.parse(data) as Record<string, unknown>
      const delta =
        provider === 'anthropic'
          ? extractAnthropicDelta(payload)
          : provider === 'gemini'
            ? extractGeminiDelta(payload)
            : extractOpenAiDelta(payload)
      if (delta) deltas.push(delta)
    } catch {
      // Ignore malformed keepalive/event fragments; the final non-stream parser will still validate full output.
    }
  }

  return deltas
}

function extractOpenAiDelta(payload: Record<string, unknown>): string {
  const choices = payload.choices as Array<{ delta?: { content?: string }; message?: { content?: string } }> | undefined
  return choices?.[0]?.delta?.content ?? choices?.[0]?.message?.content ?? ''
}

function extractAnthropicDelta(payload: Record<string, unknown>): string {
  if (payload.type !== 'content_block_delta') return ''
  const delta = payload.delta as { type?: string; text?: string } | undefined
  return delta?.text || ''
}

function extractGeminiDelta(payload: Record<string, unknown>): string {
  const candidates = payload.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined
  return candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || ''
}

function extractOllamaStreamDeltas(eventText: string): string[] {
  return eventText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const payload = JSON.parse(line) as { message?: { content?: string }; response?: string }
        return payload.message?.content || payload.response || []
      } catch {
        return []
      }
    })
}

export function parseModelSelection(value: string, baseUrl: string): { model: string; reasoningEffort?: string } {
  const [model, effort] = value.split('|').map((part) => part.trim())
  return {
    model: normalizeModelAlias(model || 'gpt-5.5', baseUrl),
    reasoningEffort: effort || undefined
  }
}

function normalizeModelAlias(model: string, baseUrl: string): string {
  if (!/generativelanguage\.googleapis\.com/i.test(baseUrl)) return model
  if (/^gemini\s*3\s*pro$/i.test(model) || /^gemini3pro$/i.test(model) || /^gemini-3-pro$/i.test(model)) {
    return 'gemini-3-pro-preview'
  }
  return model
}

function isTransientStatus(status: number): boolean {
  return (
    status === 408 ||
    status === 409 ||
    status === 425 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 520 ||
    status === 522 ||
    status === 524
  )
}

function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return /AbortError|aborted|timeout|timed out|HTTP 408|HTTP 429|HTTP 5\d\d|HTTP 520|HTTP 522|HTTP 524/i.test(
    error.message
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
