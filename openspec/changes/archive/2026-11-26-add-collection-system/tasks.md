# Tasks

## 1. 角色图鉴与视角

- [x] 1.1 核对角色图鉴的角色卡字段与未创建角色空状态，浏览器打开游戏后确认已创建角色展示 4 张卡片、未创建角色展示创建入口
- [x] 1.2 核对男女嘉宾切换逻辑，浏览器切换页签确认默认攻略视角、旁观视角隐藏真实好感与收集解锁、切回后恢复

## 2. 语音与收集图鉴

- [x] 2.1 核对角色语音播放、再次点击停止、切换角色/性别自动停止、音频缺失隐藏与音效关闭隐藏，浏览器逐项确认无页面错误
- [x] 2.2 核对结局、回忆CG、心动日记三类收集统计与三个页签，浏览器确认百分比、未解锁占位、已解锁详情与按角色日记展示
- [x] 2.3 核对总收集进度与全收集标识，浏览器确认当前视角总数、百分比、进度条与完成状态正确

## 3. 心动数据看板

- [x] 3.1 核对雷达图、环形图、柱状图的数据来源与当前视角口径，浏览器打开看板确认 4 位角色好感、三类收集占比、章节完成度正确
- [x] 3.2 核对看板窗口缩放与登录后云端同步，调整窗口确认图表自适应且无横向溢出，登录后刷新确认提示已同步云端存档
- [x] 3.3 核对 Chart.js CDN 加载失败降级与空数据状态，确认展示中文提示且不影响其他图鉴功能

## 4. 后端结局记录与账号绑定

- [x] 4.1 核对 `POST /api/save/recordEnding` 的 JWT 鉴权、按 token 用户 upsert 与重复结局唯一记录，执行 `cd server && npx jest __tests__/integration/save.test.js --runInBand` 确认通过
- [x] 4.2 核对存档中的 `unlocked_endings`、`unlocked_diaries` 与 `favor_data` 字段同步，执行后端测试确认保存、拉取与跨账号隔离通过

## 5. 持久化与回归

- [x] 5.1 核对 `kcsj_unlocked_endings`、`kcsj_memory_cg_unlocks`、`kcsj_diary_unlocks` 本地持久化，浏览器刷新确认解锁状态保留，写入非法 JSON 确认回退为空集合
- [x] 5.2 执行 `cd server && npm test` 与根目录 `npm run test:front`，确认全部测试通过且正式库 `love_game_db` 数据未被测试写入

## Workflow follow-up

- 执行 apply 流程逐项验证并勾选完成。
- 归档变更并同步主规范到 `openspec/specs/collection-system/spec.md`。
- 归档后验证主规范包含 Purpose 与全部 Requirement 场景。
