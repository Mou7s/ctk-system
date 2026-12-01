import { defineJob } from './types'
import { syncItAssetUsbControlStatusOnly } from '../it-asset-lvdun-sync'

/**
 * 117 每日同步 IT 资产绿盾 USB 控制状态（仅静默更新 usb_control_status，不增删资产、不改使用人/部门）
 * 独立定时插件位于 server/plugins/it-asset-usb-sync.ts，注册表用于定时任务页展示与手动触发。
 */
export const itAssetUsbSyncJob = defineJob({
  key: 'itAssetUsbSync',
  jobId: 117,
  name: 'IT资产绿盾USB控制状态同步',
  oldTarget: 'TkTask.syncItAssetUsbControl()',
  nitroTarget: 'Nitro.itAssetUsbSync()',
  intervalMs: 86_400_000,
  skipScheduler: true,
  configKey: 'nitro.job.itAssetUsbSync',
  envKey: 'NUXT_NITRO_JOB_IT_ASSET_USB_SYNC',
  async run(dryRun) {
    const res = await syncItAssetUsbControlStatusOnly({ dryRun })
    if (res.skippedByLock) {
      return {
        ok: true,
        dryRun,
        summary: '另一实例正在执行绿盾 USB 控制状态同步，本次跳过',
        count: 0,
      }
    }
    return {
      ok: true,
      dryRun,
      summary: `${dryRun ? '[预览] ' : ''}共核对 ${res.total} 台资产，${dryRun ? '待更新' : '已更新'} ${res.updated} 台（USB：白名单限制 ${res.counts.whitelist} / 已放行 ${res.counts.allowed} / 未纳管 ${res.counts.unmanaged}；打印：禁用网络打印 ${res.printCounts.restricted} / 允许打印 ${res.printCounts.allowed} / 未纳管 ${res.printCounts.unmanaged}）`,
      count: res.updated,
    }
  },
})
