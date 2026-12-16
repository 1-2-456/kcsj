/**
 * Jest 测试配置
 * - 使用独立的 love_game_db_test 测试数据库，避免污染正式库
 * - globalSetup 在全部测试前重建测试库表结构
 * - 串行执行，避免多个测试文件同时操作数据库
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.js'],
  setupFiles: ['<rootDir>/__tests__/setup/env.js'],
  globalSetup: '<rootDir>/__tests__/setup/globalSetup.js',
  maxWorkers: 1,
  clearMocks: true,
  testTimeout: 20000,
  verbose: true
};
