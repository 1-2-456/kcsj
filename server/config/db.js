/**
 * config/db.js —— MySQL 数据库连接配置
 * 使用 mysql2 的 Promise 写法创建连接池，供路由统一调用。
 *
 * 本地运行时请根据实际情况修改 user / password；
 * 也可以直接通过环境变量 DB_HOST、DB_PORT、DB_USER、DB_PASSWORD、DB_NAME 覆盖。
 * 自动化测试通过 DB_NAME=love_game_db_test 使用独立测试库，避免污染正式数据库。
 */
const mysql = require('mysql2/promise');

const dbConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  // TODO: 改成你本地 MySQL 的密码（默认为空字符串）
  password: process.env.DB_PASSWORD || '123456',
  database: process.env.DB_NAME || 'love_game_db',
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// 连接池：避免频繁创建/销毁连接
const pool = mysql.createPool(dbConfig);

/**
 * 统一查询方法
 * @param {string} sql SQL 语句（可使用 ? 占位符）
 * @param {Array} params 占位符参数
 * @returns {Promise<*>} 查询结果（SELECT 返回行数组，写操作返回 ResultSetHeader）
 */
async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/**
 * 在同一个数据库连接上执行事务
 * @param {(txQuery: Function, connection: import('mysql2/promise').PoolConnection) => Promise<*>} handler
 * @returns {Promise<*>} handler 的返回值
 */
async function withTransaction(handler) {
  if (typeof handler !== 'function') {
    throw new TypeError('withTransaction 需要回调函数');
  }

  const connection = await pool.getConnection();
  const txQuery = async function (sql, params = []) {
    const [rows] = await connection.execute(sql, params);
    return rows;
  };

  try {
    await connection.beginTransaction();
    const result = await handler(txQuery, connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error('[db] 事务回滚失败：', rollbackError.message);
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  dbConfig,
  pool,
  query,
  withTransaction
};
