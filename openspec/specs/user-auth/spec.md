# user-auth Specification

## Purpose

定义账号注册、登录、JWT 身份鉴权与退出的可验证行为边界，确保公开接口、受保护资源与用户数据归属在前后端保持一致。

## Requirements

### Requirement: 用户注册规则

系统 SHALL 允许游客使用用户名和密码创建账号。用户名去除首尾空格后长度必须为 2-20 位且全局唯一，密码长度必须为 6-20 位；注册成功后返回新账号的 `user_id` 与 `username`。

#### Scenario: 正常注册成功

- **WHEN** 未登录用户提交长度为 2-20 位的未占用用户名和 6-20 位密码
- **THEN** 系统创建账号并返回 HTTP 200、`code=200`、`data.user_id` 与 `data.username`

#### Scenario: 用户名边界长度可注册

- **WHEN** 用户提交长度为 2 位或 20 位的用户名及合法密码
- **THEN** 系统接受注册并创建账号

#### Scenario: 用户名长度非法被拒绝

- **WHEN** 用户提交去除空格后少于 2 位或多于 20 位的用户名
- **THEN** 系统返回 HTTP 400 与包含「用户名长度」的中文提示，且不创建账号

#### Scenario: 密码长度非法被拒绝

- **WHEN** 用户提交少于 6 位或多于 20 位的密码
- **THEN** 系统返回 HTTP 400 与包含「密码长度」的中文提示，且不创建账号

#### Scenario: 用户名重复注册被拒绝

- **WHEN** 用户提交已存在的用户名
- **THEN** 系统返回 HTTP 400 与「用户名已存在」提示，且不产生重复账号

### Requirement: 密码安全存储

系统 SHALL 使用 MD5 对密码做单向加密后存储，任何接口响应与日志都不得返回明文密码。

#### Scenario: 注册后数据库保存 MD5 摘要

- **WHEN** 用户使用明文密码完成注册
- **THEN** 数据库中该账号的密码字段为 32 位小写十六进制 MD5 摘要，且不等于明文

#### Scenario: 用户信息响应不含密码

- **WHEN** 用户注册、登录或更新角色信息成功
- **THEN** 响应数据只包含用户公开字段，不包含 `password`

### Requirement: 登录成功签发访问令牌

系统 SHALL 在用户名与密码校验通过后返回完整用户公开信息和 JWT 访问令牌。令牌载荷必须包含 `user_id`、`username`，有效期必须为 24 小时。

#### Scenario: 正常登录返回用户信息与 token

- **WHEN** 用户提交正确的用户名和密码
- **THEN** 系统返回 HTTP 200、用户公开信息以及三段式 `token`

#### Scenario: token 载荷与有效期正确

- **WHEN** 客户端解析登录返回的 token
- **THEN** 载荷包含对应的 `user_id`、`username`，且 `exp - iat` 等于 86400 秒

#### Scenario: 登录成功更新最近登录时间

- **WHEN** 用户成功登录
- **THEN** 该账号的最近登录时间被更新为当前时间

### Requirement: 登录失败统一响应

系统 SHALL 对用户名不存在或密码错误返回相同的 401 结果，避免泄露账号是否存在。

#### Scenario: 密码错误

- **WHEN** 用户提交存在的用户名和错误密码
- **THEN** 系统返回 HTTP 401、`code=401`、`msg="用户名或密码错误"`、`data={}`，且不返回 token

#### Scenario: 用户名不存在

- **WHEN** 用户提交不存在的用户名
- **THEN** 系统返回与密码错误相同的 401 中文提示

#### Scenario: 登录缺少参数

- **WHEN** 请求缺少用户名或密码
- **THEN** 系统返回 HTTP 400 与包含「用户名」或「密码」的中文提示

### Requirement: 访问令牌请求格式

受保护接口 SHALL 只接受请求头 `Authorization: Bearer <token>` 形式的访问令牌，Bearer 前缀大小写不敏感。

#### Scenario: 合法 Bearer 请求头

- **WHEN** 客户端携带 `Authorization: Bearer <有效 token>` 访问受保护接口
- **THEN** 鉴权通过并将 token 中的用户身份挂载到请求上下文

#### Scenario: 缺少 Bearer 前缀

- **WHEN** 客户端直接携带 token 或使用非 Bearer 认证方案
- **THEN** 系统返回 HTTP 401 与「未登录或缺少访问令牌」

### Requirement: 公开与受保护接口边界

系统 SHALL 将注册、登录和健康检查设为公开接口；用户角色更新、存档及结局记录等业务接口必须通过 JWT 鉴权。

#### Scenario: 公开接口无需令牌

- **WHEN** 客户端未携带 token 调用注册、登录或健康检查接口
- **THEN** 请求正常进入业务处理并返回对应结果，不因缺少 token 被拦截

#### Scenario: 受保护接口缺少令牌

- **WHEN** 客户端未携带 token 访问受保护业务接口
- **THEN** 系统返回 HTTP 401、`code=401`、`msg="未登录或缺少访问令牌"`、`data={}`

### Requirement: 令牌有效性校验

系统 SHALL 对无效签名、过期或缺少合法用户标识的 token 拒绝访问，并返回可区分的中文提示。

#### Scenario: 无效 token

- **WHEN** 客户端携带无法通过签名校验的 token 访问受保护接口
- **THEN** 系统返回 HTTP 401 与「身份凭证无效，请重新登录」

#### Scenario: 过期 token

- **WHEN** 客户端携带已超过 24 小时有效期的 token 访问受保护接口
- **THEN** 系统返回 HTTP 401 与「登录已过期，请重新登录」

#### Scenario: token 缺少 user_id

- **WHEN** 客户端携带载荷中不含合法 `user_id` 的 token
- **THEN** 系统返回 HTTP 401 与「身份凭证无效，请重新登录」

### Requirement: 业务身份以令牌为准

系统 SHALL 从已校验的 token 读取 `user_id` 处理角色信息、存档与结局记录，不得信任客户端传入的 `user_id`。

#### Scenario: 更新角色信息使用令牌身份

- **WHEN** 已登录用户提交角色名、性别和头像样式
- **THEN** 系统更新 token 对应用户的记录，响应中的 `user_id` 与 token 一致

#### Scenario: 忽略客户端伪造 user_id

- **WHEN** 已登录用户在请求体或查询参数中传入其他用户的 `user_id`
- **THEN** 系统仍按 token 用户执行操作，不修改、不读取其他账号数据

#### Scenario: 跨用户访问存档被拒绝

- **WHEN** 用户尝试读取或删除不属于自己的存档
- **THEN** 系统返回 HTTP 404 与「存档不存在」，不暴露该存档是否存在

### Requirement: 客户端退出登录

系统 SHALL 在用户主动退出时清除本地用户信息、访问令牌与游客标记，并返回登录页面；退出后业务请求不再携带旧 token。

#### Scenario: 主动退出后回到登录页

- **WHEN** 已登录用户点击退出登录
- **THEN** 前端清除本地用户信息与 token、显示登录页，并保留游客模式入口

#### Scenario: 退出后访问受保护接口

- **WHEN** 用户退出后再次发起受保护业务请求
- **THEN** 请求不再携带旧 token，服务端返回 HTTP 401，需重新登录

#### Scenario: 服务端无状态退出

- **WHEN** 用户退出登录
- **THEN** 服务端不保存会话或令牌黑名单，旧 token 在到期前仍可能通过签名校验，客户端必须自行清除本地令牌

### Requirement: 认证错误统一响应格式

系统 SHALL 对所有认证相关结果使用统一响应结构 `{ code, msg, data }`，错误响应中的 HTTP 状态码必须与 `code` 一致，`data` 默认为空对象。

#### Scenario: 参数错误统一格式

- **WHEN** 注册或登录参数校验失败
- **THEN** 响应为 HTTP 400、`code=400`、中文 `msg`、`data={}`

#### Scenario: 鉴权失败统一格式

- **WHEN** token 缺失、过期或无效
- **THEN** 响应为 HTTP 401、`code=401`、中文 `msg`、`data={}`
