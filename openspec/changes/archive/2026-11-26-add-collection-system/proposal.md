# Proposal

## Why

角色图鉴、收集统计、语音播放与心动数据看板已经实现，但缺少正式规范来约束男女嘉宾视角、收集数据口径、账号绑定与本地持久化边界。本次变更为现有收集系统建立 `collection-system` 规范基线，避免后续迭代破坏统计口径或跨账号行为。

## What Changes

- 新建 `collection-system` 能力规范，覆盖角色图鉴卡片、男女嘉宾切换、收集进度、语音播放与数据看板。
- 明确收集物口径：结局、回忆 CG、心动日记；统计按当前嘉宾视角的 4 位角色计算。
- 明确账号绑定范围：结局解锁写入服务端 `ending_records`；结局与日记随 `game_saves` 存档同步；回忆 CG 为浏览器本地持久化，不新增服务端字段。
- 明确数据看板三类图表：好感度雷达图、收集进度环形图、章节推进柱状图，以及登录后从云端存档同步。
- 明确本地存储键、旁观视角隐藏规则、语音单实例播放与缺失音频处理。
- 本次不修改运行时行为、不新增数据库表/字段、不新增依赖；以现有实现和自动化测试作为验证基线。

## Capabilities

### New Capabilities

- `collection-system`: 角色图鉴、收集进度、收集详情、语音播放、心动数据看板以及结局/收集数据的本地与服务端持久化边界。

### Modified Capabilities

- 无。`user-auth` 提供 JWT 身份，`game-save` 提供存档读写与用户隔离；本能力只消费它们，不修改其需求。

## Impact

- 前端：`js/ui.js`、`js/dashboard.js`、`js/ending.js`、`js/memoryCG.js`、`js/diary.js`、`js/favor.js`、`js/auth.js`、`index.html`、`css/style.css`。
- 后端：`server/routes/save.js` 的 `recordEnding` 与存档 JSON 字段；不新增接口、不改表结构。
- 数据：复用 `ending_records` 与 `game_saves.unlocked_endings/unlocked_diaries`；回忆 CG 继续使用 localStorage。
- 依赖：Chart.js 继续通过 CDN 引入，不新增本地依赖。
