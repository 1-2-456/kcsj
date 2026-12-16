/**
 * 安全回归：JWT_SECRET 必须来自环境变量
 *
 * 使用子进程加载 config/jwt.js，避免当前 Jest 进程（setup/env.js 已注入测试密钥）
 * 影响“未设置 JWT_SECRET”的场景。
 */
const path = require('path');
const { spawnSync } = require('child_process');

const SERVER_ROOT = path.join(__dirname, '..', '..');
const JWT_CONFIG_PATH = path.join(SERVER_ROOT, 'config', 'jwt.js');

/**
 * 在子进程中加载 JWT 配置
 * @param {Object} overrides 需要覆盖的环境变量
 * @returns {import('child_process').SpawnSyncReturns<string>}
 */
function loadJwtConfigInChildProcess(overrides) {
  const env = Object.assign({}, process.env);
  delete env.JWT_SECRET;

  Object.keys(overrides || {}).forEach(function (key) {
    env[key] = String(overrides[key]);
  });

  return spawnSync(
    process.execPath,
    ['-e', 'require(' + JSON.stringify(JWT_CONFIG_PATH) + ')'],
    {
      cwd: SERVER_ROOT,
      env,
      encoding: 'utf8'
    }
  );
}

describe('JWT_SECRET 必须来自环境变量', () => {
  test('未设置 JWT_SECRET 时加载配置失败，并给出中文环境变量提示', () => {
    const result = loadJwtConfigInChildProcess();

    expect(result.status).not.toBe(0);

    const output = String(result.stderr || '') + String(result.stdout || '');
    expect(output).toContain('JWT_SECRET');
    expect(output).toContain('JWT_EXPIRES_IN');
    expect(output).toMatch(/缺少|环境变量/);
  });

  test('设置 JWT_SECRET 后配置可正常加载', () => {
    const result = loadJwtConfigInChildProcess({
      JWT_SECRET: 'unit-test-jwt-secret'
    });

    expect(result.status).toBe(0);
  });
});
