/**
 * Vitest 前端测试配置
 * 使用 jsdom 模拟浏览器环境，直接加载游戏现有的全局脚本进行测试。
 */
const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/frontend/**/*.test.js'],
    setupFiles: ['tests/frontend/setup.js'],
    clearMocks: true,
    restoreMocks: true,
    testTimeout: 15000
  }
});
