/**
 * routes/avatar.js —— 用户头像上传与读取
 *  POST /api/user/uploadAvatar       上传头像（JWT）
 *  GET  /api/user/avatar/:user_id    读取头像文件（公开）
 */
const express = require('express');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const multer = require('multer');

const { query } = require('../config/db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const AVATAR_DIR = path.join(__dirname, '..', 'uploads', 'avatars');
const MAX_AVATAR_SIZE = 5 * 1024 * 1024;
const SUPPORTED_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};
const EXT_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function toPositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : 0;
}

/**
 * 通过文件头识别真实图片类型，避免仅信任客户端 MIME
 * @returns {{ext: string, mime: string}|null}
 */
function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.slice(0, 8).equals(pngSignature)) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AVATAR_SIZE,
    files: 1
  },
  fileFilter: function (req, file, callback) {
    if (!SUPPORTED_MIME[file.mimetype]) {
      callback(new Error('仅支持 JPG、PNG、WebP 格式'));
      return;
    }
    callback(null, true);
  }
});

function handleAvatarUpload(req, res, next) {
  upload.single('avatar')(req, res, function (error) {
    if (!error) return next();

    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.fail(400, '头像大小不能超过 5MB');
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.fail(400, '上传字段名应为 avatar');
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return res.fail(400, '只能上传一张头像');
    }
    return res.fail(400, error.message || '头像上传失败');
  });
}

async function removeFileQuietly(filePath) {
  try {
    await fsp.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn('[头像] 删除旧文件失败：', error.message);
    }
  }
}

/**
 * 删除同一用户的其他扩展名头像，保证 user_id 只保留一个文件
 */
async function cleanupUserAvatarFiles(userId, keepFileName) {
  let entries = [];
  try {
    entries = await fsp.readdir(AVATAR_DIR);
  } catch (error) {
    return;
  }

  const pattern = new RegExp('^' + userId + '\\.(jpg|jpeg|png|webp)$', 'i');
  await Promise.all(
    entries
      .filter(function (name) {
        return pattern.test(name) && name !== keepFileName;
      })
      .map(function (name) {
        return removeFileQuietly(path.join(AVATAR_DIR, name));
      })
  );
}

/**
 * 上传头像
 * @openapi
 * /api/user/uploadAvatar:
 *   post:
 *     tags:
 *       - 用户账号
 *     summary: 上传用户头像
 *     description: 需要 JWT 鉴权。接收 multipart/form-data 的 avatar 文件，支持 JPG/PNG/WebP，最大 2MB；重复上传会覆盖旧头像。
 *     operationId: uploadUserAvatar
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - avatar
 *             properties:
 *               avatar:
 *                 type: string
 *                 format: binary
 *                 description: 头像图片文件（JPG / PNG / WebP，最大 5MB）
 *     responses:
 *       200:
 *         description: 上传成功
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
 *                     user_id:
 *                       type: integer
 *                       example: 1
 *                     avatar:
 *                       type: string
 *                       example: /uploads/avatars/1.png
 *             example:
 *               code: 200
 *               msg: success
 *               data:
 *                 user_id: 1
 *                 avatar: /uploads/avatars/1.png
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedToken'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.post(
  '/uploadAvatar',
  requireAuth,
  handleAvatarUpload,
  asyncHandler(async (req, res) => {
    const userId = req.user.user_id;

    if (!req.file || !req.file.buffer) {
      return res.fail(400, '请选择要上传的头像');
    }

    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      return res.fail(400, '仅支持 JPG、PNG、WebP 格式');
    }

    const users = await query(
      'SELECT user_id FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (users.length === 0) {
      return res.fail(404, '用户不存在');
    }

    await fsp.mkdir(AVATAR_DIR, { recursive: true });

    const fileName = userId + '.' + detected.ext;
    const filePath = path.join(AVATAR_DIR, fileName);
    const publicPath = '/uploads/avatars/' + fileName;

    await fsp.writeFile(filePath, req.file.buffer);

    try {
      await query('UPDATE users SET avatar = ? WHERE user_id = ?', [publicPath, userId]);
    } catch (error) {
      await removeFileQuietly(filePath);
      throw error;
    }

    await cleanupUserAvatarFiles(userId, fileName);

    return res.success({
      user_id: userId,
      avatar: publicPath
    });
  })
);

/**
 * 读取用户头像
 * @openapi
 * /api/user/avatar/{user_id}:
 *   get:
 *     tags:
 *       - 用户账号
 *     summary: 获取用户头像
 *     description: 公开接口，按用户 ID 返回已上传的头像文件。
 *     operationId: getUserAvatar
 *     security: []
 *     parameters:
 *       - name: user_id
 *         in: path
 *         required: true
 *         description: 用户 ID
 *         schema:
 *           type: integer
 *           minimum: 1
 *           example: 1
 *     responses:
 *       200:
 *         description: 头像文件
 *         content:
 *           image/jpeg:
 *             schema:
 *               type: string
 *               format: binary
 *           image/png:
 *             schema:
 *               type: string
 *               format: binary
 *           image/webp:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       404:
 *         $ref: '#/components/responses/AvatarNotFound'
 *       500:
 *         $ref: '#/components/responses/ServerError'
 */
router.get(
  '/avatar/:user_id',
  asyncHandler(async (req, res) => {
    const userId = toPositiveInt(req.params.user_id);
    if (!userId) {
      return res.fail(400, 'user_id 不合法');
    }

    const rows = await query(
      'SELECT avatar FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (rows.length === 0 || !rows[0].avatar) {
      return res.fail(404, '头像不存在');
    }

    const fileName = path.basename(String(rows[0].avatar));
    const match = /^(\d+)\.(jpg|jpeg|png|webp)$/i.exec(fileName);
    if (!match || Number(match[1]) !== userId) {
      return res.fail(404, '头像不存在');
    }

    const filePath = path.join(AVATAR_DIR, fileName);
    try {
      await fsp.access(filePath, fs.constants.R_OK);
    } catch (error) {
      return res.fail(404, '头像不存在');
    }

    res.setHeader('Content-Type', EXT_MIME[match[2].toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(filePath);
  })
);

module.exports = router;
