-- 外贸销售报价单新增前置审核（外贸初审）按钮权限及企微提醒默认配置项
-- 幂等：重复执行不会产生重复菜单、角色授权或配置项；不包含真实员工账号或敏感配置值。

SET @quotation_menu := (
    SELECT menu_id
    FROM sys_menu
    WHERE perms = 'tk_custom:quotation:list'
    ORDER BY menu_id ASC
    LIMIT 1
);

INSERT INTO sys_menu (
    menu_name, parent_id, order_num, path, component, query, route_name,
    is_frame, is_cache, menu_type, visible, status, perms, icon,
    create_by, create_time, remark
)
SELECT
    '报价单初审（外贸一审）', @quotation_menu, 1, '#', NULL, NULL, '',
    1, 0, 'F', '0', '0', 'tk_custom:quotation:preReview', '#',
    'admin', NOW(), '外贸报价单第一关审核权限'
FROM DUAL
WHERE @quotation_menu IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM sys_menu WHERE perms = 'tk_custom:quotation:preReview'
  );

INSERT INTO sys_role_menu (role_id, menu_id)
SELECT 1, m.menu_id
FROM sys_menu m
WHERE m.perms = 'tk_custom:quotation:preReview'
  AND NOT EXISTS (
      SELECT 1 FROM sys_role_menu existing
      WHERE existing.role_id = 1
        AND existing.menu_id = m.menu_id
  );

INSERT INTO sys_config (
    config_name, config_key, config_value, config_type, create_by, create_time, remark
)
SELECT
    '外贸报价单初审提醒接收人', 'tk.quotation.notify.preReviewer', '', 'N',
    'admin', NOW(), '外贸报价单第一关审核企微提醒接收人（逗号分隔企微userid或姓名）'
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM sys_config WHERE config_key = 'tk.quotation.notify.preReviewer'
);
