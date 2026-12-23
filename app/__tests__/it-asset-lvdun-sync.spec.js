import { describe, expect, it } from 'vitest'
import {
  buildLvDunSyncPlan,
  cleanLvDunDept,
  computeItAssetUsbControlDiffs,
  decodeTrDb,
  extractLvDunHardware,
  resolveLvDunOwner,
} from '../../server/utils/it-asset-lvdun-sync.ts'

describe('IT asset LvDun sync utils', () => {
  it('decodes TrDb active records and skips deleted flag=128 records', () => {
    const rec1 = Buffer.alloc(8 + 4 + 12, 0)
    rec1.writeUInt32LE(0x7e7e7e7e, 0)
    rec1.writeUInt32LE(0, 4)
    rec1.writeInt32LE(101, 8)
    rec1.write('PC-01', 12, 'ascii')

    const rec2 = Buffer.alloc(8 + 4 + 12, 0)
    rec2.writeUInt32LE(0x7e7e7e7e, 0)
    rec2.writeUInt32LE(128, 4)
    rec2.writeInt32LE(102, 8)
    rec2.write('DEL', 12, 'ascii')

    const rows = decodeTrDb(Buffer.concat([rec1, rec2]), [
      { name: 'id', type: 1, size: 4 },
      { name: 'name', type: 3, size: 12 },
    ])
    expect(rows).toEqual([{ id: 101, name: 'PC-01' }])
  })

  it('normalizes department aliases and preserves numbered non-employee aliases like 包装1/2/3', () => {
    expect(cleanLvDunDept('物控部')).toBe('物控')
    expect(cleanLvDunDept('塑封部（只能使用企业微信和邮箱）')).toBe('塑封部')
    expect(cleanLvDunDept('国际部')).toBe('国际销售部')
    expect(cleanLvDunDept('国际一部')).toBe('国际销售部')
    expect(cleanLvDunDept('国际二部')).toBe('国际销售部')

    const wxMap = new Map([
      ['刘佳', [{ userid: 'LiuJia', name: '刘佳', dept: '物控', status: 'active' }]],
      ['张外贸', [{ userid: 'ZhangWaiMao', name: '张外贸', dept: '国际一部', status: 'active' }]],
    ])
    expect(resolveLvDunOwner('张外贸', '国际部', '', wxMap)).toEqual({
      userUserid: 'ZhangWaiMao',
      userName: '张外贸',
      useDept: '国际销售部',
    })
    expect(resolveLvDunOwner('刘佳2', '物控部', '', wxMap)).toEqual({
      userUserid: 'LiuJia',
      userName: '刘佳',
      useDept: '物控',
    })
    expect(resolveLvDunOwner('包装1', '品质部', '', wxMap)).toEqual({
      userUserid: '',
      userName: '包装1',
      useDept: '品质部',
    })
    expect(resolveLvDunOwner('包装3', '品质部', '', wxMap)).toEqual({
      userUserid: '',
      userName: '包装3',
      useDept: '品质部',
    })
    expect(resolveLvDunOwner('新外贸总监', '终端事业部', '', wxMap)).toEqual({
      userUserid: '',
      userName: '新外贸总监',
      useDept: '终端事业部',
    })
    expect(resolveLvDunOwner('扫描仪', '财务部', '', wxMap, '办公台式机', 'desktop')).toEqual({
      userUserid: '',
      userName: '扫描仪',
      useDept: '财务部',
    })
    expect(resolveLvDunOwner('焊线-推拉力', '塑封部', '', wxMap, '办公台式机', 'desktop')).toEqual({
      userUserid: '',
      userName: '焊线-推拉力',
      useDept: '塑封部',
    })
    expect(resolveLvDunOwner('PC-20260824BJLW', '财务部', '', wxMap, '办公台式机', 'desktop')).toEqual({
      userUserid: '',
      userName: '',
      useDept: '财务部',
    })
    expect(resolveLvDunOwner('D栋门岗', '', '', wxMap, 'D栋门岗', 'desktop')).toEqual({
      userUserid: '',
      userName: '',
      useDept: '',
    })

    // 同名离职防误绑：终端事业部杨钊已离职，不应跨部门误绑到固晶二部在职杨钊
    const dupWxMap = new Map([
      ['杨钊', [
        { userid: 'YangZhao', name: '杨钊', dept: '固晶二部', status: 'active' },
        { userid: 'YangZhao01', name: '杨钊', dept: '终端事业部', status: 'inactive' },
      ]],
      ['甘朝华', [
        { userid: 'GanZhaoHua', name: '甘朝华', dept: '工程部', status: 'active' },
      ]],
    ])
    expect(resolveLvDunOwner('杨钊', '终端事业部', '', dupWxMap, '办公台式机', 'desktop')).toEqual({
      userUserid: '',
      userName: '杨钊',
      useDept: '终端事业部',
    })
    // 正常单人调岗仍以企微最新部门为准
    expect(resolveLvDunOwner('甘朝华', '研发中心', '', dupWxMap, '办公台式机', 'desktop')).toEqual({
      userUserid: 'GanZhaoHua',
      userName: '甘朝华',
      useDept: '工程部',
    })
  })

  it('builds accurate diff plan with updates, disabled machines, new inserts, and zero false positives', () => {
    const snapshot = {
      groups: [
        { id: 4, name: '物控部', pid: 0 },
        { id: 5, name: '品质部', pid: 0 },
        { id: 34, name: '终端事业部', pid: 0 },
      ],
      comps: [
        { id: 1008, name: 'PC-008', ip: '192.0.2.30', mac: 'aabbcc000001', nick: '包装1', gid: 5 },
        { id: 1119, name: 'PC-036', ip: '192.0.2.36', mac: 'aabbcc000002', nick: '外发电镀', gid: 4 },
        { id: 1099, name: 'PC-099', ip: '192.0.2.99', mac: 'aabbcc000003', nick: '禁用旧机', gid: 5 },
        { id: 1200, name: 'PC-NEW', ip: '192.0.2.200', mac: 'aabbcc000004', nick: '王艺可', gid: 34 },
      ],
      clast: [
        { id: 1008, lot: '2026-11-23 09:00:00' },
        { id: 1119, lot: '2026-11-23 09:00:00' },
        { id: 1099, lot: '2026-11-20 09:00:00' },
        { id: 1200, lot: '2026-11-23 09:00:00' },
      ],
      mce: [
        { id: 1008, ld: 11, dk: 127, au: 31 },
        { id: 1119, ld: 11, dk: 127, au: 31 },
        { id: 1099, ld: 0, dk: 0, au: 0 },
        { id: 1200, ld: 11, dk: 127, au: 31 },
      ],
      hw: {
        '1200': {
          '20202': [{ r: 0, v: 'LENOVO' }],
          '40114': [{ r: 0, v: 'ThinkCentre M740t' }],
          '23001': [{ r: 0, v: '2' }],
        },
      },
    }

    const existing = [
      {
        id: 8, asset_no: 'TK-PC-0008', asset_name: '办公台式机', device_type: 'desktop',
        brand: '华硕', model: 'H310M-D3V', use_dept: '品质部', user_userid: 'GuTingHua',
        user_name: '顾婷花', status: 'in_use', ip_address: '192.0.2.30',
        mac_address: 'AA:BB:CC:00:00:01', lvdun_id: 1008, print_count: 1, remark: null,
      },
      {
        id: 36, asset_no: 'TK-PC-0036', asset_name: '办公台式机', device_type: 'desktop',
        brand: '华硕', model: 'H81M', use_dept: '物控', user_userid: null,
        user_name: '外发电镀', status: 'in_use', ip_address: '192.0.2.36',
        mac_address: 'AA:BB:CC:00:00:02', lvdun_id: 1119, print_count: 0, remark: null,
      },
      {
        id: 99, asset_no: 'TK-PC-0099', asset_name: '办公台式机', device_type: 'desktop',
        brand: '华硕', model: 'H110M', use_dept: '品质部', user_userid: null,
        user_name: '旧员工', status: 'in_use', ip_address: '192.0.2.99',
        mac_address: 'AA:BB:CC:00:00:03', lvdun_id: null, print_count: 0, remark: '绿盾ID: 1099',
      },
    ]

    const wx = [
      { userid: 'WangYiKe', name: '王艺可', dept: '终端事业部', status: 'active' },
    ]

    const plan = buildLvDunSyncPlan(snapshot, existing, wx, { now: new Date('2026-11-23T10:00:00Z') })
    expect(plan.updates).toHaveLength(1)
    expect(plan.updates[0]).toMatchObject({
      assetNo: 'TK-PC-0008',
      oldUserName: '顾婷花',
      newUserName: '包装1',
      newUseDept: '品质部',
      printCount: 1,
    })
    expect(plan.disabled).toHaveLength(1)
    expect(plan.disabled[0]).toMatchObject({ assetNo: 'TK-PC-0099', lvdunId: 1099 })
    expect(plan.inserts).toHaveLength(1)
    expect(plan.inserts[0]).toMatchObject({
      lvdunId: 1200,
      userName: '王艺可',
      userUserid: 'WangYiKe',
      useDept: '终端事业部',
      brand: '联想',
      model: 'ThinkCentre M740t',
      remark: '',
    })
  })

  it('extracts hardware from lvdun bag and refreshes missing hardware fields on existing assets', () => {
    const bag = {
      '20202': [{ r: 0, v: 'XIAOMI' }],
      '40114': [{ r: 0, v: 'TM2427' }],
      '20301': [{ r: 0, v: '74243/26VU00975' }],
      '20101': [{ r: 0, v: 'Intel(R) Core(TM) Ultra 5 125H' }],
      '20602': [
        { r: 0, v: '2GB' }, { r: 1, v: '2GB' }, { r: 2, v: '2GB' }, { r: 3, v: '2GB' },
        { r: 4, v: '2GB' }, { r: 5, v: '2GB' }, { r: 6, v: '2GB' }, { r: 7, v: '2GB' },
      ],
      '20702': [{ r: 0, v: '512GB' }],
      '20703': [{ r: 0, v: '固态硬盘' }],
      '23001': [{ r: 0, v: '1' }],
      '40101': [{ r: 0, v: 'Microsoft Windows 11 专业版' }],
    }
    expect(extractLvDunHardware(bag)).toEqual({
      brand: '小米',
      model: 'TM2427',
      serialNo: '74243/26VU00975',
      cpuSpec: 'Intel Core Ultra 5 125H',
      memorySpec: '16GB',
      diskSpec: '512GB SSD',
      osVersion: 'Windows 11 专业版',
      typeCode: '1',
    })
    expect(extractLvDunHardware({ '20101': [{ r: 0, v: 'Intel Pentium CPU G2030 @ 3.00GHz' }] }).cpuSpec).toBe(
      'Intel Pentium CPU G2030 @ 3.00GHz',
    )

    const snapshot = {
      groups: [{ id: 4, name: '物控部', pid: 0 }],
      comps: [{ id: 2001, name: 'PC-2001', ip: '192.0.2.1', mac: 'aabbcc010001', nick: '测试机', gid: 4 }],
      clast: [{ id: 2001, lot: '2026-12-21 09:00:00' }],
      mce: [{ id: 2001, ld: 11, dk: 127, au: 0 }],
      hw: { '2001': bag },
    }
    const existing = [
      {
        id: 123, asset_no: 'TK-PC-0123', asset_name: '办公台式机', device_type: 'desktop',
        brand: null, model: null, serial_no: null, cpu_spec: null, memory_spec: null, disk_spec: null, os_version: null,
        use_dept: '物控', user_userid: null, user_name: '测试机', status: 'in_use',
        ip_address: '192.0.2.1', mac_address: 'AA:BB:CC:01:00:01', lvdun_id: 2001,
        usb_control_status: 'whitelist', print_control_status: 'allowed', print_count: 0, remark: null,
      },
    ]
    const plan = buildLvDunSyncPlan(snapshot, existing, [], { now: new Date('2026-12-21T10:00:00Z') })
    expect(plan.updates).toHaveLength(1)
    expect(plan.updates[0].hardwareChanges).toEqual([
      { key: 'deviceType', label: '类型', oldValue: 'desktop', newValue: 'laptop' },
      { key: 'assetName', label: '名称', oldValue: '办公台式机', newValue: '办公笔记本' },
      { key: 'brand', label: '品牌', oldValue: '', newValue: '小米' },
      { key: 'model', label: '型号', oldValue: '', newValue: 'TM2427' },
      { key: 'serialNo', label: 'SN', oldValue: '', newValue: '74243/26VU00975' },
      { key: 'cpuSpec', label: 'CPU', oldValue: '', newValue: 'Intel Core Ultra 5 125H' },
      { key: 'memorySpec', label: '内存', oldValue: '', newValue: '16GB' },
      { key: 'diskSpec', label: '硬盘', oldValue: '', newValue: '512GB SSD' },
      { key: 'osVersion', label: '系统', oldValue: '', newValue: 'Windows 11 专业版' },
    ])

    const serverPlan = buildLvDunSyncPlan(
      snapshot,
      [
        {
          id: 115, asset_no: 'TK-PC-0115', asset_name: '服务器', device_type: 'server',
          brand: null, model: null, serial_no: null, cpu_spec: 'i3-4130', memory_spec: '12GB', disk_spec: '233GB', os_version: 'Windows Server 2022',
          use_dept: '物控', user_userid: null, user_name: null, status: 'in_use',
          ip_address: '192.0.2.1', mac_address: 'AA:BB:CC:01:00:01', lvdun_id: 2001,
          usb_control_status: 'whitelist', print_control_status: 'allowed', print_count: 0, remark: null,
        },
      ],
      [],
      { now: new Date('2026-12-21T10:00:00Z') },
    )
    expect(serverPlan.updates).toEqual([])
  })

  it('evaluates LvDun USB control status accurately across group/computer rules, module bits, exemptions, unauthorized, and MAC fallback', () => {
    const snapshot = {
      groups: [
        { id: 10, name: '工程部', pid: 0 },
        { id: 20, name: '总经办', pid: 0 },
      ],
      comps: [
        { id: 101, name: 'PC-101', ip: '192.0.2.101', mac: 'aa0000000101', nick: '员工A', gid: 10 }, // 分组受控 -> whitelist
        { id: 102, name: 'PC-102', ip: '192.0.2.102', mac: 'aa0000000102', nick: '员工B', gid: 20 }, // 单机受控(bit64) -> whitelist
        { id: 103, name: 'PC-103', ip: '192.0.2.103', mac: 'aa0000000103', nick: '员工C', gid: 10 }, // ModuleFilter 32 豁免 -> allowed
        { id: 104, name: 'PC-104', ip: '192.0.2.104', mac: 'aa0000000104', nick: '员工D', gid: 10 }, // ModuleFilter 39 豁免 -> allowed
        { id: 105, name: 'PC-105', ip: '192.0.2.105', mac: 'aa0000000105', nick: '员工E', gid: 10 }, // 无 bit16/bit64 -> allowed
        { id: 106, name: 'PC-106', ip: '192.0.2.106', mac: 'aa0000000106', nick: '旧僵尸', gid: 10 }, // 未授权 -> unmanaged
        { id: 107, name: 'PC-107', ip: '192.0.2.107', mac: 'aa0000000106', nick: '同MAC新机', gid: 10 }, // 同MAC已授权 -> whitelist
      ],
      clast: [
        { id: 101, lot: '2026-11-29 09:00:00' },
        { id: 102, lot: '2026-11-29 09:00:00' },
        { id: 103, lot: '2026-11-29 09:00:00' },
        { id: 104, lot: '2026-11-29 09:00:00' },
        { id: 105, lot: '2026-11-29 09:00:00' },
        { id: 106, lot: '2026-11-29 09:00:00' },
        { id: 107, lot: '2026-11-29 09:00:00' },
      ],
      mce: [
        { id: 101, ld: 11, dk: 16, au: 0 }, // bit16
        { id: 102, ld: 11, dk: 64, au: 0 }, // bit64
        { id: 103, ld: 11, dk: 80, au: 0 },
        { id: 104, ld: 11, dk: 80, au: 0 },
        { id: 105, ld: 11, dk: 3, au: 0 }, // (3 & 80) === 0
        { id: 106, ld: 0, dk: 0, au: 0 }, // 未授权
        { id: 107, ld: 11, dk: 80, au: 0 },
      ],
      driverBlocks: [
        { gid: 10, cid: 0, driverType: 3, controlCode: 2 },
        { gid: 0, cid: 102, driverType: 3, controlCode: 2 },
        { gid: 20, cid: 0, driverType: 2, controlCode: 2 }, // 非 DriverType=3 忽略
      ],
      moduleFilters: [
        { gid: 0, cid: 103, moduleId: 32 },
        { gid: 0, cid: 104, moduleId: 39 },
      ],
      hw: {},
    }

    const existing = [
      { id: 1, asset_no: 'TK-PC-0001', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '工程部', user_userid: null, user_name: '员工A', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:01', lvdun_id: 101, usb_control_status: 'unknown', print_count: 0, remark: null },
      { id: 2, asset_no: 'TK-PC-0002', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '总经办', user_userid: null, user_name: '员工B', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:02', lvdun_id: 102, usb_control_status: 'whitelist', print_count: 0, remark: null },
      { id: 3, asset_no: 'TK-PC-0003', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '工程部', user_userid: null, user_name: '员工C', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:03', lvdun_id: 103, usb_control_status: 'whitelist', print_count: 0, remark: null },
      { id: 4, asset_no: 'TK-PC-0004', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '工程部', user_userid: null, user_name: '员工D', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:04', lvdun_id: 104, usb_control_status: 'unknown', print_count: 0, remark: null },
      { id: 5, asset_no: 'TK-PC-0005', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '工程部', user_userid: null, user_name: '员工E', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:05', lvdun_id: 105, usb_control_status: 'unknown', print_count: 0, remark: null },
      { id: 6, asset_no: 'TK-PC-0006', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '工程部', user_userid: null, user_name: '同MAC新机', status: 'in_use', ip_address: null, mac_address: 'AA:00:00:00:01:06', lvdun_id: null, usb_control_status: 'unknown', print_count: 0, remark: null },
      { id: 7, asset_no: 'TK-PC-0007', asset_name: 'ERP服务器', device_type: 'server', brand: null, model: null, use_dept: '总经办', user_userid: null, user_name: null, status: 'in_use', ip_address: null, mac_address: 'FF:EE:DD:CC:BB:AA', lvdun_id: null, usb_control_status: 'unknown', print_count: 0, remark: null },
    ]

    const diffRes = computeItAssetUsbControlDiffs(snapshot, existing)
    expect(diffRes.total).toBe(7)
    expect(diffRes.counts).toEqual({ whitelist: 3, allowed: 3, unmanaged: 1 })
    expect(diffRes.diffs).toEqual([
      { assetId: 1, assetNo: 'TK-PC-0001', oldStatus: 'unknown', newStatus: 'whitelist' },
      { assetId: 3, assetNo: 'TK-PC-0003', oldStatus: 'whitelist', newStatus: 'allowed' },
      { assetId: 4, assetNo: 'TK-PC-0004', oldStatus: 'unknown', newStatus: 'allowed' },
      { assetId: 5, assetNo: 'TK-PC-0005', oldStatus: 'unknown', newStatus: 'allowed' },
      { assetId: 6, assetNo: 'TK-PC-0006', oldStatus: 'unknown', newStatus: 'whitelist' },
      { assetId: 7, assetNo: 'TK-PC-0007', oldStatus: 'unknown', newStatus: 'unmanaged' },
    ])

    const plan = buildLvDunSyncPlan(snapshot, existing, [], { now: new Date('2026-11-30T01:00:00Z') })
    const serverUpdate = plan.updates.find((u) => u.assetNo === 'TK-PC-0007')
    expect(serverUpdate).toMatchObject({
      oldUsbControlStatus: 'unknown',
      newUsbControlStatus: 'unmanaged',
      oldUserName: '',
      newUserName: '',
    })
    const exemptedUpdate = plan.updates.find((u) => u.assetNo === 'TK-PC-0003')
    expect(exemptedUpdate).toMatchObject({
      oldUsbControlStatus: 'whitelist',
      newUsbControlStatus: 'allowed',
    })
  })

  it('evaluates LvDun print control status with computer-level override, parent group inheritance, virtual printer placeholder, and module 202 bit', () => {
    const snapshot = {
      groups: [
        { id: 28, name: '国际部', pid: 0 },
        { id: 281, name: '国际一组', pid: 28 },
        { id: 30, name: '财务部', pid: 0 },
      ],
      comps: [
        { id: 201, name: 'PC-201', ip: '192.0.2.201', mac: 'bb0000000201', nick: '外贸A', gid: 28 }, // 组级 CtrlSet=8 -> restricted
        { id: 202, name: 'PC-202', ip: '192.0.2.202', mac: 'bb0000000202', nick: '外贸B', gid: 281 }, // 继承父组 CtrlSet=8 -> restricted
        { id: 203, name: 'PC-203', ip: '192.0.2.203', mac: 'bb0000000203', nick: '外贸特批', gid: 28 }, // 单机 CtrlSet=64 + OneNote 覆盖 -> allowed
        { id: 204, name: 'PC-204', ip: '192.0.2.204', mac: 'bb0000000204', nick: '外贸实禁', gid: 28 }, // 单机 CtrlSet=64 + 真实打印机禁用 -> restricted
        { id: 205, name: 'PC-205', ip: '192.0.2.205', mac: 'bb0000000205', nick: '未开202', gid: 28 }, // 未开 bit2 -> allowed
        { id: 206, name: 'PC-206', ip: '192.0.2.206', mac: 'bb0000000206', nick: '财务A', gid: 30 }, // 无策略 -> allowed
      ],
      clast: [
        { id: 201, lot: '2026-11-30 09:00:00' },
        { id: 202, lot: '2026-11-30 09:00:00' },
        { id: 203, lot: '2026-11-30 09:00:00' },
        { id: 204, lot: '2026-11-30 09:00:00' },
        { id: 205, lot: '2026-11-30 09:00:00' },
        { id: 206, lot: '2026-11-30 09:00:00' },
      ],
      mce: [
        { id: 201, ld: 11, dk: 82, au: 0 }, // 80 | 2
        { id: 202, ld: 11, dk: 82, au: 0 },
        { id: 203, ld: 11, dk: 82, au: 0 },
        { id: 204, ld: 11, dk: 82, au: 0 },
        { id: 205, ld: 11, dk: 80, au: 0 }, // 无 bit2
        { id: 206, ld: 11, dk: 82, au: 0 },
      ],
      driverBlocks: [],
      moduleFilters: [],
      printerCtrlSets: [
        { gid: 28, cid: 65535, ctrlSet: 8 },
        { gid: 0, cid: 203, ctrlSet: 64 },
        { gid: 0, cid: 204, ctrlSet: 64 },
      ],
      printerCtrls: [
        { gid: 0, cid: 203, ctrlCode: 1, printerName: 'OneNote (Desktop)', driverName: '' },
        { gid: 0, cid: 204, ctrlCode: 1, printerName: 'HP LaserJet M404', driverName: 'HP Universal' },
      ],
      hw: {},
    }

    const existing = [
      { id: 1, asset_no: 'TK-PC-0201', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '国际销售部', user_userid: null, user_name: '外贸A', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:01', lvdun_id: 201, usb_control_status: 'allowed', print_control_status: 'unknown', print_count: 0, remark: null },
      { id: 2, asset_no: 'TK-PC-0202', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '国际销售部', user_userid: null, user_name: '外贸B', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:02', lvdun_id: 202, usb_control_status: 'allowed', print_control_status: 'unknown', print_count: 0, remark: null },
      { id: 3, asset_no: 'TK-PC-0203', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '国际销售部', user_userid: null, user_name: '外贸特批', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:03', lvdun_id: 203, usb_control_status: 'allowed', print_control_status: 'restricted', print_count: 0, remark: null },
      { id: 4, asset_no: 'TK-PC-0204', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '国际销售部', user_userid: null, user_name: '外贸实禁', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:04', lvdun_id: 204, usb_control_status: 'allowed', print_control_status: 'unknown', print_count: 0, remark: null },
      { id: 5, asset_no: 'TK-PC-0205', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '国际销售部', user_userid: null, user_name: '未开202', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:05', lvdun_id: 205, usb_control_status: 'allowed', print_control_status: 'unknown', print_count: 0, remark: null },
      { id: 6, asset_no: 'TK-PC-0206', asset_name: '台式机', device_type: 'desktop', brand: null, model: null, use_dept: '财务部', user_userid: null, user_name: '财务A', status: 'in_use', ip_address: null, mac_address: 'BB:00:00:00:02:06', lvdun_id: 206, usb_control_status: 'allowed', print_control_status: 'allowed', print_count: 0, remark: null },
      { id: 7, asset_no: 'TK-PC-0207', asset_name: '服务器', device_type: 'server', brand: null, model: null, use_dept: '总经办', user_userid: null, user_name: null, status: 'in_use', ip_address: null, mac_address: 'FF:FF:00:00:02:07', lvdun_id: null, usb_control_status: 'unmanaged', print_control_status: 'unknown', print_count: 0, remark: null },
    ]

    const diffRes = computeItAssetUsbControlDiffs(snapshot, existing)
    expect(diffRes.printCounts).toEqual({ restricted: 3, allowed: 3, unmanaged: 1 })
    expect(diffRes.diffs.map((d) => [d.assetNo, d.newPrintStatus])).toEqual([
      ['TK-PC-0201', 'restricted'],
      ['TK-PC-0202', 'restricted'],
      ['TK-PC-0203', 'allowed'],
      ['TK-PC-0204', 'restricted'],
      ['TK-PC-0205', 'allowed'],
      ['TK-PC-0207', 'unmanaged'],
    ])

    const plan = buildLvDunSyncPlan(snapshot, existing, [], { now: new Date('2026-11-30T02:00:00Z') })
    expect(plan.updates.find((u) => u.assetNo === 'TK-PC-0203')).toMatchObject({
      oldPrintControlStatus: 'restricted',
      newPrintControlStatus: 'allowed',
    })
    expect(plan.updates.find((u) => u.assetNo === 'TK-PC-0207')).toMatchObject({
      oldPrintControlStatus: 'unknown',
      newPrintControlStatus: 'unmanaged',
    })
  })
})
