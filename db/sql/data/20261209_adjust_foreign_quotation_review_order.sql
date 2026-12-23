-- 外贸销售报价单审核顺序调整：一审(preReview) 与 二审(initialReview) 在两个审核角色之间对调
-- 外贸四级审核：初审/一审(preReview) → 二审(initialReview) → 三审(secondReview) → 终审(finalReview)
--   注意：sys_menu 中 initialReview 的菜单名是历史遗留的「报价单初审」，运行时外贸口径为「二审」；
--   审核环节以状态(PENDING_PRE_REVIEW / PENDING_INITIAL / ...)与权限点为准，勿只看菜单名判断顺序。
-- 目标角色（role_key）：
--   development_purchaser              承担一审 preReview
--   foreign_quotation_second_reviewer  承担二审 initialReview
-- 本迁移幂等：授权用 NOT EXISTS 补授，回收按 role_key + perms 精确删除，可重复执行。
-- 通知收件人属于环境配置（sys_config：tk.quotation.notify.preReviewer / initialReviewer），
--   值为真实企微账号，按开源规约不写入 Git，由部署方在数据库直接维护；本文件不含任何员工姓名或企微 userid。
-- 执行后相关用户刷新页面（getInfo 重拉权限）或重新登录生效。

-- 1) 补授一审 preReview 给 development_purchaser
INSERT INTO sys_role_menu (role_id, menu_id)
SELECT r.role_id, m.menu_id
FROM sys_role r
JOIN sys_menu m ON m.perms = 'tk_custom:quotation:preReview'
WHERE r.role_key = 'development_purchaser'
  AND r.del_flag = '0'
  AND m.status = '0'
  AND NOT EXISTS (
    SELECT 1 FROM sys_role_menu e
    WHERE e.role_id = r.role_id AND e.menu_id = m.menu_id
  );

-- 2) 补授二审 initialReview 给 foreign_quotation_second_reviewer
INSERT INTO sys_role_menu (role_id, menu_id)
SELECT r.role_id, m.menu_id
FROM sys_role r
JOIN sys_menu m ON m.perms = 'tk_custom:quotation:initialReview'
WHERE r.role_key = 'foreign_quotation_second_reviewer'
  AND r.del_flag = '0'
  AND m.status = '0'
  AND NOT EXISTS (
    SELECT 1 FROM sys_role_menu e
    WHERE e.role_id = r.role_id AND e.menu_id = m.menu_id
  );

-- 3) 回收 development_purchaser 旧的二审 initialReview（对调到一审）
DELETE rm FROM sys_role_menu rm
JOIN sys_role r ON r.role_id = rm.role_id
JOIN sys_menu m ON m.menu_id = rm.menu_id
WHERE r.role_key = 'development_purchaser'
  AND m.perms = 'tk_custom:quotation:initialReview';

-- 4) 回收 foreign_quotation_second_reviewer 旧的一审 preReview（对调到二审）
DELETE rm FROM sys_role_menu rm
JOIN sys_role r ON r.role_id = rm.role_id
JOIN sys_menu m ON m.menu_id = rm.menu_id
WHERE r.role_key = 'foreign_quotation_second_reviewer'
  AND m.perms = 'tk_custom:quotation:preReview';
