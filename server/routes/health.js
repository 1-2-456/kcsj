/**
 * routes/health.js —— 健康检查接口（公开，无需鉴权）
 *  GET /api/health
 */
const express = require('express');

const router = express.Router();

/**
 * 健康检查
 * @openapi
 * /api/health:
 *   get:
 *     tags:
 *       - 系统
 *     summary: 健康检查
 *     description: 公开接口，无需携带令牌，用于确认服务是否正常存活。
 *     operationId: healthCheck
 *     security: []
 *     responses:
 *       200:
 *         description: 服务正常
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code:
 *                   type: integer
 *                   example: 200
 *                 msg:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       example: ok
 *                     time:
 *                       type: string
 *                       format: date-time
 *                       example: '2026-11-25T21:24:30.000Z'
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 status: ok
 *                 time: '2026-11-25T21:24:30.000Z'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.get('/', (req, res) => {
  return res.success({
    status: 'ok',
    time: new Date().toISOString()
  });
});

module.exports = router;
