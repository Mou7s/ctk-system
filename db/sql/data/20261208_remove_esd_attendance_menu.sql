-- 下线并清理原「ESD门禁记录」页面菜单及按钮权限（menu_id=2255 及其子按钮 menu_id=2256）
-- 注意：严禁影响企业微信考勤核算菜单（menu_id=2277, path='wecomAttendance'）。
-- 执行完成后请清理 sys_cache 中的会话/菜单缓存并重新登录生效。

DELETE FROM sys_role_menu
WHERE menu_id IN (
  SELECT menu_id FROM sys_menu
  WHERE menu_id IN (2255, 2256)
     OR parent_id = 2255
     OR (path = 'attendance' AND component = 'tk_custom/attendance/index')
     OR perms IN ('tk_custom:attendance:list', 'tk_custom:attendance:query')
);

DELETE FROM sys_menu
WHERE menu_id IN (2255, 2256)
   OR parent_id = 2255
   OR (path = 'attendance' AND component = 'tk_custom/attendance/index')
   OR perms IN ('tk_custom:attendance:list', 'tk_custom:attendance:query');
