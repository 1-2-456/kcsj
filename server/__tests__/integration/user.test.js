/**
 * 接口集成测试：用户模块
 * 使用独立测试数据库 + supertest 调用真实 Express 应用。
 */
const request = require('supertest');
const md5 = require('md5');
const jwt = require('jsonwebtoken');

const app = require('../../app');
const { query } = require('../../config/db');
const { JWT_SECRET } = require('../../config/jwt');
const {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
} = require('../helpers/db');

const username = uniqueName('user_');
const password = '123456';
let userId = 0;
let token = '';

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('用户注册', () => {
  test('注册成功并返回用户 ID', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username, password });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      code: 200,
      msg: 'success'
    });
    expect(res.body.data.user_id).toBeGreaterThan(0);
    expect(res.body.data.username).toBe(username);
    userId = res.body.data.user_id;
  });

  test('密码以 MD5 加密存储，不保存明文', async () => {
    const rows = await query(
      'SELECT password FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].password).toBe(md5(password));
    expect(rows[0].password).not.toBe(password);
  });

  test('用户名重复注册返回 400', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username, password: '654321' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe(400);
    expect(res.body.msg).toContain('用户名已存在');
    expect(res.body.data).toEqual({});
  });

  test('用户名过短返回 400 中文提示', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: 'a', password });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('用户名长度');
  });
});

describe('用户登录与 JWT', () => {
  test('密码错误登录返回 401', async () => {
    const res = await request(app)
      .post('/api/user/login')
      .send({ username, password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe(401);
    expect(res.body.msg).toBe('用户名或密码错误');
    expect(res.body.data).toEqual({});
  });

  test('登录成功返回 token 与用户信息', async () => {
    const res = await request(app)
      .post('/api/user/login')
      .send({ username, password });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.data.user_id).toBe(userId);
    expect(res.body.data.username).toBe(username);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.token.split('.')).toHaveLength(3);
    expect(res.body.data).not.toHaveProperty('password');
    token = res.body.data.token;
  });

  test('token payload 包含 user_id、username，有效期为 24 小时', () => {
    const payload = jwt.decode(token);
    expect(payload.user_id).toBe(userId);
    expect(payload.username).toBe(username);
    expect(payload.exp - payload.iat).toBe(24 * 60 * 60);
  });

  test('登录后更新最近登录时间', async () => {
    const rows = await query(
      'SELECT last_login_time FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );
    expect(rows[0].last_login_time).not.toBeNull();
  });

  test('携带有效 token 可访问受保护接口', async () => {
    const res = await request(app)
      .post('/api/user/updateInfo')
      .set('Authorization', 'Bearer ' + token)
      .send({
        player_name: '集成测试',
        gender: 'male',
        avatar_style: 'male_refreshing'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.user_id).toBe(userId);
    expect(res.body.data.player_name).toBe('集成测试');
    expect(res.body.data.gender).toBe('male');
  });
});

describe('JWT 失效拦截', () => {
  test('未携带 token 返回 401', async () => {
    const res = await request(app).get('/api/save/getList');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      code: 401,
      msg: '未登录或缺少访问令牌',
      data: {}
    });
  });

  test('无效 token 返回 401', async () => {
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer invalid.token.value');

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('身份凭证无效，请重新登录');
  });

  test('过期 token 返回 401', async () => {
    const expired = jwt.sign(
      { user_id: userId, username: username },
      JWT_SECRET,
      { expiresIn: -10 }
    );
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer ' + expired);

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('登录已过期，请重新登录');
  });

  test('非 Bearer 格式返回 401', async () => {
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', token);

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('未登录或缺少访问令牌');
  });
});
