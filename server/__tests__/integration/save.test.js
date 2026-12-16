/**
 * 接口集成测试：存档与结局记录模块
 * 覆盖保存、覆盖、列表、详情、删除、跨用户隔离与 JWT 拦截。
 */
const request = require('supertest');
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

const userA = { username: uniqueName('savea_'), password: '123456', id: 0, token: '' };
const userB = { username: uniqueName('saveb_'), password: '123456', id: 0, token: '' };
let saveId = 0;

async function createUser(user) {
  const register = await request(app)
    .post('/api/user/register')
    .send({ username: user.username, password: user.password });
  user.id = register.body.data.user_id;

  const login = await request(app)
    .post('/api/user/login')
    .send({ username: user.username, password: user.password });
  user.token = login.body.data.token;
}

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
  await createUser(userA);
  await createUser(userB);
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('存档接口 JWT 拦截', () => {
  test('未携带 token 保存存档返回 401', async () => {
    const res = await request(app)
      .post('/api/save/saveGame')
      .send({ save_slot: 1, current_node: 'ch1_01' });

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('未登录或缺少访问令牌');
  });

  test('未携带 token 读取列表返回 401', async () => {
    const res = await request(app).get('/api/save/getList');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(401);
  });

  test('过期 token 返回 401', async () => {
    const expired = jwt.sign(
      { user_id: userA.id, username: userA.username },
      JWT_SECRET,
      { expiresIn: -10 }
    );
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer ' + expired);

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('登录已过期，请重新登录');
  });
});

describe('保存与读取存档', () => {
  test('无存档用户返回空列表', async () => {
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer ' + userB.token);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ list: [], total: 0 });
  });

  test('保存存档成功并归属 token 用户', async () => {
    const res = await request(app)
      .post('/api/save/saveGame')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        save_slot: 1,
        current_node: 'ch1_01',
        favor_data: { jiangling: 10 },
        unlocked_endings: ['jiangling_he'],
        unlocked_diaries: [],
        game_progress: { timestamp: 1764000000000 },
        is_auto: 0
      });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.data.save_id).toBeGreaterThan(0);
    expect(res.body.data.save_slot).toBe(1);
    saveId = res.body.data.save_id;

    const rows = await query(
      'SELECT user_id, save_slot, current_node FROM game_saves WHERE save_id = ?',
      [saveId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(userA.id);
  });

  test('同一档位重复保存覆盖原记录', async () => {
    const res = await request(app)
      .post('/api/save/saveGame')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        save_slot: 1,
        current_node: 'ch1_02',
        favor_data: { jiangling: 18 },
        unlocked_endings: ['jiangling_he'],
        unlocked_diaries: ['jiangling_diary_01'],
        game_progress: { timestamp: 1764000000001 },
        is_auto: 0
      });

    expect(res.status).toBe(200);
    expect(res.body.data.save_id).toBe(saveId);

    const rows = await query(
      'SELECT COUNT(*) AS total FROM game_saves WHERE user_id = ?',
      [userA.id]
    );
    expect(rows[0].total).toBe(1);
  });

  test('读取存档列表返回统一格式与最新数据', async () => {
    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer ' + userA.token);

    expect(res.status).toBe(200);
    expect(res.body.code).toBe(200);
    expect(res.body.msg).toBe('success');
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.list).toHaveLength(1);

    const item = res.body.data.list[0];
    expect(item.save_id).toBe(saveId);
    expect(item.user_id).toBe(userA.id);
    expect(item.current_node).toBe('ch1_02');
    expect(item.favor_data).toEqual({ jiangling: 18 });
    expect(item.unlocked_endings).toEqual(['jiangling_he']);
    expect(item.unlocked_diaries).toEqual(['jiangling_diary_01']);
  });

  test('其他用户无法读取本人存档详情', async () => {
    const res = await request(app)
      .get('/api/save/getDetail')
      .query({ save_id: saveId })
      .set('Authorization', 'Bearer ' + userB.token);

    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('存档不存在');
  });

  test('本人可读取存档详情', async () => {
    const res = await request(app)
      .get('/api/save/getDetail')
      .query({ save_id: saveId })
      .set('Authorization', 'Bearer ' + userA.token);

    expect(res.status).toBe(200);
    expect(res.body.data.save_id).toBe(saveId);
    expect(res.body.data.current_node).toBe('ch1_02');
  });

  test('其他用户无法删除本人存档', async () => {
    const res = await request(app)
      .post('/api/save/delete')
      .set('Authorization', 'Bearer ' + userB.token)
      .send({ save_id: saveId });

    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('存档不存在');
  });

  test('删除本人存档成功并从数据库移除', async () => {
    const res = await request(app)
      .post('/api/save/delete')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({ save_id: saveId });

    expect(res.status).toBe(200);
    expect(res.body.data.save_id).toBe(saveId);

    const rows = await query(
      'SELECT save_id FROM game_saves WHERE save_id = ?',
      [saveId]
    );
    expect(rows).toHaveLength(0);
  });
});

describe('自动存档', () => {
  let autoSaveId = 0;

  test('自动存档保存成功并标记 is_auto=1', async () => {
    const res = await request(app)
      .post('/api/save/saveGame')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        save_slot: 0,
        current_node: 'ch2_01',
        favor_data: { jiangling: 12 },
        unlocked_endings: [],
        unlocked_diaries: [],
        game_progress: { timestamp: 1764000000100 },
        is_auto: 1
      });

    expect(res.status).toBe(200);
    expect(res.body.data.save_slot).toBe(0);
    autoSaveId = res.body.data.save_id;
    expect(autoSaveId).toBeGreaterThan(0);

    const rows = await query(
      'SELECT save_slot, is_auto, current_node FROM game_saves WHERE save_id = ?',
      [autoSaveId]
    );
    expect(rows[0]).toMatchObject({
      save_slot: 0,
      is_auto: 1,
      current_node: 'ch2_01'
    });
  });

  test('自动存档再次保存覆盖同一条记录', async () => {
    const res = await request(app)
      .post('/api/save/saveGame')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        save_slot: 0,
        current_node: 'ch2_05',
        favor_data: { jiangling: 16 },
        is_auto: 1
      });

    expect(res.status).toBe(200);
    expect(res.body.data.save_id).toBe(autoSaveId);

    const rows = await query(
      'SELECT COUNT(*) AS total FROM game_saves WHERE user_id = ? AND save_slot = 0',
      [userA.id]
    );
    expect(rows[0].total).toBe(1);

    const defaults = await query(
      `SELECT unlocked_endings, unlocked_diaries, game_progress
         FROM game_saves
        WHERE save_id = ?`,
      [autoSaveId]
    );
    const normalize = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
    expect(normalize(defaults[0].unlocked_endings)).toEqual([]);
    expect(normalize(defaults[0].unlocked_diaries)).toEqual([]);
    expect(normalize(defaults[0].game_progress)).toEqual({});
  });

  test('自动存档与手动档位共存且互不覆盖', async () => {
    const manual = await request(app)
      .post('/api/save/saveGame')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        save_slot: 1,
        current_node: 'ch1_01',
        favor_data: { jiangling: 5 },
        is_auto: 0
      });
    expect(manual.status).toBe(200);

    const res = await request(app)
      .get('/api/save/getList')
      .set('Authorization', 'Bearer ' + userA.token);

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.list[0].save_slot).toBe(1);
    const autoItem = res.body.data.list.find((item) => item.save_slot === 0);
    const manualItem = res.body.data.list.find((item) => item.save_slot === 1);
    expect(autoItem.is_auto).toBe(1);
    expect(autoItem.current_node).toBe('ch2_05');
    expect(manualItem.is_auto).toBe(0);
    expect(manualItem.current_node).toBe('ch1_01');
  });
});

describe('并发保存', () => {
  test('并发保存同一档位最终只保留一条完整记录', async () => {
    const payloadA = {
      save_slot: 2,
      current_node: 'ch3_01',
      favor_data: { jiangling: 20 },
      is_auto: 0
    };
    const payloadB = {
      save_slot: 2,
      current_node: 'ch3_02',
      favor_data: { jiangling: 30 },
      is_auto: 0
    };

    const [first, second] = await Promise.all([
      request(app)
        .post('/api/save/saveGame')
        .set('Authorization', 'Bearer ' + userA.token)
        .send(payloadA),
      request(app)
        .post('/api/save/saveGame')
        .set('Authorization', 'Bearer ' + userA.token)
        .send(payloadB)
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.data.save_id).toBe(second.body.data.save_id);

    const rows = await query(
      'SELECT save_id, current_node, favor_data FROM game_saves WHERE user_id = ? AND save_slot = 2',
      [userA.id]
    );
    expect(rows).toHaveLength(1);
    expect(['ch3_01', 'ch3_02']).toContain(rows[0].current_node);
  });
});

describe('保存异常回滚', () => {
  test('数据库写入失败返回 500 且不产生半条存档', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(function () {});
    try {
      const res = await request(app)
        .post('/api/save/saveGame')
        .set('Authorization', 'Bearer ' + userA.token)
        .send({
          save_slot: 3,
          current_node: 'ch4_01',
          favor_data: 'not-json',
          is_auto: 0
        });

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        code: 500,
        msg: '服务器内部错误',
        data: {}
      });
      expect(res.body.msg).not.toMatch(/SQL|JSON|stack/i);
    } finally {
      errorSpy.mockRestore();
    }

    const rows = await query(
      'SELECT COUNT(*) AS total FROM game_saves WHERE user_id = ? AND save_slot = 3',
      [userA.id]
    );
    expect(rows[0].total).toBe(0);
  });
});

describe('结局记录接口', () => {
  test('记录结局成功且归属 token 用户', async () => {
    const res = await request(app)
      .post('/api/save/recordEnding')
      .set('Authorization', 'Bearer ' + userA.token)
      .send({
        ending_id: 'jiangling_he',
        ending_name: '曲奇香里的偏爱',
        ending_type: 'HE'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.ending_id).toBe('jiangling_he');

    const rows = await query(
      'SELECT user_id, ending_name, ending_type FROM ending_records WHERE user_id = ?',
      [userA.id]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].ending_name).toBe('曲奇香里的偏爱');
    expect(rows[0].ending_type).toBe('HE');
  });

  test('未携带 token 记录结局返回 401', async () => {
    const res = await request(app)
      .post('/api/save/recordEnding')
      .send({ ending_id: 'x', ending_name: 'x' });
    expect(res.status).toBe(401);
  });
});
