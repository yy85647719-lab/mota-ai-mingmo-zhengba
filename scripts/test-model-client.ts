import assert from 'node:assert/strict'
import { buildProviderBody, buildProviderUrl, extractStreamDeltas, parseModelSelection } from '../src/main/modelClient'

const baseRequest = {
  system: 'system',
  user: 'user',
  temperature: 0.2,
  maxTokens: 1234
}

assert.equal(
  buildProviderUrl('openai-compatible', 'https://www.msutools.cn', 'gpt-5.5', false),
  'https://www.msutools.cn/v1/chat/completions'
)
assert.equal(
  buildProviderUrl('openai-compatible', 'https://gateway.example/v1', 'gpt-5.5', true),
  'https://gateway.example/v1/chat/completions'
)
assert.equal(
  buildProviderUrl('anthropic', 'https://api.anthropic.com', 'claude-sonnet-4-5', true),
  'https://api.anthropic.com/v1/messages'
)
assert.equal(
  buildProviderUrl('ollama', 'http://127.0.0.1:11434', 'llama3.1', true),
  'http://127.0.0.1:11434/api/chat'
)
assert.equal(
  buildProviderUrl('gemini', 'https://generativelanguage.googleapis.com', 'gemini 3 pro', true),
  'https://generativelanguage.googleapis.com/v1beta/models/gemini%203%20pro:streamGenerateContent?alt=sse'
)

assert.deepEqual(parseModelSelection('gpt-5.5|xhigh', 'https://www.msutools.cn'), {
  model: 'gpt-5.5',
  reasoningEffort: 'xhigh'
})
assert.deepEqual(parseModelSelection('gemini 3 pro', 'https://generativelanguage.googleapis.com'), {
  model: 'gemini-3-pro-preview',
  reasoningEffort: undefined
})

assert.deepEqual(
  buildProviderBody('openai-compatible', baseRequest, { model: 'gpt-5.5', reasoningEffort: 'high' }, true),
  {
    model: 'gpt-5.5',
    messages: [
      { role: 'system', content: 'system' },
      { role: 'user', content: 'user' }
    ],
    temperature: 0.2,
    max_tokens: 1234,
    stream: true,
    reasoning_effort: 'high'
  }
)
assert.deepEqual(buildProviderBody('gemini', baseRequest, { model: 'gemini-3-pro-preview' }, true), {
  systemInstruction: { parts: [{ text: 'system' }] },
  contents: [{ role: 'user', parts: [{ text: 'user' }] }],
  generationConfig: {
    temperature: 0.2,
    maxOutputTokens: 1234
  }
})

assert.deepEqual(
  extractStreamDeltas('data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: [DONE]\n\n', 'openai-compatible'),
  ['你']
)
assert.deepEqual(
  extractStreamDeltas(
    'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"好"}}\n\n',
    'anthropic'
  ),
  ['好']
)
assert.deepEqual(
  extractStreamDeltas('data: {"candidates":[{"content":{"parts":[{"text":"可以"}]}}]}\n\n', 'gemini'),
  ['可以']
)
assert.deepEqual(
  extractStreamDeltas('{"message":{"content":"本"}}\n{"response":"地"}\n', 'ollama'),
  ['本', '地']
)

console.log('ModelClient behavior tests passed.')
