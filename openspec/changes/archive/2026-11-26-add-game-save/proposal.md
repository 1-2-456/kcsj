# Proposal

## Why

游戏存档接口已经实现，但缺少正式规范；同时当前保存流程采用“先查询、再更新或插入”的多步写法，没有显式事务，两个并发保存请求可能产生竞态。本次变更将存档能力固化为 `game-save` 规范，并补齐保存流程的事务一致性。

## What Changes

- 新建 `game-save` 能力规范，覆盖保存/覆盖存档、自动存档、存档列表、存档详情、删除存档。
- 明确所有存档接口必须通过 JWT 鉴权，业务身份只来自 token，存档按用户完全隔离。
- 明确 `game_saves` 数据结构：剧情节点、好感度 JSON、解锁结局/日记、章节进度、档位与时间字段。
- 为保存/覆盖流程增加数据库事务、行锁与唯一索引兜底，失败时整体回滚；不修改现有表结构。
- 统一响应格式、参数校验、错误码与中文提示，保持与现有存档接口兼容。
- 更新后端自动化测试，覆盖事务成功/回滚、并发同档位保存、跨账号隔离。

## Capabilities

### New Capabilities

- `game-save`: 游戏存档的保存、自动存档、列表、详情、删除及用户级数据隔离能力。

### Modified Capabilities

- 无。`user-auth` 已定义令牌身份与通用鉴权规则，本变更只消费该能力，不修改其需求。

## Impact

- 后端：`server/routes/save.js`、`server/config/db.js`（新增事务辅助）、`server/__tests__/integration/save.test.js`、`server/__tests__/database/crud.test.js`。
- 数据库：复用现有 `game_saves` 表与 `UNIQUE(user_id, save_slot)` 索引，无结构变更、无数据迁移。
- 前端：保存/自动存档/云端同步协议保持不变，无需修改。
- 依赖：不新增运行时依赖。
