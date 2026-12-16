/**
 * config/swagger.js —— Swagger / OpenAPI 3 文档配置
 * 通过 swagger-jsdoc 扫描 routes 目录下的 @openapi 注释生成接口文档。
 */
const path = require('path');
const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: '偏爱心动轨迹 API 文档',
      version: '1.0.0',
      description: [
        '用户账号、游戏存档与结局记录接口文档。',
        '',
        '所有接口统一返回 `{ code, msg, data }`。',
        '成功：`code=200`、`msg="success"`；客户端错误：400 / 401 / 403 / 404；服务端错误：500（`msg="服务器内部错误"`）。',
        '',
        '**身份鉴权**：注册、登录、健康检查接口公开；其余业务接口必须携带 JWT。',
        '登录成功后返回 `token`，请点击右上角 **Authorize** 填入该 token（无需手动添加 `Bearer ` 前缀），即可在线调试受保护接口。',
        '请求头格式：`Authorization: Bearer <token>`，令牌有效期 24 小时。',
        '令牌缺失、过期或无效时统一返回 `401` 与中文提示。'
      ].join('\n')
    },
    servers: [
      {
        url: 'http://127.0.0.1:3000',
        description: '本地后端服务'
      }
    ],
    tags: [
      { name: '系统', description: '健康检查等公共接口' },
      { name: '用户账号', description: '注册、登录与游戏角色信息' },
      { name: '游戏存档', description: '存档保存、查询与删除（需登录令牌）' },
      { name: '结局记录', description: '结局解锁记录（需登录令牌）' }
    ],
    // 全局默认要求 JWT；公开接口在各自的 @openapi 注释中用 security: [] 覆盖
    security: [
      { BearerAuth: [] }
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: '登录接口返回的 token，直接填入即可（Swagger 会自动添加 Bearer 前缀）'
        }
      },
      schemas: {
        ApiSuccess: {
          type: 'object',
          description: '统一成功响应',
          required: ['code', 'msg', 'data'],
          properties: {
            code: { type: 'integer', example: 200 },
            msg: { type: 'string', example: 'success' },
            data: { type: 'object', description: '业务数据' }
          }
        },
        ApiError: {
          type: 'object',
          description: '统一错误响应',
          required: ['code', 'msg', 'data'],
          properties: {
            code: { type: 'integer', example: 400 },
            msg: { type: 'string', example: '请求参数错误' },
            data: { type: 'object', example: {} }
          }
        },
        RegisterRequest: {
          type: 'object',
          required: ['username', 'password'],
          properties: {
            username: {
              type: 'string',
              minLength: 2,
              maxLength: 20,
              example: 'test_user',
              description: '用户名，2-20 位，不可重复'
            },
            password: {
              type: 'string',
              minLength: 6,
              maxLength: 20,
              example: '123456',
              description: '密码，6-20 位，提交后由服务端 MD5 加密'
            }
          }
        },
        LoginRequest: {
          type: 'object',
          required: ['username', 'password'],
          properties: {
            username: { type: 'string', example: 'test_user' },
            password: { type: 'string', example: '123456' }
          }
        },
        UpdateInfoRequest: {
          type: 'object',
          required: ['player_name', 'gender', 'avatar_style'],
          properties: {
            player_name: {
              type: 'string',
              maxLength: 20,
              example: '小标',
              description: '游戏角色名'
            },
            gender: {
              type: 'string',
              enum: ['male', 'female'],
              example: 'male',
              description: '游戏角色性别'
            },
            avatar_style: {
              type: 'string',
              maxLength: 20,
              example: 'male_refreshing',
              description: '游戏角色头像样式'
            }
          }
        },
        SaveGameRequest: {
          type: 'object',
          required: ['save_slot', 'current_node'],
          properties: {
            save_slot: {
              type: 'integer',
              minimum: 0,
              example: 1,
              description: '存档位：0 为自动存档，1-3 为手动存档'
            },
            current_node: {
              type: 'string',
              maxLength: 50,
              example: 'ch1_01',
              description: '当前剧情节点 ID'
            },
            favor_data: {
              type: 'object',
              additionalProperties: true,
              example: { jiangling: 10 },
              description: '各角色好感度数据'
            },
            unlocked_endings: {
              type: 'array',
              items: { type: 'string' },
              example: ['jiangling_he'],
              description: '已解锁结局 ID 列表'
            },
            unlocked_diaries: {
              type: 'array',
              items: { type: 'string' },
              example: [],
              description: '已解锁心动日记 ID 列表'
            },
            game_progress: {
              type: 'object',
              additionalProperties: true,
              example: { timestamp: 1764000000000 },
              description: '进度附加信息（存档时间戳等）'
            },
            is_auto: {
              type: 'integer',
              enum: [0, 1],
              example: 0,
              description: '是否自动存档：0 否，1 是'
            }
          }
        },
        DeleteSaveRequest: {
          type: 'object',
          required: ['save_id'],
          properties: {
            save_id: { type: 'integer', minimum: 1, example: 1 }
          }
        },
        RecordEndingRequest: {
          type: 'object',
          required: ['ending_id', 'ending_name'],
          properties: {
            ending_id: { type: 'string', example: 'jiangling_he' },
            ending_name: { type: 'string', example: '曲奇香里的偏爱' },
            ending_type: {
              type: 'string',
              example: 'HE',
              description: '结局类型：HE / BE / PERFECT'
            }
          }
        },
        UserInfo: {
          type: 'object',
          properties: {
            user_id: { type: 'integer', example: 1 },
            username: { type: 'string', example: 'test_user' },
            player_name: { type: 'string', nullable: true, example: '小标' },
            gender: {
              type: 'string',
              example: 'male',
              description: 'male / female，未设置时为空字符串'
            },
            avatar_style: {
              type: 'string',
              nullable: true,
              example: 'male_refreshing'
            },
            avatar: {
              type: 'string',
              nullable: true,
              example: '/uploads/avatars/1.png',
              description: '上传头像文件路径'
            },
            register_time: {
              type: 'string',
              format: 'date-time',
              example: '2026-11-25T21:24:20.000Z'
            },
            last_login_time: {
              type: 'string',
              format: 'date-time',
              nullable: true,
              example: '2026-11-25T21:24:30.000Z'
            }
          }
        },
        LoginData: {
          type: 'object',
          description: '登录成功数据：用户信息 + JWT 令牌',
          allOf: [
            { $ref: '#/components/schemas/UserInfo' },
            {
              type: 'object',
              required: ['token'],
              properties: {
                token: {
                  type: 'string',
                  example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoxLCJ1c2VybmFtZSI6InRlc3RfdXNlciJ9.signature',
                  description: 'JWT 访问令牌，有效期 24 小时；请求头携带 Authorization: Bearer <token>'
                }
              }
            }
          ]
        },
        SaveItem: {
          type: 'object',
          properties: {
            save_id: { type: 'integer', example: 1 },
            user_id: { type: 'integer', example: 1 },
            save_slot: { type: 'integer', example: 1 },
            current_node: { type: 'string', example: 'ch1_01' },
            favor_data: { type: 'object', additionalProperties: true },
            unlocked_endings: {
              type: 'array',
              items: { type: 'string' }
            },
            unlocked_diaries: {
              type: 'array',
              items: { type: 'string' }
            },
            game_progress: { type: 'object', additionalProperties: true },
            is_auto: { type: 'integer', example: 0 },
            create_time: { type: 'string', format: 'date-time' },
            update_time: { type: 'string', format: 'date-time' }
          }
        },
        SaveListData: {
          type: 'object',
          properties: {
            list: {
              type: 'array',
              items: { $ref: '#/components/schemas/SaveItem' }
            },
            total: { type: 'integer', example: 1 }
          }
        }
      },
      responses: {
        BadRequest: {
          description: '参数校验失败（code=400）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 400, msg: '请求参数错误', data: {} }
            }
          }
        },
        Unauthorized: {
          description: '账号或密码错误（code=401）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 401, msg: '用户名或密码错误', data: {} }
            }
          }
        },
        UnauthorizedToken: {
          description: '令牌缺失 / 过期 / 无效（code=401）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              examples: {
                missing: {
                  summary: '缺少令牌',
                  value: { code: 401, msg: '未登录或缺少访问令牌', data: {} }
                },
                expired: {
                  summary: '令牌已过期',
                  value: { code: 401, msg: '登录已过期，请重新登录', data: {} }
                },
                invalid: {
                  summary: '令牌无效',
                  value: { code: 401, msg: '身份凭证无效，请重新登录', data: {} }
                }
              }
            }
          }
        },
        UserNotFound: {
          description: '用户不存在（code=404）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 404, msg: '用户不存在', data: {} }
            }
          }
        },
        SaveNotFound: {
          description: '存档不存在（code=404）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 404, msg: '存档不存在', data: {} }
            }
          }
        },
        AvatarNotFound: {
          description: '头像不存在（code=404）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 404, msg: '头像不存在', data: {} }
            }
          }
        },
        ServerError: {
          description: '服务器内部错误（code=500）',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiError' },
              example: { code: 500, msg: '服务器内部错误', data: {} }
            }
          }
        }
      }
    }
  },
  apis: [path.resolve(__dirname, '../routes/*.js').replace(/\\/g, '/')]
};

module.exports = swaggerJsdoc(options);
