/**
 * utils/response.js —— 统一响应格式
 * 所有接口固定返回：{ code: 状态码, msg: 提示信息, data: 数据 }
 */
const ERROR_MESSAGES = {
  400: '请求参数错误',
  401: '登录状态无效或账号密码错误',
  403: '没有权限执行该操作',
  404: '请求的资源不存在',
  500: '服务器内部错误'
};

/**
 * 成功响应
 * @param {import('express').Response} res
 * @param {*} data 业务数据
 * @param {string} msg 提示信息
 */
function sendSuccess(res, data = {}, msg = 'success') {
  return res.status(200).json({
    code: 200,
    msg,
    data
  });
}

/**
 * 失败响应（客户端错误）
 * @param {import('express').Response} res
 * @param {number} code 400 / 401 / 403 / 404
 * @param {string} msg 中文提示
 * @param {*} data 附加数据
 */
function sendError(res, code = 400, msg, data = {}) {
  const status = ERROR_MESSAGES[code] ? code : 400;

  return res.status(status).json({
    code: status,
    msg: msg || ERROR_MESSAGES[status],
    data
  });
}

module.exports = {
  ERROR_MESSAGES,
  sendSuccess,
  sendError
};
