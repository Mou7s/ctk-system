// @vitest-environment happy-dom
import { computed, defineComponent, h, onMounted, reactive, ref, watch } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WecomAttendancePage from '../pages/tk_custom/wecomAttendance/index.vue'

const api = vi.hoisted(() => ({
  getReport: vi.fn(),
  updateProfile: vi.fn(),
  syncArchive: vi.fn(),
  exportReport: vi.fn(),
}))

vi.mock('../api/tk_custom/wecomAttendance', () => ({
  getWecomAttendanceReport: api.getReport,
  updateWecomAttendanceProfile: api.updateProfile,
  syncWecomAttendanceArchive: api.syncArchive,
  exportWecomAttendanceReport: api.exportReport,
}))

const toastAdd = vi.fn()
const wrappers = []

const Button = defineComponent({
  props: ['loading', 'disabled', 'color', 'variant', 'size', 'icon'],
  setup: (_props, { slots, attrs }) => () => h('button', attrs, slots.default?.()),
})
const Badge = defineComponent({
  props: ['color', 'variant', 'size'],
  setup: (props, { slots }) => () => h('span', { 'data-badge-color': props.color }, slots.default?.()),
})
const Input = defineComponent({
  props: ['modelValue', 'maxlength', 'placeholder'],
  emits: ['update:modelValue'],
  setup: (props, { attrs, emit }) => () => h('input', {
    ...attrs,
    maxlength: props.maxlength,
    placeholder: props.placeholder,
    value: props.modelValue,
    onInput: (e) => emit('update:modelValue', e.target.value),
  }),
})
const Select = defineComponent({
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  setup: (props, { attrs, emit }) => () => h(
    'select',
    {
      ...attrs,
      value: props.modelValue,
      onChange: (e) => emit('update:modelValue', e.target.value),
    },
    (props.items || []).map((item) => h('option', { value: item.value }, item.label)),
  ),
})
const Switch = defineComponent({
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup: (props, { emit }) => () => h('input', {
    type: 'checkbox',
    checked: props.modelValue,
    onChange: (e) => emit('update:modelValue', e.target.checked),
  }),
})
const Modal = defineComponent({
  props: ['open', 'title'],
  emits: ['update:open'],
  setup: (props, { slots }) => () => (props.open
    ? h('div', { 'data-modal-title': props.title }, [
        slots.body?.(),
        slots.footer?.(),
      ])
    : null),
})
const Pagination = defineComponent({
  props: ['page', 'total', 'itemsPerPage'],
  emits: ['update:page'],
  setup: (props, { emit }) => () => h('div', { 'data-pagination-total': props.total }, [
    h('button', { 'data-next-page': '1', onClick: () => emit('update:page', props.page + 1) }, '下一页'),
  ]),
})
const Passthrough = defineComponent({
  setup: (_props, { slots }) => () => h('div', slots.default?.()),
})

function makeBaseReport(overrides = {}) {
  return {
    code: 200,
    data: {
      meta: {
        startDate: '2026-12-01',
        endDate: '2026-12-13',
        scope: 'all',
        generatedAt: '2026-12-14T02:00:00.000Z',
        totalEmployees: 3,
      },
      summary: {
        employeeCount: 3,
        workshopCount: 1,
        officeCount: 2,
        totalRegularHours: 160,
        totalWeekdayOvertimeHours: 10,
        totalWeekendOvertimeHours: 8,
        totalHolidayOvertimeHours: 0,
        totalOvertimeHours: 18,
        totalNightAllowanceCount: 0,
        totalNightAllowanceMissCount: 0,
        totalLeaveCount: 1,
        totalBukaCount: 0,
        totalAbsentDays: 0,
        totalAnomalyDays: 1,
      },
      employees: [
        {
          userid: 'u_exempt',
          employeeCode: '004125',
          name: '免打卡员工',
          dept: '总经办',
          groupid: 29,
          groupName: '总经办不加班',
          financeGroup: '月薪',
          rawFinanceGroup: '',
          isExempt: true,
          profileRemark: '手工备注；离职归档',
          rawProfileRemark: '手工备注',
          calcMode: '企微规则',
          shouldAttendDays: 10,
          regularDays: 10,
          weekendOvertimeDays: 0,
          totalAttendDays: 10,
          regularHours: 80,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          nightShiftDays: 0,
          nightAllowanceCount: 0,
          nightAllowanceMissCount: 0,
          late1to10Count: 0,
          lateOver10Count: 0,
          lateMinutes: 0,
          early1to10Count: 0,
          earlyOver10Count: 0,
          earlyMinutes: 0,
          personalLeaveHours: 0,
          sickLeaveHours: 0,
          unpaidLeaveHours: 4,
          paidLeaveHours: 0,
          leaveSummary: '产检无薪4h',
          absentDays: 0,
          bukaCount: 0,
          anomalyDays: 0,
        },
        {
          userid: 'u_office',
          employeeCode: '001001',
          name: '办公室员工',
          dept: '研发部',
          groupid: 22,
          groupName: '固定班',
          financeGroup: '月薪',
          rawFinanceGroup: '月薪',
          isExempt: false,
          profileRemark: '',
          rawProfileRemark: '',
          calcMode: '企微规则',
          shouldAttendDays: 10,
          regularDays: 10,
          weekendOvertimeDays: 0,
          totalAttendDays: 10,
          regularHours: 80,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          nightShiftDays: 0,
          nightAllowanceCount: 0,
          nightAllowanceMissCount: 0,
          late1to10Count: 0,
          lateOver10Count: 0,
          lateMinutes: 0,
          early1to10Count: 0,
          earlyOver10Count: 0,
          earlyMinutes: 0,
          personalLeaveHours: 0,
          sickLeaveHours: 0,
          unpaidLeaveHours: 0,
          paidLeaveHours: 0,
          leaveSummary: '特休1次',
          absentDays: 0,
          bukaCount: 0,
          anomalyDays: 0,
        },
        {
          userid: 'u_fallback18',
          employeeCode: '009999',
          name: '默认组员工',
          dept: '生产部',
          groupid: 18,
          groupName: '通用(18-待分配)',
          financeGroup: '月薪',
          rawFinanceGroup: '',
          isExempt: false,
          profileRemark: '【预警】企微考勤组为默认通用组(18)，区间内有3天6次真实打卡',
          rawProfileRemark: '',
          calcMode: '企微规则',
          shouldAttendDays: 0,
          regularDays: 0,
          weekendOvertimeDays: 0,
          totalAttendDays: 0,
          regularHours: 0,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          nightShiftDays: 0,
          nightAllowanceCount: 0,
          nightAllowanceMissCount: 0,
          late1to10Count: 0,
          lateOver10Count: 0,
          lateMinutes: 0,
          early1to10Count: 0,
          earlyOver10Count: 0,
          earlyMinutes: 0,
          personalLeaveHours: 0,
          sickLeaveHours: 0,
          unpaidLeaveHours: 0,
          paidLeaveHours: 0,
          leaveSummary: '',
          absentDays: 0,
          bukaCount: 0,
          anomalyDays: 1,
        },
      ],
      dailyDetails: [
        {
          userid: 'u_exempt',
          employeeCode: '004125',
          name: '免打卡员工',
          dept: '总经办',
          groupid: 29,
          groupName: '总经办不加班',
          financeGroup: '月薪',
          calcMode: '企微规则',
          date: '2026-12-02',
          shiftType: '免打卡',
          punchCount: 0,
          punchesText: '免打卡',
          missingSlotsText: '',
          allPunches: [],
          regularHours: 8,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: '',
          status: '免打卡',
        },
        {
          userid: 'u_office',
          employeeCode: '001001',
          name: '办公室员工',
          dept: '研发部',
          groupid: 22,
          groupName: '固定班',
          financeGroup: '月薪',
          calcMode: '企微规则',
          date: '2026-12-06',
          shiftType: '双休(自动)',
          punchCount: 0,
          punchesText: '',
          missingSlotsText: '',
          allPunches: [],
          regularHours: 0,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: '',
          status: '双休(自动)',
        },
      ],
      anomalies: [
        {
          userid: 'u_fallback18',
          employeeCode: '009999',
          name: '默认组员工',
          dept: '生产部',
          groupid: 18,
          groupName: '通用(18-待分配)',
          financeGroup: '月薪',
          calcMode: '企微规则',
          date: '2026-12-10',
          shiftType: '默认通用组预警',
          punchCount: 6,
          punchesText: '2026-12-08~2026-12-10',
          missingSlotsText: '请HR调整企微考勤组（当前为默认18组）',
          allPunches: [],
          regularHours: 0,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: '',
          status: '考勤组未配置(默认18组)',
        },
      ],
      ...overrides,
    },
  }
}

function mountPage() {
  const wrapper = mount(WecomAttendancePage, {
    global: {
      stubs: {
        TkDateRangePicker: Passthrough,
        UButton: Button,
        UBadge: Badge,
        UFormField: Passthrough,
        UInput: Input,
        USelect: Select,
        USwitch: Switch,
        UModal: Modal,
        UPagination: Pagination,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-14T02:00:00.000Z')) // Asia/Shanghai 2026-12-14 10:00
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('reactive', reactive)
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('onMounted', onMounted)
  vi.stubGlobal('useToast', () => ({ add: toastAdd }))
  api.getReport.mockResolvedValue(makeBaseReport())
  api.updateProfile.mockResolvedValue({ code: 200, msg: 'ok' })
  api.syncArchive.mockResolvedValue({ code: 200, dailyRows: 12, punchRows: 80 })
  api.exportReport.mockResolvedValue(undefined)
})

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('考勤核算页面 wecomAttendance/index.vue', () => {
  it('默认查询区间截止昨天（本月 1 号则取 1 号），不再默认查询今天未下班数据', async () => {
    mountPage()
    await flushPromises()
    expect(api.getReport).toHaveBeenCalledWith(expect.objectContaining({
      startDate: '2026-12-01',
      endDate: '2026-12-13',
    }))

    vi.setSystemTime(new Date('2026-12-01T02:00:00.000Z'))
    api.getReport.mockClear()
    mountPage()
    await flushPromises()
    expect(api.getReport).toHaveBeenCalledWith(expect.objectContaining({
      startDate: '2026-12-01',
      endDate: '2026-12-01',
    }))
  })

  it('编辑财务档案优先使用 rawFinanceGroup / rawProfileRemark，不钉死自动分组也不回写系统预警文案', async () => {
    const wrapper = mountPage()
    await flushPromises()

    // 打开默认组员工档案（rawFinanceGroup=''，profileRemark 含【预警】）
    const profileBtns = wrapper.findAll('button').filter((b) => b.text().trim() === '档案')
    expect(profileBtns).toHaveLength(3)
    await profileBtns[2].trigger('click')
    await flushPromises()

    const modal = wrapper.find('[data-modal-title="编辑员工财务档案"]')
    expect(modal.exists()).toBe(true)
    const select = modal.find('select')
    expect(select.element.value).toBe('__auto__')

    const inputs = modal.findAll('input[placeholder]')
    const codeInput = inputs.find((i) => i.attributes('placeholder')?.includes('003911'))
    const remarkInput = inputs.find((i) => i.attributes('placeholder')?.includes('备注') || i.attributes('placeholder')?.includes('分组调整'))
    expect(codeInput?.attributes('maxlength')).toBe('32')
    expect(remarkInput?.attributes('maxlength')).toBe('255')
    expect(remarkInput?.element.value).toBe('')

    const saveBtn = modal.findAll('button').find((b) => b.text().includes('保存并重新核算'))
    await saveBtn.trigger('click')
    await flushPromises()

    expect(api.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      userid: 'u_fallback18',
      financeGroup: '',
      remark: '',
    }))
  })

  it('详情弹窗不把「免打卡」和「双休(自动)」误判为异常/漏卡，且徽标颜色正常', async () => {
    const wrapper = mountPage()
    await flushPromises()

    // 切到每日明细检查徽标颜色
    await wrapper.findAll('button').find((b) => b.text().includes('每日考勤明细')).trigger('click')
    const badges = wrapper.findAll('[data-badge-color]')
    const exemptBadge = badges.find((b) => b.text().trim() === '免打卡')
    const weekendBadge = badges.find((b) => b.text().trim() === '双休(自动)')
    expect(exemptBadge?.attributes('data-badge-color')).toBe('success')
    expect(weekendBadge?.attributes('data-badge-color')).toBe('neutral')

    // 切回汇总，点免打卡员工查看明细，异常/漏卡数应为 0
    await wrapper.findAll('button').find((b) => b.text().includes('全厂考勤汇总')).trigger('click')
    const detailBtns = wrapper.findAll('button').filter((b) => b.text().trim() === '明细')
    await detailBtns[0].trigger('click')
    const detailModal = wrapper.find('[data-modal-title*="免打卡员工"]')
    expect(detailModal.text()).toContain('异常/漏卡 0 天')
  })

  it('从汇总表点击默认 18 组预警员工明细时，回退展示 anomalies 中的预警记录', async () => {
    const wrapper = mountPage()
    await flushPromises()

    const detailBtns = wrapper.findAll('button').filter((b) => b.text().trim() === '明细')
    await detailBtns[2].trigger('click')
    const detailModal = wrapper.find('[data-modal-title*="默认组员工"]')
    expect(detailModal.exists()).toBe(true)
    expect(detailModal.text()).toContain('请HR调整企微考勤组（当前为默认18组）')
    expect(detailModal.text()).not.toContain('当前统计区间内暂无该员工的每日考勤明细')
  })

  it('并发查询使用单调序号：不丢弃新请求，且迟到的旧响应不得覆盖新结果', async () => {
    let resolveFirst
    let resolveSecond
    api.getReport
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r }))

    const wrapper = mountPage()
    expect(api.getReport).toHaveBeenCalledTimes(1)

    // 首次请求尚未返回时点击「本月重置」，应发出第二次请求而不被静默丢弃
    await wrapper.findAll('button').find((b) => b.text().includes('本月重置')).trigger('click')
    expect(api.getReport).toHaveBeenCalledTimes(2)

    // 第二次请求先返回
    resolveSecond(makeBaseReport({
      employees: [{ ...makeBaseReport().data.employees[0], name: '新请求员工' }],
    }))
    await flushPromises()
    expect(wrapper.text()).toContain('新请求员工')

    // 第一次请求后返回，不应覆盖新结果
    resolveFirst(makeBaseReport({
      employees: [{ ...makeBaseReport().data.employees[0], name: '旧请求员工' }],
    }))
    await flushPromises()
    expect(wrapper.text()).toContain('新请求员工')
    expect(wrapper.text()).not.toContain('旧请求员工')
  })

  it('Tab 1 请假列展示其他无薪假与按次计量的 leaveSummary，Tab 2 支持分页不再截断 500 条', async () => {
    const manyDaily = Array.from({ length: 520 }, (_, idx) => ({
      userid: `u_${idx}`,
      employeeCode: String(1000 + idx),
      name: `员工${idx + 1}`,
      dept: '车间',
      groupid: 33,
      groupName: '时薪组',
      financeGroup: '时薪',
      calcMode: '车间工时',
      date: '2026-12-05',
      shiftType: '白班',
      punchCount: 2,
      punchesText: '08:00 / 17:30',
      missingSlotsText: '',
      allPunches: [],
      regularHours: 8,
      weekdayOvertimeHours: 0,
      weekendOvertimeHours: 0,
      holidayOvertimeHours: 0,
      lateMinutes: 0,
      earlyMinutes: 0,
      nightAllowance: 0,
      nightAllowanceNote: '',
      leaveText: '',
      status: '正常',
    }))
    api.getReport.mockResolvedValueOnce(makeBaseReport({ dailyDetails: manyDaily }))

    const wrapper = mountPage()
    await flushPromises()

    // Tab 1 其他无薪假 & 按次 leaveSummary
    expect(wrapper.text()).toContain('其他无薪4h')
    expect(wrapper.text()).toContain('特休1次')

    // Tab 2 分页可翻到第 2 页且总数 520（非 500 截断）
    await wrapper.findAll('button').find((b) => b.text().includes('每日考勤明细')).trigger('click')
    expect(wrapper.text()).toContain('共 520 条')
    expect(wrapper.text()).toContain('员工1')
    expect(wrapper.text()).not.toContain('员工101')
    await wrapper.find('[data-next-page="1"]').trigger('click')
    expect(wrapper.text()).toContain('员工101')
  })

  it('首次加载失败时展示页内错误提示条与重试按钮，且可触发归档同步后刷新', async () => {
    api.getReport.mockRejectedValueOnce(new Error('企微接口超时'))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('考勤核算查询失败：企微接口超时')
    expect(wrapper.text()).toContain('考勤核算加载失败，请点击上方「重试」按钮重新加载')

    // 点击重试恢复正常
    api.getReport.mockResolvedValueOnce(makeBaseReport())
    await wrapper.findAll('button').find((b) => b.text().trim() === '重试').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('考勤核算查询失败')

    // 同步归档确认并刷新报表
    await wrapper.findAll('button').find((b) => b.text().trim() === '同步归档').trigger('click')
    const syncModal = wrapper.find('[data-modal-title="同步企业微信考勤归档"]')
    expect(syncModal.exists()).toBe(true)
    await syncModal.findAll('button').find((b) => b.text().includes('开始同步')).trigger('click')
    await flushPromises()
    expect(api.syncArchive).toHaveBeenCalledWith({
      startDate: '2026-12-01',
      endDate: '2026-12-13',
    })
    expect(api.getReport).toHaveBeenCalledTimes(3)
  })
})
