/// <reference types="vite/client" />

import type { MotaAIApi } from '../../shared/types'

declare global {
  interface Window {
    motaAI: MotaAIApi
  }
}
