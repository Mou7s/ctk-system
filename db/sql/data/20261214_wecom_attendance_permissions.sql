-- 为「考勤核算」菜单补齐按钮级写权限：编辑财务档案/免打卡（:edit）与归档同步（:sync）
-- 幂等：重复执行不会产生重复按钮菜单或角色授权。

SET @wecom_att_menu = (
    SELECT menu_id
    FROM sys_menu
    WHERE perms = 'tk_custom:wecomAttendance:list' OR path = 'wecomAttendance'
    ORDER BY menu_id DESC
    LIMIT 1
);

-- 1. 新增「编辑财务档案/免打卡」按钮权限
INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT
    '编辑考勤财务档案', @wecom_att_menu, 1, '', NULL, NULL, '',
    1, 0, 'F', '0', '0', 'tk_custom:wecomAttendance:edit',
    '#', 'admin', NOW(), '编辑员工工号、财务分组、免打卡及备注'
FROM DUAL
WHERE @wecom_att_menu IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM sys_menu
      WHERE perms = 'tk_custom:wecomAttendance:edit'
  );

-- 2. 新增「归档同步」按钮权限
INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT
    '同步企微考勤归档', @wecom_att_menu, 2, '', NULL, NULL, '',
    1, 0, 'F', '0', '0', 'tk_custom:wecomAttendance:sync',
    '#', 'admin', NOW(), '手动触发企业微信考勤历史归档同步'
FROM DUAL
WHERE @wecom_att_menu IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM sys_menu
      WHERE perms = 'tk_custom:wecomAttendance:sync'
  );

SET @wecom_att_edit_menu = (
    SELECT menu_id FROM sys_menu
    WHERE perms = 'tk_custom:wecomAttendance:edit'
    ORDER BY menu_id DESC LIMIT 1
);

SET @wecom_att_sync_menu = (
    SELECT menu_id FROM sys_menu
    WHERE perms = 'tk_custom:wecomAttendance:sync'
    ORDER BY menu_id DESC LIMIT 1
);

-- 3. 同步授予已拥有「考勤核算」查看权限的角色（后续可按需回收普通只读角色）
INSERT INTO sys_role_menu (role_id, menu_id)
SELECT DISTINCT role_id, @wecom_att_edit_menu
FROM sys_role_menu
WHERE menu_id = @wecom_att_menu
  AND @wecom_att_edit_menu IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM sys_role_menu existing
      WHERE existing.role_id = sys_role_menu.role_id
        AND existing.menu_id = @wecom_att_edit_menu
  );

INSERT INTO sys_role_menu (role_id, menu_id)
SELECT DISTINCT role_id, @wecom_att_sync_menu
FROM sys_role_menu
WHERE menu_id = @wecom_att_menu
  AND @wecom_att_sync_menu IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM sys_role_menu existing
      WHERE existing.role_id = sys_role_menu.role_id
        AND existing.menu_id = @wecom_att_sync_menu
  );
