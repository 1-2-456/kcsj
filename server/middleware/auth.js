/**
 * middleware/auth.js —— JWT 身份校验中间件
 * 请求头：Authorization: Bearer <token>
 * 校验通过后将 { user_id, username } 挂载到 req.user。
 */
const { verifyToken } = require('../config/jwt');

module.exports = function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';

  if (!/^Bearer\s+/i.test(header)) {
    return res.fail(401, '未登录或缺少访问令牌');
  }

  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return res.fail(401, '未登录或缺少访问令牌');
  }

  try {
    const payload = verifyToken(token);
    const userId = Number(payload && payload.user_id);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.fail(401, '身份凭证无效，请重新登录');
    }

    req.user = {
      user_id: userId,
      username: payload.username || ''
    };

    return next();
  } catch (error) {
    if (error && error.name === 'TokenExpiredError') {
      return res.fail(401, '登录已过期，请重新登录');
    }
    return res.fail(401, '身份凭证无效，请重新登录');
  }
};
