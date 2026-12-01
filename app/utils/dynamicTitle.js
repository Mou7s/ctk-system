import defaultSettings from '@/settings'

/**
 * 解析运行时应用标题，优先读取 Nuxt runtimeConfig.public，
 * 避免路由切换时回退到构建期内联的 VITE_APP_TITLE。
 */
export function resolveAppTitle({ isDemo = false } = {}) {
  let publicConfig = null
  try {
    if (typeof useRuntimeConfig === 'function') {
      publicConfig = useRuntimeConfig()?.public || null
    }
  } catch {
    // 非 Nuxt 上下文时回退到 defaultSettings
  }

  if (isDemo && publicConfig?.demoTitle) {
    return `${publicConfig.demoTitle}（演示数据）`
  }

  return publicConfig?.appTitle || defaultSettings.title || ''
}

/**
 * 动态修改标题
 */
export function useDynamicTitle(options) {
  if (typeof document === 'undefined') return
  const title = resolveAppTitle(options)
  if (title) {
    document.title = title
  }
}
