/**
 * 数据库事务辅助 withTransaction 测试
 */
const md5 = require('md5');

const { query, pool, withTransaction } = require('../../config/db');
const {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
} = require('../helpers/db');

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
});

afterAll(async () => {
  await truncateAllTables();
  await closePool();
});

describe('withTransaction', () => {
  test('成功事务整体提交并返回回调结果', async () => {
    const username = uniqueName('tx_commit_');

    const userId = await withTransaction(async function (txQuery) {
      const result = await txQuery(
        'INSERT INTO users (username, password) VALUES (?, ?)',
        [username, md5('123456')]
      );
      const rows = await txQuery(
        'SELECT username FROM users WHERE user_id = ? LIMIT 1',
        [result.insertId]
      );
      expect(rows[0].username).toBe(username);
      return result.insertId;
    });

    expect(userId).toBeGreaterThan(0);
    const rows = await query('SELECT username FROM users WHERE user_id = ?', [userId]);
    expect(rows).toHaveLength(1);
    expect(rows[0].username).toBe(username);
  });

  test('回调抛错时整体回滚', async () => {
    const username = uniqueName('tx_rollback_');

    await expect(
      withTransaction(async function (txQuery) {
        await txQuery(
          'INSERT INTO users (username, password) VALUES (?, ?)',
          [username, md5('123456')]
        );
        throw new Error('forced rollback');
      })
    ).rejects.toThrow('forced rollback');

    const rows = await query('SELECT user_id FROM users WHERE username = ?', [username]);
    expect(rows).toHaveLength(0);
  });

  test('事务结束后归还连接，可连续获取超过连接池上限的次数', async () => {
    for (let index = 0; index < 12; index += 1) {
      const value = await withTransaction(async function (txQuery) {
        const rows = await txQuery('SELECT 1 AS ok');
        return rows[0].ok;
      });
      expect(value).toBe(1);
    }
  });

  test('异常输入：非函数回调被拒绝且不占用连接', async () => {
    await expect(withTransaction(null)).rejects.toThrow(TypeError);
    const rows = await query('SELECT 1 AS ok');
    expect(rows[0].ok).toBe(1);
  });
});
