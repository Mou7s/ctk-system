import * as XLSX from 'xlsx-js-style'
import { describe, expect, it } from 'vitest'
import {
  analyzeGuardShift,
  analyzeWorkshopShift,
  applyHourlyWeekendSwap,
  buildFallbackGroupWarningRecords,
  buildOfficeDayPunchDetails,
  classifyCalendarDay,
  clusterGuardShifts,
  clusterWorkshopShifts,
  computeCappedTotalAttendDays,
  computeOfficeRegularDays,
  countExpectedWorkdays,
  defaultFinanceGroupForWecomGroup,
  detectExemptOffSaturdays,
  detectTemporaryOffSaturdays,
  formatOfficeExceptions,
  formatSpItemDuration,
  getDefaultAttendanceRange,
  loadArchivedDepartedAttendance,
  reconcileKitchenCanteenLegacyRule,
  reconcileOfficeLegacySixPunchRule,
  reconcileOfficeNoonEarlyPunch,
  resolveDayDivisor,
  resolveFallbackGroupCandidates,
  resolveOfficeDayCalculation,
  resolveWorkshopShiftApprovalStatus,
  upsertWecomAttendanceProfile,
} from '../../server/utils/wecom-attendance-calc'
import { buildWecomAttendanceWorkbook } from '../../server/utils/wecom-attendance-export'

function ts(ymd, hms) {
  return Math.floor(new Date(`${ymd}T${hms}+08:00`).getTime() / 1000)
}

describe('WeCom attendance finance accounting & Excel workbook', () => {
  it('classifies 5-day vs 6-day calendars, statutory holidays, and makeup workdays', () => {
    // 2026-11-07 is Saturday, 2026-11-08 is Sunday, 2026-11-09 is Monday
    expect(classifyCalendarDay('2026-11-07', 'five_day')).toBe('weekend')
    expect(classifyCalendarDay('2026-11-07', 'six_day')).toBe('workday')
    expect(classifyCalendarDay('2026-11-08', 'five_day')).toBe('weekend')
    expect(classifyCalendarDay('2026-11-08', 'six_day')).toBe('weekend')
    expect(classifyCalendarDay('2026-11-09', 'five_day')).toBe('workday')

    // 2026-10-01 National Day statutory holiday; 2026-10-10 Saturday makeup workday
    expect(classifyCalendarDay('2026-10-01', 'five_day')).toBe('holiday')
    expect(classifyCalendarDay('2026-10-01', 'six_day')).toBe('holiday')
    expect(classifyCalendarDay('2026-10-10', 'five_day')).toBe('workday')

    // 2026-11-01..2026-11-30 (21 Mon-Fri workdays, 25 Mon-Sat workdays)
    expect(countExpectedWorkdays('2026-11-01', '2026-11-30', 'five_day')).toBe(21)
    expect(countExpectedWorkdays('2026-11-01', '2026-11-30', 'six_day')).toBe(25)
    expect(defaultFinanceGroupForWecomGroup(33)).toBe('时薪')
    expect(defaultFinanceGroupForWecomGroup(32)).toBe('月薪11小时')
  })

  it('splits 时薪/计件 workshop hours into regular, weekday OT, Saturday/Sunday weekend OT, and holiday OT', () => {
    // Weekday 08:00 ~ 20:30 (12.5h gross - 1.0h meal = 11.5h -> 8h reg + 3.5h weekday OT)
    const wkday = analyzeWorkshopShift(33, [ts('2026-11-09', '07:55:00'), ts('2026-11-09', '20:31:00')], {
      financeGroup: '时薪',
    })
    expect(wkday.regularHours).toBe(8)
    expect(wkday.weekdayOvertimeHours).toBe(3.5)
    expect(wkday.weekendOvertimeHours).toBe(0)
    expect(wkday.holidayOvertimeHours).toBe(0)

    // Saturday (2026-11-07) & Sunday (2026-11-08) -> 100% weekend OT, even starting at 08:25 with no late/early flags
    const sat = analyzeWorkshopShift(33, [ts('2026-11-07', '08:25:00'), ts('2026-11-07', '17:30:00')], {
      financeGroup: '计件',
    })
    expect(sat.dayKind).toBe('weekend')
    expect(sat.regularHours).toBe(0)
    expect(sat.weekdayOvertimeHours).toBe(0)
    expect(sat.weekendOvertimeHours).toBe(8.5)
    expect(sat.lateMinutes).toBe(0)
    expect(sat.late1to10Count).toBe(0)
    expect(sat.earlyMinutes).toBe(0)

    // Statutory holiday (2026-10-01) -> 100% holiday OT (08:00..17:00 gross 9h - 0.5h lunch = 8.5h)
    const hol = analyzeWorkshopShift(33, [ts('2026-10-01', '08:00:00'), ts('2026-10-01', '17:00:00')], {
      financeGroup: '时薪',
    })
    expect(hol.dayKind).toBe('holiday')
    expect(hol.regularHours).toBe(0)
    expect(hol.holidayOvertimeHours).toBe(8.5)
  })

  it('applies 1-min grace, 1~10 vs >10 late/early buckets, and 8h threshold for night allowance', () => {
    // 08:01:00 is within 60s grace
    const grace = analyzeWorkshopShift(33, [ts('2026-11-09', '08:01:00'), ts('2026-11-09', '17:00:00')], {
      financeGroup: '时薪',
    })
    expect(grace.lateMinutes).toBe(0)
    expect(grace.late1to10Count).toBe(0)
    expect(grace.earlyMinutes).toBe(0)

    // Late 5m + Early 5m -> both 1~10 buckets
    const bucket10 = analyzeWorkshopShift(33, [ts('2026-11-09', '08:05:00'), ts('2026-11-09', '16:25:00')], {
      financeGroup: '时薪',
    })
    expect(bucket10.lateMinutes).toBe(5)
    expect(bucket10.late1to10Count).toBe(1)
    expect(bucket10.lateOver10Count).toBe(0)
    expect(bucket10.earlyMinutes).toBe(5)
    expect(bucket10.early1to10Count).toBe(1)
    expect(bucket10.earlyOver10Count).toBe(0)

    // Late 15m + Early 15m -> both >10 buckets
    const bucketOver = analyzeWorkshopShift(33, [ts('2026-11-09', '08:15:00'), ts('2026-11-09', '16:15:00')], {
      financeGroup: '时薪',
    })
    expect(bucketOver.late1to10Count).toBe(0)
    expect(bucketOver.lateOver10Count).toBe(1)
    expect(bucketOver.early1to10Count).toBe(0)
    expect(bucketOver.earlyOver10Count).toBe(1)

    // Approved leave suppresses early-leave flag
    const approvedLeave = analyzeWorkshopShift(33, [ts('2026-11-09', '08:00:00'), ts('2026-11-09', '12:00:00')], {
      financeGroup: '时薪',
      hasApprovedLeave: true,
    })
    expect(approvedLeave.earlyMinutes).toBe(0)

    // Night allowance: <=19:50 AND >=8h
    const nightOk = analyzeWorkshopShift(33, [ts('2026-11-09', '19:48:00'), ts('2026-11-10', '07:00:00')], {
      financeGroup: '时薪',
    })
    expect(nightOk.nightAllowance).toBe(1)

    const nightTooShort = analyzeWorkshopShift(33, [ts('2026-11-09', '19:45:00'), ts('2026-11-10', '02:00:00')], {
      financeGroup: '时薪',
    })
    expect(nightTooShort.nightAllowance).toBe(0)
    expect(nightTooShort.nightAllowanceNote).toContain('不足8h')

    const nightTooLate = analyzeWorkshopShift(33, [ts('2026-11-09', '19:51:00'), ts('2026-11-10', '07:00:00')], {
      financeGroup: '时薪',
    })
    expect(nightTooLate.nightAllowance).toBe(0)

    // In-progress shift today (nowTs < nomEndTs) -> not counted as early leave
    const inProgress = analyzeWorkshopShift(33, [ts('2026-11-19', '07:50:00'), ts('2026-11-19', '11:55:00')], {
      financeGroup: '时薪',
      nowTs: ts('2026-11-19', '15:20:00'),
    })
    expect(inProgress.earlyMinutes).toBe(0)
    expect(inProgress.early1to10Count).toBe(0)
    expect(inProgress.earlyOver10Count).toBe(0)

    // Half-day / >=60m early departure: still records earlyMinutes, but not counted in 11~59m bucket
    const halfDay = analyzeWorkshopShift(33, [ts('2026-11-09', '08:00:00'), ts('2026-11-09', '12:00:00')], {
      financeGroup: '时薪',
    })
    expect(halfDay.earlyMinutes).toBe(270)
    expect(halfDay.early1to10Count).toBe(0)
    expect(halfDay.earlyOver10Count).toBe(0)
  })

  it('handles 月薪11小时 (Mon-Sat regular up to 11.5h, 0 weekday OT, Sunday OT) and office exceptions', () => {
    const sat11h = analyzeWorkshopShift(32, [ts('2026-11-07', '07:50:00'), ts('2026-11-07', '20:00:00')], {
      financeGroup: '月薪11小时',
    })
    expect(sat11h.dayKind).toBe('workday')
    expect(sat11h.regularHours).toBe(11)
    expect(sat11h.weekdayOvertimeHours).toBe(0)

    const sun11h = analyzeWorkshopShift(32, [ts('2026-11-08', '07:50:00'), ts('2026-11-08', '17:30:00')], {
      financeGroup: '月薪11小时',
    })
    expect(sun11h.dayKind).toBe('weekend')
    expect(sun11h.regularHours).toBe(0)
    // 07:50 clamps to 08:00 nominal start -> 08:00..17:30 = 9.5h - 0.5h lunch = 9.0h
    expect(sun11h.weekendOvertimeHours).toBe(9)

    const ex = formatOfficeExceptions([
      { exception: 1, count: 1, duration: 45 }, // <=60s grace
      { exception: 1, count: 1, duration: 12 * 60 }, // 11~59m
      { exception: 2, count: 1, duration: 4 * 60 }, // 1~10m early
      { exception: 4, count: 1, duration: 8 * 3600 }, // 旷工
    ])
    expect(ex.lateCount).toBe(1)
    expect(ex.late1to10Count).toBe(0)
    expect(ex.lateOver10Count).toBe(1)
    expect(ex.early1to10Count).toBe(1)
    expect(ex.hasAbsent).toBe(true)
    expect(ex.hasOtherAnomaly).toBe(false)

    const exOverHour = formatOfficeExceptions([
      { exception: 1, count: 1, duration: 90 * 60 },
      { exception: 2, count: 1, duration: 90 * 60 },
    ])
    expect(exOverHour.lateMinutes).toBe(90)
    expect(exOverHour.lateOver10Count).toBe(0)
    expect(exOverHour.earlyMinutes).toBe(90)
    expect(exOverHour.earlyOver10Count).toBe(0)
  })

  it('reconciles historical office noon early punches (12:15~12:44) that caused false 13:30 missing-punch and 5h hours', () => {
    const ymd = '2026-11-26'
    const makeRaw = (mTime, nTime, eTime, miss1330 = true) => [
      { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, mTime), sch_checkin_time: ts(ymd, '08:00:00') },
      { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, nTime), sch_checkin_time: ts(ymd, '12:00:00') },
      miss1330
        ? { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') }
        : { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '13:10:00'), sch_checkin_time: ts(ymd, '13:30:00') },
      { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, eTime), sch_checkin_time: ts(ymd, '17:30:00') },
    ]

    // 1. Typical case: 07:52 / 12:26 / 17:33 -> clears missing punch and restores 8h
    const ok = reconcileOfficeNoonEarlyPunch({
      ymd,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: makeRaw('07:52:03', '12:26:40', '17:33:46'),
      rawWorkH: 5,
      stdWorkH: 8,
    })
    expect(ok.reconciled).toBe(true)
    expect(ok.rawWorkH).toBe(8)
    expect(formatOfficeExceptions(ok.exceptionInfos).status).toBe('正常')
    expect(ok.punchesText).toBe('07:52:03 / 12:26:40 / 17:33:46')

    // 2. Noon early punch WITH morning late 15m -> clears missing punch, keeps late 15m, restores 7.75h
    const withLate = reconcileOfficeNoonEarlyPunch({
      ymd,
      exceptionInfos: [
        { exception: 1, count: 1, duration: 15 * 60 },
        { exception: 3, count: 1 },
      ],
      rawPunches: makeRaw('08:15:00', '12:20:00', '17:32:00'),
      rawWorkH: 4.75,
      stdWorkH: 8,
    })
    expect(withLate.reconciled).toBe(true)
    expect(withLate.rawWorkH).toBe(7.75)
    const lateEx = formatOfficeExceptions(withLate.exceptionInfos)
    expect(lateEx.status).toBe('迟到15分')
    expect(lateEx.hasOtherAnomaly).toBe(false)

    // 3. Noon punch at 12:08 (<12:15) -> genuine lunch-out punch, do NOT reconcile
    const tooEarly = reconcileOfficeNoonEarlyPunch({
      ymd,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: makeRaw('07:55:00', '12:08:00', '17:31:00'),
      rawWorkH: 5,
      stdWorkH: 8,
    })
    expect(tooEarly.reconciled).toBe(false)
    expect(tooEarly.rawWorkH).toBe(5)
    expect(formatOfficeExceptions(tooEarly.exceptionInfos).status).toBe('缺卡1次')

    // 4. Already calibrated in WeCom raw checkindata (4 full valid punches) while historical daydata still lags
    const calibratedLag = reconcileOfficeNoonEarlyPunch({
      ymd,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: makeRaw('07:52:03', '12:26:40', '17:33:46', false),
      rawWorkH: 5,
      stdWorkH: 8,
    })
    expect(calibratedLag.reconciled).toBe(true)
    expect(calibratedLag.rawWorkH).toBe(8)
    expect(formatOfficeExceptions(calibratedLag.exceptionInfos).status).toBe('正常')
    expect(calibratedLag.punchesText).toBe('07:52:03 / 12:26:40 / 13:10:00 / 17:33:46')
  })

  it('uses 10h/11.5h day divisors for kitchen/canteen groups and reconciles pre-switch legacy rule days', () => {
    expect(resolveDayDivisor('月薪', 26)).toBe(10)
    expect(resolveDayDivisor('月薪', 27)).toBe(11.5)
    expect(resolveDayDivisor('月薪', 22)).toBe(8)
    expect(resolveDayDivisor('保安', 31)).toBe(12)

    const ymd = '2026-11-02'
    // 1. Kitchen staff on pre-switch legacy group (18): 05:52 / 18:04 -> normal 10h, clears legacy missing/absent/late
    const kitchenOk = reconcileKitchenCanteenLegacyRule({
      ymd,
      empGroupId: 26,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [
        { exception: 1, count: 1, duration: 240 },
        { exception: 3, count: 2 },
        { exception: 4, count: 1, duration: 4 * 3600 },
      ],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '05:52:35'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '12:00:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '18:04:30'), sch_checkin_time: ts(ymd, '18:00:00') },
      ],
      rawWorkH: 0,
      stdWorkH: 10,
    })
    expect(kitchenOk.reconciled).toBe(true)
    expect(kitchenOk.rawWorkH).toBe(10)
    expect(kitchenOk.stdWorkH).toBe(10)
    expect(formatOfficeExceptions(kitchenOk.exceptionInfos).status).toBe('正常')

    // 2. Kitchen single punch -> keeps missing punch, 0h
    const kitchenSingle = reconcileKitchenCanteenLegacyRule({
      ymd: '2026-11-07',
      empGroupId: 26,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: [
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts('2026-11-07', '14:44:07'), sch_checkin_time: ts('2026-11-07', '12:00:00') },
      ],
      rawWorkH: 0,
      stdWorkH: 3,
    })
    expect(kitchenSingle.reconciled).toBe(true)
    expect(kitchenSingle.rawWorkH).toBe(0)
    expect(formatOfficeExceptions(kitchenSingle.exceptionInfos).status).toBe('缺卡1次')

    // 3. Canteen supper staff on legacy group (18): 07:55 / 18:04 / 23:55 -> normal 11.5h
    const supperOk = reconcileKitchenCanteenLegacyRule({
      ymd,
      empGroupId: 27,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [
        { exception: 3, count: 1 },
        { exception: 4, count: 1, duration: 4 * 3600 },
      ],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:50'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '18:04:32'), sch_checkin_time: ts(ymd, '18:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '23:55:38'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 6,
      stdWorkH: 10,
    })
    expect(supperOk.reconciled).toBe(true)
    expect(supperOk.rawWorkH).toBe(11.5)
    expect(supperOk.stdWorkH).toBe(11.5)
    expect(formatOfficeExceptions(supperOk.exceptionInfos).status).toBe('正常')

    // 4. Already on new group (26 === 26) -> does NOT reconcile
    const alreadyNew = reconcileKitchenCanteenLegacyRule({
      ymd: '2026-11-21',
      empGroupId: 26,
      historicalRuleGroupId: 26,
      dayType: 0,
      exceptionInfos: [{ exception: 4, count: 1, duration: 10 * 3600 }],
      rawPunches: [],
      rawWorkH: 0,
      stdWorkH: 10,
    })
    expect(alreadyNew.reconciled).toBe(false)
  })

  it('clusters and analyzes guard free-punch shifts (12h=1d, 6h=0.5d, day-to-night 18h=1.5d)', () => {
    // Day-to-night handover on 2026-11-09: 07:16~13:30 (6h) + 19:02~next 07:30 (12h) => 2 shifts totaling 18h = 1.5d
    const shifts = clusterGuardShifts([
      ts('2026-11-09', '07:16:55'),
      ts('2026-11-09', '13:30:58'),
      ts('2026-11-09', '19:02:56'),
      ts('2026-11-10', '07:30:55'),
    ], '2026-11-01')
    expect(shifts).toHaveLength(2)
    const am = analyzeGuardShift(shifts[0])
    const pm = analyzeGuardShift(shifts[1])
    expect(am.regularHours).toBe(6)
    expect(pm.regularHours).toBe(12)
    expect((am.regularHours + pm.regularHours) / 12).toBe(1.5)

    // First day of month: night-shift exit at 07:30 followed by 19:06->next 07:30 should skip 07:30
    const nightMonthStart = clusterGuardShifts([
      ts('2026-11-01', '07:30:50'),
      ts('2026-11-01', '19:06:10'),
      ts('2026-11-02', '07:30:44'),
    ], '2026-11-01')
    expect(nightMonthStart).toHaveLength(1)
    expect(analyzeGuardShift(nightMonthStart[0]).regularHours).toBe(12)

    // First day of month: day-shift 07:16->19:32 should NOT skip 07:16
    const dayMonthStart = clusterGuardShifts([
      ts('2026-11-01', '07:16:27'),
      ts('2026-11-01', '19:32:43'),
      ts('2026-11-02', '07:08:49'),
      ts('2026-11-02', '20:08:49'),
    ], '2026-11-01')
    expect(dayMonthStart).toHaveLength(2)
    expect(analyzeGuardShift(dayMonthStart[0]).regularHours).toBe(12)
    expect(analyzeGuardShift(dayMonthStart[1]).regularHours).toBe(12)
  })

  it('reconciles pre-switch legacy 6-punch days for groups 22/23/28/29 and group 30 (8-20 12h)', () => {
    const ymd = '2026-11-04'
    // Group 28: normal 07:50~17:53 day without evening overtime -> clears fake 2h absent and restores 8h
    const noOt = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 28,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 3, count: 2 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:50:30'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:01:52'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '13:27:28'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '17:30:00'), sch_checkin_time: ts(ymd, '17:30:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '17:53:14'), sch_checkin_time: ts(ymd, '18:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '20:00:00'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 5,
      stdWorkH: 10,
    })
    expect(noOt.reconciled).toBe(true)
    expect(noOt.rawWorkH).toBe(8)
    expect(noOt.workdayOtH).toBe(0)
    expect(formatOfficeExceptions(noOt.exceptionInfos).status).toBe('正常')

    // Group 28: worked until 20:06 -> 8h regular + 2h overtime cap
    const withOt = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 28,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:56:56'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:29:13'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '13:25:19'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '17:45:28'), sch_checkin_time: ts(ymd, '18:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '20:06:49'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 7,
      stdWorkH: 10,
    })
    expect(withOt.reconciled).toBe(true)
    expect(withOt.rawWorkH).toBe(8)
    expect(withOt.workdayOtH).toBe(2)

    // Group 30 (8-20 shift, 12h/day): reconciles under legacy group 18 (both weekday 10h and Saturday 3h)
    const group30Full = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 30,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:50:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '20:05:00'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 10,
      stdWorkH: 10,
    })
    expect(group30Full.reconciled).toBe(true)
    expect(group30Full.rawWorkH).toBe(12)
    expect(group30Full.stdWorkH).toBe(12)
    expect(formatOfficeExceptions(group30Full.exceptionInfos).status).toBe('正常')

    const group30Sat = reconcileOfficeLegacySixPunchRule({
      ymd: '2026-11-07',
      empGroupId: 30,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts('2026-11-07', '07:55:00'), sch_checkin_time: ts('2026-11-07', '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts('2026-11-07', '20:02:00'), sch_checkin_time: ts('2026-11-07', '12:00:00') },
      ],
      rawWorkH: 3,
      stdWorkH: 3,
    })
    expect(group30Sat.reconciled).toBe(true)
    expect(group30Sat.rawWorkH).toBe(12)
    expect(group30Sat.stdWorkH).toBe(12)

    const group30Early = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 30,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 4, count: 1, duration: 7200 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:50:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
      rawWorkH: 8,
      stdWorkH: 10,
    })
    expect(group30Early.reconciled).toBe(true)
    expect(group30Early.rawWorkH).toBe(9.58)
    expect(group30Early.stdWorkH).toBe(12)
  })

  it('keeps long day-shift overtime exits (>15.5h) and night-shift supper-to-exit (>9h) in the same shift', () => {
    // Bug 1: Day shift 06:55 -> 22:42 (15.8h) must stay in Nov 9, and Nov 10 06:07 starts a new shift
    const dayOtShifts = clusterWorkshopShifts([
      ts('2026-11-09', '06:55:01'),
      ts('2026-11-09', '12:26:13'),
      ts('2026-11-09', '17:30:20'),
      ts('2026-11-09', '17:46:21'),
      ts('2026-11-09', '22:42:32'),
      ts('2026-11-10', '06:07:29'),
      ts('2026-11-10', '17:30:39'),
    ], '2026-11-01')
    expect(dayOtShifts).toHaveLength(2)
    expect(dayOtShifts[0]).toHaveLength(5)
    expect(dayOtShifts[1]).toHaveLength(2)

    // Bug 2: Night shift 19:41 -> 23:27 supper -> next 08:32 exit (9.08h gap) must stay in one shift
    const nightSupperShifts = clusterWorkshopShifts([
      ts('2026-11-09', '19:41:50'),
      ts('2026-11-09', '23:27:07'),
      ts('2026-11-10', '08:32:14'),
      ts('2026-11-10', '19:43:55'),
      ts('2026-11-11', '08:30:34'),
    ], '2026-11-01')
    expect(nightSupperShifts).toHaveLength(2)
    expect(nightSupperShifts[0]).toHaveLength(3)
    const nightAnalyzed = analyzeWorkshopShift(33, nightSupperShifts[0])
    expect(nightAnalyzed.nightAllowance).toBe(1)
  })

  it('builds the 27-column finance Excel workbook with merged title and pure numeric totals', () => {
    const report = {
      meta: {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        scope: 'all',
        generatedAt: '2026-11-19T00:00:00Z',
        totalEmployees: 2,
      },
      summary: {
        employeeCount: 2,
        workshopCount: 1,
        officeCount: 1,
        totalRegularHours: 240,
        totalWeekdayOvertimeHours: 20,
        totalWeekendOvertimeHours: 16,
        totalHolidayOvertimeHours: 8,
        totalOvertimeHours: 44,
        totalNightAllowanceCount: 5,
        totalNightAllowanceMissCount: 1,
        totalLeaveCount: 1,
        totalBukaCount: 2,
        totalAbsentDays: 1,
        totalAnomalyDays: 1,
      },
      employees: [
        {
          userid: 'u1',
          employeeCode: '003911',
          name: '张三',
          dept: '模压部',
          groupid: 33,
          groupName: '生产车间',
          financeGroup: '时薪',
          profileRemark: '',
          calcMode: '车间工时',
          shouldAttendDays: 21,
          regularDays: 20,
          weekendOvertimeDays: 2,
          totalAttendDays: 22,
          attDays: 22,
          dayShiftDays: 16,
          nightShiftDays: 6,
          midShiftDays: 0,
          regularHours: 160,
          weekdayOvertimeHours: 20,
          weekendOvertimeHours: 16,
          holidayOvertimeHours: 0,
          overtimeHours: 36,
          rawStayHours: 196,
          nightAllowanceCount: 5,
          nightAllowanceMissCount: 1,
          lateCount: 2,
          lateMinutes: 18,
          late1to10Count: 1,
          lateOver10Count: 1,
          earlyCount: 1,
          earlyMinutes: 5,
          early1to10Count: 1,
          earlyOver10Count: 0,
          personalLeaveHours: 4,
          sickLeaveHours: 0,
          unpaidLeaveSummary: '事假4h',
          unpaidLeaveHours: 4,
          paidLeaveSummary: '',
          paidLeaveHours: 0,
          leaveSummary: '事假4h',
          leaveHours: 4,
          absentDays: 0,
          bukaCount: 2,
          anomalyDays: 1,
        },
        {
          userid: 'u2',
          employeeCode: '001206',
          name: '李四',
          dept: '财务部',
          groupid: 22,
          groupName: '办公室不加班',
          financeGroup: '月薪',
          profileRemark: '',
          calcMode: '企微规则',
          shouldAttendDays: 25,
          regularDays: 10,
          weekendOvertimeDays: 0,
          totalAttendDays: 10,
          attDays: 10,
          dayShiftDays: 10,
          nightShiftDays: 0,
          midShiftDays: 0,
          regularHours: 80,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 8,
          overtimeHours: 8,
          rawStayHours: 80,
          nightAllowanceCount: 0,
          nightAllowanceMissCount: 0,
          lateCount: 0,
          lateMinutes: 0,
          late1to10Count: 0,
          lateOver10Count: 0,
          earlyCount: 0,
          earlyMinutes: 0,
          early1to10Count: 0,
          earlyOver10Count: 0,
          personalLeaveHours: 0,
          sickLeaveHours: 8,
          unpaidLeaveSummary: '病假8h',
          unpaidLeaveHours: 8,
          paidLeaveSummary: '年假8h',
          paidLeaveHours: 8,
          leaveSummary: '病假8h、年假8h',
          leaveHours: 16,
          absentDays: 1,
          bukaCount: 0,
          anomalyDays: 0,
        },
      ],
      dailyDetails: [],
      anomalies: [],
    }

    const wb = buildWecomAttendanceWorkbook(report)
    expect(wb.SheetNames).toEqual(['全厂考勤汇总', '每日考勤明细', '漏卡与异常待核'])

    const ws1 = wb.Sheets['全厂考勤汇总']
    const aoa1 = XLSX.utils.sheet_to_json(ws1, { header: 1 })
    expect(aoa1[0][0]).toBe('示例企业有限公司 2026-11月份 出勤汇总表')
    expect(ws1['!merges']).toEqual([{ s: { r: 0, c: 0 }, e: { r: 0, c: 26 } }])
    expect(aoa1[1]).toHaveLength(27)
    expect(aoa1[1][1]).toBe('工号')
    expect(aoa1[1][4]).toBe('财务分组')
    expect(aoa1[1][11]).toBe('平时加班(h)')
    expect(aoa1[1][12]).toBe('周末加班(h)')
    expect(aoa1[1][13]).toBe('法定节假日加班(h)')
    expect(aoa1[1][23]).toBe('旷工(天)')
    expect(aoa1[1][25]).toBe('待核漏卡(天)')

    const totalRow = aoa1[4]
    expect(totalRow[0]).toBe('合计')
    expect(totalRow[7]).toBe(30) // regularDays 20 + 10
    expect(totalRow[8]).toBe(2) // weekendOvertimeDays 2 + 0
    expect(totalRow[9]).toBe(32) // totalAttendDays
    expect(totalRow[11]).toBe(20) // weekdayOvertimeHours
    expect(totalRow[12]).toBe(16) // weekendOvertimeHours
    expect(totalRow[13]).toBe(8) // holidayOvertimeHours
    expect(totalRow[20]).toBe(4) // personalLeaveHours
    expect(totalRow[21]).toBe(8) // sickLeaveHours
    expect(totalRow[22]).toBe(8) // paidLeaveHours
    expect(totalRow[23]).toBe(1) // absentDays
    expect(totalRow[25]).toBe(1) // anomalyDays
  })

  it('builds office day punch details, missingSlotsText, noon reconciliation, and fallback punchesText', () => {
    const ymd = '2026-11-26'

    // 1. Out-of-order raw punches with late, location anomaly, and 2 missing slots
    const mixed = buildOfficeDayPunchDetails({
      ymd,
      rawPunches: [
        { checkin_type: '下班打卡', exception_type: '地点异常', checkin_time: ts(ymd, '17:32:10'), sch_checkin_time: ts(ymd, '17:30:00'), notes: '外出拜访' },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '08:12:05'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '12:00:00'), sch_checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(mixed.missingSlotsText).toBe('12:00下班缺卡、13:30上班缺卡')
    expect(mixed.punchesText).toBe('08:12:05 / 17:32:10')
    expect(mixed.allPunches.map((p) => [p.schTime, p.time, p.status, p.label])).toEqual([
      ['08:00', '08:12:05', 'late', '迟到'],
      ['12:00', '', 'missing', '缺卡'],
      ['13:30', '', 'missing', '缺卡'],
      ['17:30', '17:32:10', 'anomaly', '地点异常'],
    ])
    expect(mixed.allPunches[3].note).toBe('外出拜访')

    // 2. Noon early punch reconciled (unpatched 13:30 missing cleared)
    const reconciled = buildOfficeDayPunchDetails({
      ymd,
      noonReconciled: true,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:52:03'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:26:40'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:33:46'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(reconciled.missingSlotsText).toBe('')
    expect(reconciled.punchesText).toBe('07:52:03 / 12:26:40 / 17:33:46')
    expect(reconciled.allPunches[1].note).toContain('12:15~12:44已校准')
    expect(reconciled.allPunches[2]).toMatchObject({
      schTime: '13:30',
      time: '',
      status: 'normal',
      label: '已校准',
    })
    expect(reconciled.allPunches[2].note).toContain('自动校准')

    // 3. Fallback when rawPunches is empty
    const fallback = buildOfficeDayPunchDetails({
      ymd,
      rawPunches: [],
      fallbackEarliest: '07:58:00',
      fallbackLatest: '17:35:00',
    })
    expect(fallback.allPunches).toEqual([])
    expect(fallback.missingSlotsText).toBe('')
    expect(fallback.punchesText).toBe('07:58:00 ~ 17:35:00')
  })

  it('populates workshop allPunches (with next-day prefix) and missingSlotsText, and exports missingSlotsText in Sheet 2 & 3', () => {
    const singlePunch = analyzeWorkshopShift(33, [ts('2026-11-09', '07:55:00')], { financeGroup: '时薪' })
    expect(singlePunch.missingSlotsText).toBe('仅1次打卡(缺配对下班/上班卡)')
    expect(singlePunch.allPunches).toEqual([
      { time: '07:55:00', schTime: '', checkinType: '打卡', status: 'normal', label: '正常', note: '' },
    ])

    const nightShift = analyzeWorkshopShift(33, [ts('2026-11-09', '19:48:00'), ts('2026-11-10', '07:05:00')], {
      financeGroup: '时薪',
    })
    expect(nightShift.missingSlotsText).toBe('')
    expect(nightShift.allPunches).toEqual([
      { time: '19:48:00', schTime: '', checkinType: '打卡', status: 'normal', label: '正常', note: '' },
      { time: '次07:05:00', schTime: '', checkinType: '打卡', status: 'normal', label: '正常', note: '' },
    ])

    const anomalyRow = {
      userid: 'u2',
      employeeCode: '001206',
      name: '李四',
      dept: '财务部',
      groupid: 22,
      groupName: '办公室不加班',
      financeGroup: '月薪',
      calcMode: '企微规则',
      date: '2026-11-26',
      shiftType: '固定班',
      punchCount: 3,
      punchesText: '07:55:12 / 12:05:33 / 17:32:10',
      missingSlotsText: '13:30上班缺卡',
      allPunches: [],
      rawHours: 5,
      regularHours: 5,
      weekdayOvertimeHours: 0,
      weekendOvertimeHours: 0,
      holidayOvertimeHours: 0,
      overtimeHours: 0,
      lateMinutes: 0,
      earlyMinutes: 0,
      absentDays: 0,
      nightAllowance: 0,
      nightAllowanceNote: '',
      leaveText: '',
      status: '缺卡1次',
    }
    const wb = buildWecomAttendanceWorkbook({
      meta: { startDate: '2026-11-01', endDate: '2026-11-30', scope: 'all', generatedAt: '2026-11-27T00:00:00Z', totalEmployees: 0 },
      summary: {
        employeeCount: 0, workshopCount: 0, officeCount: 0,
        totalRegularHours: 0, totalWeekdayOvertimeHours: 0, totalWeekendOvertimeHours: 0,
        totalHolidayOvertimeHours: 0, totalOvertimeHours: 0, totalNightAllowanceCount: 0,
        totalNightAllowanceMissCount: 0, totalLeaveCount: 0, totalBukaCount: 0,
        totalAbsentDays: 0, totalAnomalyDays: 1,
      },
      employees: [],
      dailyDetails: [anomalyRow],
      anomalies: [anomalyRow],
    })

    const aoa2 = XLSX.utils.sheet_to_json(wb.Sheets['每日考勤明细'], { header: 1 })
    const s2MissIdx = aoa2[0].indexOf('漏卡明细')
    expect(s2MissIdx).toBeGreaterThan(-1)
    expect(aoa2[1][s2MissIdx]).toBe('13:30上班缺卡')

    const aoa3 = XLSX.utils.sheet_to_json(wb.Sheets['漏卡与异常待核'], { header: 1 })
    const s3MissIdx = aoa3[0].indexOf('漏卡明细')
    expect(s3MissIdx).toBeGreaterThan(-1)
    expect(aoa3[1][s3MissIdx]).toBe('13:30上班缺卡')
  })

  it('credits 出差/外出 as regular duty hours, clears 缺卡/旷工, and excludes them from leaveHours', () => {
    const trip24h = formatSpItemDuration({ type: 3, name: '出差', count: 1, duration: 24 * 3600, time_type: 1 })
    expect(trip24h.isTripOrOut).toBe(true)
    expect(trip24h.isLeave).toBe(false)
    expect(trip24h.hours).toBe(0)
    expect(trip24h.tripOutHours).toBe(24)

    const out3h = formatSpItemDuration({ type: 4, name: '外出', count: 1, duration: 3 * 3600, time_type: 1 })
    expect(out3h.isTripOrOut).toBe(true)
    expect(out3h.isLeave).toBe(false)
    expect(out3h.tripOutHours).toBe(3)

    const trip1d = formatSpItemDuration({ type: 3, name: '出差', count: 1, duration: 86400, time_type: 0 }, 8)
    expect(trip1d.isTripOrOut).toBe(true)
    expect(trip1d.isLeave).toBe(false)
    expect(trip1d.tripOutHours).toBe(8)

    // Full-day business trip with 0 punches -> capped at 8h regular, clears 旷工/缺卡
    const fullTrip = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 0,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [
        { exception: 3, count: 4 },
        { exception: 4, count: 1, duration: 8 * 3600 },
      ],
      tripOutHours: trip24h.tripOutHours,
    })
    expect(fullTrip.regH).toBe(8)
    expect(fullTrip.tripOutCovered).toBe(true)
    expect(formatOfficeExceptions(fullTrip.exceptionInfos).status).toBe('正常')

    // Partial 外出 3h + 5h worked -> 8h regular, clears missing punch, keeps genuine morning late
    const partialOut = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 2,
      rawWorkH: 5,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [
        { exception: 1, count: 1, duration: 10 * 60 },
        { exception: 3, count: 2 },
      ],
      tripOutHours: out3h.tripOutHours,
    })
    expect(partialOut.regH).toBe(8)
    expect(formatOfficeExceptions(partialOut.exceptionInfos).status).toBe('迟到10分')

    const ymd = '2026-11-12'
    const tripPunches = buildOfficeDayPunchDetails({
      ymd,
      tripOutCovered: true,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '17:30:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(tripPunches.missingSlotsText).toBe('')
    expect(tripPunches.allPunches[1]).toMatchObject({ status: 'normal', label: '出差/外出' })
  })

  it('prevents workshop consecutive night-shift mis-pairing without breaking genuine 2-punch day shifts', () => {
    // Orphaned 08:08 morning exit followed by consecutive night shifts (19:45 -> 23:27 -> next 08:08)
    const nightShifts = clusterWorkshopShifts([
      ts('2026-11-10', '08:08:12'),
      ts('2026-11-10', '19:45:03'),
      ts('2026-11-10', '23:27:19'),
      ts('2026-11-11', '08:08:45'),
      ts('2026-11-11', '19:46:10'),
      ts('2026-11-11', '23:25:00'),
      ts('2026-11-12', '08:05:30'),
    ], '2026-11-01')
    expect(nightShifts).toHaveLength(3)
    expect(nightShifts[0]).toHaveLength(1) // orphaned 08:08 exit
    expect(nightShifts[1]).toHaveLength(3) // 19:45 -> 23:27 -> next 08:08
    expect(nightShifts[2]).toHaveLength(3) // 19:46 -> 23:25 -> next 08:05

    const n1 = analyzeWorkshopShift(33, nightShifts[1], { financeGroup: '时薪' })
    expect(n1.shiftType).toBe('夜班')
    expect(n1.status).toBe('正常')
    expect(n1.nightAllowance).toBe(1)

    // Genuine 2-punch day shifts (07:20 -> 19:30, next day 07:25 -> 19:30) must NOT be split
    const dayShifts = clusterWorkshopShifts([
      ts('2026-11-10', '07:20:00'),
      ts('2026-11-10', '19:30:00'),
      ts('2026-11-11', '07:25:00'),
      ts('2026-11-11', '19:30:00'),
    ], '2026-11-01')
    expect(dayShifts).toHaveLength(2)
    expect(dayShifts[0]).toHaveLength(2)
    expect(dayShifts[1]).toHaveLength(2)
    expect(analyzeWorkshopShift(33, dayShifts[0], { financeGroup: '时薪' }).shiftType).toBe('白班')
  })

  it('zeros weekday OT for 月薪 and 月薪11小时 in office mode while keeping 月薪加班 weekday OT and weekend OT', () => {
    const base = {
      empGroupId: 24,
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 4,
      rawWorkH: 8,
      stdWorkH: 8,
      otWorkSec: 2 * 3600,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 2 * 3600,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
    }
    expect(resolveOfficeDayCalculation({ ...base, financeGroup: '月薪' }).workdayOtH).toBe(0)
    expect(resolveOfficeDayCalculation({ ...base, financeGroup: '月薪11小时' }).workdayOtH).toBe(0)
    expect(resolveOfficeDayCalculation({ ...base, financeGroup: '月薪加班' }).workdayOtH).toBe(2)

    // Weekend OT is still preserved for 月薪
    const wknd = resolveOfficeDayCalculation({
      ...base,
      financeGroup: '月薪',
      dayType: 1,
      otWorkSec: 0,
      otRestSec: 4 * 3600,
      otDurationSec: 4 * 3600,
    })
    expect(wknd.weekendOtH).toBe(4)
  })

  it('awards night allowance for qualified guard night shifts (groupid=31) and canteen supper shifts (groupid=27)', () => {
    // Guard night shift 19:02 -> next 07:30 (12h >= 8h) -> nightAllowance = 1
    const guardNight = analyzeGuardShift([
      ts('2026-11-09', '19:02:00'),
      ts('2026-11-10', '07:30:00'),
    ])
    expect(guardNight.shiftType).toBe('保安夜班')
    expect(guardNight.nightAllowance).toBe(1)
    expect(guardNight.nightAllowanceNote).toBe('保安夜班达标')

    // Guard day shift 07:16 -> 19:30 -> nightAllowance = 0
    const guardDay = analyzeGuardShift([
      ts('2026-11-09', '07:16:00'),
      ts('2026-11-09', '19:30:00'),
    ])
    expect(guardDay.shiftType).toBe('保安白班')
    expect(guardDay.nightAllowance).toBe(0)

    // Guard single-punch night shift -> nightAllowance = 0
    const guardSingle = analyzeGuardShift([ts('2026-11-09', '19:10:00')])
    expect(guardSingle.nightAllowance).toBe(0)

    // Canteen supper (groupid=27) workday with regH >= 11 -> nightAllowance = 1
    const supperOk = resolveOfficeDayCalculation({
      empGroupId: 27,
      financeGroup: '月薪',
      dayDivisor: 11.5,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 4,
      rawWorkH: 11.5,
      stdWorkH: 11.5,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
    })
    expect(supperOk.nightAllowance).toBe(1)
    expect(supperOk.nightAllowanceNote).toBe('食堂夜宵达标')

    // Canteen supper with regH < 11 -> nightAllowance = 0
    const supperShort = resolveOfficeDayCalculation({
      empGroupId: 27,
      financeGroup: '月薪',
      dayDivisor: 11.5,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 2,
      rawWorkH: 10,
      stdWorkH: 11.5,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
    })
    expect(supperShort.nightAllowance).toBe(0)
  })

  it('prevents guard day-shift-to-night-shift flip when initial punch is an orphaned >=19:26 evening exit', () => {
    // Day-shift guard added mid-month on Dec 3 afternoon: first punch is Dec 3 19:30:21 (day exit)
    const dayGuardShifts = clusterGuardShifts([
      ts('2026-12-03', '19:30:21'),
      ts('2026-12-04', '07:21:58'),
      ts('2026-12-04', '19:32:34'),
      ts('2026-12-05', '07:22:56'),
      ts('2026-12-05', '19:30:17'),
    ], '2026-12-01')
    expect(dayGuardShifts).toHaveLength(2)
    const d1 = analyzeGuardShift(dayGuardShifts[0])
    const d2 = analyzeGuardShift(dayGuardShifts[1])
    expect(d1.shiftType).toBe('保安白班')
    expect(d1.regularHours).toBe(12)
    expect(d1.nightAllowance).toBe(0)
    expect(d2.shiftType).toBe('保安白班')
    expect(d2.nightAllowance).toBe(0)

    // Genuine night-shift guard starting Dec 3 19:07:45 -> 07:30:37 must remain night shifts
    const nightGuardShifts = clusterGuardShifts([
      ts('2026-12-03', '19:07:45'),
      ts('2026-12-04', '07:30:37'),
      ts('2026-12-04', '19:12:40'),
      ts('2026-12-05', '07:30:04'),
    ], '2026-12-01')
    expect(nightGuardShifts).toHaveLength(2)
    expect(analyzeGuardShift(nightGuardShifts[0]).shiftType).toBe('保安夜班')
    expect(analyzeGuardShift(nightGuardShifts[0]).nightAllowance).toBe(1)
    expect(analyzeGuardShift(nightGuardShifts[1]).shiftType).toBe('保安夜班')
    expect(analyzeGuardShift(nightGuardShifts[1]).nightAllowance).toBe(1)
  })

  it('supports 07:00-19:00 early workshop shift (11h) without inflating normal 08:00 shifts', () => {
    // Early shift 06:58 -> 19:01 = 12h - 1h meal = 11h
    const earlyHourly = analyzeWorkshopShift(33, [ts('2026-11-09', '06:58:00'), ts('2026-11-09', '19:01:00')], {
      financeGroup: '时薪',
    })
    expect(earlyHourly.regularHours).toBe(8)
    expect(earlyHourly.weekdayOvertimeHours).toBe(3)
    expect(earlyHourly.lateMinutes).toBe(0)

    const earlyMonthly = analyzeWorkshopShift(32, [ts('2026-11-09', '06:58:00'), ts('2026-11-09', '19:01:00')], {
      financeGroup: '月薪11小时',
    })
    expect(earlyMonthly.regularHours).toBe(11)
    expect(earlyMonthly.weekdayOvertimeHours).toBe(0)

    // Normal 08:00 shift arriving 07:45 -> 19:30 still clamps to 08:00 (11.5h - 1h meal = 10.5h)
    const normalHourly = analyzeWorkshopShift(33, [ts('2026-11-09', '07:45:00'), ts('2026-11-09', '19:30:00')], {
      financeGroup: '时薪',
    })
    expect(normalHourly.regularHours).toBe(8)
    expect(normalHourly.weekdayOvertimeHours).toBe(2.5)
  })

  it('credits paid annual leave (年假) into regular hours while keeping 事假/病假 unpaid', () => {
    const annual = formatSpItemDuration({ type: 1, name: '年假', count: 1, duration: 8 * 3600, time_type: 1 })
    expect(annual.isLeave).toBe(true)
    expect(annual.isUnpaid).toBe(false)
    expect(annual.isAnnualLeave).toBe(true)
    expect(annual.hours).toBe(8)

    const personal = formatSpItemDuration({ type: 1, name: '事假', count: 1, duration: 8 * 3600, time_type: 1 })
    expect(personal.isUnpaid).toBe(true)
    expect(personal.isAnnualLeave).toBe(false)

    const dayCalc = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 0,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [{ exception: 4, count: 1, duration: 8 * 3600 }],
      tripOutHours: 0,
      annualLeaveHours: annual.hours,
    })
    expect(dayCalc.regH).toBe(8)
    expect(dayCalc.tripOutCovered).toBe(true)
    expect(formatOfficeExceptions(dayCalc.exceptionInfos).status).toBe('正常')
  })

  it('applies 时薪调周末 (applyHourlyWeekendSwap) per HR 11h->8h+3h rule and respects swapWeekend toggle', () => {
    // 1d deficit (160h vs 168h) + 11h weekend OT -> 168h reg + 3h wkday OT + 0h wknd OT
    const s1 = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 21,
      regularHours: 160,
      weekdayOvertimeHours: 20,
      weekendOvertimeHours: 11,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(s1).toEqual({ regularHours: 168, weekdayOvertimeHours: 23, weekendOvertimeHours: 0, swappedHours: 11 })

    // 1d deficit + 22h weekend OT (2 weekend shifts) -> 168h reg + 3h wkday OT + 11h wknd OT remaining
    const s2 = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 21,
      regularHours: 160,
      weekdayOvertimeHours: 20,
      weekendOvertimeHours: 22,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(s2).toEqual({ regularHours: 168, weekdayOvertimeHours: 23, weekendOvertimeHours: 11, swappedHours: 11 })

    // 0.5d deficit (164h) + 11h weekend OT -> 168h reg + 1.5h wkday OT + 5.5h wknd OT
    const s3 = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 21,
      regularHours: 164,
      weekdayOvertimeHours: 10,
      weekendOvertimeHours: 11,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(s3).toEqual({ regularHours: 168, weekdayOvertimeHours: 11.5, weekendOvertimeHours: 5.5, swappedHours: 5.5 })

    // Toggle off -> unchanged
    const off = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 21,
      regularHours: 160,
      weekdayOvertimeHours: 20,
      weekendOvertimeHours: 11,
      dayDivisor: 8,
      swapWeekend: false,
    })
    expect(off).toEqual({ regularHours: 160, weekdayOvertimeHours: 20, weekendOvertimeHours: 11, swappedHours: 0 })

    // Non-hourly group -> unchanged
    const piece = applyHourlyWeekendSwap({
      financeGroup: '计件',
      shouldAttendDays: 21,
      regularHours: 160,
      weekdayOvertimeHours: 20,
      weekendOvertimeHours: 11,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(piece.swappedHours).toBe(0)
  })

  it('persists isExempt in upsertWecomAttendanceProfile', async () => {
    const prevRuntimeConfig = globalThis.useRuntimeConfig
    globalThis.useRuntimeConfig = () => ({})
    try {
      const calls = []
      const fakePool = {
        query: async (sqlOrOpts, params) => {
          calls.push({ sql: typeof sqlOrOpts === 'string' ? sqlOrOpts : sqlOrOpts.sql, params })
          return [{}]
        },
      }
      await upsertWecomAttendanceProfile(fakePool, {
        userid: 'test_exempt_user',
        employeeCode: '000001',
        employeeName: '示例员工',
        financeGroup: '月薪',
        isExempt: true,
        remark: '免打卡测试',
        updatedBy: 'admin',
      })
      expect(calls).toHaveLength(1)
      expect(calls[0].sql).toContain('is_exempt')
      expect(calls[0].params).toEqual(['test_exempt_user', '000001', '示例员工', '月薪', 1, '免打卡测试', 'admin'])
    } finally {
      globalThis.useRuntimeConfig = prevRuntimeConfig
    }
  })

  it('auto-detects temporary off-Saturdays for office 6-day groups without triggering on normal Saturdays or weekdays', () => {
    const satOff = '2026-12-05' // Saturday
    const fri = '2026-12-04' // Friday
    const satNormal = '2026-12-12' // Saturday
    const makeupSat = '2026-10-10' // Makeup workday Saturday

    const makeDay = (ymd, checkinCount, hasLeave = false) => ({
      base_info: { date: ts(ymd, '00:00:00'), day_type: 0 },
      summary_info: { checkin_count: checkinCount },
      sp_items: hasLeave ? [{ type: 1, name: '事假', count: 1, duration: 28800, time_type: 1 }] : [],
    })

    const officeEmployees = [
      { userid: 'u1', groupid: 22, isExempt: false },
      { userid: 'u2', groupid: 22, isExempt: false },
      { userid: 'u3', groupid: 24, isExempt: false },
      { userid: 'u4', groupid: 24, isExempt: false },
      { userid: 'u5', groupid: 28, isExempt: false },
      { userid: 'u6', groupid: 26, isExempt: false }, // kitchen 7-day -> ignored
      { userid: 'u7', groupid: 22, isExempt: true }, // exempt -> ignored
    ]

    const daydataByUser = new Map([
      // satOff: 2/5 office 6-day staff have 0 punches & no leave (40% >= 25%) -> triggers!
      // fri: 3/5 have 0 punches -> weekday, must NOT trigger!
      // satNormal: 0/5 no-punch (u2 has leave approval) -> must NOT trigger!
      // makeupSat: 4/5 have 0 punches -> makeup workday, must NOT trigger!
      ['u1', [makeDay(satOff, 0), makeDay(fri, 0), makeDay(satNormal, 4), makeDay(makeupSat, 0)]],
      ['u2', [makeDay(satOff, 0), makeDay(fri, 0), makeDay(satNormal, 0, true), makeDay(makeupSat, 0)]],
      ['u3', [makeDay(satOff, 4), makeDay(fri, 0), makeDay(satNormal, 4), makeDay(makeupSat, 0)]],
      ['u4', [makeDay(satOff, 4), makeDay(fri, 4), makeDay(satNormal, 4), makeDay(makeupSat, 0)]],
      ['u5', [makeDay(satOff, 4), makeDay(fri, 4), makeDay(satNormal, 4), makeDay(makeupSat, 4)]],
      ['u6', [makeDay(satOff, 0), makeDay(satNormal, 0)]],
      ['u7', [makeDay(satOff, 0), makeDay(satNormal, 0)]],
    ])

    const detected = detectTemporaryOffSaturdays({
      startDate: '2026-10-01',
      endDate: '2026-12-31',
      officeEmployees,
      daydataByUser,
    })

    expect(detected.has(satOff)).toBe(true)
    expect(detected.has(fri)).toBe(false)
    expect(detected.has(satNormal)).toBe(false)
    expect(detected.has(makeupSat)).toBe(false)
  })

  it('hydrates archived departed staff from archive tables and degrades gracefully when tables are missing', async () => {
    const prevRuntimeConfig = globalThis.useRuntimeConfig
    globalThis.useRuntimeConfig = () => ({})
    try {
      // 1. Missing table -> returns [] without throwing
      const missingTablePool = {
        query: async () => {
          const err = new Error('Table does not exist')
          err.code = 'ER_NO_SUCH_TABLE'
          throw err
        },
      }
      const empty = await loadArchivedDepartedAttendance(missingTablePool, {
        startDate: '2026-12-01',
        endDate: '2026-12-07',
        excludeUserIds: new Set(['active_u1']),
      })
      expect(empty).toEqual([])

      // 2. Populated archive tables -> excludes active users, hydrates departed user + punches
      const punch1 = ts('2026-12-02', '07:55:00')
      const punch2 = ts('2026-12-02', '20:05:00')
      const archivePool = {
        query: async (sqlOrOpts) => {
          const sql = typeof sqlOrOpts === 'string' ? sqlOrOpts : sqlOrOpts.sql
          if (sql.includes('tk_wecom_attendance_daily_archive')) {
            return [[
              {
                userid: 'active_u1',
                work_date: '2026-12-02',
                groupid: 33,
                group_name: '生产车间',
                employee_name: '示例在职员工',
                dept: '生产部',
                daydata_json: JSON.stringify({ base_info: { acctid: 'active_u1', date: ts('2026-12-02', '00:00:00') } }),
              },
              {
                userid: 'departed_u2',
                work_date: '2026-12-02',
                groupid: 33,
                group_name: '生产车间',
                employee_name: '示例离职员工',
                dept: '生产部',
                daydata_json: JSON.stringify({ base_info: { acctid: 'departed_u2', date: ts('2026-12-02', '00:00:00') } }),
              },
            ]]
          }
          return [[
            {
              userid: 'departed_u2',
              checkin_time: punch1,
              work_date: '2026-12-02',
              checkin_type: '上班打卡',
              exception_type: '',
              sch_checkin_time: punch1,
              notes: '考勤机自动同步',
            },
            {
              userid: 'departed_u2',
              checkin_time: punch2,
              work_date: '2026-12-02',
              checkin_type: '下班打卡',
              exception_type: '',
              sch_checkin_time: punch2,
              notes: '考勤机自动同步',
            },
          ]]
        },
      }

      const departed = await loadArchivedDepartedAttendance(archivePool, {
        startDate: '2026-12-01',
        endDate: '2026-12-07',
        excludeUserIds: new Set(['active_u1']),
      })
      expect(departed).toHaveLength(1)
      expect(departed[0].userid).toBe('departed_u2')
      expect(departed[0].employeeName).toBe('示例离职员工')
      expect(departed[0].daydata).toHaveLength(1)
      expect(departed[0].wsPunches).toEqual([punch1, punch2])
      expect(departed[0].officeRawByDate.get('2026-12-02')).toHaveLength(2)

      // Departed hourly employee skips weekend swap (swapWeekend=false when isArchivedDeparted=true)
      const noSwap = applyHourlyWeekendSwap({
        financeGroup: '时薪',
        shouldAttendDays: 21,
        regularHours: 80,
        weekdayOvertimeHours: 10,
        weekendOvertimeHours: 11,
        dayDivisor: 8,
        swapWeekend: false,
      })
      expect(noSwap.weekendOvertimeHours).toBe(11)
      expect(noSwap.swappedHours).toBe(0)
    } finally {
      globalThis.useRuntimeConfig = prevRuntimeConfig
    }
  })

  it('aligns 月薪9.5小时 divisor to 8h to match 8h regular-hour cap', () => {
    expect(resolveDayDivisor('月薪9.5小时', 28)).toBe(8)
    expect(resolveDayDivisor('月薪9.5小时', 22)).toBe(8)
    expect(resolveDayDivisor('月薪11小时', 32)).toBe(11)
    expect(resolveDayDivisor('月薪', 30)).toBe(12)
  })

  it('recovers office regular hours when 外出 + noon missing punches cause rawWorkH=0', () => {
    const ymd = '2026-11-20'
    const base = {
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 2,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [{ exception: 3, count: 2 }],
      tripOutHours: 3.2,
      ymd,
    }

    // Full-day punches 07:56~17:42 + 3.2h 外出 (missing noon punches) -> 8h regular
    const fullDayOut = resolveOfficeDayCalculation({
      ...base,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:56:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '12:00:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:42:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(fullDayOut.regH).toBe(8)
    expect(fullDayOut.tripOutCovered).toBe(true)
    expect(formatOfficeExceptions(fullDayOut.exceptionInfos).status).toBe('正常')

    // Full-day punches with 15m morning late (08:15~17:35) + 3.2h 外出 -> 7.75h (preserves lateness)
    const lateOut = resolveOfficeDayCalculation({
      ...base,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '08:15:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(lateOut.regH).toBe(7.75)

    // Morning-only punches (07:55~12:02) + 3.5h afternoon 外出 -> 4h + 3.5h = 7.5h
    const halfDayOut = resolveOfficeDayCalculation({
      ...base,
      tripOutHours: 3.5,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:02:00'), sch_checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(halfDayOut.regH).toBe(7.5)

    // Fallback to earliestSec/latestSec when rawPunches is empty
    const fallbackOut = resolveOfficeDayCalculation({
      ...base,
      rawPunches: [],
      earliestSec: 7 * 3600 + 58 * 60,
      latestSec: 17 * 3600 + 35 * 60,
    })
    expect(fallbackOut.regH).toBe(8)
  })

  it('caps daily totalAttendDays at 1.0 day for 时薪/计件 independently of weekend swap', () => {
    // 21 weekdays (8h each) + 4 weekend shifts (10.5h each = 42h) -> 25.00 days (not 26.25)
    const fullWithWknd = [
      ...Array.from({ length: 21 }, () => ({ regularHours: 8, weekendOvertimeHours: 0 })),
      ...Array.from({ length: 4 }, () => ({ regularHours: 0, weekendOvertimeHours: 10.5 })),
    ]
    expect(computeCappedTotalAttendDays(fullWithWknd, 8)).toBe(25)

    // 19 weekdays (8h each = 152h) + 1 weekend shift (11h):
    // applyHourlyWeekendSwap fills 11h into regularHours (163h -> 20.38 regularDays),
    // while capped totalAttendDays stays 19 + min(1, 11/8) = 20.00
    const swapped = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 21,
      regularHours: 152,
      weekdayOvertimeHours: 10,
      weekendOvertimeHours: 11,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(swapped.regularHours).toBe(163)
    const preSwapDaily = [
      ...Array.from({ length: 19 }, () => ({ regularHours: 8, weekendOvertimeHours: 0 })),
      { regularHours: 0, weekendOvertimeHours: 11 },
    ]
    expect(computeCappedTotalAttendDays(preSwapDaily, 8)).toBe(20)

    // Partial day (4h) counts as 0.50 day
    expect(computeCappedTotalAttendDays([{ regularHours: 4, weekendOvertimeHours: 0 }], 8)).toBe(0.5)
  })

  it('calibrates office half-day 5h->4h, caps gid=25/legacy >8h to 8h, and reconciles legacy full-day Saturday', () => {
    const ymd = '2026-11-14'
    const base = {
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 2,
      rawWorkH: 5,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
      ymd,
    }

    // 1. Morning-only punch (08:01~12:07) where WeCom returns 5h -> calibrated to 4h (0.50 day)
    const amOnly = resolveOfficeDayCalculation({
      ...base,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '08:01:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:07:00'), sch_checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(amOnly.regH).toBe(4)

    // 2. Half-day unpaid leave (事假 4h) where WeCom returns 5h -> calibrated to 4h
    const halfLeave = resolveOfficeDayCalculation({
      ...base,
      unpaidLeaveHours: 4,
    })
    expect(halfLeave.regH).toBe(4)

    // 3. Half-day absent (旷工 4h) where WeCom returns 5h -> calibrated to 4h
    const halfAbsent = resolveOfficeDayCalculation({
      ...base,
      exceptionInfos: [{ exception: 4, count: 1, duration: 4 * 3600 }],
    })
    expect(halfAbsent.regH).toBe(4)

    // 4. gid=25 free shift (stdWorkH=0, rawWorkH=9) -> capped at 8h
    const freeShift = resolveOfficeDayCalculation({
      ...base,
      empGroupId: 25,
      rawWorkH: 9,
      stdWorkH: 0,
    })
    expect(freeShift.regH).toBe(8)

    // 5. Legacy pre-11-17 day (e.g. stdWorkH=10, rawWorkH=10 for 8h office group) -> capped at 8h
    const legacy10h = resolveOfficeDayCalculation({
      ...base,
      empGroupId: 24,
      rawWorkH: 10,
      stdWorkH: 10,
    })
    expect(legacy10h.regH).toBe(8)

    // 6. Legacy group 18 Saturday (stdWorkH=3) with full-day punches 07:59~17:33 -> reconciled to 8h
    const satFull = reconcileOfficeLegacySixPunchRule({
      ymd: '2026-11-07',
      empGroupId: 22,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts('2026-11-07', '07:59:00'), sch_checkin_time: ts('2026-11-07', '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts('2026-11-07', '17:33:00'), sch_checkin_time: ts('2026-11-07', '12:00:00') },
      ],
      rawWorkH: 3,
      stdWorkH: 3,
    })
    expect(satFull.reconciled).toBe(true)
    expect(satFull.rawWorkH).toBe(8)
    expect(satFull.stdWorkH).toBe(8)

    // 7. Legacy group 18 Saturday (stdWorkH=3) with half-day punches only -> NOT overridden
    const satHalf = reconcileOfficeLegacySixPunchRule({
      ymd: '2026-11-07',
      empGroupId: 23,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts('2026-11-07', '07:59:00'), sch_checkin_time: ts('2026-11-07', '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts('2026-11-07', '12:02:00'), sch_checkin_time: ts('2026-11-07', '12:00:00') },
      ],
      rawWorkH: 3,
      stdWorkH: 3,
    })
    expect(satHalf.reconciled).toBe(false)
  })

  it('deducts only office public/median off-Saturdays for exempt staff without deducting all rotating Saturdays', () => {
    const sats = ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28']
    const makeDay = (ymd, checkinCount) => ({
      base_info: { date: ts(ymd, '00:00:00'), day_type: 0 },
      summary_info: { checkin_count: checkinCount },
      sp_items: [],
    })

    const officeEmployees = [
      { userid: 'emp_001', groupid: 22, isExempt: false },
      { userid: 'emp_002', groupid: 22, isExempt: false },
      { userid: 'emp_003', groupid: 22, isExempt: false },
      { userid: 'emp_004', groupid: 24, isExempt: false },
      { userid: 'emp_005', groupid: 22, isExempt: true },
    ]

    // Case A: Rotating Saturdays (each of 4 staff takes 1 different Saturday off -> all 4 in autoOffSaturdays)
    // Exempt staff should deduct 1 Saturday (median=1 -> 24 days), NOT all 4 (21 days)!
    const rotatingMap = new Map([
      ['emp_001', sats.map((d, i) => makeDay(d, i === 0 ? 0 : 4))],
      ['emp_002', sats.map((d, i) => makeDay(d, i === 1 ? 0 : 4))],
      ['emp_003', sats.map((d, i) => makeDay(d, i === 2 ? 0 : 4))],
      ['emp_004', sats.map((d, i) => makeDay(d, i === 3 ? 0 : 4))],
      ['emp_005', sats.map((d) => makeDay(d, 0))],
    ])
    const autoRotating = detectTemporaryOffSaturdays({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      officeEmployees,
      daydataByUser: rotatingMap,
    })
    expect(autoRotating.size).toBe(4)
    const exemptRotating = detectExemptOffSaturdays({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      officeEmployees,
      daydataByUser: rotatingMap,
      autoOffSaturdays: autoRotating,
    })
    expect(exemptRotating.size).toBe(1)

    // Case B: 1 company-wide public off-Saturday (11-14: 4/4 = 100% off) + 1 minor rotating Saturday (11-07: 1/4 = 25% off)
    const publicMap = new Map([
      ['emp_001', [makeDay(sats[0], 0), makeDay(sats[1], 0), makeDay(sats[2], 4), makeDay(sats[3], 4)]],
      ['emp_002', [makeDay(sats[0], 4), makeDay(sats[1], 0), makeDay(sats[2], 4), makeDay(sats[3], 4)]],
      ['emp_003', [makeDay(sats[0], 4), makeDay(sats[1], 0), makeDay(sats[2], 4), makeDay(sats[3], 4)]],
      ['emp_004', [makeDay(sats[0], 4), makeDay(sats[1], 0), makeDay(sats[2], 4), makeDay(sats[3], 4)]],
      ['emp_005', sats.map((d) => makeDay(d, 0))],
    ])
    const exemptPublic = detectExemptOffSaturdays({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      officeEmployees,
      daydataByUser: publicMap,
    })
    expect([...exemptPublic]).toEqual(['2026-11-14'])
  })

  it('merges guard night-shift patrol/handover punches (>4.5h gap) into one full 12h night shift', () => {
    // Night shift 19:05 -> 20:00 -> 03:00 (7h gap!) -> 05:08 -> 07:30, followed by next night 19:08 -> 07:30
    const patrolShifts = clusterGuardShifts([
      ts('2026-11-01', '19:05:00'),
      ts('2026-11-01', '20:00:00'),
      ts('2026-11-02', '03:00:00'),
      ts('2026-11-02', '05:08:00'),
      ts('2026-11-02', '07:30:00'),
      ts('2026-11-02', '19:08:00'),
      ts('2026-11-03', '07:30:00'),
    ], '2026-11-01')
    expect(patrolShifts).toHaveLength(2)
    expect(patrolShifts[0]).toHaveLength(5)
    expect(patrolShifts[1]).toHaveLength(2)

    const n1 = analyzeGuardShift(patrolShifts[0])
    expect(n1.shiftType).toBe('保安夜班')
    expect(n1.regularHours).toBe(12)
    expect(n1.nightAllowance).toBe(1)
  })

  it('rounds gid=23 regularDays per day and emits warnings for active groupid=18 staff with real punches', () => {
    // 1. gid=23: 21 weekdays (8h) + 3 half-Saturdays (3h each: 3/8=0.375 -> 0.38 * 3 = 1.14) => 22.14
    const dailyHrs = [...Array.from({ length: 21 }, () => 8), 3, 3, 3]
    expect(computeOfficeRegularDays(dailyHrs, 8, 23)).toBe(22.14)
    expect(computeOfficeRegularDays(dailyHrs, 8, 22)).toBe(22.13)

    // 2. groupid=18 active staff warning records
    const candidates = [
      {
        userid: 'emp_fallback_01',
        employeeCode: 'T001',
        name: '测试员工A',
        dept: '行政部',
        groupid: 18,
        groupName: '通用',
        financeGroup: '月薪',
        profileRemark: '',
      },
      {
        userid: 'emp_fallback_02',
        employeeCode: 'T002',
        name: '测试员工B',
        dept: '行政部',
        groupid: 18,
        groupName: '通用',
        financeGroup: '月薪',
        profileRemark: '',
      },
    ]
    const punchesByUser = new Map([
      ['emp_fallback_01', [
        ts('2026-11-02', '07:55:00'),
        ts('2026-11-02', '17:35:00'),
        ts('2026-11-03', '07:58:00'),
        ts('2026-11-03', '17:32:00'),
      ]],
      ['emp_fallback_02', []], // 0 punches -> should not emit warning
    ])

    const { employees, anomalies } = buildFallbackGroupWarningRecords({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      candidates,
      punchesByUser,
    })
    expect(employees).toHaveLength(1)
    expect(employees[0].userid).toBe('emp_fallback_01')
    expect(employees[0].anomalyDays).toBe(2)
    expect(employees[0].profileRemark).toContain('默认通用组(18)')
    expect(employees[0].profileRemark).toContain('2天4次')

    expect(anomalies).toHaveLength(1)
    expect(anomalies[0].userid).toBe('emp_fallback_01')
    expect(anomalies[0].status).toBe('考勤组未配置(默认18组)')
    expect(anomalies[0].missingSlotsText).toContain('请HR调整企微考勤组')
    expect(anomalies[0].date).toBe('2026-11-03')
  })

  it('resolves groupid=18 fallback candidates via party_id=["1"] without misclassifying other groups under scope="office"', () => {
    const groups = [
      { groupid: 18, groupname: '通用', range: { party_id: ['1'], userid: [], tagid: [] } },
      { groupid: 22, groupname: '办公室', range: { userid: ['emp_office_01'] } },
      { groupid: 31, groupname: '保安', range: { userid: ['emp_guard_01'] } },
      { groupid: 33, groupname: '生产车间', range: { userid: ['emp_ws_01'] } },
    ]
    const userMap = new Map([
      ['emp_office_01', { name: '测试员工甲', dept: '财务部', deptIds: [1, 10], active: true }],
      ['emp_guard_01', { name: '测试员工乙', dept: '安保部', deptIds: [1, 11], active: true }],
      ['emp_ws_01', { name: '测试员工丙', dept: '生产部', deptIds: [1, 12], active: true }],
      ['emp_unassigned_01', { name: '测试员工丁', dept: '销售部', deptIds: [1, 13], active: true }],
      ['emp_inactive_01', { name: '测试离职员', dept: '销售部', deptIds: [1, 13], active: false }],
    ])
    const profileMap = new Map()

    // scope='all': only active unassigned user enters fallbackCandidates
    const allCands = resolveFallbackGroupCandidates({ groups, userMap, profileMap, scope: 'all' })
    expect(allCands.map((c) => c.userid)).toEqual(['emp_unassigned_01'])
    expect(allCands[0].groupid).toBe(18)

    // scope='office': workshop & guard users are STILL excluded (not mistaken for group 18)
    const officeCands = resolveFallbackGroupCandidates({ groups, userMap, profileMap, scope: 'office' })
    expect(officeCands.map((c) => c.userid)).toEqual(['emp_unassigned_01'])

    // scope='workshop': returns empty
    expect(resolveFallbackGroupCandidates({ groups, userMap, profileMap, scope: 'workshop' })).toEqual([])

    // Specific non-root partyid=['20'] matches only dept 20
    const scopedGroups = [
      { groupid: 18, groupname: '通用', range: { partyid: ['20'], userid: [] } },
    ]
    const deptUserMap = new Map([
      ['emp_d20', { name: '测试员工戊', dept: '测试部A', deptIds: [20], active: true }],
      ['emp_d30', { name: '测试员工己', dept: '测试部B', deptIds: [30], active: true }],
    ])
    const deptCands = resolveFallbackGroupCandidates({ groups: scopedGroups, userMap: deptUserMap, profileMap, scope: 'all' })
    expect(deptCands.map((c) => c.userid)).toEqual(['emp_d20'])
  })

  it('skips 0.5h supper deduction for workshop night shifts starting >=23:30 while keeping normal 19:50 night shift supper deduction (A1)', () => {
    // Late-start night shift 23:46 -> next 08:01 (8.25h): started after 23:30 supper window -> 0h meal deduct -> 8.0h regular
    const lateNight1 = analyzeWorkshopShift(33, [ts('2026-11-09', '23:46:00'), ts('2026-11-10', '08:01:00')], {
      financeGroup: '时薪',
    })
    expect(lateNight1.shiftType).toBe('夜班')
    expect(lateNight1.rawHours).toBe(8.25)
    expect(lateNight1.regularHours).toBe(8)
    expect(lateNight1.weekdayOvertimeHours).toBe(0)

    // Late-start night shift 23:56 -> next 08:01 (8.08h): no supper deduction -> 8.0h regular (not 7.5h)
    const lateNight2 = analyzeWorkshopShift(33, [ts('2026-11-09', '23:56:00'), ts('2026-11-10', '08:01:00')], {
      financeGroup: '时薪',
    })
    expect(lateNight2.rawHours).toBe(8.08)
    expect(lateNight2.regularHours).toBe(8)

    // Boundary 23:30:00 -> next 08:00:00: no supper deduction -> 8.5h raw
    const boundaryNight = analyzeWorkshopShift(33, [ts('2026-11-09', '23:30:00'), ts('2026-11-10', '08:00:00')], {
      financeGroup: '时薪',
    })
    expect(boundaryNight.rawHours).toBe(8.5)
    expect(boundaryNight.regularHours).toBe(8)
    expect(boundaryNight.weekdayOvertimeHours).toBe(0.5)

    // Normal night shift 19:50 -> next 08:00: still deducts 0.5h supper -> 11.5h raw (8h reg + 3.5h OT)
    const normalNight = analyzeWorkshopShift(33, [ts('2026-11-09', '19:50:00'), ts('2026-11-10', '08:00:00')], {
      financeGroup: '时薪',
    })
    expect(normalNight.rawHours).toBe(11.5)
    expect(normalNight.regularHours).toBe(8)
    expect(normalNight.weekdayOvertimeHours).toBe(3.5)
    expect(normalNight.nightAllowance).toBe(1)
  })

  it('caps workshop totalAttendDays per shift only for >=2 genuine (>=4h, non-异常跨夜) same-day shifts (A2)', () => {
    // Same-day independent shifts: day shift 7.5h + night shift 8h => 0.9375 + 1.0 = 1.94 days
    const sameDayDoubleShift = [
      { date: '2026-11-18', shiftType: '白班', regularHours: 7.5, weekendOvertimeHours: 0 },
      { date: '2026-11-18', shiftType: '夜班', regularHours: 8, weekendOvertimeHours: 0 },
    ]
    expect(computeCappedTotalAttendDays(sameDayDoubleShift, 8)).toBe(1.94)

    // Same-day 4.5h day shift + 8h night shift + weekend single shift 11.5h => 0.5625 + 1 + 1 = 2.56 days
    const mixedShifts = [
      { date: '2026-11-16', shiftType: '白班', regularHours: 4.5, weekendOvertimeHours: 0 },
      { date: '2026-11-16', shiftType: '夜班', regularHours: 8, weekendOvertimeHours: 0 },
      { date: '2026-11-21', shiftType: '白班', regularHours: 0, weekendOvertimeHours: 11.5 },
    ]
    expect(computeCappedTotalAttendDays(mixedShifts, 8)).toBe(2.56)

    // 异常跨夜 + 夜班 on the same date must NOT split -> capped at 1.00 day
    expect(computeCappedTotalAttendDays([
      { date: '2026-11-05', shiftType: '异常跨夜', regularHours: 1, weekendOvertimeHours: 0 },
      { date: '2026-11-05', shiftType: '夜班', regularHours: 8, weekendOvertimeHours: 0 },
    ], 8)).toBe(1)
    expect(computeCappedTotalAttendDays([
      { date: '2026-11-04', shiftType: '异常跨夜', regularHours: 8, weekendOvertimeHours: 0 },
      { date: '2026-11-04', shiftType: '夜班', regularHours: 8, weekendOvertimeHours: 0 },
    ], 8)).toBe(1)

    // Short day fragment (<4h) + 夜班 on the same date must NOT split -> capped at 1.00 day
    expect(computeCappedTotalAttendDays([
      { date: '2026-11-10', shiftType: '白班', regularHours: 2.5, weekendOvertimeHours: 0 },
      { date: '2026-11-10', shiftType: '夜班', regularHours: 8, weekendOvertimeHours: 0 },
    ], 8)).toBe(1)
  })

  it('caps office workday regular hours at targetStdH minus unpaid/partial-comp leave hours (A3)', () => {
    const base = {
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 4,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
      ymd: '2026-11-18',
    }

    // 事假 1h with rawWorkH=8h -> capped to 7h
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 8, unpaidLeaveHours: 1 }).regH).toBe(7)
    // 事假 2.5h with rawWorkH=7h -> capped to 5.5h
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 7, unpaidLeaveHours: 2.5 }).regH).toBe(5.5)
    // 病假 4h with afternoon overtime rawWorkH=6h -> capped to 4h
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 6, unpaidLeaveHours: 4 }).regH).toBe(4)
    // 事假 1h with short rawWorkH=3h -> remains 3h (cap does not subtract from rawWorkH)
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 3, unpaidLeaveHours: 1 }).regH).toBe(3)
    // Partial-day 调休假 4h with afternoon overtime rawWorkH=8h -> capped to 4h
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 8, compLeaveHours: 4 }).regH).toBe(4)
    // Full-day 调休假 8h: 0 punches stays 0h; if actually worked 8h, not mis-zeroed
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 0, compLeaveHours: 8 }).regH).toBe(0)
    expect(resolveOfficeDayCalculation({ ...base, rawWorkH: 8, compLeaveHours: 8 }).regH).toBe(8)
  })

  it('recovers full office regular hours when rawWorkH>0 is lowered by noon missing punches covered by 外出 only, not 出差 (A5)', () => {
    expect(formatSpItemDuration({ type: 4, name: '外出', count: 1, duration: 5400, time_type: 1 }).isOut).toBe(true)
    expect(formatSpItemDuration({ type: 3, name: '出差', count: 1, duration: 21600, time_type: 0 }, 8).isOut).toBe(false)

    const ymd = '2026-11-23'
    const base = {
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 3,
      rawWorkH: 5,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [{ exception: 3, count: 1 }],
      tripOutHours: 1.5,
      outHours: 1.5,
      ymd,
    }

    // Full-day punches 07:55~17:35 + rawWorkH=5h + 外出 1.5h -> 8h (not 6.5h)
    const fullSpan = resolveOfficeDayCalculation({
      ...base,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '12:00:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(fullSpan.regH).toBe(8)

    // Preserves genuine 15m morning lateness (08:15~17:35) -> 7.75h
    const withLate = resolveOfficeDayCalculation({
      ...base,
      rawWorkH: 4.75,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '08:15:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(withLate.regH).toBe(7.75)

    // Morning-only punches (07:55~12:02) + rawWorkH=4h + 外出 1.5h -> 5.5h (not inflated to 8h)
    const amOnly = resolveOfficeDayCalculation({
      ...base,
      rawWorkH: 4,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:02:00'), sch_checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(amOnly.regH).toBe(5.5)

    // Partial 出差 0.25d (2h, outHours=0) + rawWorkH=5h + full-day punches 07:57/12:06/21:15 -> stays 7h (NOT inflated to 8h)
    const partialTrip = resolveOfficeDayCalculation({
      ...base,
      rawWorkH: 5,
      tripOutHours: 2,
      outHours: 0,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:57:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:06:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '21:15:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(partialTrip.regH).toBe(7)

    // Business trip return day (0.73d = 5.84h, 0 punches) remains untouched
    const tripReturn = resolveOfficeDayCalculation({
      ...base,
      checkinCount: 0,
      rawWorkH: 0,
      tripOutHours: 5.84,
      outHours: 0,
      rawPunches: [],
    })
    expect(tripReturn.regH).toBe(5.84)
  })

  it('splits guard midday handover punch from evening night-shift start so overnight patrol punches stay intact', () => {
    // Case 1: Single midday punch (13:00) followed by night shift 19:03 -> 03:00 -> 05:10 -> 07:30
    const singleMidday = clusterGuardShifts([
      ts('2026-11-09', '13:00:00'),
      ts('2026-11-09', '19:03:00'),
      ts('2026-11-10', '03:00:00'),
      ts('2026-11-10', '05:10:00'),
      ts('2026-11-10', '07:30:00'),
    ], '2026-11-01')
    expect(singleMidday).toHaveLength(2)
    expect(singleMidday[0]).toHaveLength(1)
    expect(singleMidday[1]).toHaveLength(4)
    const night1 = analyzeGuardShift(singleMidday[1])
    expect(night1.shiftType).toBe('保安夜班')
    expect(night1.regularHours).toBe(12)
    expect(night1.nightAllowance).toBe(1)

    // Case 2: Midday two punches (12:40 / 15:27) followed by night shift 19:06 -> 03:00 -> 05:10 -> 07:30
    const doubleMidday = clusterGuardShifts([
      ts('2026-11-02', '12:40:00'),
      ts('2026-11-02', '15:27:00'),
      ts('2026-11-02', '19:06:00'),
      ts('2026-11-03', '03:00:00'),
      ts('2026-11-03', '05:10:00'),
      ts('2026-11-03', '07:30:00'),
    ], '2026-11-01')
    expect(doubleMidday).toHaveLength(2)
    expect(doubleMidday[0]).toHaveLength(2)
    expect(doubleMidday[1]).toHaveLength(4)
    const night2 = analyzeGuardShift(doubleMidday[1])
    expect(night2.shiftType).toBe('保安夜班')
    expect(night2.regularHours).toBe(12)
    expect(night2.nightAllowance).toBe(1)

    // Case 3: Genuine afternoon half-shift (13:30~19:30) followed by next-day full day shift (07:15~19:30) is NOT split
    const genuineAfternoon = clusterGuardShifts([
      ts('2026-11-05', '13:30:00'),
      ts('2026-11-05', '19:30:00'),
      ts('2026-11-06', '07:15:00'),
      ts('2026-11-06', '19:30:00'),
    ], '2026-11-01')
    expect(genuineAfternoon).toHaveLength(2)
    expect(analyzeGuardShift(genuineAfternoon[0]).shiftType).toBe('保安转班')
    expect(analyzeGuardShift(genuineAfternoon[0]).regularHours).toBe(6)
    expect(analyzeGuardShift(genuineAfternoon[1]).shiftType).toBe('保安白班')
    expect(analyzeGuardShift(genuineAfternoon[1]).regularHours).toBe(12)
  })

  it('reconciles A4 legacy group-18 afternoon pseudo-late, non-foreign-trade Saturday morning 4h, approved buka recovery, and 4-punch afternoon pseudo-late', () => {
    const ymd = '2026-11-05'

    // 1. Legacy group 18 -> group 28: afternoon pseudo-late (14:55) with normal morning/evening restores 8h + 2h OT
    const g28PseudoLate = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 28,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 1, count: 1, duration: 85 * 60 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:28:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '14:55:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '17:45:00'), sch_checkin_time: ts(ymd, '18:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '20:06:00'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 9,
      stdWorkH: 10,
    })
    expect(g28PseudoLate.reconciled).toBe(true)
    expect(g28PseudoLate.rawWorkH).toBe(8)
    expect(g28PseudoLate.workdayOtH).toBe(2)
    expect(formatOfficeExceptions(g28PseudoLate.exceptionInfos).status).toBe('正常')

    // 2. Legacy group 18 -> group 28: preserves real morning late (08:06) & real evening early (17:15) while ignoring afternoon pseudo-late
    const g28RealLateEarly = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 28,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '08:06:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:25:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '14:55:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:15:00'), sch_checkin_time: ts(ymd, '17:30:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '18:00:00'), sch_checkin_time: ts(ymd, '18:00:00') },
        { checkin_type: '下班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '20:00:00'), sch_checkin_time: ts(ymd, '20:00:00') },
      ],
      rawWorkH: 6,
      stdWorkH: 10,
    })
    expect(g28RealLateEarly.reconciled).toBe(true)
    expect(g28RealLateEarly.rawWorkH).toBe(7.65)
    const realEx = formatOfficeExceptions(g28RealLateEarly.exceptionInfos)
    expect(realEx.lateMinutes).toBe(6)
    expect(realEx.earlyMinutes).toBe(15)

    // 3. Legacy group 18 Saturday (stdWorkH=3) -> group 28 morning half-day (07:59~12:04) restores 4h instead of 3h cap
    const g28SatMorning = reconcileOfficeLegacySixPunchRule({
      ymd: '2026-11-07',
      empGroupId: 28,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts('2026-11-07', '07:59:00'), sch_checkin_time: ts('2026-11-07', '09:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts('2026-11-07', '12:04:00'), sch_checkin_time: ts('2026-11-07', '12:00:00') },
      ],
      rawWorkH: 5,
      stdWorkH: 3,
    })
    expect(g28SatMorning.reconciled).toBe(true)
    expect(g28SatMorning.rawWorkH).toBe(4)
    expect(g28SatMorning.stdWorkH).toBe(8)
    expect(formatOfficeExceptions(g28SatMorning.exceptionInfos).status).toBe('正常')

    const baseOffice = {
      empGroupId: 24,
      financeGroup: '月薪加班',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 4,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      tripOutHours: 0,
      outHours: 0,
      annualLeaveHours: 0,
      unpaidLeaveHours: 0,
      compLeaveHours: 0,
      ymd,
    }

    // 4. Approved buka covering single missing noon punch with full morning+evening span -> restores 8h & clears missing flag
    const bukaRecovered = resolveOfficeDayCalculation({
      ...baseOffice,
      checkinCount: 3,
      rawWorkH: 5,
      bukaCount: 1,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '08:00:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:11:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:33:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(bukaRecovered.regH).toBe(8)
    expect(formatOfficeExceptions(bukaRecovered.exceptionInfos).status).toBe('正常')

    // 5. Same missing punch WITHOUT buka approval -> stays 5h with missing flag
    const noBuka = resolveOfficeDayCalculation({
      ...baseOffice,
      checkinCount: 3,
      rawWorkH: 5,
      bukaCount: 0,
      exceptionInfos: [{ exception: 3, count: 1 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '08:00:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:11:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:33:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(noBuka.regH).toBe(5)
    expect(formatOfficeExceptions(noBuka.exceptionInfos).status).toBe('缺卡1次')

    // 6. Group 24/22 4-punch afternoon pseudo-late (15:46 / 16:45) with full morning+lunch+evening punches -> restores 8h
    const pmPseudoLate = resolveOfficeDayCalculation({
      ...baseOffice,
      rawWorkH: 6,
      exceptionInfos: [{ exception: 1, count: 1, duration: 195 * 60 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:45:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:25:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '16:45:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
      ],
    })
    expect(pmPseudoLate.regH).toBe(8)

    // 7. Short office punch span (<0.5h, e.g. 11:43~12:08) with WeCom rounded 1h -> zeroed to 0h
    const shortStay = resolveOfficeDayCalculation({
      ...baseOffice,
      checkinCount: 2,
      rawWorkH: 1,
      exceptionInfos: [
        { exception: 1, count: 1, duration: 223 * 60 },
        { exception: 4, count: 1, duration: 4 * 3600 },
      ],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '时间异常', checkin_time: ts(ymd, '11:43:28'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:08:10'), sch_checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(shortStay.regH).toBe(0)
  })

  it('credits foreign-trade group (gid=23) return-day business trips (>=0.5 std day) as full day without affecting other groups, outings, or short trips', () => {
    const baseTripDay = {
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 0,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [{ exception: 4, count: 1, duration: 8 * 3600 }],
      annualLeaveHours: 0,
      unpaidLeaveHours: 0,
      compLeaveHours: 0,
      ymd: '2026-11-18',
    }

    // 1. Foreign-trade group (gid=23) workday return-day business trip 0.73d (5.84h >= 4h) -> credited as full 8h
    const g23ReturnDay = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 23,
      tripOutHours: 5.84,
      outHours: 0,
    })
    expect(g23ReturnDay.regH).toBe(8)
    expect(g23ReturnDay.tripOutCovered).toBe(true)
    expect(formatOfficeExceptions(g23ReturnDay.exceptionInfos).status).toBe('正常')

    // 2. Non-foreign-trade group (gid=29) with identical 0.73d (5.84h) business trip -> stays 5.84h
    const nonG23Trip = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 29,
      tripOutHours: 5.84,
      outHours: 0,
    })
    expect(nonG23Trip.regH).toBe(5.84)

    // 3. Foreign-trade group (gid=23) short business trip 0.25d (2h < 4h) -> stays 2h (not rounded up to 8h)
    const g23ShortTrip = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 23,
      tripOutHours: 2,
      outHours: 0,
    })
    expect(g23ShortTrip.regH).toBe(2)

    // 4. Foreign-trade group (gid=23) outing (外出 5.84h, not 出差) -> stays 5.84h
    const g23Outing = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 23,
      tripOutHours: 5.84,
      outHours: 5.84,
    })
    expect(g23Outing.regH).toBe(5.84)

    // 5. Foreign-trade group (gid=23) with unpaid leave on the same day -> does not round up to full 8h
    const g23WithUnpaidLeave = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 23,
      tripOutHours: 5.84,
      outHours: 0,
      unpaidLeaveHours: 4,
    })
    expect(g23WithUnpaidLeave.regH).toBe(4)

    // 6. Foreign-trade group (gid=23) on rest day (dayType=1) -> 0h regular
    const g23RestDay = resolveOfficeDayCalculation({
      ...baseTripDay,
      empGroupId: 23,
      dayType: 1,
      tripOutHours: 5.84,
      outHours: 0,
    })
    expect(g23RestDay.regH).toBe(0)
  })

  it('deducts [12:00, 13:30] lunch break for gid=25 foreign-trade free shift when punches span lunch', () => {
    const ymd = '2026-11-25'
    const baseFree = {
      empGroupId: 25,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 2,
      rawWorkH: 9,
      stdWorkH: 0,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [],
      tripOutHours: 0,
      ymd,
    }

    // 1. Full weekday 09:30~18:30 (raw 9h) -> deducts 1.5h lunch -> 7.5h
    const fullDay = resolveOfficeDayCalculation({
      ...baseFree,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '09:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '18:30:00') },
      ],
    })
    expect(fullDay.regH).toBe(7.5)

    // 2. Saturday morning 09:00~12:00 (raw 3h, does not span lunch) -> stays 3h
    const satMorning = resolveOfficeDayCalculation({
      ...baseFree,
      rawWorkH: 3,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '09:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:00:00') },
      ],
    })
    expect(satMorning.regH).toBe(3)

    // 3. Weekday 10:30~18:30 (raw 8h) + 1h unpaid leave -> deducts 1.5h lunch -> 6.5h (within 8-1=7h cap)
    const partialLeave = resolveOfficeDayCalculation({
      ...baseFree,
      rawWorkH: 8,
      unpaidLeaveHours: 1,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '10:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '18:30:00') },
      ],
    })
    expect(partialLeave.regH).toBe(6.5)

    // 4. Legacy fixed-schedule day (stdWorkH=8) -> does NOT double-deduct lunch
    const legacyFixed = resolveOfficeDayCalculation({
      ...baseFree,
      rawWorkH: 8,
      stdWorkH: 8,
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '09:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '18:30:00') },
      ],
    })
    expect(legacyFixed.regH).toBe(8)
  })

  it('preserves workshop day-shift morning punches on workday startDate while filtering true prev-night exits (P0-1)', () => {
    const startDate = '2026-12-01' // Tuesday workday

    // 1. 3-punch day shift on startDate (07:48 / 17:00 / 20:01) must keep 07:48 as 白班
    const day3 = clusterWorkshopShifts([
      ts('2026-12-01', '07:48:52'),
      ts('2026-12-01', '17:00:42'),
      ts('2026-12-01', '20:01:13'),
    ], startDate)
    expect(day3).toHaveLength(1)
    expect(day3[0]).toHaveLength(3)
    const analyzedDay3 = analyzeWorkshopShift(32, day3[0], { financeGroup: '月薪11小时' })
    expect(analyzedDay3.shiftType).toBe('白班')
    expect(analyzedDay3.regularHours).toBe(11)

    // 2. 2-punch consecutive day shifts starting on startDate must NOT drop 07:55 or flip into fake night shifts
    const day2 = clusterWorkshopShifts([
      ts('2026-12-01', '07:55:00'),
      ts('2026-12-01', '17:30:00'),
      ts('2026-12-02', '07:55:00'),
      ts('2026-12-02', '17:30:00'),
    ], startDate)
    expect(day2).toHaveLength(2)
    expect(analyzeWorkshopShift(33, day2[0]).shiftType).toBe('白班')
    expect(analyzeWorkshopShift(33, day2[1]).shiftType).toBe('白班')

    // 3. Prev-month night shift paired via startDate-1 evening punch naturally belongs to 11-30
    const pairedPrevNight = clusterWorkshopShifts([
      ts('2026-11-30', '19:45:00'),
      ts('2026-12-01', '07:35:00'),
      ts('2026-12-01', '19:46:00'),
      ts('2026-12-02', '07:32:00'),
    ], startDate)
    expect(pairedPrevNight).toHaveLength(2)
    expect(analyzeWorkshopShift(33, pairedPrevNight[0]).date).toBe('2026-11-30')
    expect(analyzeWorkshopShift(33, pairedPrevNight[1]).date).toBe('2026-12-01')

    // 4. Orphaned prev-month night exit on startDate followed by supper-pattern night shift is still filtered
    const orphanedPrevNight = clusterWorkshopShifts([
      ts('2026-12-01', '08:05:00'),
      ts('2026-12-01', '19:45:00'),
      ts('2026-12-01', '23:25:00'),
      ts('2026-12-02', '08:05:00'),
    ], startDate)
    expect(orphanedPrevNight).toHaveLength(1)
    expect(analyzeWorkshopShift(33, orphanedPrevNight[0]).shiftType).toBe('夜班')

    // 5. Full prev-day (st - 24h) day/mid shift ending at 17:30 or 23:30 must NOT absorb startDate 07:45 morning punch
    const prevDayAndCurDay = clusterWorkshopShifts([
      ts('2026-11-30', '07:50:00'),
      ts('2026-11-30', '17:30:00'),
      ts('2026-12-01', '07:45:00'),
      ts('2026-12-01', '12:00:00'),
      ts('2026-12-01', '17:30:00'),
    ], startDate)
    expect(prevDayAndCurDay).toHaveLength(2)
    expect(analyzeWorkshopShift(33, prevDayAndCurDay[0]).date).toBe('2026-11-30')
    const dec1FromDay = analyzeWorkshopShift(33, prevDayAndCurDay[1])
    expect(dec1FromDay.date).toBe('2026-12-01')
    expect(dec1FromDay.shiftType).toBe('白班')
    expect(dec1FromDay.regularHours).toBe(8)

    const prevMidAndCurDay = clusterWorkshopShifts([
      ts('2026-11-30', '11:53:00'),
      ts('2026-11-30', '17:01:00'),
      ts('2026-11-30', '17:27:00'),
      ts('2026-11-30', '23:30:00'),
      ts('2026-12-01', '07:46:00'),
      ts('2026-12-01', '12:02:00'),
      ts('2026-12-01', '17:31:00'),
    ], startDate)
    expect(prevMidAndCurDay).toHaveLength(2)
    expect(analyzeWorkshopShift(33, prevMidAndCurDay[0]).date).toBe('2026-11-30')
    const dec1FromMid = analyzeWorkshopShift(33, prevMidAndCurDay[1])
    expect(dec1FromMid.date).toBe('2026-12-01')
    expect(dec1FromMid.shiftType).toBe('白班')
    expect(dec1FromMid.regularHours).toBe(8)
  })

  it('computes Shanghai defaultAttendanceRange ending yesterday (or 1st on month start) and protects weekend swap from today deficit (P0-2)', () => {
    // 2026-12-14 01:30 +08:00 == 2026-12-13 17:30 UTC
    expect(getDefaultAttendanceRange(Date.UTC(2026, 11, 13, 17, 30, 0))).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-13',
    })
    // 2026-12-01 01:30 +08:00 == 2026-11-30 17:30 UTC
    expect(getDefaultAttendanceRange(Date.UTC(2026, 10, 30, 17, 30, 0))).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-01',
    })

    // Including today (in-progress) uses completed workdays & completed regular hours for deficit check
    const noEvap = applyHourlyWeekendSwap({
      financeGroup: '时薪',
      shouldAttendDays: 9, // completed workdays excluding today
      regularHours: 72,
      regularHoursForDeficit: 72,
      weekdayOvertimeHours: 10,
      weekendOvertimeHours: 16,
      dayDivisor: 8,
      swapWeekend: true,
    })
    expect(noEvap.weekendOvertimeHours).toBe(16)
    expect(noEvap.swappedHours).toBe(0)
  })

  it('normalizes full-day 0-punch past office workdays to full-day absent instead of 0.5d (P1-5)', () => {
    const res = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 0,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [
        { exception: 3, count: 1, duration: 0 },
        { exception: 4, count: 1, duration: 4 * 3600 },
      ],
      tripOutHours: 0,
      ymd: '2026-12-10',
      isPastDay: true,
    })
    const ex = formatOfficeExceptions(res.exceptionInfos)
    expect(ex.status).toBe('旷工8h')
    expect(ex.hasAbsent).toBe(true)
    expect(ex.absentSec).toBe(8 * 3600)
    expect(ex.hasOtherAnomaly).toBe(false)

    // In-progress today (isPastDay=false) should not be upgraded prematurely
    const todayRes = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 0,
      rawWorkH: 0,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [
        { exception: 3, count: 1, duration: 0 },
        { exception: 4, count: 1, duration: 4 * 3600 },
      ],
      tripOutHours: 0,
      ymd: '2026-12-14',
      isPastDay: false,
    })
    expect(formatOfficeExceptions(todayRes.exceptionInfos).absentSec).toBe(4 * 3600)
  })

  it('aligns group 32 non-11h financeGroup cap with dayDivisor, uses dayDivisor for day-based leave, and skips statutory holiday absence in kitchen legacy rule', () => {
    // Group 32 manually overridden to 月薪 -> 8h regular cap (matches resolveDayDivisor('月薪', 32) === 8)
    const custom32 = analyzeWorkshopShift(32, [ts('2026-11-09', '07:55:00'), ts('2026-11-09', '20:30:00')], {
      financeGroup: '月薪',
    })
    expect(resolveDayDivisor('月薪', 32)).toBe(8)
    expect(custom32.regularHours).toBe(8)

    // Day-based leave (time_type=0) scales by dayDivisor (10h for kitchen, 12h for guard)
    expect(formatSpItemDuration({ type: 1, name: '年假', count: 1, duration: 86400, time_type: 0 }, 10).hours).toBe(10)
    expect(formatSpItemDuration({ type: 1, name: '事假', count: 1, duration: 86400, time_type: 0 }, 12).hours).toBe(12)

    // Kitchen legacy rule on statutory holiday with 0 punches -> NOT marked absent
    const holKitchen = reconcileKitchenCanteenLegacyRule({
      ymd: '2026-10-01',
      empGroupId: 26,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [],
      rawPunches: [],
      rawWorkH: 0,
      stdWorkH: 10,
    })
    expect(holKitchen.reconciled).toBe(true)
    expect(holKitchen.dayType).toBe(1)
    expect(holKitchen.exceptionInfos).toEqual([])
  })

  it('supports partial profile updates without wiping omitted fields and aligns export totalAnomalyDays with employee rows', async () => {
    const prevRuntimeConfig = globalThis.useRuntimeConfig
    globalThis.useRuntimeConfig = () => ({})
    try {
      const calls = []
      const mockPool = {
        query: async (sqlOrOpt, params) => {
          calls.push({ sql: typeof sqlOrOpt === 'string' ? sqlOrOpt : sqlOrOpt.sql, params })
          return [{ affectedRows: 1 }]
        },
      }
      await upsertWecomAttendanceProfile(mockPool, {
        userid: 'u_partial',
        isExempt: true,
        updatedBy: 'admin',
      })
      expect(calls).toHaveLength(1)
      expect(calls[0].sql).toContain('is_exempt = VALUES(is_exempt)')
      expect(calls[0].sql).not.toContain('employee_code = VALUES(employee_code)')
      expect(calls[0].sql).not.toContain('finance_group = VALUES(finance_group)')
      expect(calls[0].sql).not.toContain('remark = VALUES(remark)')
    } finally {
      if (prevRuntimeConfig === undefined) delete globalThis.useRuntimeConfig
      else globalThis.useRuntimeConfig = prevRuntimeConfig
    }

    // Group 18 warning exposes rawFinanceGroup / rawProfileRemark and Excel totalAnomalyDays matches column sum
    const warn = buildFallbackGroupWarningRecords({
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      candidates: [{
        userid: 'u18',
        employeeCode: '009999',
        name: '测试员',
        dept: '研发部',
        groupid: 18,
        groupName: '通用',
        financeGroup: '月薪',
        rawFinanceGroup: '',
        profileRemark: '原始备注',
        rawProfileRemark: '原始备注',
      }],
      punchesByUser: new Map([
        ['u18', [ts('2026-12-01', '08:00:00'), ts('2026-12-02', '08:00:00'), ts('2026-12-03', '08:00:00')]],
      ]),
    })
    expect(warn.employees[0].rawFinanceGroup).toBe('')
    expect(warn.employees[0].rawProfileRemark).toBe('原始备注')
    expect(warn.employees[0].anomalyDays).toBe(3)

    const wb = buildWecomAttendanceWorkbook({
      meta: { startDate: '2026-12-01', endDate: '2026-12-10', scope: 'all', generatedAt: '2026-12-11T00:00:00Z', totalEmployees: 1 },
      summary: {
        employeeCount: 1, workshopCount: 0, officeCount: 1,
        totalRegularHours: 0, totalWeekdayOvertimeHours: 0, totalWeekendOvertimeHours: 0,
        totalHolidayOvertimeHours: 0, totalOvertimeHours: 0, totalNightAllowanceCount: 0,
        totalNightAllowanceMissCount: 0, totalLeaveCount: 0, totalBukaCount: 0,
        totalAbsentDays: 0, totalAnomalyDays: 1, // deliberately stale vs employee row anomalyDays=3
      },
      employees: warn.employees,
      dailyDetails: [],
      anomalies: warn.anomalies,
    })
    const aoa1 = XLSX.utils.sheet_to_json(wb.Sheets['全厂考勤汇总'], { header: 1 })
    expect(aoa1[3][25]).toBe(3)
  })

  it('reconciles workshop missing/short-span shifts against approved leaves and enhances office punch details for buka/annual/full-day leave', () => {
    // 1. Workshop: single punch or <0.5h span + 8h 事假 (>=4h) -> 请假, not anomaly, clears missingSlotsText
    expect(resolveWorkshopShiftApprovalStatus({
      status: '漏卡(仅1次)',
      creditedDutyHours: 0,
      bukaCount: 0,
      leaveHours: 8,
    })).toEqual({ status: '请假', isAnomaly: false, clearMissingSlots: true })

    expect(resolveWorkshopShiftApprovalStatus({
      status: '时长过短(<0.5h)',
      creditedDutyHours: 0,
      bukaCount: 0,
      leaveHours: 8,
    })).toEqual({ status: '请假', isAnomaly: false, clearMissingSlots: true })

    // 2. Workshop: short 2h leave (<4h) without trip/out/annual/buka -> keeps anomaly to avoid swallowing real missing punch
    expect(resolveWorkshopShiftApprovalStatus({
      status: '漏卡(仅1次)',
      creditedDutyHours: 0,
      bukaCount: 0,
      leaveHours: 2,
    })).toEqual({ status: '漏卡(仅1次)', isAnomaly: true, clearMissingSlots: false })

    // 3. Workshop: trip/out/annual or buka -> clears both 漏卡 and 时长过短(<0.5h) to 正常
    expect(resolveWorkshopShiftApprovalStatus({
      status: '时长过短(<0.5h)',
      creditedDutyHours: 4,
      bukaCount: 0,
      leaveHours: 0,
    })).toEqual({ status: '正常', isAnomaly: false, clearMissingSlots: true })

    expect(resolveWorkshopShiftApprovalStatus({
      status: '漏卡(仅1次)',
      creditedDutyHours: 0,
      bukaCount: 1,
      leaveHours: 0,
    })).toEqual({ status: '正常', isAnomaly: false, clearMissingSlots: true })

    // 4. Office: bukaCovered clears missing slot in buildOfficeDayPunchDetails with '补卡' label
    const ymd = '2026-12-09'
    const rawMissing1330 = [
      { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:55:00'), sch_checkin_time: ts(ymd, '08:00:00') },
      { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:02:00'), sch_checkin_time: ts(ymd, '12:00:00') },
      { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '13:30:00'), sch_checkin_time: ts(ymd, '13:30:00') },
      { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:32:00'), sch_checkin_time: ts(ymd, '17:30:00') },
    ]
    const bukaCalc = resolveOfficeDayCalculation({
      empGroupId: 22,
      financeGroup: '月薪',
      dayDivisor: 8,
      dayType: 0,
      isStatHoliday: false,
      isGuard: false,
      checkinCount: 3,
      rawWorkH: 5,
      stdWorkH: 8,
      otWorkSec: 0,
      otRestSec: 0,
      otHolSec: 0,
      otDurationSec: 0,
      legacyWorkdayOtH: null,
      exceptionInfos: [{ exception: 3, count: 1, duration: 0 }],
      tripOutHours: 0,
      bukaCount: 1,
      ymd,
      rawPunches: rawMissing1330,
    })
    expect(bukaCalc.bukaCovered).toBe(true)
    const bukaDetails = buildOfficeDayPunchDetails({
      ymd,
      rawPunches: rawMissing1330,
      bukaCovered: bukaCalc.bukaCovered,
    })
    expect(bukaDetails.missingSlotsText).toBe('')
    expect(bukaDetails.allPunches[2]).toMatchObject({ status: 'normal', label: '补卡' })

    // 5. Office: annualLeaveCovered distinguishes '年假' from '出差/外出'
    const annualDetails = buildOfficeDayPunchDetails({
      ymd,
      rawPunches: rawMissing1330,
      tripOutCovered: true,
      annualLeaveCovered: true,
    })
    expect(annualDetails.missingSlotsText).toBe('')
    expect(annualDetails.allPunches[2]).toMatchObject({ status: 'normal', label: '年假' })

    // 6. Office: fullDayLeaveCovered labels missing slots as '请假' and clears missingSlotsText
    const fullLeaveDetails = buildOfficeDayPunchDetails({
      ymd,
      rawPunches: rawMissing1330,
      fullDayLeaveCovered: true,
    })
    expect(fullLeaveDetails.missingSlotsText).toBe('')
    expect(fullLeaveDetails.allPunches[2]).toMatchObject({ status: 'normal', label: '请假' })
  })
})
