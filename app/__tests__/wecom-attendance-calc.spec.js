import * as XLSX from 'xlsx-js-style'
import { describe, expect, it } from 'vitest'
import {
  analyzeGuardShift,
  analyzeWorkshopShift,
  applyHourlyWeekendSwap,
  buildOfficeDayPunchDetails,
  classifyCalendarDay,
  clusterGuardShifts,
  clusterWorkshopShifts,
  countExpectedWorkdays,
  defaultFinanceGroupForWecomGroup,
  detectTemporaryOffSaturdays,
  formatOfficeExceptions,
  formatSpItemDuration,
  loadArchivedDepartedAttendance,
  reconcileKitchenCanteenLegacyRule,
  reconcileOfficeLegacySixPunchRule,
  reconcileOfficeNoonEarlyPunch,
  resolveDayDivisor,
  resolveOfficeDayCalculation,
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

  it('reconciles pre-switch legacy 6-punch days for groups 22/23/28/29 without touching group 30', () => {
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

    // Group 30 (8-20 shift): must NOT reconcile
    const group30 = reconcileOfficeLegacySixPunchRule({
      ymd,
      empGroupId: 30,
      historicalRuleGroupId: 18,
      dayType: 0,
      exceptionInfos: [{ exception: 4, count: 1, duration: 7200 }],
      rawPunches: [
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '07:50:00'), sch_checkin_time: ts(ymd, '08:00:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '12:01:00'), sch_checkin_time: ts(ymd, '12:00:00') },
        { checkin_type: '上班打卡', exception_type: '', checkin_time: ts(ymd, '13:25:00'), sch_checkin_time: ts(ymd, '13:30:00') },
        { checkin_type: '下班打卡', exception_type: '', checkin_time: ts(ymd, '17:35:00'), sch_checkin_time: ts(ymd, '17:30:00') },
        { checkin_type: '上班打卡', exception_type: '未打卡', checkin_time: ts(ymd, '18:00:00'), sch_checkin_time: ts(ymd, '18:00:00') },
      ],
      rawWorkH: 8,
      stdWorkH: 10,
    })
    expect(group30.reconciled).toBe(false)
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
})
