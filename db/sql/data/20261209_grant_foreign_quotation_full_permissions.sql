-- 外贸销售报价单：终审人员（外贸总监、副总经理）补齐报价单全权限
-- 覆盖权限点：查看 / 上传 / 外贸初审 / 二审 / 三审 / 终审 / 下载 / 价格分析
-- 幂等：按角色标识 + 菜单权限标识匹配，重复执行不会产生重复授权；不含真实员工账号。
-- 终审提醒接收人属于环境配置（sys_config tk.quotation.notify.finalReviewer），由部署方按企微账号填写，本迁移不写入。
-- 执行完成后用户刷新页面（getInfo 重新拉取权限）即可生效，无需改代码。

INSERT INTO sys_role_menu (role_id, menu_id)
SELECT r.role_id, m.menu_id
FROM sys_role r
JOIN sys_menu m
  ON m.perms IN (
    'tk_custom:quotation:list',
    'tk_custom:quotation:upload',
    'tk_custom:quotation:preReview',
    'tk_custom:quotation:initialReview',
    'tk_custom:quotation:secondReview',
    'tk_custom:quotation:finalReview',
    'tk_custom:quotation:download',
    'tk_custom:quotation:analysis'
  )
WHERE r.role_key IN ('deputy_general_manager', 'foreign_trade_director')
  AND r.del_flag = '0'
  AND m.status = '0'
  AND NOT EXISTS (
    SELECT 1
    FROM sys_role_menu existing
    WHERE existing.role_id = r.role_id
      AND existing.menu_id = m.menu_id
  );

-- 同时补齐这些菜单的上级目录，保证侧边栏能挂出报价单页面
INSERT INTO sys_role_menu (role_id, menu_id)
SELECT r.role_id, parent.menu_id
FROM sys_role r
JOIN sys_menu m
  ON m.perms IN (
    'tk_custom:quotation:list',
    'tk_custom:quotation:upload',
    'tk_custom:quotation:preReview',
    'tk_custom:quotation:initialReview',
    'tk_custom:quotation:secondReview',
    'tk_custom:quotation:finalReview',
    'tk_custom:quotation:download',
    'tk_custom:quotation:analysis'
  )
JOIN sys_menu parent ON parent.menu_id = m.parent_id
WHERE r.role_key IN ('deputy_general_manager', 'foreign_trade_director')
  AND r.del_flag = '0'
  AND m.status = '0'
  AND NOT EXISTS (
    SELECT 1
    FROM sys_role_menu existing
    WHERE existing.role_id = r.role_id
      AND existing.menu_id = parent.menu_id
  );
