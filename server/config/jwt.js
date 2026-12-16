/**
 * config/jwt.js —— JWT 签发与校验配置
 * JWT_SECRET 必须由环境变量提供，不再使用源码中的默认密钥。
 * 默认有效期 24 小时，可通过环境变量 JWT_EXPIRES_IN 覆盖。
 */
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || '';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

if (!JWT_SECRET.trim()) {
  throw new Error(
    [
      '缺少 JWT_SECRET 环境变量，服务已拒绝启动。',
      '请在启动服务前设置以下环境变量：',
      '  - JWT_SECRET（必填）：JWT 签名密钥，请使用足够长的随机字符串；',
      '  - JWT_EXPIRES_IN（可选）：令牌有效期，默认 24h，例如 24h、7d。',
      '示例（PowerShell）：$env:JWT_SECRET = "请替换为随机密钥"; npm start',
      '示例（.env）：JWT_SECRET=请替换为随机密钥',
      '如果使用 .env，请通过 node --env-file=.env app.js 启动，或由部署环境注入。'
    ].join('\n')
  );
}

/**
 * 签发 token
 * @param {{ user_id: number, username: string }} user
 * @returns {string}
 */
function signToken(user) {
  return jwt.sign(
    {
      user_id: user.user_id,
      username: user.username
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * 校验 token，失败时抛出 jsonwebtoken 原始异常
 * @param {string} token
 * @returns {object} payload
 */
function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES_IN,
  signToken,
  verifyToken
};
