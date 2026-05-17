import type { ModelProvider } from './types'

export interface ModelProviderConfig {
  value: ModelProvider
  label: string
  baseUrl: string
  model: string
  hint: string
}

export const modelProviderConfigs = [
  {
    value: 'openai-compatible',
    label: 'OpenAI Compatible',
    baseUrl: 'https://www.msutools.cn',
    model: 'gpt-5.5',
    hint: '通用兼容模式，适合 One API、New API、LiteLLM 和自定义网关。'
  },
  {
    value: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com',
    model: 'gpt-5.5',
    hint: 'OpenAI 官方接口。'
  },
  {
    value: 'anthropic',
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    hint: 'Anthropic 原生 Messages API，使用 x-api-key。'
  },
  {
    value: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3-pro-preview',
    hint: 'Gemini 原生 generateContent 接口，使用 Google API Key。'
  },
  {
    value: 'ollama',
    label: 'Ollama',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.1',
    hint: '本地 Ollama，不需要 API Key。'
  },
  {
    value: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api',
    model: 'anthropic/claude-sonnet-4.5',
    hint: 'OpenAI-compatible 聚合接口。'
  },
  {
    value: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    hint: 'DeepSeek OpenAI-compatible 接口。'
  },
  {
    value: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn',
    model: 'deepseek-ai/DeepSeek-V3',
    hint: '硅基流动 OpenAI-compatible 接口。'
  },
  {
    value: 'moonshot',
    label: 'Moonshot / Kimi',
    baseUrl: 'https://api.moonshot.cn',
    model: 'kimi-k2-0905-preview',
    hint: 'Moonshot OpenAI-compatible 接口。'
  },
  {
    value: 'qwen',
    label: 'Qwen / DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode',
    model: 'qwen-plus',
    hint: '通义千问兼容模式。'
  },
  {
    value: 'zhipu',
    label: 'Zhipu / GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas',
    model: 'glm-4.6',
    hint: '智谱 OpenAI-compatible 接口。'
  },
  {
    value: 'lmstudio',
    label: 'LM Studio',
    baseUrl: 'http://127.0.0.1:1234',
    model: 'local-model',
    hint: '本地 LM Studio OpenAI-compatible 服务。'
  }
] as const satisfies readonly ModelProviderConfig[]

const defaultConfig = modelProviderConfigs[0]

export function getModelProviderConfig(provider?: string): ModelProviderConfig {
  return modelProviderConfigs.find((config) => config.value === provider) || defaultConfig
}

export function normalizeModelProvider(provider?: string): ModelProvider {
  return getModelProviderConfig(provider).value
}
