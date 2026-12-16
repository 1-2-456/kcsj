/**
 * 数据库操作测试：使用独立测试库验证 users / game_saves / ending_records 的增删改查与约束。
 */
const md5 = require('md5');

const { query, pool } = require('../../config/db');
const {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
} = require('../helpers/db');

function parseJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    return value;
  }
}

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('users 表增删改查', () => {
  let userId = 0;
  const username = uniqueName('db_user_');

  test('新增用户返回自增主键，密码保持 MD5', async () => {
    const result = await query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [username, md5('123456')]
    );

    expect(result).toHaveProperty('insertId');
    expect(result.insertId).toBeGreaterThan(0);
    userId = result.insertId;

    const rows = await query('SELECT * FROM users WHERE user_id = ?', [userId]);
    expect(rows).toHaveLength(1);
    expect(rows[0].username).toBe(username);
    expect(rows[0].password).toBe(md5('123456'));
    expect(rows[0].register_time).toBeInstanceOf(Date);
  });

  test('更新用户角色信息后查询结果正确', async () => {
    const result = await query(
      'UPDATE users SET player_name = ?, gender = ?, avatar_style = ? WHERE user_id = ?',
      ['数据库测试', 0, 'male_sporty', userId]
    );
    expect(result.affectedRows).toBe(1);

    const rows = await query(
      'SELECT player_name, gender, avatar_style FROM users WHERE user_id = ?',
      [userId]
    );
    expect(rows[0]).toEqual({
      player_name: '数据库测试',
      gender: 0,
      avatar_style: 'male_sporty'
    });
  });

  test('用户名唯一索引阻止重复插入', async () => {
    await expect(
      query('INSERT INTO users (username, password) VALUES (?, ?)', [
        username,
        md5('another')
      ])
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });

    const rows = await query('SELECT COUNT(*) AS total FROM users WHERE username = ?', [
      username
    ]);
    expect(rows[0].total).toBe(1);
  });

  test('参数化查询可安全存取含引号的异常用户名', async () => {
    const trickyName = "o'reilly_" + uniqueName('x');
    const inserted = await query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [trickyName, md5('123456')]
    );
    const rows = await query('SELECT username FROM users WHERE user_id = ?', [
      inserted.insertId
    ]);
    expect(rows[0].username).toBe(trickyName);

    await query('DELETE FROM users WHERE user_id = ?', [inserted.insertId]);
  });

  test('删除用户后记录不存在', async () => {
    const result = await query('DELETE FROM users WHERE user_id = ?', [userId]);
    expect(result.affectedRows).toBe(1);

    const rows = await query('SELECT * FROM users WHERE user_id = ?', [userId]);
    expect(rows).toHaveLength(0);
  });
});

describe('game_saves 表增删改查', () => {
  let userId = 0;
  let saveId = 0;

  beforeAll(async () => {
    const result = await query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [uniqueName('db_save_user_'), md5('123456')]
    );
    userId = result.insertId;
  });

  test('新增存档并正确读取 JSON 字段', async () => {
    const result = await query(
      `INSERT INTO game_saves
         (user_id, save_slot, current_node, favor_data, unlocked_endings,
          unlocked_diaries, game_progress, is_auto)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        1,
        'ch1_01',
        JSON.stringify({ jiangling: 10 }),
        JSON.stringify(['jiangling_he']),
        JSON.stringify([]),
        JSON.stringify({ timestamp: 1764000000000 }),
        0
      ]
    );
    expect(result.insertId).toBeGreaterThan(0);
    saveId = result.insertId;

    const rows = await query('SELECT * FROM game_saves WHERE save_id = ?', [saveId]);
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(userId);
    expect(rows[0].save_slot).toBe(1);
    expect(rows[0].current_node).toBe('ch1_01');
    expect(parseJson(rows[0].favor_data)).toEqual({ jiangling: 10 });
    expect(parseJson(rows[0].unlocked_endings)).toEqual(['jiangling_he']);
    expect(parseJson(rows[0].unlocked_diaries)).toEqual([]);
    expect(parseJson(rows[0].game_progress)).toEqual({ timestamp: 1764000000000 });
  });

  test('同一用户同档位受唯一索引约束', async () => {
    await expect(
      query(
        `INSERT INTO game_saves
           (user_id, save_slot, current_node, favor_data, unlocked_endings,
            unlocked_diaries, game_progress, is_auto)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, 1, 'ch2_01', '{}', '[]', '[]', '{}', 0]
      )
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  test('更新存档后查询到最新数据', async () => {
    const result = await query(
      `UPDATE game_saves
          SET current_node = ?, favor_data = ?, is_auto = ?, update_time = CURRENT_TIMESTAMP
        WHERE save_id = ?`,
      ['ch2_05', JSON.stringify({ jiangling: 25 }), 1, saveId]
    );
    expect(result.affectedRows).toBe(1);

    const rows = await query(
      'SELECT current_node, favor_data, is_auto FROM game_saves WHERE save_id = ?',
      [saveId]
    );
    expect(rows[0].current_node).toBe('ch2_05');
    expect(parseJson(rows[0].favor_data)).toEqual({ jiangling: 25 });
    expect(rows[0].is_auto).toBe(1);
  });

  test('按用户查询存档列表', async () => {
    const rows = await query(
      'SELECT * FROM game_saves WHERE user_id = ? ORDER BY update_time DESC, save_id DESC',
      [userId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].save_id).toBe(saveId);
  });

  test('删除存档后记录不存在', async () => {
    const result = await query('DELETE FROM game_saves WHERE save_id = ?', [saveId]);
    expect(result.affectedRows).toBe(1);

    const rows = await query('SELECT * FROM game_saves WHERE save_id = ?', [saveId]);
    expect(rows).toHaveLength(0);
  });
});

describe('ending_records 表增删改查', () => {
  let userId = 0;
  let recordId = 0;

  beforeAll(async () => {
    const result = await query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [uniqueName('db_ending_user_'), md5('123456')]
    );
    userId = result.insertId;
  });

  test('新增结局记录并查询', async () => {
    const result = await query(
      `INSERT INTO ending_records (user_id, ending_id, ending_name, ending_type)
       VALUES (?, ?, ?, ?)`,
      [userId, 'jiangling_he', '曲奇香里的偏爱', 'HE']
    );
    expect(result.insertId).toBeGreaterThan(0);
    recordId = result.insertId;

    const rows = await query(
      'SELECT * FROM ending_records WHERE record_id = ?',
      [recordId]
    );
    expect(rows[0].user_id).toBe(userId);
    expect(rows[0].ending_id).toBe('jiangling_he');
    expect(rows[0].ending_name).toBe('曲奇香里的偏爱');
    expect(rows[0].ending_type).toBe('HE');
  });

  test('同一用户同一结局受唯一索引约束', async () => {
    await expect(
      query(
        `INSERT INTO ending_records (user_id, ending_id, ending_name, ending_type)
         VALUES (?, ?, ?, ?)`,
        [userId, 'jiangling_he', '重复记录', 'HE']
      )
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  test('更新结局记录后查询到最新数据', async () => {
    const result = await query(
      'UPDATE ending_records SET ending_name = ?, ending_type = ?, unlock_time = NOW() WHERE record_id = ?',
      ['曲奇香里的偏爱（更新）', 'PERFECT', recordId]
    );
    expect(result.affectedRows).toBe(1);

    const rows = await query(
      'SELECT ending_name, ending_type FROM ending_records WHERE record_id = ?',
      [recordId]
    );
    expect(rows[0].ending_name).toBe('曲奇香里的偏爱（更新）');
    expect(rows[0].ending_type).toBe('PERFECT');
  });

  test('删除结局记录后记录不存在', async () => {
    const result = await query('DELETE FROM ending_records WHERE record_id = ?', [recordId]);
    expect(result.affectedRows).toBe(1);

    const rows = await query(
      'SELECT * FROM ending_records WHERE record_id = ?',
      [recordId]
    );
    expect(rows).toHaveLength(0);
  });
});
