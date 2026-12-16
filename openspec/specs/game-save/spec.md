# game-save Specification

## Purpose

定义游戏存档的保存、自动存档、列表、详情与删除行为，确保存档在 JWT 身份下按用户隔离，并通过事务保证数据完整性与一致性。

## Requirements

### Requirement: 保存与覆盖存档

系统 SHALL 允许已认证用户在指定档位保存游戏进度。同一用户同一档位已有记录时必须覆盖，否则新增，并返回实际 `save_id` 与 `save_slot`。

#### Scenario: 首次保存成功

- **WHEN** 已认证用户提交合法的 `save_slot`、`current_node` 与存档数据
- **THEN** 系统创建一条归属该用户的存档并返回 HTTP 200、`data.save_id` 与 `data.save_slot`

#### Scenario: 同档位覆盖原记录

- **WHEN** 用户对已存在的 `save_slot` 再次保存
- **THEN** 系统更新原存档并返回相同 `save_id`，该用户该档位仍只有一条记录

#### Scenario: 不同档位互不影响

- **WHEN** 用户分别保存到两个不同档位
- **THEN** 系统生成两条独立存档，各自保留对应的剧情节点与进度

### Requirement: 自动存档

系统 SHALL 支持 `save_slot=0` 且 `is_auto=1` 的自动存档，并使其与手动档位独立保存，不覆盖手动存档。

#### Scenario: 自动存档保存成功

- **WHEN** 已认证用户提交 `save_slot=0`、`is_auto=1` 的存档
- **THEN** 系统保存自动存档，返回 `save_id`，且查询结果中的 `is_auto` 为 1

#### Scenario: 自动存档与手动存档共存

- **WHEN** 同一用户已有手动档位存档并再次保存自动存档
- **THEN** 手动档位记录保持不变，自动存档作为独立记录存在

#### Scenario: 自动存档自身覆盖

- **WHEN** 用户连续两次提交自动存档
- **THEN** 系统更新同一条自动存档，不新增重复记录

### Requirement: 保存事务一致性

系统 SHALL 在数据库事务中执行保存/覆盖写入。任一写入步骤失败时必须回滚，不得出现部分更新；并发保存同一档位时最终最多保留一条完整记录。

#### Scenario: 保存成功整体提交

- **WHEN** 保存流程的用户校验、写入与返回步骤全部成功
- **THEN** 事务提交，剧情节点、好感度、解锁记录与进度同时生效

#### Scenario: 写入失败整体回滚

- **WHEN** 保存过程中的更新或插入步骤发生数据库错误
- **THEN** 事务回滚，原存档保持保存前状态，不产生半更新记录

#### Scenario: 并发保存同一档位

- **WHEN** 两个请求几乎同时保存同一用户同一档位
- **THEN** 系统依靠事务与唯一索引保证最终只有一条记录，且数据为一次完整保存的结果

### Requirement: 存档列表

系统 SHALL 返回当前认证用户的全部存档，按更新时间倒序排列，并包含列表与总数；不得返回其他用户的存档。

#### Scenario: 获取本人存档列表

- **WHEN** 已认证用户请求存档列表
- **THEN** 系统返回 HTTP 200、`data.list` 与 `data.total`，列表项包含完整存档字段

#### Scenario: 无存档返回空列表

- **WHEN** 用户没有任何存档
- **THEN** 系统返回 `data.list=[]`、`data.total=0`

#### Scenario: 列表按更新时间倒序

- **WHEN** 用户存在多条更新时间不同的存档
- **THEN** 最近更新的存档排在列表前面

### Requirement: 存档详情

系统 SHALL 按 `save_id` 返回当前用户的一条存档详情。`save_id` 必须为正整数；存档不存在或不属于当前用户时返回 404。

#### Scenario: 获取本人存档详情

- **WHEN** 用户请求属于本人的合法 `save_id`
- **THEN** 系统返回该存档的完整字段与统一成功响应

#### Scenario: save_id 非法

- **WHEN** 请求中的 `save_id` 为 0、负数或非整数
- **THEN** 系统返回 HTTP 400 与包含 `save_id` 的中文提示

#### Scenario: 存档不存在

- **WHEN** 用户请求不存在的 `save_id`
- **THEN** 系统返回 HTTP 404 与「存档不存在」

### Requirement: 删除存档

系统 SHALL 删除当前用户名下指定 `save_id` 的存档。删除成功返回 `save_id`；存档不存在或不属于当前用户时返回 404。

#### Scenario: 删除本人存档成功

- **WHEN** 用户删除属于本人的合法存档
- **THEN** 系统删除记录并返回 HTTP 200 与 `data.save_id`

#### Scenario: 删除不存在的存档

- **WHEN** 用户删除不存在的 `save_id`
- **THEN** 系统返回 HTTP 404 与「存档不存在」，数据库不发生变化

#### Scenario: save_id 非法

- **WHEN** 删除请求中的 `save_id` 为 0、负数或非整数
- **THEN** 系统返回 HTTP 400 与包含 `save_id` 的中文提示

### Requirement: 存档接口 JWT 鉴权

所有存档接口 SHALL 要求 `Authorization: Bearer <token>`。令牌缺失、过期或无效时返回 401；业务身份必须来自令牌。

#### Scenario: 未携带令牌

- **WHEN** 客户端未携带 token 调用任一存档接口
- **THEN** 系统返回 HTTP 401 与「未登录或缺少访问令牌」

#### Scenario: 过期或无效令牌

- **WHEN** 客户端携带已过期或无法通过签名校验的 token
- **THEN** 系统返回 HTTP 401，并分别提示登录过期或身份凭证无效

#### Scenario: 忽略客户端 user_id

- **WHEN** 已认证用户在请求体或查询参数中传入其他用户的 `user_id`
- **THEN** 系统仍按 token 用户执行操作，不读写其他账号数据

### Requirement: 用户数据完全隔离

系统 SHALL 将全部存档查询、更新与删除限定在 token 用户的 `user_id` 下；任何跨账号访问都必须表现为资源不存在。

#### Scenario: 列表仅包含本人存档

- **WHEN** 用户 A 请求存档列表
- **THEN** 响应中只出现 `user_id` 为 A 的存档

#### Scenario: 读取他人存档被拒绝

- **WHEN** 用户 A 请求属于用户 B 的 `save_id`
- **THEN** 系统返回 HTTP 404 与「存档不存在」

#### Scenario: 删除他人存档被拒绝

- **WHEN** 用户 A 尝试删除属于用户 B 的 `save_id`
- **THEN** 系统返回 HTTP 404，用户 B 的存档保持不变

### Requirement: 存档数据结构

系统 SHALL 在 `game_saves` 中保存 `save_id`、`user_id`、`save_slot`、`current_node`、`favor_data`、`unlocked_endings`、`unlocked_diaries`、`game_progress`、`is_auto` 与创建/更新时间，不修改现有表结构。

#### Scenario: 存档字段完整往返

- **WHEN** 用户保存包含剧情节点、好感度、解锁结局、解锁日记与进度附加信息的存档
- **THEN** 列表与详情接口返回相同语义的字段，数组仍为数组、对象仍为对象

#### Scenario: 可选字段使用默认值

- **WHEN** 保存请求未提供 `favor_data`、`unlocked_endings`、`unlocked_diaries` 或 `game_progress`
- **THEN** 系统分别使用 `{}`、`[]`、`[]`、`{}` 作为默认值

#### Scenario: 档位唯一约束

- **WHEN** 同一用户同一 `save_slot` 已存在存档
- **THEN** 数据库唯一约束保证该组合最多一条记录

### Requirement: 参数校验与错误码

系统 SHALL 校验存档参数并返回统一错误码：`save_slot` 必须为非负整数，`save_id` 必须为正整数，非法参数返回 400；令牌对应用户不存在返回 404；未预期异常返回 500 且不暴露数据库细节。

#### Scenario: save_slot 非法

- **WHEN** 保存请求的 `save_slot` 为负数、小数或非数字
- **THEN** 系统返回 HTTP 400 与包含 `save_slot` 的中文提示，且不写数据库

#### Scenario: 令牌用户不存在

- **WHEN** 已通过签名校验的 token 对应用户在数据库中不存在
- **THEN** 系统返回 HTTP 404 与「用户不存在」

#### Scenario: 数据库异常

- **WHEN** 保存过程中发生未预期的数据库错误
- **THEN** 系统返回 HTTP 500、`msg="服务器内部错误"`，不返回 SQL 或堆栈信息

### Requirement: 存档统一响应格式

系统 SHALL 对所有存档接口使用 `{ code, msg, data }` 响应结构，成功为 HTTP 200 且 `code=200`，错误响应 HTTP 状态码与 `code` 一致，错误 `data` 默认为空对象。

#### Scenario: 成功响应

- **WHEN** 任一存档操作成功
- **THEN** 响应为 HTTP 200、`code=200`、`msg="success"` 与业务 `data`

#### Scenario: 失败响应

- **WHEN** 存档操作因参数、鉴权或资源问题失败
- **THEN** 响应状态码与 `code` 为 400/401/404，`msg` 为中文提示，`data={}`
