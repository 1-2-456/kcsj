# Tasks

## 1. 事务基础与保存流程

- [x] 1.1 在 `server/config/db.js` 增加 `withTransaction` 辅助方法（begin / commit / rollback / release），验证成功提交、异常回滚与连接释放均有数据库测试覆盖
- [x] 1.2 重构 `saveGame`：在事务内校验用户、使用 `SELECT ... FOR UPDATE` 锁定档位、更新或插入，并处理 `ER_DUP_ENTRY` 重试一次，验证保存/覆盖与并发同档位测试通过
- [x] 1.3 保持 JSON 字段序列化与默认值、自动存档 `save_slot=0` / `is_auto=1` 语义，验证自动存档独立保存、自身覆盖与手动档位共存测试通过

## 2. 列表、详情与删除

- [x] 2.1 实现仅查询 token 用户存档的列表接口，按更新时间倒序返回 `list` 与 `total`，验证本人列表、空列表与排序测试通过
- [x] 2.2 实现按 `save_id + user_id` 查询详情，非法 ID 返回 400、不存在或非本人返回 404，验证详情与跨账号读取测试通过
- [x] 2.3 实现按 `save_id + user_id` 删除存档，非法 ID 返回 400、不存在或非本人返回 404，验证删除与跨账号删除测试通过

## 3. 鉴权、参数校验与统一响应

- [x] 3.1 确认 `/api/save` 所有接口挂载 JWT 鉴权，验证未携带、过期、无效 token 均返回 401 且不进入业务写入
- [x] 3.2 实现 `save_slot` 非负整数、`save_id` 正整数校验与用户不存在 404，验证非法参数不写数据库、数据库异常返回不泄露细节的 500
- [x] 3.3 确认成功与失败响应均为 `{ code, msg, data }`，HTTP 状态码与 `code` 一致、错误 `data={}`，验证响应格式测试通过

## 4. 数据完整性与回归

- [x] 4.1 验证 `game_saves` 字段完整往返、唯一索引 `uk_user_slot` 生效、表结构未变更，验证数据库 CRUD 与 JSON 字段测试通过
- [x] 4.2 执行 `cd server && npm test`，确认全部测试套件通过，并确认正式库 `love_game_db` 数据未被测试写入

## Workflow follow-up

- 执行 apply 流程逐项确认任务并勾选完成。
- 归档变更并同步主规范到 `openspec/specs/game-save/spec.md`。
- 归档后验证主规范包含 Purpose 与全部 Requirement 场景。
