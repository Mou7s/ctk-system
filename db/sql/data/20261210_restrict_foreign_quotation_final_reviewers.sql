-- 外贸销售报价单：终审人员（副总经理、外贸总监）收紧为「仅终审」
-- 回收前置审核权限：一审（preReview）/ 二审（initialReview）/ 三审（secondReview）
-- 保留权限：查看（list）/ 新建上传（upload）/ 终审（finalReview）/ 下载（download）/ 价格分析（analysis）
-- 说明：终审本身为或签机制，拥有 finalReview 权限的任意一人均可完成终审，并自动具备查看全部报价单与下载他人已通过报价单能力。
-- 幂等：按角色标识 + 菜单权限标识精准删除，不含真实员工账号；如需恢复可重新执行 20261209_grant_foreign_quotation_full_permissions.sql。
-- 执行完成后用户刷新页面（getInfo 重新拉取权限）或重新登录即可生效。

DELETE rm
FROM sys_role_menu rm
JOIN sys_role r ON r.role_id = rm.role_id
JOIN sys_menu m ON m.menu_id = rm.menu_id
WHERE r.role_key IN ('deputy_general_manager', 'foreign_trade_director')
  AND r.del_flag = '0'
  AND m.perms IN (
    'tk_custom:quotation:preReview',
    'tk_custom:quotation:initialReview',
    'tk_custom:quotation:secondReview'
  );
