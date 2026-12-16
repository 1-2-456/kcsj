/**
 * Jest setupFiles —— 在所有测试文件加载前注入测试环境变量
 * 注意：强制使用独立测试库，不读取业务库 DB_NAME，避免误连正式数据库。
 */
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'love_game_db_test';
process.env.JWT_SECRET =
  process.env.TEST_JWT_SECRET || 'love-game-test-jwt-secret';
process.env.JWT_EXPIRES_IN = '24h';
