// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveAppTitle, useDynamicTitle } from '@/utils/dynamicTitle'

describe('dynamicTitle', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.title = ''
  })

  it('prefers runtimeConfig.public.appTitle over build-time VITE_APP_TITLE', () => {
    vi.stubGlobal('useRuntimeConfig', () => ({
      public: {
        appTitle: '示例企业管理系统',
        demoTitle: '制造业管理系统',
      },
    }))

    useDynamicTitle()

    expect(document.title).toBe('示例企业管理系统')
  })

  it('uses demoTitle with demo suffix for demo accounts', () => {
    vi.stubGlobal('useRuntimeConfig', () => ({
      public: {
        appTitle: '示例企业管理系统',
        demoTitle: '制造业管理系统',
      },
    }))

    useDynamicTitle({ isDemo: true })

    expect(document.title).toBe('制造业管理系统（演示数据）')
  })

  it('falls back gracefully when runtimeConfig is unavailable', () => {
    vi.stubGlobal('useRuntimeConfig', () => {
      throw new Error('nuxt instance unavailable')
    })

    expect(() => resolveAppTitle()).not.toThrow()
  })
})
