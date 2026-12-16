# Design

## Context

角色图鉴、收集统计、语音与看板均由原生前端实现：`js/ui.js` 负责图鉴与收集视图，`js/dashboard.js` 负责 Chart.js 图表，`js/ending.js`、`js/memoryCG.js`、`js/diary.js` 分别维护三类收集记录，`js/favor.js` 维护好感度。后端 `server/routes/save.js` 提供存档与结局记录接口，`/api/save` 整体走 JWT 鉴权。

需求见 `specs/collection-system/spec.md`，动机见 `proposal.md`。本次以现有实现为基线，不新增运行时行为。

## Goals / Non-Goals

**Goals:**

- 固化图鉴、收集统计、语音与看板的行为与统计口径。
- 明确结局、日记、CG 三类收集物的持久化位置与账号绑定边界。
- 明确旁观视角、游客模式、云端同步与空状态的可验证行为。

**Non-Goals:**

- 不新增服务端收集查询接口或 `unlocked_cgs` 字段。
- 不将回忆 CG 解锁记录同步到用户账号。
- 不将本地收集缓存改为按账号隔离。
- 不调整图鉴、看板或语音的现有视觉与交互。

## Decisions

### 1. 收集统计在客户端聚合

- `ui.js` 与 `dashboard.js` 分别从 `EndingManager`、`MemoryCGManager`、`DiaryManager` 读取当前视角 4 位角色的解锁状态，计算 `已解锁 / 总数 / 百分比`。
- **理由**：数据源包含 JSON 数据文件、localStorage 与存档快照，客户端聚合可以离线工作，无需新增后端读接口。
- **备选**：新增 `/api/collection/stats` 服务端聚合。需要新增表或聚合 JSON，且无法覆盖本地 CG 记录，本次不采用。

### 2. 三类收集物的持久化位置

| 收集物 | 运行时数据源 | 本地持久化 | 服务端持久化 |
| --- | --- | --- | --- |
| 结局 | `EndingManager` 定义 + 解锁集合 | `kcsj_unlocked_endings` | `ending_records`（按用户）+ `game_saves.unlocked_endings` |
| 回忆 CG | `data/memory_cgs` + 解锁集合 | `kcsj_memory_cg_unlocks` | 无 |
| 心动日记 | `data/diaries` + 天数/好感解锁 | `kcsj_diary_unlocks` | `game_saves.unlocked_diaries`（登录云同步时） |

- 结局解锁时同时写本地并调用 `recordEnding`；CG 与日记以本地为主。
- 回忆 CG 不随账号同步是明确边界；跨设备只能通过结局与日记/存档恢复。
- **备选**：为 CG 新增账号字段需要改表与前端同步协议，超出本次基线范围。

### 3. 男女嘉宾视角与旁观规则

- 玩家性别为男时默认看女嘉宾，为女时默认看男嘉宾；`galleryGenderView === playerGuestGender` 视为攻略视角。
- 非攻略性别为旁观视角：角色卡只展示基础档案，好感度与收集解锁统一按 0 处理，避免读取或暴露真实数据。
- 旁观视角不会触发日记/结局解锁统计。
- **备选**：所有视角统一展示真实数据。会泄露非当前攻略线信息，不采用。

### 4. 语音使用本地静态资源

- 语音文件位于 `assets/audio/voice/`，前端通过探针检测文件是否存在；不存在或加载失败时隐藏按钮。
- 同一时间仅保留一个 `Audio` 实例；再次点击当前卡片停止，切换角色/性别/详情时先停止。
- 全局音效关闭时不渲染语音按钮。
- **理由**：无需后端与额外依赖，离线可用；缺失文件不会造成 404 按钮或页面错误。

### 5. 数据看板使用 Chart.js 与当前视角数据

- 图表通过 CDN 加载 Chart.js，容器高度固定、`maintainAspectRatio: false` 自适应窗口。
- 雷达图：当前性别 4 位角色的好感度（优先当前游戏值，缺失时用最近存档）。
- 环形图：结局 / 回忆CG / 心动日记三层数据集，展示已解锁与未收集，中心显示当前视角总百分比。
- 柱状图：扫描当前节点与全部本地存档，取推进最远的主线章节，已完成粉色、未完成浅色。
- 登录状态下打开看板或点击刷新先调用 `AuthManager.pullSaves()`，再渲染。
- **备选**：使用 Canvas 手绘或本地打包 Chart.js。实现成本更高或增加本地依赖，不采用。

### 6. 好感度实时同步

- 好感度唯一运行时来源为 `FavorManager`；图鉴卡片、看板读取其快照。
- 保存时 `SaveManager.collectSaveData` 写入 `favor`；云同步 `AuthManager.syncSave` 写入 `favor_data`。
- 登录拉取云端存档后，看板使用存档中的 `favor_data` 刷新。
- **理由**：避免图鉴/看板维护第二套好感度状态。

### 7. 结局记录接口与账号绑定

- `POST /api/save/recordEnding` 受 JWT 保护，`user_id` 来自 `req.user`。
- 同一用户同一 `ending_id` 存在时更新名称/类型/解锁时间，否则插入；`UNIQUE(user_id, ending_id)` 兜底。
- 失败：400 `ending_id` 不合法、401 鉴权失败、404 用户不存在、500 统一错误。
- 前端解锁结局时调用该接口，失败静默降级，不影响本地图鉴。
- **备选**：新增独立 collection 服务。与现有 `/api/save` 路由和鉴权重复，不采用。

### 8. 本地缓存与账号边界

- 本地键：`kcsj_unlocked_endings`、`kcsj_memory_cg_unlocks`、`kcsj_diary_unlocks`；解析失败时回退空集合。
- 本地缓存按浏览器设备保存，退出登录不清空；服务端 `ending_records` 与 `game_saves` 按账号隔离。
- 游客模式只使用本地缓存与本地存档，不写服务端。
- **风险说明**：同一浏览器切换账号时，图鉴可能展示上一账号留下的本地收集记录；这是当前基线行为，不视为服务端数据泄露。

## Interface & Data

- `POST /api/save/recordEnding`（Bearer）
  - 请求：`{ ending_id, ending_name, ending_type }`
  - 成功：`{ code:200, msg:'success', data:{ ending_id } }`
  - 失败：400 / 401 / 404 / 500
- `POST /api/save/saveGame`（Bearer）
  - 收集相关字段：`unlocked_endings`、`unlocked_diaries`
  - 保存后 `unlocked_endings` 进入本地/云端存档，`unlocked_diaries` 在云同步时读取本地日记记录
- `GET /api/save/getList`（Bearer）
  - 提供云端存档列表，供登录后恢复剧情与收集数据
- `ending_records`：`record_id` 主键、`user_id`、`ending_id`、`ending_name`、`ending_type`、`unlock_time`，唯一键 `(user_id, ending_id)`
- `game_saves`：复用 `unlocked_endings` JSON、`unlocked_diaries` JSON、`favor_data` JSON；不新增字段

## Risks / Trade-offs

- [回忆 CG 无法跨设备同步] → 明确为本地收集；跨设备需求另立变更新增账号字段。
- [本地缓存跨账号共享] → 服务端数据仍按用户隔离；如需本地隔离，按账号前缀存储并迁移。
- [云端存档与本地收集可能不一致] → 登录/刷新时拉取存档，结局解锁以本地集合为主并合并存档记录。
- [语音文件缺失或 CDN 不可用] → 隐藏语音按钮/展示图表降级提示，不阻断页面。
- [localStorage 容量或禁用] → 捕获异常并回退默认值，游戏流程继续。
- [收集统计口径变化导致百分比差异] → 规范固定为当前视角 4 位角色的三类收集物。

## Migration Plan

1. 无需数据库迁移或前端数据迁移。
2. 保留现有 localStorage 键与存档 JSON 字段，历史数据可直接读取。
3. 回滚仅需恢复前端代码；服务端 `ending_records` 与 `game_saves` 不受影响。

## Open Questions

- 无。CG 账号同步与本地缓存按账号隔离均明确列为后续独立变更。
