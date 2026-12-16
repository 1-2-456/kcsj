/**
 * Jest globalSetup —— 重建独立测试数据库与表结构
 * 复用 server/sql/init.sql，仅把库名替换为测试库。
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

module.exports = async function globalSetup() {
  const dbName = process.env.TEST_DB_NAME || 'love_game_db_test';
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '123456';

  // 安全保护：只允许重建以 _test 结尾的数据库
  if (!/_test$/.test(dbName)) {
    throw new Error('测试数据库名必须以 _test 结尾：' + dbName);
  }

  const initSqlPath = path.join(__dirname, '../../sql/init.sql');
  const initSql = fs.readFileSync(initSqlPath, 'utf8');
  const statements = initSql
    .replace(/love_game_db/g, dbName)
    .split(';')
    .map(function (statement) {
      return statement.trim();
    })
    .filter(function (statement) {
      return Boolean(statement.replace(/^--[^\n]*\n?/gm, '').trim());
    });

  const connection = await mysql.createConnection({
    host: host,
    port: port,
    user: user,
    password: password,
    charset: 'utf8mb4'
  });

  try {
    await connection.query('DROP DATABASE IF EXISTS `' + dbName + '`');
    await connection.query(
      'CREATE DATABASE `' + dbName + '` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
    );
    await connection.query('USE `' + dbName + '`');

    for (const statement of statements) {
      await connection.query(statement);
    }

    console.log('测试数据库已就绪：' + dbName);
  } finally {
    await connection.end();
  }
};
