# Proposal

## Why

项目已经实现注册、登录、JWT 鉴权与退出功能，但缺少正式的需求规范与可验证场景，后续迭代难以判断行为是否被破坏。本次变更将现有认证能力固化为 `user-auth` 主规范基线，并以已通过的前后端自动化测试作为实现证据。

## What Changes

- 新建 `user-auth` 能力规范，覆盖注册、登录、JWT 鉴权、退出四类行为。
- 明确公开接口与受保护接口边界，以及 token 缺失、过期、无效时的 401 语义。
- 明确账号数据模型：用户名唯一、密码 MD5 存储、角色信息字段与最近登录时间。
- 记录退出功能为前端清除本地用户信息与 token，服务端采用无状态 JWT，不提供 token 吊销接口。
- 本次不修改运行时业务行为，不新增数据库字段，不产生 BREAKING 变更；以现有 Jest + Supertest、Vitest 测试结果确认实现符合规范。

## Capabilities

### New Capabilities

- `user-auth`: 用户注册、登录、JWT 身份鉴权与客户端退出的完整认证能力。

### Modified Capabilities

- 无。项目当前没有已归档的主规范，本次为首个认证能力规范。

## Impact

- 后端：`server/routes/user.js`、`server/routes/save.js`、`server/routes/health.js`、`server/middleware/auth.js`、`server/config/jwt.js`、`server/app.js`、`server/utils/response.js`、Swagger 配置与后端测试。
- 前端：`js/auth.js`、`js/ui.js`、`index.html` 中的登录态、请求头与退出流程。
- 数据库：复用现有 `users`、`game_saves`、`ending_records` 表，无结构变更、无数据迁移。
- 依赖：继续使用 `jsonwebtoken`、`md5`、`express`、`mysql2`；不新增运行时依赖。
