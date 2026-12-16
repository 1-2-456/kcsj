/**
 * 测试数据库辅助方法
 * 所有集成 / 数据库测试在操作数据前都必须确认连接的是独立测试库。
 */
const { pool, dbConfig } = require('../../config/db');

const TABLE_ORDER = ['ending_records', 'game_saves', 'users'];

function assertTestDatabase() {
  const name = String(dbConfig.database || '');
  if (!/_test$/.test(name)) {
    throw new Error(
      '测试已中止：当前数据库「' + name + '」不是独立测试库（应以 _test 结尾）'
    );
  }
  return name;
}

async function truncateAllTables() {
  assertTestDatabase();
  // 当前表结构无外键，按顺序清空即可
  for (const table of TABLE_ORDER) {
    // TRUNCATE 使用文本协议，避免预处理语句限制
    await pool.query('TRUNCATE TABLE `' + table + '`');
  }
}

async function closePool() {
  await pool.end();
}

function uniqueName(prefix) {
  return (
    String(prefix || 'test') +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 6)
  );
}

module.exports = {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
};
