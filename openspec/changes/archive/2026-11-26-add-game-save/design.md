# Design

## Context

现有 `server/routes/save.js` 已提供保存/覆盖、列表、详情、删除与结局记录接口，`/api/save` 整体挂载 JWT 鉴权，身份来自 `req.user.user_id`。`game_saves` 表已存在 `UNIQUE(user_id, save_slot)` 与用户索引。

当前保存流程为“先 SELECT 再 UPDATE/INSERT”，未使用事务；并发保存同一档位时存在竞态，也缺少显式回滚边界。需求见 `specs/game-save/spec.md`，动机见 `proposal.md`。

## Goals / Non-Goals

**Goals:**

- 统一存档接口契约、参数校验、错误码与统一响应格式。
- 将保存/覆盖流程改为事务 + 行锁，失败整体回滚，并用唯一索引兜底并发。
- 保持存档按 token 用户隔离，跨账号访问统一返回 404。
- 不改表结构、不迁移数据、不影响前端现有同步协议。

**Non-Goals:**

- 不新增存档版本历史、软删除或回收站。
- 不实现跨设备冲突合并策略，仍以“最后保存覆盖同档位”为准。
- 不修改结局记录 `ending_records` 的行为。
- 不调整 `game_progress` 字段类型或扩展存档数据结构。

## Decisions

### 1. 自动存档复用保存接口，不新增端点

- 自动存档使用 `POST /api/save/saveGame`，约定 `save_slot=0`、`is_auto=1`。
- 手动档位使用 `save_slot=1/2/3`；`UNIQUE(user_id, save_slot)` 天然保证自动存档与手动存档互不覆盖。
- **备选**：新增 `/api/save/saveAuto`。会增加重复的参数校验、鉴权与响应逻辑，无额外收益。

### 2. 保存/覆盖使用事务 + 行锁 + 唯一索引兜底

- 在 `server/config/db.js` 新增 `withTransaction(callback)`：从连接池取连接，`beginTransaction`，把连接级 `query` 传给回调，成功 `commit`，异常 `rollback`，最后 `release`。
- `saveGame` 在事务中执行：
  1. 校验 `save_slot`。
  2. 查询 token 用户是否存在。
  3. `SELECT save_id FROM game_saves WHERE user_id = ? AND save_slot = ? FOR UPDATE` 锁定目标档位。
  4. 有记录则按 `save_id` 更新，无记录则插入。
  5. 提交事务并返回 `save_id`。
- 并发首次保存时，`SELECT ... FOR UPDATE` 在唯一索引上形成锁；若数据库隔离级别导致并发插入，捕获 `ER_DUP_ENTRY` 后回滚并重试一次，重试时读取已存在记录并更新。
- 唯一索引 `uk_user_slot` 是最终一致性保障，不依赖应用层判断。
- **备选**：单语句 `INSERT ... ON DUPLICATE KEY UPDATE` 更短，但需求明确要求事务保证；事务方案也为后续一次保存多张表预留回滚边界。

### 3. 身份与查询范围只取 `req.user.user_id`

- 列表：`WHERE user_id = ?`。
- 详情：`WHERE save_id = ? AND user_id = ?`。
- 删除：`DELETE ... WHERE save_id = ? AND user_id = ?`。
- 保存：写入 `user_id` 来自 token，忽略请求体 `user_id`。
- 跨账号详情/删除返回 404「存档不存在」，不使用 403，避免暴露资源存在性。
- **备选**：先按 `save_id` 查询再在应用层比较用户。多一次数据读取，容易漏判。

### 4. JSON 字段读写保持现有兼容策略

- 写入使用 `toJsonText`：对象/数组序列化为 JSON 文本，字符串原样保存，空值使用默认值。
- 读取使用 `parseJson`：字符串尝试解析，失败时保留原文，`null`/空值回退默认值。
- 默认值：`favor_data={}`、`unlocked_endings=[]`、`unlocked_diaries=[]`、`game_progress={}`。
- 不在此次引入严格 JSON 校验，避免改变现有前端已保存格式；非法 JSON 字符串导致的数据库错误由 500 统一兜底。

### 5. 参数校验与错误码

| 场景 | HTTP/code | 提示 |
| --- | --- | --- |
| `save_slot` 非整数或为负 | 400 | `save_slot 不合法` |
| `save_id` 非正整数 | 400 | `save_id 不合法` |
| 令牌缺失/格式错误 | 401 | `未登录或缺少访问令牌` |
| 令牌过期 | 401 | `登录已过期，请重新登录` |
| 令牌无效或缺少 `user_id` | 401 | `身份凭证无效，请重新登录` |
| 令牌用户不存在 | 404 | `用户不存在` |
| 存档不存在或不属于当前用户 | 404 | `存档不存在` |
| 未预期数据库/服务异常 | 500 | `服务器内部错误`，`data={}`，不暴露 SQL/堆栈 |

- 校验在写数据库之前完成，非法请求不产生写入。
- 错误响应 HTTP 状态码与 `code` 一致，`data` 为空对象。

### 6. 接口契约

统一响应：`{ code, msg, data }`；成功 HTTP 200 + `code=200` + `msg="success"`。

- `POST /api/save/saveGame`（Bearer）
  - 请求：`save_slot`（必填，非负整数，0 自动 / 1-3 手动）、`current_node`、`favor_data`、`unlocked_endings`、`unlocked_diaries`、`game_progress`、`is_auto`
  - 成功：`data={ save_id, save_slot }`
  - 失败：400 / 401 / 404 / 500
- `GET /api/save/getList`（Bearer）
  - 成功：`data={ list: SaveItem[], total }`，按 `update_time DESC, save_id DESC`
  - 失败：401 / 500
- `GET /api/save/getDetail?save_id=1`（Bearer）
  - 成功：`data=SaveItem`
  - 失败：400 / 401 / 404 / 500
- `POST /api/save/delete`（Bearer）
  - 请求：`{ save_id }`
  - 成功：`data={ save_id }`
  - 失败：400 / 401 / 404 / 500

`SaveItem` 包含：`save_id`、`user_id`、`save_slot`、`current_node`、`favor_data`、`unlocked_endings`、`unlocked_diaries`、`game_progress`、`is_auto`、`create_time`、`update_time`。

### 7. 数据库设计（不修改现有结构）

`game_saves` 表：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `save_id` | INT PK AUTO_INCREMENT | 存档主键 |
| `user_id` | INT NOT NULL | 所属用户，来自 JWT |
| `save_slot` | TINYINT NOT NULL | 0 自动，1-3 手动 |
| `current_node` | VARCHAR(50) NOT NULL | 当前剧情节点 |
| `favor_data` | JSON | 好感度数据 |
| `unlocked_endings` | JSON | 已解锁结局 ID 数组 |
| `unlocked_diaries` | JSON | 已解锁日记 ID 数组 |
| `game_progress` | VARCHAR(50) | 进度附加信息（当前用于存档时间戳等） |
| `is_auto` | TINYINT | 0 手动 / 1 自动 |
| `create_time` | DATETIME | 创建时间 |
| `update_time` | DATETIME | 更新时间 |

索引：`PRIMARY KEY(save_id)`、`UNIQUE KEY uk_user_slot(user_id, save_slot)`、`KEY idx_user_id(user_id)`。

- 不新增字段、不改类型、不迁移数据。
- `game_progress` 当前长度有限，仅存紧凑的进度附加信息；若后续需要完整章节快照，另起变更扩展字段。

### 8. 事务实现与连接管理

- `withTransaction` 必须在 `finally` 中 `release()` 连接，避免连接池耗尽。
- 事务回调内所有 SQL 必须使用同一连接对象，禁止混用全局 `query`。
- 捕获异常后先 `rollback` 再抛出，由全局异常处理返回 500。
- 对 `ER_DUP_ENTRY` 做一次重试；仍失败则回滚并返回 500。
- 列表、详情、删除为单语句操作，不额外开启事务。

### 9. 安全与数据保护

- 所有存档接口挂载 `requireAuth`，无令牌不进入业务逻辑。
- SQL 参数化查询，避免注入。
- 响应不返回数据库密码、SQL、堆栈。
- 不记录 token 与完整存档内容到日志。
- 现有数据保留：只改写入流程，不重建表、不删除记录。

## Risks / Trade-offs

- [事务持有连接期间发生慢查询，占用连接池] → 事务内只执行必要 SQL，避免网络/文件操作；连接池上限 10。
- [并发首次保存可能触发唯一键冲突] → 捕获 `ER_DUP_ENTRY` 后重试一次，唯一索引兜底。
- [死锁或锁等待超时] → 失败回滚并返回 500；前端已有本地存档兜底，可重试。
- [`game_progress` VARCHAR(50) 容量有限] → 只存紧凑进度信息；扩展需求另起变更，避免本次改表。
- [非法 JSON 字符串仍可能导致数据库错误] → 由 500 统一响应兜底；后续可增加字段级校验。
- [保存覆盖无历史版本] → 与现有产品行为一致；如需历史版本另立变更。
- [跨账号使用 404 而非 403，前端无法区分不存在与无权限] → 这是有意的资源隐藏策略。

## Migration Plan

1. 无需数据库迁移；沿用 `game_saves` 表、索引与历史数据。
2. 部署新代码后保存接口自动使用事务，旧存档可直接读取与覆盖。
3. 回滚时恢复旧保存逻辑即可，表结构与数据不受影响。
4. 测试使用独立库 `love_game_db_test`；正式库只读验证，不执行测试写入。

## Open Questions

- 无。事务重试次数、JSON 字段扩展与存档历史均已在设计中明确边界，或列为后续独立变更。
