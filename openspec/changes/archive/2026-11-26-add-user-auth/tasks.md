# Tasks

## 1. 注册与登录

- [x] 1.1 实现注册接口的用户名/密码长度校验、用户名唯一冲突处理与 MD5 密码入库，验证 `server/__tests__/integration/user.test.js` 与 `server/__tests__/unit/parameter-validation.test.js` 中注册用例通过
- [x] 1.2 实现登录成功返回用户公开信息与 24 小时 JWT，登录失败统一返回 401，验证 `user.test.js` 的登录、token 载荷与密码错误用例通过
- [x] 1.3 保持统一响应格式与中文错误提示，验证 `server/__tests__/unit/security-and-response.test.js` 的响应格式用例和登录错误用例通过

## 2. JWT 鉴权与授权边界

- [x] 2.1 实现 Bearer token 解析、签名/有效期/`user_id` 校验并挂载 `req.user`，验证 `security-and-response.test.js` 中间件 8 个场景通过
- [x] 2.2 将注册、登录、健康检查设为公开接口，其余业务接口挂载鉴权中间件，验证 `user.test.js` 与 `save.test.js` 中缺少/无效/过期 token 的 401 用例通过
- [x] 2.3 角色更新、存档与结局接口统一使用 `req.user.user_id`，存档详情/删除按用户隔离，验证 `save.test.js` 中忽略 `user_id`、跨用户 404 用例通过
- [x] 2.4 在 Swagger 中声明 `BearerAuth` 并支持在线填写 token，启动服务访问 `http://127.0.0.1:3000/api-docs`，确认 Authorize 弹窗可填写 token 且受保护接口返回 200

## 3. 前端登录态与退出

- [x] 3.1 登录成功后分别保存用户信息与 token，受保护请求自动附加 `Authorization: Bearer <token>`，浏览器登录并刷新后保持登录态，DevTools 网络面板确认请求头存在
- [x] 3.2 实现退出登录与进入游客模式时清除 `kcsj_auth_user`、`kcsj_auth_token` 与游客标记并返回登录页，验证退出后受保护请求不再携带旧 token
- [x] 3.3 首屏登录态同时要求用户信息与 token，旧会话缺少 token 时回到登录页，验证浏览器刷新后行为正确

## 4. 集成回归与数据隔离

- [x] 4.1 执行 `cd server && npm test`，确认 5 个测试套件、88 项用例全部通过
- [x] 4.2 执行根目录 `npm run test:front`，确认 4 个测试文件、56 项用例全部通过
- [x] 4.3 确认后端测试使用独立库 `love_game_db_test` 且结束后为空，正式库 `love_game_db` 用户与存档数量不变

## Workflow follow-up

- 执行 apply 流程逐项确认上述任务并勾选完成。
- 归档变更并同步主规范到 `openspec/specs/user-auth/spec.md`。
- 归档后验证主规范包含 Purpose 与全部 Requirement 场景。
