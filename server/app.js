/**
 * app.js —— 服务入口
 * 「偏爱心动轨迹」后端服务：用户账号 + 游戏存档
 *
 * 启动方式：
 *   cd server
 *   npm install
 *   npm start
 */
const express = require('express');
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');
const swaggerUi = require('swagger-ui-express');

const { pool, dbConfig } = require('./config/db');
const swaggerSpec = require('./config/swagger');
const { ERROR_MESSAGES, sendSuccess, sendError } = require('./utils/response');
const userRoutes = require('./routes/user');
const avatarRoutes = require('./routes/avatar');
const saveRoutes = require('./routes/save');
const healthRoutes = require('./routes/health');

const app = express();
const PORT = 3000;

// 全局跨域：允许前端本地静态服务（含 http://127.0.0.1:5500）访问
app.use(cors({
  origin: true, // 回显请求来源，兼容 127.0.0.1:5500 / localhost:5500 等本地调试地址
  credentials: true
}));

// 统一响应辅助方法（放在 body-parser 之前，确保解析异常时也能使用）
// 成功：{ code: 200, msg: 'success', data: {} }
// 失败：{ code: 400/401/403/404, msg: '中文提示', data: {} }
app.use((req, res, next) => {
  res.success = (data = {}, msg = 'success') => sendSuccess(res, data, msg);
  res.fail = (code = 400, msg, data = {}) => sendError(res, code, msg, data);
  next();
});

// 请求体解析
app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '5mb' }));

// Swagger UI 接口文档：http://127.0.0.1:3000/api-docs
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: '偏爱心动轨迹 API 文档',
    swaggerOptions: {
      docExpansion: 'list'
    }
  })
);

// 上传头像静态访问：/uploads/avatars/<user_id>.<ext>
app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'), {
    maxAge: '1h',
    fallthrough: true
  })
);

// 业务路由（健康检查公开；用户注册/登录公开；存档与结局记录需 JWT 鉴权）
app.use('/api/health', healthRoutes);
app.use('/api/user', avatarRoutes);
app.use('/api/user', userRoutes);
app.use('/api/save', saveRoutes);

// 404：未匹配的接口
app.use((req, res) => {
  res.fail(404, '接口不存在');
});

// 全局异常处理：
// 1. 请求体解析失败 → 400
// 2. 其他未处理异常 → 500，仅记录日志，不向客户端暴露堆栈或数据库细节
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.fail(400, '请求体格式错误');
  }

  if (err && err.type === 'entity.too.large') {
    return res.fail(400, '请求体过大');
  }

  console.error('[server error]', err && (err.stack || err));

  return res.status(500).json({
    code: 500,
    msg: ERROR_MESSAGES[500],
    data: {}
  });
});

function startServer() {
  app.listen(PORT, () => {
    console.log(`服务已启动：http://127.0.0.1:${PORT}`);
  });

  // 启动时检测数据库连接；连接失败只提示，不影响服务进程存活
  pool.getConnection()
    .then((connection) => {
      console.log('MySQL 连接成功：' + dbConfig.database);
      connection.release();
    })
    .catch((error) => {
      console.error('MySQL 连接失败：' + error.message);
      console.error('请确认 MySQL 已启动，并检查 server/config/db.js 中的账号密码。');
    });
}

// 直接执行 node app.js 时启动 HTTP 服务；被测试引用时只导出 app
if (require.main === module) {
  startServer();
}

module.exports = app;
