# Design

## Context

现有前端为原生 HTML/CSS/JavaScript，后端为 Express + MySQL。认证行为已经实现并被前后端测试覆盖；本设计用于说明其接口、数据与安全取舍。需求以 `specs/user-auth/spec.md` 为准，动机见 `proposal.md`。

约束：

- 不修改现有数据库表结构，不迁移历史数据。
- 保持现有前端读取用户字段与存档同步协议兼容。
- 继续使用现有 `jsonwebtoken`、`md5`、`mysql2` 依赖。

## Goals / Non-Goals

**Goals:**

- 明确注册、登录、鉴权、退出的接口契约与错误语义。
- 保证业务接口身份一律来自 token，客户端 `user_id` 不参与鉴权。
- 通过独立测试库与自动化测试验证实现符合规范。

**Non-Goals:**

- 不引入 OAuth、短信验证码、邮箱验证或多因素认证。
- 不新增刷新令牌、令牌黑名单或服务端会话。
- 不升级密码哈希算法，不迁移 MD5 历史密码。
- 不新增登出接口或服务端令牌吊销。

## Decisions

### 1. 采用无状态 JWT，而非服务端 Session

- **选择**：登录成功后签发 HS256 JWT，载荷为 `{ user_id, username, iat, exp }`，默认有效期 24 小时。
- **理由**：项目是前后端分离的静态页面 + API 服务，无状态 token 不需要会话存储，部署简单。
- **备选**：Express Session + Cookie。可服务端吊销，但需要会话存储与跨域 Cookie 配置，改动更大。

### 2. 密钥与有效期通过环境变量配置

- `JWT_SECRET`、`JWT_EXPIRES_IN` 可由环境变量覆盖；未配置时使用开发默认值。
- **理由**：本地开发零配置，部署时可替换密钥；拒绝把生产密钥写入代码。
- **风险控制**：上线必须设置独立 `JWT_SECRET`；更换密钥会使旧 token 全部失效。

### 3. 鉴权中间件统一解析 Bearer token

- 请求头格式：`Authorization: Bearer <token>`，Bearer 前缀大小写不敏感。
- 中间件校验签名、有效期与 `user_id` 合法性，通过后挂载 `req.user = { user_id, username }`。
- 失败分支使用统一响应：缺失 401「未登录或缺少访问令牌」、过期 401「登录已过期，请重新登录」、其他无效 401「身份凭证无效，请重新登录」。
- **备选**：每个路由单独解析 token。会造成重复逻辑与不一致的 401 文案。

### 4. 公开接口与受保护接口在路由层划分

| 接口 | 方法 | 认证 |
| --- | --- | --- |
| `/api/health` | GET | 公开 |
| `/api/user/register` | POST | 公开 |
| `/api/user/login` | POST | 公开 |
| `/api/user/updateInfo` | POST | 需 Bearer token |
| `/api/save/saveGame` | POST | 需 Bearer token |
| `/api/save/getList` | GET | 需 Bearer token |
| `/api/save/getDetail` | GET | 需 Bearer token |
| `/api/save/delete` | POST | 需 Bearer token |
| `/api/save/recordEnding` | POST | 需 Bearer token |
| `/api/user/logout` | — | 不存在，退出为客户端行为 |

- 实现上 `/api/save` 路由整体挂载 `requireAuth`，`/api/user/updateInfo` 单独挂载。
- **理由**：公开面最小化，避免新增业务接口时遗漏鉴权。

### 5. 业务身份只取 `req.user.user_id`

- 角色更新、存档保存/查询/删除、结局记录均使用 token 用户 ID。
- 存档详情与删除在 SQL 中同时限制 `save_id` 与 `user_id`；非本人存档返回 404，避免暴露资源存在性。
- 请求体或查询参数中的旧 `user_id` 被忽略，不参与写入与查询。
- **备选**：先按 `save_id` 查询再在应用层比较 `user_id`。多一次数据暴露面，且容易漏判。

### 6. 登录响应保持扁平用户字段 + token

- 登录成功返回原用户公开字段（`user_id`、`username`、`player_name`、`gender`、`avatar_style`、时间字段）并在同层追加 `token`。
- **理由**：现有前端直接读取 `data.user_id` 等字段；嵌套 `{ user, token }` 会破坏兼容性。

### 7. 密码继续使用 MD5，但明确安全边界

- 注册时对密码做 MD5 后写入 `password CHAR(32)`，登录时对输入做 MD5 后比对。
- **理由**：数据库结构与历史账号均基于 MD5；本次目标为规范化与验证，不做密码迁移。
- **风险控制**：MD5 抗碰撞能力弱，生产环境应升级为 bcrypt/Argon2，并采用登录时渐进式重哈希；该升级不在本次范围。

### 8. 前端 token 独立存储并自动附加

- `kcsj_auth_user` 保存用户公开信息，`kcsj_auth_token` 单独保存 JWT；`getUser()` 要求两者同时存在。
- 受保护请求自动附加 `Authorization: Bearer <token>`；注册、登录请求显式 `auth:false`。
- 退出登录与进入游客模式清除用户信息、token 与游客标记。
- **备选**：token 存在用户对象内。容易在资料更新时丢失或被整体覆盖，且不利于统一附加请求头。

### 9. 接口与数据库设计

#### 接口契约

所有接口返回 `{ code, msg, data }`，成功 HTTP 200 + `code=200` + `msg="success"`；错误 HTTP 状态码与 `code` 一致，`data` 默认 `{}`。

- **注册** `POST /api/user/register`
  - 请求：`{ username, password }`
  - 成功：`data = { user_id, username }`
  - 失败：400（用户名/密码长度、用户名已存在）
- **登录** `POST /api/user/login`
  - 请求：`{ username, password }`
  - 成功：`data = { user_id, username, player_name, gender, avatar_style, register_time, last_login_time, token }`
  - 失败：400（缺少参数）、401（用户名或密码错误）
- **更新角色信息** `POST /api/user/updateInfo`（Bearer）
  - 请求：`{ player_name, gender, avatar_style }`
  - 成功：`data = UserInfo`；失败：400、401、404
- **存档与结局接口**（Bearer）
  - 请求不再接收 `user_id`；保存接口使用 `save_slot`、`current_node` 等既有字段。
  - 失败：400（参数非法）、401（token 问题）、404（用户/存档不存在）

#### 数据库设计（现有结构，无变更）

`users`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` | INT PK AUTO_INCREMENT | 用户主键 |
| `username` | VARCHAR(30) UNIQUE | 登录用户名 |
| `password` | CHAR(32) | MD5 摘要 |
| `player_name` | VARCHAR(20) NULL | 游戏角色名 |
| `gender` | TINYINT NULL | 0 男 / 1 女 |
| `avatar_style` | VARCHAR(20) NULL | 头像样式 |
| `register_time` | DATETIME | 注册时间 |
| `last_login_time` | DATETIME NULL | 最近登录时间 |

`game_saves`：`save_id` 主键、`user_id`、`save_slot`、`current_node`、`favor_data` JSON、`unlocked_endings` JSON、`unlocked_diaries` JSON、`game_progress`、`is_auto`、时间字段；保留 `UNIQUE(user_id, save_slot)`。

`ending_records`：`record_id` 主键、`user_id`、`ending_id`、`ending_name`、`ending_type`、`unlock_time`；保留 `UNIQUE(user_id, ending_id)`。

- 不新增字段、不改数据类型、不做数据迁移。
- 测试使用独立库 `love_game_db_test`，由 `server/sql/init.sql` 重建，正式库不参与测试写入。

### 10. 安全方案汇总

- 密码：MD5 摘要存储，响应不返回密码。
- 传输：使用 Authorization 请求头，不把 token 放入 URL 查询参数。
- 令牌：24 小时过期；签名密钥环境变量化；前端 localStorage 存储。
- 授权：业务接口默认鉴权；SQL 查询同时限定资源 ID 与 token 用户 ID。
- 公开面：仅健康检查、注册、登录。
- 错误：401 文案区分缺失/过期/无效；不返回堆栈或数据库细节。
- Swagger：声明 `BearerAuth`，支持在线填写 token 调试。

## Risks / Trade-offs

- [MD5 已被证明不适合作为现代密码哈希] → 保持兼容，记录升级计划为后续独立变更（bcrypt/Argon2 + 渐进式重哈希）。
- [JWT 无状态，退出无法服务端吊销] → 前端立即清除 token；高安全场景需引入短有效期 + 刷新令牌或黑名单。
- [token 存在 localStorage，存在 XSS 读取风险] → 前端不使用不可信 HTML 注入；生产环境建议 CSP 与 HttpOnly Cookie 方案。
- [24 小时 token 泄露窗口较长] → 生产可缩短有效期并增加刷新机制。
- [默认开发密钥可能被误用于生产] → 部署检查必须设置 `JWT_SECRET`；更换密钥会使旧 token 失效。
- [CORS 当前回显来源] → 生产环境应配置允许域名白名单。
- [无登录限流] → 后续增加按 IP/账号的失败次数限制。

## Migration Plan

1. 不执行数据库迁移；复用现有表。
2. 部署时设置 `JWT_SECRET`、`JWT_EXPIRES_IN`（可选）。
3. 旧版仅保存用户信息、没有 token 的本地会话在升级后会回到登录页，重新登录即可获得 token。
4. 回滚：保留现有表结构与用户数据；回退代码后旧账号仍可通过原 MD5 密码登录。

## Open Questions

- 无。密码算法升级、刷新令牌、登录限流均明确列为后续独立变更，不影响本次规范与任务拆分。
