import {
  evaluateHistoricalPlausibility,
  hasWriterCurrentChapterContext,
  isExplicitWriterAdviceRequest
} from '../src/main/agents'

const adviceRequests = [
  '刚刚我发了一章内容，希望关将军给出修改意见。',
  '这段节奏是不是太散？帮我看看问题在哪里。',
  '我们讨论一下这一章人物动机和对白取舍。',
  '请评改这章，重点看情节逻辑和张力。'
]

const proseRequests = [
  '按刚才的修改意见重写完整正文。',
  '请扩写这一段，直接改成正文。',
  '根据作战包生成正文。',
  '把这几点建议落实到全文重写。',
  '请你按意见重写这一章，输出完整章节。'
]

for (const request of adviceRequests) {
  assert(isExplicitWriterAdviceRequest(request), `Expected advice mode: ${request}`)
}

for (const request of proseRequests) {
  assert(!isExplicitWriterAdviceRequest(request), `Expected prose mode: ${request}`)
}

assert(
  evaluateHistoricalPlausibility('科考入场时他还带着书本和笔记。').length > 0,
  'Expected historical plausibility gate to catch impossible exam workflow.'
)
assert(
  evaluateHistoricalPlausibility('县衙门口扫码缴银。').length > 0,
  'Expected historical plausibility gate to catch modern office artifacts in a Ming scene.'
)

assert(
  hasWriterCurrentChapterContext({
    currentDraftText: '崇祯四年，三月十五。辰时三刻。\n\n文华殿外，风从丹陛下掠过去。'.repeat(16),
    operationPackage: null,
    messages: [
      {
        id: 'm1',
        role: 'assistant',
        content: '这一章主要问题是前三场压力递进不够，贡院外部压力也可以再加一点。',
        createdAt: new Date().toISOString(),
        status: 'complete'
      },
      {
        id: 'm2',
        role: 'user',
        content: '请你按意见重写这一章，输出完整章节。',
        createdAt: new Date().toISOString(),
        status: 'complete'
      }
    ]
  }),
  'Expected current draft plus revision discussion to count as current-chapter context.'
)

console.log('Writer intent smoke test passed.')

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
