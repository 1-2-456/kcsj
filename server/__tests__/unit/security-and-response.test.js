/**
 * 单元测试：密码 MD5、JWT 鉴权参数校验、统一响应格式
 * 不连接数据库，直接验证工具与中间件行为。
 */
const md5 = require('md5');
const jwt = require('jsonwebtoken');

const { signToken, verifyToken, JWT_SECRET } = require('../../config/jwt');
const requireAuth = require('../../middleware/auth');
const {
  ERROR_MESSAGES,
  sendSuccess,
  sendError
} = require('../../utils/response');

function createResMock() {
  return {
    statusCode: 200,
    body: null,
    status: jest.fn(function (code) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function (payload) {
      this.body = payload;
      return this;
    })
  };
}

describe('密码 MD5 加密', () => {
  test('正常密码生成标准 MD5 哈希', () => {
    expect(md5('123456')).toBe('e10adc3949ba59abbe56e057f20f883e');
  });

  test('哈希固定为 32 位十六进制小写字符串', () => {
    const hash = md5('LoveGame@2026');
    expect(hash).toHaveLength(32);
    expect(hash).toMatch(/^[a-f0-9]{32}$/);
  });

  test('相同明文多次加密结果一致', () => {
    expect(md5('same-password')).toBe(md5('same-password'));
  });

  test('不同明文生成不同哈希', () => {
    expect(md5('123456')).not.toBe(md5('123457'));
  });

  test('边界值：空字符串与 20 位密码均可加密', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    const twenty = 'a'.repeat(20);
    expect(md5(twenty)).toHaveLength(32);
    expect(md5(twenty)).not.toBe(md5('a'.repeat(19)));
  });

  test('异常输入：中文与特殊字符同样返回稳定哈希', () => {
    const hash = md5('偏爱❤️轨迹!#$');
    expect(hash).toHaveLength(32);
    expect(md5('偏爱❤️轨迹!#$')).toBe(hash);
  });
});

describe('JWT 签发与校验', () => {
  test('签发的 token 包含 user_id 与 username', () => {
    const token = signToken({ user_id: 12, username: '小标' });
    const payload = verifyToken(token);
    expect(payload.user_id).toBe(12);
    expect(payload.username).toBe('小标');
  });

  test('token 为三段式 JWT，有效期 24 小时', () => {
    const token = signToken({ user_id: 1, username: 'test_user' });
    expect(token.split('.')).toHaveLength(3);
    const payload = verifyToken(token);
    expect(payload.exp - payload.iat).toBe(24 * 60 * 60);
  });

  test('错误密钥签发的 token 校验失败', () => {
    const token = jwt.sign({ user_id: 1 }, 'wrong-secret', { expiresIn: '1h' });
    expect(function () {
      verifyToken(token);
    }).toThrow();
  });

  test('使用与 config/jwt 相同的密钥可正常校验', () => {
    const token = jwt.sign({ user_id: 5, username: 'unit' }, JWT_SECRET, {
      expiresIn: '1h'
    });
    expect(verifyToken(token).user_id).toBe(5);
  });
});

describe('JWT 鉴权中间件参数校验', () => {
  function run(headers) {
    const req = { headers: headers || {} };
    const res = { fail: jest.fn() };
    const next = jest.fn();
    requireAuth(req, res, next);
    return { req, res, next };
  }

  test('缺少 Authorization 返回 401', () => {
    const { req, res, next } = run({});
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '未登录或缺少访问令牌');
    expect(req.user).toBeUndefined();
  });

  test('非 Bearer 格式返回 401', () => {
    const { res, next } = run({ authorization: 'Basic abc123' });
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '未登录或缺少访问令牌');
  });

  test('Bearer 后没有令牌内容返回 401', () => {
    const { res, next } = run({ authorization: 'Bearer    ' });
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '未登录或缺少访问令牌');
  });

  test('无效令牌返回统一中文提示', () => {
    const { res, next } = run({ authorization: 'Bearer not.a.token' });
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '身份凭证无效，请重新登录');
  });

  test('过期令牌返回登录过期提示', () => {
    const expired = jwt.sign({ user_id: 1, username: 'old' }, JWT_SECRET, {
      expiresIn: -10
    });
    const { res, next } = run({ authorization: 'Bearer ' + expired });
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '登录已过期，请重新登录');
  });

  test('令牌缺少合法 user_id 时拒绝访问', () => {
    const noUserId = jwt.sign({ username: 'nobody' }, JWT_SECRET, {
      expiresIn: '1h'
    });
    const { res, next } = run({ authorization: 'Bearer ' + noUserId });
    expect(next).not.toHaveBeenCalled();
    expect(res.fail).toHaveBeenCalledWith(401, '身份凭证无效，请重新登录');
  });

  test('合法令牌挂载 req.user 并放行', () => {
    const token = signToken({ user_id: 8, username: 'unit_user' });
    const { req, res, next } = run({ authorization: 'Bearer ' + token });
    expect(res.fail).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toEqual({ user_id: 8, username: 'unit_user' });
  });

  test('Bearer 前缀大小写不敏感', () => {
    const token = signToken({ user_id: 3, username: 'case' });
    const { req, next } = run({ authorization: 'bearer ' + token });
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user.user_id).toBe(3);
  });
});

describe('统一响应格式工具', () => {
  test('sendSuccess 返回 200 + code/msg/data', () => {
    const res = createResMock();
    const result = sendSuccess(res, { user_id: 1 });
    expect(result).toBe(res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ code: 200, msg: 'success', data: { user_id: 1 } });
  });

  test('sendSuccess 支持自定义提示与默认空数据', () => {
    const res = createResMock();
    sendSuccess(res, undefined, '保存成功');
    expect(res.body).toEqual({ code: 200, msg: '保存成功', data: {} });
  });

  test('sendError 使用 400 默认中文提示与空数据', () => {
    const res = createResMock();
    const result = sendError(res, 400);
    expect(result).toBe(res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      code: 400,
      msg: ERROR_MESSAGES[400],
      data: {}
    });
  });

  test.each([401, 403, 404, 500])(
    'sendError(%i) 使用对应中文提示',
    (code) => {
      const res = createResMock();
      sendError(res, code);
      expect(res.statusCode).toBe(code);
      expect(res.body.code).toBe(code);
      expect(res.body.msg).toBe(ERROR_MESSAGES[code]);
      expect(res.body.data).toEqual({});
    }
  );

  test('边界值：未知状态码统一归一化为 400', () => {
    const res = createResMock();
    sendError(res, 418, '自定义提示');
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe(400);
    expect(res.body.msg).toBe('自定义提示');
  });

  test('异常输入：自定义提示与附加数据原样返回', () => {
    const res = createResMock();
    sendError(res, 404, '存档不存在', { save_id: 3 });
    expect(res.body).toEqual({
      code: 404,
      msg: '存档不存在',
      data: { save_id: 3 }
    });
  });
});
