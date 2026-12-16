/**
 * routes/save.js —— 游戏存档相关接口
 *  POST /api/save/saveGame   保存 / 覆盖存档
 *  GET  /api/save/getList    获取用户所有存档列表
 *  GET  /api/save/getDetail  获取单条存档详情
 *  POST /api/save/delete     删除存档
 */
const express = require('express');

const { query, withTransaction } = require('../config/db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const MAX_SNAPSHOT_BYTES = 512 * 1024;
const MAX_SAVE_SLOT = 3;
const MAX_NODE_LENGTH = 50;

// 所有存档与结局记录接口统一走 JWT 鉴权
router.use(requireAuth);

// 异步路由包裹：异常统一交给全局错误处理，避免服务崩溃
const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

// 将对象 / 数组序列化为 JSON 文本；字符串原样保存
function toJsonText(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (error) {
    return fallback;
  }
}

// 将数据库中的 JSON 文本还原为对象；解析失败时保留原文
function parseJson(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    return value;
  }
}

function isPlainObject(value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
}

function parseSnapshot(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch (error) {
    return null;
  }
}

// 统一整理存档字段
function formatSave(row) {
  if (!row) return null;
  return {
    save_id: row.save_id,
    user_id: row.user_id,
    save_slot: row.save_slot,
    current_node: row.current_node,
    favor_data: parseJson(row.favor_data, {}),
    unlocked_endings: parseJson(row.unlocked_endings, []),
    unlocked_diaries: parseJson(row.unlocked_diaries, []),
    game_progress: parseJson(row.game_progress, {}),
    snapshot: parseSnapshot(row.snapshot_json),
    is_auto: row.is_auto,
    create_time: row.create_time,
    update_time: row.update_time
  };
}

// 解析正整数参数
function toPositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : 0;
}

function isRetryableSaveError(error) {
  if (!error) return false;
  return (
    error.errno === 1062 || // ER_DUP_ENTRY
    error.errno === 1213 || // ER_LOCK_DEADLOCK
    error.errno === 1205    // ER_LOCK_WAIT_TIMEOUT
  );
}

/**
 * 在事务中保存 / 覆盖存档
 * @returns {Promise<{userMissing?: boolean, saveId?: number}>}
 */
async function persistSave(userId, saveSlot, payload) {
  return withTransaction(async function (txQuery) {
    // 用户必须存在（users 表主键为 user_id）
    const users = await txQuery(
      'SELECT user_id FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (users.length === 0) {
      return { userMissing: true };
    }

    // 单条原子 upsert：依赖 uk_user_slot(user_id, save_slot) 唯一键，
    // 避免 SELECT ... FOR UPDATE 在档位不存在时产生间隙锁与死锁
    const result = await txQuery(
      `INSERT INTO game_saves
         (user_id, save_slot, current_node, favor_data, unlocked_endings,
          unlocked_diaries, game_progress, snapshot_json, is_auto)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         current_node = VALUES(current_node),
         favor_data = VALUES(favor_data),
         unlocked_endings = VALUES(unlocked_endings),
         unlocked_diaries = VALUES(unlocked_diaries),
         game_progress = VALUES(game_progress),
         snapshot_json = VALUES(snapshot_json),
         is_auto = VALUES(is_auto),
         update_time = CURRENT_TIMESTAMP`,
      [
        userId,
        saveSlot,
        payload.currentNode,
        payload.favorData,
        payload.unlockedEndings,
        payload.unlockedDiaries,
        payload.gameProgress,
        payload.snapshotJson,
        payload.isAuto
      ]
    );

    let saveId = result.insertId;
    if (!(saveId > 0)) {
      // 命中更新分支时 insertId 为 0，回读实际 save_id
      const rows = await txQuery(
        `SELECT save_id
           FROM game_saves
          WHERE user_id = ? AND save_slot = ?
          LIMIT 1`,
        [userId, saveSlot]
      );
      if (rows.length === 0) {
        throw new Error('存档写入后读取 save_id 失败');
      }
      saveId = rows[0].save_id;
    }

    return { saveId: saveId };
  });
}

/**
 * 保存存档；并发首次写入触发唯一键冲突时回滚并重试一次
 */
async function persistSaveWithRetry(userId, saveSlot, payload) {
  const maxAttempts = 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await persistSave(userId, saveSlot, payload);
    } catch (error) {
      if (isRetryableSaveError(error) && attempt < maxAttempts - 1) {
        continue;
      }
      throw error;
    }
  }

  return { saveId: 0 };
}

/**
 * 保存 / 覆盖存档
 * @openapi
 * /api/save/saveGame:
 *   post:
 *     tags:
 *       - 游戏存档
 *     summary: 保存 / 覆盖存档
 *     description: 同一用户同一存档位已有记录时更新，否则新增；返回实际 save_id。用户身份由请求头令牌确定，无需传 user_id。
 *     operationId: saveGame
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SaveGameRequest'
 *           example:
 *             save_slot: 1
 *             current_node: ch1_01
 *             favor_data:
 *               jiangling: 10
 *             unlocked_endings:
 *               - jiangling_he
 *             unlocked_diaries: []
 *             game_progress:
 *               timestamp: 1764000000000
 *             is_auto: 0
 *     responses:
 *       200:
 *         description: 保存成功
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
 *                     save_id:
 *                       type: integer
 *                       example: 1
 *                     save_slot:
 *                       type: integer
 *                       example: 1
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 save_id: 1
 *                 save_slot: 1
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/saveGame', asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const rawSaveSlot = req.body.save_slot;

  if (
    typeof rawSaveSlot !== 'number' ||
    !Number.isInteger(rawSaveSlot) ||
    rawSaveSlot < 0 ||
    rawSaveSlot > MAX_SAVE_SLOT
  ) {
    return res.fail(400, 'save_slot 不合法');
  }

  const saveSlot = rawSaveSlot;
  const hasSnapshot = Object.prototype.hasOwnProperty.call(req.body, 'snapshot') &&
    req.body.snapshot !== undefined;

  let snapshot = null;
  let snapshotJson = null;
  let currentNode = '';
  let favorData;
  let unlockedEndings;
  let gameProgress;

  if (hasSnapshot) {
    snapshot = req.body.snapshot;

    if (!isPlainObject(snapshot)) {
      return res.fail(400, 'snapshot 必须是普通对象');
    }

    let serialized;
    try {
      serialized = JSON.stringify(snapshot);
    } catch (error) {
      return res.fail(400, 'snapshot 必须是普通对象');
    }

    if (Buffer.byteLength(serialized, 'utf8') > MAX_SNAPSHOT_BYTES) {
      return res.status(413).json({
        code: 413,
        msg: '存档数据过大',
        data: {}
      });
    }

    if (
      typeof snapshot.currentNodeId !== 'string' ||
      snapshot.currentNodeId.trim() === ''
    ) {
      return res.fail(400, 'snapshot.currentNodeId 不能为空');
    }

    currentNode = snapshot.currentNodeId.trim();
    if (currentNode.length > MAX_NODE_LENGTH) {
      return res.fail(400, 'current_node 长度不能超过 50');
    }

    snapshotJson = serialized;
    favorData = toJsonText(snapshot.favor, '{}');
    unlockedEndings = toJsonText(snapshot.unlockedEndings, '[]');
    gameProgress = JSON.stringify({ timestamp: snapshot.timestamp });
  } else {
    const rawCurrentNode = req.body.current_node;
    currentNode = rawCurrentNode === undefined || rawCurrentNode === null
      ? ''
      : String(rawCurrentNode).trim();

    if (!currentNode) {
      return res.fail(400, 'current_node 不能为空');
    }
    if (currentNode.length > MAX_NODE_LENGTH) {
      return res.fail(400, 'current_node 长度不能超过 50');
    }

    favorData = toJsonText(req.body.favor_data, '{}');
    unlockedEndings = toJsonText(req.body.unlocked_endings, '[]');
    gameProgress = toJsonText(req.body.game_progress, '{}');
  }

  const payload = {
    currentNode: currentNode,
    favorData: favorData,
    unlockedEndings: unlockedEndings,
    unlockedDiaries: toJsonText(req.body.unlocked_diaries, '[]'),
    gameProgress: gameProgress,
    snapshotJson: snapshotJson,
    isAuto:
      req.body.is_auto === true || req.body.is_auto === 1 || req.body.is_auto === '1'
        ? 1
        : 0
  };

  const result = await persistSaveWithRetry(userId, saveSlot, payload);
  if (result.userMissing) {
    return res.fail(404, '用户不存在');
  }

  return res.success({
    save_id: result.saveId,
    save_slot: saveSlot
  });
}));

/**
 * 获取用户所有存档列表
 * @openapi
 * /api/save/getList:
 *   get:
 *     tags:
 *       - 游戏存档
 *     summary: 获取用户所有存档
 *     description: 按 update_time 倒序返回当前登录用户的全部存档（用户身份取自请求头令牌）。
 *     operationId: getSaveList
 *     responses:
 *       200:
 *         description: 获取成功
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
 *                   $ref: '#/components/schemas/SaveListData'
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 list:
 *                   - save_id: 1
 *                     user_id: 1
 *                     save_slot: 1
 *                     current_node: ch1_01
 *                     favor_data:
 *                       jiangling: 10
 *                     unlocked_endings:
 *                       - jiangling_he
 *                     unlocked_diaries: []
 *                     game_progress:
 *                       timestamp: 1764000000000
 *                     is_auto: 0
 *                     create_time: '2026-11-25T21:24:20.000Z'
 *                     update_time: '2026-11-25T21:24:30.000Z'
 *                 total: 1
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.get('/getList', asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const rows = await query(
    `SELECT *
       FROM game_saves
      WHERE user_id = ?
      ORDER BY update_time DESC, save_id DESC`,
    [userId]
  );

  return res.success({
    list: rows.map(formatSave),
    total: rows.length
  });
}));

/**
 * 获取单条存档详情
 * @openapi
 * /api/save/getDetail:
 *   get:
 *     tags:
 *       - 游戏存档
 *     summary: 获取单条存档详情
 *     description: 按 save_id 返回当前登录用户的一条存档数据；非本人存档视为不存在。
 *     operationId: getSaveDetail
 *     parameters:
 *       - name: save_id
 *         in: query
 *         required: true
 *         description: 存档 ID
 *         schema:
 *           type: integer
 *           minimum: 1
 *           example: 1
 *     responses:
 *       200:
 *         description: 获取成功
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
 *                   $ref: '#/components/schemas/SaveItem'
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 save_id: 1
 *                 user_id: 1
 *                 save_slot: 1
 *                 current_node: ch1_01
 *                 favor_data:
 *                   jiangling: 10
 *                 unlocked_endings:
 *                   - jiangling_he
 *                 unlocked_diaries: []
 *                 game_progress:
 *                   timestamp: 1764000000000
 *                 is_auto: 0
 *                 create_time: '2026-11-25T21:24:20.000Z'
 *                 update_time: '2026-11-25T21:24:30.000Z'
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/SaveNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.get('/getDetail', asyncHandler(async (req, res) => {
  const saveId = toPositiveInt(req.query.save_id);
  if (!saveId) {
    return res.fail(400, 'save_id 不合法');
  }

  const rows = await query(
    'SELECT * FROM game_saves WHERE save_id = ? AND user_id = ? LIMIT 1',
    [saveId, req.user.user_id]
  );
  if (rows.length === 0) {
    return res.fail(404, '存档不存在');
  }

  return res.success(formatSave(rows[0]));
}));

/**
 * 删除存档
 * @openapi
 * /api/save/delete:
 *   post:
 *     tags:
 *       - 游戏存档
 *     summary: 删除存档
 *     description: 删除当前登录用户名下的存档；非本人存档视为不存在。
 *     operationId: deleteSave
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DeleteSaveRequest'
 *           example:
 *             save_id: 1
 *     responses:
 *       200:
 *         description: 删除成功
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
 *                     save_id:
 *                       type: integer
 *                       example: 1
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 save_id: 1
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/SaveNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/delete', asyncHandler(async (req, res) => {
  const saveId = toPositiveInt(req.body.save_id);

  // 优先按 save_id 删除，保持原有行为
  if (saveId) {
    const result = await query(
      'DELETE FROM game_saves WHERE save_id = ? AND user_id = ?',
      [saveId, req.user.user_id]
    );
    if (result.affectedRows === 0) {
      return res.fail(404, '存档不存在');
    }

    return res.success({ save_id: saveId });
  }

  // 未提供合法 save_id 时，允许按 save_slot 删除
  const rawSlot = req.body.save_slot;
  const hasSlotValue =
    Object.prototype.hasOwnProperty.call(req.body, 'save_slot') &&
    rawSlot !== undefined;

  if (hasSlotValue) {
    if (
      rawSlot === null ||
      rawSlot === '' ||
      (typeof rawSlot !== 'number' && typeof rawSlot !== 'string')
    ) {
      return res.fail(400, 'save_slot 不合法');
    }

    const saveSlot = Number(rawSlot);
    if (!Number.isInteger(saveSlot) || saveSlot < 0 || saveSlot > 3) {
      return res.fail(400, 'save_slot 不合法');
    }

    const result = await query(
      'DELETE FROM game_saves WHERE user_id = ? AND save_slot = ?',
      [req.user.user_id, saveSlot]
    );
    if (result.affectedRows === 0) {
      return res.fail(404, '存档不存在');
    }

    return res.success({ save_slot: saveSlot });
  }

  return res.fail(400, '缺少 save_id 或 save_slot');
}));

router.post('/deleteAll', asyncHandler(async (req, res) => {
  const result = await query(
    'DELETE FROM game_saves WHERE user_id = ?',
    [req.user.user_id]
  );

  return res.success({ deleted: result.affectedRows });
}));

/**
 * 记录结局解锁
 * @openapi
 * /api/save/recordEnding:
 *   post:
 *     tags:
 *       - 结局记录
 *     summary: 记录结局解锁
 *     description: 将玩家解锁的结局写入 ending_records；同一用户同一结局重复提交时更新记录。用户身份由请求头令牌确定，无需传 user_id。
 *     operationId: recordEnding
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RecordEndingRequest'
 *           example:
 *             ending_id: jiangling_he
 *             ending_name: 曲奇香里的偏爱
 *             ending_type: HE
 *     responses:
 *       200:
 *         description: 记录成功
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
 *                     ending_id:
 *                       type: string
 *                       example: jiangling_he
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 ending_id: jiangling_he
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post('/recordEnding', asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const endingId = String(req.body.ending_id || '').trim();
  const endingName = String(req.body.ending_name || '').trim();
  const endingType = String(req.body.ending_type || '').trim();

  if (!endingId) {
    return res.fail(400, 'ending_id 不合法');
  }

  const users = await query('SELECT user_id FROM users WHERE user_id = ? LIMIT 1', [userId]);
  if (users.length === 0) {
    return res.fail(404, '用户不存在');
  }

  const existing = await query(
    'SELECT record_id FROM ending_records WHERE user_id = ? AND ending_id = ? LIMIT 1',
    [userId, endingId]
  );

  if (existing.length > 0) {
    await query(
      `UPDATE ending_records
          SET ending_name = ?, ending_type = ?, unlock_time = NOW()
        WHERE record_id = ?`,
      [endingName, endingType, existing[0].record_id]
    );
  } else {
    await query(
      `INSERT INTO ending_records
         (user_id, ending_id, ending_name, ending_type, unlock_time)
       VALUES (?, ?, ?, ?, NOW())`,
      [userId, endingId, endingName, endingType]
    );
  }

  return res.success({ ending_id: endingId });
}));

module.exports = router;
