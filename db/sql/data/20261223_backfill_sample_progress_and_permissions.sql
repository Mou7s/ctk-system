-- 客户样品进度历史数据回填、部门级按钮权限与企微提醒占位配置
-- 幂等：重复执行不会覆盖已流转的新单，不会产生重复菜单/授权/配置。
-- 说明：仅含占位配置，不含任何真实账号、姓名、IP 或密钥。

-- 1. 回填历史 sample_no（SMP-L-XXXXXX）
UPDATE tk_sample_progress
SET sample_no = CONCAT('SMP-L-', LPAD(id, 6, '0'))
WHERE sample_no IS NULL OR TRIM(sample_no) = '';

-- 2. 回填历史 sample_source：supplier_code 非空视为外协，其余保持 NULL 待业务确认
UPDATE tk_sample_progress
SET sample_source = 'outsource'
WHERE sample_source IS NULL
  AND supplier_code IS NOT NULL
  AND TRIM(supplier_code) <> '';

-- 3. 回填历史 workflow_stage（仅针对无履历且仍停留在默认 sales_draft 的旧单）
UPDATE tk_sample_progress sp
SET sp.workflow_stage = CASE sp.progress_status
    WHEN 'converted' THEN 'done'
    WHEN 'closed' THEN 'done'
    WHEN 'shipped' THEN 'done'
    WHEN 'testing' THEN 'pending_qc'
    WHEN 'received' THEN 'pending_merch'
    WHEN 'purchasing' THEN 'pending_purchase'
    WHEN 'waiting_sample' THEN 'pending_purchase'
    WHEN 'abnormal' THEN 'rework'
    ELSE sp.workflow_stage
END
WHERE sp.workflow_stage = 'sales_draft'
  AND sp.progress_status <> 'registered'
  AND NOT EXISTS (
      SELECT 1 FROM tk_sample_progress_round r WHERE r.sample_id = sp.id
  );

-- 4. 回填历史 on_time_status
UPDATE tk_sample_progress
SET on_time_status = CASE
    WHEN DATEDIFF(COALESCE(actual_delivery_date, expected_delivery_date), sample_required_date) <= 0 THEN 'on_time'
    WHEN DATEDIFF(COALESCE(actual_delivery_date, expected_delivery_date), sample_required_date) <= 5 THEN 'overdue_1_5'
    WHEN DATEDIFF(COALESCE(actual_delivery_date, expected_delivery_date), sample_required_date) <= 20 THEN 'overdue_5_20'
    WHEN DATEDIFF(COALESCE(actual_delivery_date, expected_delivery_date), sample_required_date) <= 30 THEN 'overdue_20_30'
    ELSE 'overdue_30_plus'
END
WHERE on_time_status IS NULL
  AND sample_required_date IS NOT NULL
  AND COALESCE(actual_delivery_date, expected_delivery_date) IS NOT NULL;

-- 5. 补充部门级权限按钮（挂在 menu_id = 2222 下；兼容无 2222 菜单的开源初始化库）
SET @sample_menu := (
    SELECT menu_id
    FROM sys_menu
    WHERE menu_id = 2222
       OR perms = 'tk_custom:sampleProgress:list'
       OR path = 'sampleProgress'
    ORDER BY (menu_id = 2222) DESC, menu_id ASC
    LIMIT 1
);

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT '样品进度-业务员权限', @sample_menu, 10, '#', NULL, NULL, '', 1, 0, 'F', '0', '0',
       'tk_custom:sampleProgress:sales', '#', 'admin', NOW(), '填写并提交表格1（业务申请），不可见供应商字段'
FROM DUAL
WHERE @sample_menu IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:sampleProgress:sales');

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT '样品进度-外协采购权限', @sample_menu, 11, '#', NULL, NULL, '', 1, 0, 'F', '0', '0',
       'tk_custom:sampleProgress:purchase', '#', 'admin', NOW(), '填写并提交表格2（外协采购），默认脱敏客户信息'
FROM DUAL
WHERE @sample_menu IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:sampleProgress:purchase');

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT '样品进度-跟单员权限', @sample_menu, 12, '#', NULL, NULL, '', 1, 0, 'F', '0', '0',
       'tk_custom:sampleProgress:merch', '#', 'admin', NOW(), '填写并提交表格3（跟单控制）与NG返工指派'
FROM DUAL
WHERE @sample_menu IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:sampleProgress:merch');

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT '样品进度-质检权限', @sample_menu, 13, '#', NULL, NULL, '', 1, 0, 'F', '0', '0',
       'tk_custom:sampleProgress:qc', '#', 'admin', NOW(), '填写并提交表格4（质检反馈），默认脱敏客户信息'
FROM DUAL
WHERE @sample_menu IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:sampleProgress:qc');

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT '样品进度-查看客户信息', @sample_menu, 14, '#', NULL, NULL, '', 1, 0, 'F', '0', '0',
       'tk_custom:sampleProgress:viewCustomer', '#', 'admin', NOW(), '允许查看客户名称、客户编号与原始规格书'
FROM DUAL
WHERE @sample_menu IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:sampleProgress:viewCustomer');

-- 默认授予管理员角色（role_id = 1）
INSERT INTO sys_role_menu (role_id, menu_id)
SELECT 1, m.menu_id
FROM sys_menu m
WHERE m.perms IN (
    'tk_custom:sampleProgress:sales',
    'tk_custom:sampleProgress:purchase',
    'tk_custom:sampleProgress:merch',
    'tk_custom:sampleProgress:qc',
    'tk_custom:sampleProgress:viewCustomer'
)
  AND NOT EXISTS (
      SELECT 1 FROM sys_role_menu existing
      WHERE existing.role_id = 1 AND existing.menu_id = m.menu_id
  );

-- 6. 企业微信提醒接收人占位配置（默认留空，由运维在系统参数中配置企微 userid 或姓名）
INSERT INTO sys_config (config_name, config_key, config_value, config_type, create_by, create_time, remark)
SELECT '样品进度提醒-外协采购', 'tk.sampleProgress.notify.purchase', '', 'N', 'admin', NOW(), '逗号分隔企微userid或姓名（不含客户名称）'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sys_config WHERE config_key = 'tk.sampleProgress.notify.purchase');

INSERT INTO sys_config (config_name, config_key, config_value, config_type, create_by, create_time, remark)
SELECT '样品进度提醒-跟单员', 'tk.sampleProgress.notify.merch', '', 'N', 'admin', NOW(), '逗号分隔企微userid或姓名'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sys_config WHERE config_key = 'tk.sampleProgress.notify.merch');

INSERT INTO sys_config (config_name, config_key, config_value, config_type, create_by, create_time, remark)
SELECT '样品进度提醒-质检', 'tk.sampleProgress.notify.qc', '', 'N', 'admin', NOW(), '逗号分隔企微userid或姓名（不含客户名称）'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sys_config WHERE config_key = 'tk.sampleProgress.notify.qc');

INSERT INTO sys_config (config_name, config_key, config_value, config_type, create_by, create_time, remark)
SELECT '样品进度提醒-业务员', 'tk.sampleProgress.notify.sales', '', 'N', 'admin', NOW(), '逗号分隔企微userid或姓名'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sys_config WHERE config_key = 'tk.sampleProgress.notify.sales');
