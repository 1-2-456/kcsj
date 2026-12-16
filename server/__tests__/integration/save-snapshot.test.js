/**
 * 接口集成测试：完整存档快照 snapshot
 * 覆盖快照往返、向后兼容、save_slot 严格校验与快照体积限制。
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

const user = {
  username: uniqueName('sn_'),
  password: '123456',
  id: 0,
  token: ''
};

const baseSnapshot = {
  currentNodeId: 'ch3_25',
  playerGender: 'male',
  playerName: '快照玩家',
  playerAvatar: 'male_refreshing',
  favor: { jiangling: 42, linwanhe: 12 },
  currentFavorTarget: 'jiangling',
  unlockedEndings: ['jiangling_he'],
  metCharacters: ['jiangling', 'linwanhe'],
  hiddenStories: ['jiangling_hidden_25'],
  sceneState: {
    background: 'assets/background/living_room.png',
    characters: ['jiangling'],
    speakerPosition: 'left',
    expression: 'smile'
  },
  messages: { day: 3, sent: null, reply: null, history: [] },
  dates: { week: 2, completedScenes: ['living_room'], premiumUnlocked: true, premiumCGs: {} },
  dailyEvents: { dayKey: 'd3-w2', seenToday: [], history: [] },
  activity: { day: 2, remaining: 1, seenEvents: [], history: [] },
  chapter: { current: 'ch3', progress: 24 },
  timestamp: 1764000000123
};

async function createUser() {
  const register = await request(app)
    .post('/api/user/register')
    .send({ username: user.username, password: user.password });
  user.id = register.body.data.user_id;

  const login = await request(app)
    .post('/api/user/login')
    .send({ username: user.username, password: user.password });
  user.token = login.body.data.token;
}

function auth(req) {
  return req.set('Authorization', 'Bearer ' + user.token);
}

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
  await createUser();
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('完整存档快照 snapshot', () => {
  test('带 snapshot 保存后，getDetail 返回的 snapshot 与写入内容深度相等', async () => {
    const saveRes = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 1,
      snapshot: baseSnapshot
    });

    expect(saveRes.status).toBe(200);

    const detailRes = await auth(request(app).get('/api/save/getDetail')).query({
      save_id: saveRes.body.data.save_id
    });

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.snapshot).toEqual(baseSnapshot);
    expect(detailRes.body.data.current_node).toBe(baseSnapshot.currentNodeId);
    expect(detailRes.body.data.favor_data).toEqual(baseSnapshot.favor);
    expect(detailRes.body.data.unlocked_endings).toEqual(baseSnapshot.unlockedEndings);
    expect(detailRes.body.data.game_progress).toEqual({
      timestamp: baseSnapshot.timestamp
    });
  });

  test('不带 snapshot 保存仍成功，snapshot 返回 null', async () => {
    const saveRes = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 2,
      current_node: 'ch1_02',
      favor_data: { jiangling: 9 },
      unlocked_endings: [],
      unlocked_diaries: [],
      game_progress: { timestamp: 1764000000200 },
      is_auto: 0
    });

    expect(saveRes.status).toBe(200);

    const detailRes = await auth(request(app).get('/api/save/getDetail')).query({
      save_id: saveRes.body.data.save_id
    });

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.snapshot).toBeNull();
    expect(detailRes.body.data.current_node).toBe('ch1_02');
  });

  test('save_slot=null 返回 400，且不覆盖自动存档', async () => {
    const seedRes = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 0,
      current_node: 'ch2_01',
      favor_data: { jiangling: 20 },
      is_auto: 1
    });
    expect(seedRes.status).toBe(200);

    const selectAuto = () =>
      query(
        `SELECT save_id, current_node, favor_data, is_auto, snapshot_json
           FROM game_saves
          WHERE user_id = ? AND save_slot = 0`,
        [user.id]
      );

    const before = await selectAuto();
    expect(before).toHaveLength(1);

    const res = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: null,
      current_node: 'ch1_01'
    });

    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('save_slot');

    const after = await selectAuto();
    expect(after).toEqual(before);
  });

  test('save_slot=128 返回 400', async () => {
    const res = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 128,
      current_node: 'ch1_01'
    });

    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('save_slot');
  });

  test('current_node 为空字符串返回 400', async () => {
    const res = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 2,
      current_node: ''
    });

    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('current_node');
  });

  test('snapshot 超过 512KB 返回 413', async () => {
    const res = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 1,
      snapshot: {
        currentNodeId: 'ch1_01',
        padding: 'x'.repeat(513 * 1024)
      }
    });

    expect(res.status).toBe(413);
    expect(res.body.msg).toBe('存档数据过大');
  });

  test('snapshot.currentNodeId 缺失返回 400', async () => {
    const res = await auth(request(app).post('/api/save/saveGame')).send({
      save_slot: 1,
      snapshot: {
        favor: { jiangling: 1 }
      }
    });

    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('currentNodeId');
  });
});
