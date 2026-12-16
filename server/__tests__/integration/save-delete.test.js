/**
 * 接口集成测试：存档删除（按档位 / 全部删除）
 */
const request = require('supertest');

const app = require('../../app');
const { query } = require('../../config/db');
const {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
} = require('../helpers/db');

const userA = { username: uniqueName('sda_'), password: '123456', id: 0, token: '' };
const userB = { username: uniqueName('sdb_'), password: '123456', id: 0, token: '' };
const userC = { username: uniqueName('sdc_'), password: '123456', id: 0, token: '' };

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

function auth(req, user) {
  return req.set('Authorization', 'Bearer ' + user.token);
}

async function saveSlot(user, slot, isAuto) {
  return auth(request(app).post('/api/save/saveGame'), user).send({
    save_slot: slot,
    current_node: 'ch1_01',
    is_auto: isAuto ? 1 : 0
  });
}

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
  await createUser(userA);
  await createUser(userB);
  await createUser(userC);
});

beforeEach(async () => {
  await query('DELETE FROM game_saves');
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('POST /api/save/delete', () => {
  test('按 save_slot 删除本人存档成功，数据库里确实没了', async () => {
    const seed = await saveSlot(userA, 1, false);
    expect(seed.status).toBe(200);

    const res = await auth(request(app).post('/api/save/delete'), userA).send({
      save_slot: 1
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ save_slot: 1 });

    const rows = await query(
      'SELECT save_id FROM game_saves WHERE user_id = ? AND save_slot = 1',
      [userA.id]
    );
    expect(rows).toHaveLength(0);
  });

  test('用户 B 用同一个 save_slot 删除返回 404，用户 A 的存档还在', async () => {
    await saveSlot(userA, 1, false);

    const before = await query(
      'SELECT save_id FROM game_saves WHERE user_id = ? AND save_slot = 1',
      [userA.id]
    );
    expect(before).toHaveLength(1);

    const res = await auth(request(app).post('/api/save/delete'), userB).send({
      save_slot: 1
    });

    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('存档不存在');

    const after = await query(
      'SELECT save_id FROM game_saves WHERE user_id = ? AND save_slot = 1',
      [userA.id]
    );
    expect(after).toHaveLength(1);
  });

  test('save_slot 传 4、-1、null、空字符串都返回 400', async () => {
    const values = [4, -1, null, ''];

    for (const value of values) {
      const res = await auth(request(app).post('/api/save/delete'), userA).send({
        save_slot: value
      });

      expect(res.status).toBe(400);
      expect(res.body.msg).toBe('save_slot 不合法');
    }
  });

  test('save_slot 传 0 的自动档能正常删除', async () => {
    const seed = await saveSlot(userA, 0, true);
    expect(seed.status).toBe(200);

    const res = await auth(request(app).post('/api/save/delete'), userA).send({
      save_slot: 0
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ save_slot: 0 });

    const rows = await query(
      'SELECT save_id FROM game_saves WHERE user_id = ? AND save_slot = 0',
      [userA.id]
    );
    expect(rows).toHaveLength(0);
  });
});

describe('POST /api/save/deleteAll', () => {
  test('删除本人全部存档，deleted 等于删掉的条数', async () => {
    await saveSlot(userA, 0, true);
    await saveSlot(userA, 1, false);
    await saveSlot(userA, 2, false);
    await saveSlot(userA, 3, false);

    const res = await auth(request(app).post('/api/save/deleteAll'), userA);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ deleted: 4 });

    const rows = await query('SELECT save_id FROM game_saves WHERE user_id = ?', [
      userA.id
    ]);
    expect(rows).toHaveLength(0);
  });

  test('deleteAll 不影响其他用户的存档', async () => {
    await saveSlot(userA, 1, false);
    await saveSlot(userB, 1, false);

    const res = await auth(request(app).post('/api/save/deleteAll'), userA);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ deleted: 1 });

    const rowsA = await query('SELECT save_id FROM game_saves WHERE user_id = ?', [
      userA.id
    ]);
    const rowsB = await query('SELECT save_id FROM game_saves WHERE user_id = ?', [
      userB.id
    ]);

    expect(rowsA).toHaveLength(0);
    expect(rowsB).toHaveLength(1);
  });

  test('无存档的账号调用 deleteAll 返回 deleted: 0，状态码 200', async () => {
    const res = await auth(request(app).post('/api/save/deleteAll'), userC);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ deleted: 0 });
  });
});

describe('删除接口鉴权', () => {
  test('不带 token 调用 delete 和 deleteAll 都返回 401', async () => {
    const deleteRes = await request(app).post('/api/save/delete').send({
      save_slot: 1
    });
    const deleteAllRes = await request(app).post('/api/save/deleteAll');

    expect(deleteRes.status).toBe(401);
    expect(deleteAllRes.status).toBe(401);
  });
});
