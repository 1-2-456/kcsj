/**
 * 单元测试：参数校验
 * 通过挂载真实路由 + Mock 数据库，验证各接口在正常、边界与异常输入下的参数校验规则。
 */
jest.mock('../../config/db', () => {
  const query = jest.fn();
  return {
    query,
    pool: {
      getConnection: jest.fn(),
      query: jest.fn(),
      end: jest.fn()
    },
    dbConfig: { database: 'love_game_db_test' },
    // 单元测试不连接数据库，事务直接复用 mock query
    withTransaction: jest.fn(async (handler) => handler(query))
  };
});

const express = require('express');
const request = require('supertest');
const md5 = require('md5');

const { query } = require('../../config/db');
const { signToken } = require('../../config/jwt');
const { sendSuccess, sendError } = require('../../utils/response');
const userRoutes = require('../../routes/user');
const saveRoutes = require('../../routes/save');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(function (req, res, next) {
    res.success = (data = {}, msg = 'success') => sendSuccess(res, data, msg);
    res.fail = (code = 400, msg, data = {}) => sendError(res, code, msg, data);
    next();
  });
  app.use('/api/user', userRoutes);
  app.use('/api/save', saveRoutes);
  return app;
}

const app = buildApp();
const token = signToken({ user_id: 1, username: 'unit_user' });
const auth = { Authorization: 'Bearer ' + token };

beforeEach(() => {
  query.mockReset();
});

describe('注册参数校验', () => {
  test('边界值：用户名 2 位、密码 6 位可注册，密码以 MD5 入库', async () => {
    const username = 'ab';
    const password = '123456';
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ insertId: 21 });

    const res = await request(app)
      .post('/api/user/register')
      .send({ username, password });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.data).toEqual({ user_id: 21, username });
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO users'),
      [username, md5(password)]
    );
  });

  test('边界值：用户名为 1 位时拒绝', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: 'a', password: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('用户名长度');
    expect(query).not.toHaveBeenCalled();
  });

  test('异常输入：用户名超过 20 位时拒绝', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: 'a'.repeat(21), password: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('用户名长度');
    expect(query).not.toHaveBeenCalled();
  });

  test('异常输入：纯空格用户名按空值拒绝', async () => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: '   ', password: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('用户名长度');
    expect(query).not.toHaveBeenCalled();
  });

  test.each([5, 21])('异常输入：密码 %i 位时拒绝', async (length) => {
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: 'validname', password: 'a'.repeat(length) });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('密码长度');
    expect(query).not.toHaveBeenCalled();
  });

  test('边界值：密码 20 位可注册', async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce({ insertId: 22 });
    const res = await request(app)
      .post('/api/user/register')
      .send({ username: 'validname', password: 'a'.repeat(20) });
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
  });
});

describe('登录参数校验', () => {
  test.each([
    [{}, '用户名'],
    [{ username: 'only_user' }, '密码'],
    [{ password: '123456' }, '用户名']
  ])('异常输入：缺少参数时拒绝', async (body, keyword) => {
    const res = await request(app).post('/api/user/login').send(body);
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain(keyword);
    expect(query).not.toHaveBeenCalled();
  });

  test('正常输入：账号密码正确时返回 token，查询使用 MD5 密码', async () => {
    query
      .mockResolvedValueOnce([
        { user_id: 7, username: 'unit_login', password: md5('123456') }
      ])
      .mockResolvedValueOnce({ affectedRows: 1 })
      .mockResolvedValueOnce([
        {
          user_id: 7,
          username: 'unit_login',
          player_name: null,
          gender: null,
          avatar_style: null,
          register_time: null,
          last_login_time: null
        }
      ]);

    const res = await request(app)
      .post('/api/user/login')
      .send({ username: 'unit_login', password: '123456' });

    expect(res.status).toBe(200);
    expect(res.body.data.user_id).toBe(7);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.token.split('.')).toHaveLength(3);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('SELECT * FROM users'),
      ['unit_login', md5('123456')]
    );
  });
});

describe('更新角色信息参数校验', () => {
  test('异常输入：未携带令牌返回 401', async () => {
    const res = await request(app)
      .post('/api/user/updateInfo')
      .send({ player_name: '小标' });
    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('未登录或缺少访问令牌');
    expect(query).not.toHaveBeenCalled();
  });

  test('异常输入：角色名超过 20 位时拒绝', async () => {
    const res = await request(app)
      .post('/api/user/updateInfo')
      .set(auth)
      .send({ player_name: '名'.repeat(21), gender: 'male' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('20');
    expect(query).not.toHaveBeenCalled();
  });

  test('边界值：角色名 20 位可更新，身份取自令牌', async () => {
    const latest = {
      user_id: 1,
      username: 'unit_user',
      player_name: '名'.repeat(20),
      gender: 0,
      avatar_style: 'male_refreshing',
      register_time: null,
      last_login_time: null
    };
    query
      .mockResolvedValueOnce([{ user_id: 1 }])
      .mockResolvedValueOnce({ affectedRows: 1 })
      .mockResolvedValueOnce([latest]);

    const res = await request(app)
      .post('/api/user/updateInfo')
      .set(auth)
      .send({ player_name: '名'.repeat(20), gender: 'male' });

    expect(res.status).toBe(200);
    expect(res.body.data.user_id).toBe(1);
    expect(res.body.data.player_name).toBe('名'.repeat(20));
  });
});

describe('存档参数校验', () => {
  test.each([-1, 1.5, 'abc'])(
    '异常输入：save_slot=%p 时拒绝',
    async (saveSlot) => {
      const res = await request(app)
        .post('/api/save/saveGame')
        .set(auth)
        .send({ save_slot: saveSlot, current_node: 'ch1_01' });
      expect(res.status).toBe(400);
      expect(res.body.msg).toContain('save_slot');
      expect(query).not.toHaveBeenCalled();
    }
  );

  test('边界值：save_slot=0 的自动存档可保存', async () => {
    const requestBody = {
      save_slot: 0,
      current_node: 'ch1_01',
      favor_data: { jiangling: 10 },
      is_auto: 1
    };
    const expectedParams = [
      1,
      0,
      'ch1_01',
      JSON.stringify({ jiangling: 10 }),
      '[]',
      '[]',
      '{}',
      null,
      1
    ];

    // 分支一：insertId > 0，新增成功，不触发补查 save_id 的 SELECT
    query
      .mockResolvedValueOnce([{ user_id: 1 }])
      .mockResolvedValueOnce({ insertId: 9 });

    const insertRes = await request(app)
      .post('/api/save/saveGame')
      .set(auth)
      .send(requestBody);

    expect(insertRes.status).toBe(200);
    expect(insertRes.body.data).toEqual({ save_id: 9, save_slot: 0 });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('SELECT user_id FROM users'),
      [1]
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO game_saves'),
      expectedParams
    );

    // 分支二：insertId === 0，命中更新分支，补查 save_id 的 SELECT
    query.mockReset();
    query
      .mockResolvedValueOnce([{ user_id: 1 }])
      .mockResolvedValueOnce({ insertId: 0 })
      .mockResolvedValueOnce([{ save_id: 9 }]);

    const updateRes = await request(app)
      .post('/api/save/saveGame')
      .set(auth)
      .send(requestBody);

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data).toEqual({ save_id: 9, save_slot: 0 });
    expect(query).toHaveBeenCalledTimes(3);
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO game_saves'),
      expectedParams
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/SELECT\s+save_id[\s\S]*FROM game_saves/),
      [1, 0]
    );
  });

  test('异常输入：令牌对应用户不存在时返回 404', async () => {
    query.mockResolvedValueOnce([]);
    const res = await request(app)
      .post('/api/save/saveGame')
      .set(auth)
      .send({ save_slot: 1, current_node: 'ch1_01' });
    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('用户不存在');
  });

  test.each([0, 'abc'])('异常输入：save_id=%p 时拒绝', async (saveId) => {
    const res = await request(app)
      .get('/api/save/getDetail')
      .query({ save_id: saveId })
      .set(auth);
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('save_id');
    expect(query).not.toHaveBeenCalled();
  });

  test('异常输入：结局 ending_id 为空时拒绝', async () => {
    const res = await request(app)
      .post('/api/save/recordEnding')
      .set(auth)
      .send({ ending_id: '' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('ending_id');
    expect(query).not.toHaveBeenCalled();
  });
});
