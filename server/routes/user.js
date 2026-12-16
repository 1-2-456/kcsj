/**
 * routes/user.js —— 用户账号相关接口
 *  POST /api/user/register    用户注册
 *  POST /api/user/login       用户登录
 *  POST /api/user/updateInfo  更新游戏角色信息
 */
const express = require('express');
const md5 = require('md5');

const { query } = require('../config/db');
const { signToken } = require('../config/jwt');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// 异步路由包裹：异常统一交给全局错误处理，避免服务崩溃
const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

// 数据库中的性别为 tinyint（0 男 / 1 女），对外统一返回 male / female
function fromDbGender(value) {
  if (value === 1 || value === '1') return 'female';
  if (value === 0 || value === '0') return 'male';
  return '';
}

function toDbGender(value) {
  if (value === 'female' || value === 1 || value === '1') return 1;
  if (value === 'male' || value === 0 || value === '0') return 0;
  return null;
}

// 统一过滤用户信息，绝不返回密码
function formatUser(row) {
  if (!row) return null;
  return {
    user_id: row.user_id,
    username: row.username,
    player_name: row.player_name,
    gender: fromDbGender(row.gender),
    avatar_style: row.avatar_style,
    avatar: row.avatar,
    register_time: row.register_time,
    last_login_time: row.last_login_time
  };
}

/**
 * 用户注册
 * @openapi
 * /api/user/register:
 *   post:
 *     tags:
 *       - 用户账号
 *     summary: 用户注册
 *     description: 创建新账号，用户名不可重复，密码使用 MD5 加密后存储。公开接口，无需令牌。
 *     operationId: registerUser
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterRequest'
 *           example:
 *             username: test_user
 *             password: "123456"
 *     responses:
 *       200:
 *         description: 注册成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code:
 *                   type: integer
 *                   example: 200
 *                 msg:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     user_id:
 *                       type: integer
 *                       example: 1
 *                     username:
 *                       type: string
 *                       example: test_user
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 user_id: 1
 *                 username: test_user
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/register', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  // 基础校验：用户名 2-20 位，密码 6-20 位
  if (username.length < 2 || username.length > 20) {
    return res.fail(400, '用户名长度需为 2-20 位');
  }
  if (password.length < 6 || password.length > 20) {
    return res.fail(400, '密码长度需为 6-20 位');
  }

  // 用户名不可重复
  const exists = await query('SELECT user_id FROM users WHERE username = ? LIMIT 1', [username]);
  if (exists.length > 0) {
    return res.fail(400, '用户名已存在');
  }

  try {
    // 密码使用 md5 加密后入库
    const result = await query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [username, md5(password)]
    );

    return res.success({
      user_id: result.insertId,
      username
    });
  } catch (error) {
    // 并发注册时由数据库唯一索引兜底
    if (error && error.code === 'ER_DUP_ENTRY') {
      return res.fail(400, '用户名已存在');
    }
    throw error;
  }
}));

/**
 * 用户登录
 * @openapi
 * /api/user/login:
 *   post:
 *     tags:
 *       - 用户账号
 *     summary: 用户登录
 *     description: 校验用户名与 MD5 密码，登录成功后更新最近登录时间，返回完整用户信息与 24 小时有效的 JWT 令牌。公开接口，无需令牌。
 *     operationId: loginUser
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *           example:
 *             username: test_user
 *             password: "123456"
 *     responses:
 *       200:
 *         description: 登录成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code:
 *                   type: integer
 *                   example: 200
 *                 msg:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/LoginData'
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 user_id: 1
 *                 username: test_user
 *                 player_name: 小标
 *                 gender: male
 *                 avatar_style: male_refreshing
 *                 register_time: '2026-11-25T21:24:20.000Z'
 *                 last_login_time: '2026-11-25T21:24:30.000Z'
 *                 token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoxLCJ1c2VybmFtZSI6InRlc3RfdXNlciJ9.signature
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/login', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  if (!username || !password) {
    return res.fail(400, '请输入用户名和密码');
  }

  // 校验用户名与 md5 加密后的密码
  const rows = await query(
    'SELECT * FROM users WHERE username = ? AND password = ? LIMIT 1',
    [username, md5(password)]
  );

  if (rows.length === 0) {
    return res.fail(401, '用户名或密码错误');
  }

  const user = rows[0];

  // 更新最近登录时间
  await query('UPDATE users SET last_login_time = NOW() WHERE user_id = ?', [user.user_id]);

  // 返回最新用户信息（不含密码），并签发 24 小时有效的 JWT
  const latest = await query('SELECT * FROM users WHERE user_id = ? LIMIT 1', [user.user_id]);
  const token = signToken({
    user_id: user.user_id,
    username: user.username
  });

  return res.success(Object.assign({}, formatUser(latest[0]), { token }));
}));

/**
 * 更新游戏角色信息
 * @openapi
 * /api/user/updateInfo:
 *   post:
 *     tags:
 *       - 用户账号
 *     summary: 更新游戏角色信息
 *     description: 同步玩家创建/修改后的角色名、性别与头像样式到账号。用户身份由请求头令牌确定，无需传 user_id。
 *     operationId: updateUserInfo
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateInfoRequest'
 *           example:
 *             player_name: 小标
 *             gender: male
 *             avatar_style: male_refreshing
 *     responses:
 *       200:
 *         description: 更新成功，返回最新用户信息
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code:
 *                   type: integer
 *                   example: 200
 *                 msg:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/UserInfo'
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 user_id: 1
 *                 username: test_user
 *                 player_name: 小标
 *                 gender: male
 *                 avatar_style: male_refreshing
 *                 register_time: '2026-11-25T21:24:20.000Z'
 *                 last_login_time: '2026-11-25T21:24:30.000Z'
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/updateInfo', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const playerName = String(req.body.player_name || '').trim();
  const gender = String(req.body.gender || '').trim();
  const avatarStyle = String(req.body.avatar_style || '').trim();

  if (playerName.length > 20) {
    return res.fail(400, '角色名不能超过 20 位');
  }

  // 先确认用户存在，避免 UPDATE 影响行数为 0 时误判
  const exists = await query('SELECT user_id FROM users WHERE user_id = ? LIMIT 1', [userId]);
  if (exists.length === 0) {
    return res.fail(404, '用户不存在');
  }

  await query(
    'UPDATE users SET player_name = ?, gender = ?, avatar_style = ? WHERE user_id = ?',
    [playerName, toDbGender(gender), avatarStyle, userId]
  );

  const rows = await query('SELECT * FROM users WHERE user_id = ? LIMIT 1', [userId]);
  return res.success(formatUser(rows[0]));
}));

module.exports = router;
