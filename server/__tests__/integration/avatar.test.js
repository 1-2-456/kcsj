/**
 * 接口集成测试：用户头像上传与读取
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const request = require('supertest');

const app = require('../../app');
const { query } = require('../../config/db');
const {
  assertTestDatabase,
  truncateAllTables,
  closePool,
  uniqueName
} = require('../helpers/db');

const AVATAR_DIR = path.join(__dirname, '..', '..', 'uploads', 'avatars');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9ZQmcAAAAABJRU5ErkJggg==',
  'base64'
);
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x02, 0x03
]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from([0x56, 0x50, 0x38, 0x20, 0x10, 0x00, 0x00, 0x00])
]);

let userA = { id: 0, username: uniqueName('ava'), token: '' };
let userB = { id: 0, username: uniqueName('avb'), token: '' };

function auth(token) {
  return { Authorization: 'Bearer ' + token };
}

function upload(token, buffer, filename, contentType) {
  return request(app)
    .post('/api/user/uploadAvatar')
    .set(auth(token))
    .attach('avatar', buffer, { filename, contentType });
}

function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

async function createUser(user) {
  const register = await request(app)
    .post('/api/user/register')
    .send({ username: user.username, password: '123456' });
  user.id = register.body.data.user_id;

  const login = await request(app)
    .post('/api/user/login')
    .send({ username: user.username, password: '123456' });
  user.token = login.body.data.token;
}

async function removeAvatars(userId) {
  let entries = [];
  try {
    entries = await fsp.readdir(AVATAR_DIR);
  } catch (error) {
    return;
  }

  const prefix = userId + '.';
  await Promise.all(
    entries
      .filter((name) => name.indexOf(prefix) === 0)
      .map((name) => fsp.unlink(path.join(AVATAR_DIR, name)).catch(() => {}))
  );
}

beforeAll(async () => {
  assertTestDatabase();
  await truncateAllTables();
  await createUser(userA);
  await createUser(userB);
});

afterAll(async () => {
  await removeAvatars(userA.id);
  await removeAvatars(userB.id);
  await truncateAllTables();
  await closePool();
});

describe('上传头像鉴权与参数校验', () => {
  test('未携带 token 返回 401', async () => {
    const res = await request(app)
      .post('/api/user/uploadAvatar')
      .attach('avatar', PNG, { filename: 'a.png', contentType: 'image/png' });

    expect(res.status).toBe(401);
    expect(res.body.msg).toBe('未登录或缺少访问令牌');
  });

  test('未选择文件返回 400', async () => {
    const res = await request(app)
      .post('/api/user/uploadAvatar')
      .set(auth(userA.token))
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('头像');
  });

  test('不支持的 MIME 类型返回 400', async () => {
    const res = await upload(userA.token, Buffer.from('GIF89a'), 'a.gif', 'image/gif');
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('JPG、PNG、WebP');
  });

  test('伪装成 PNG 的非图片内容返回 400', async () => {
    const res = await upload(userA.token, Buffer.from('not-an-image-data'), 'a.png', 'image/png');
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('JPG、PNG、WebP');
  });

  test('超过 5MB 返回 400', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 0x00);
    const res = await upload(userA.token, big, 'big.png', 'image/png');
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('5MB');
  });
});

describe('上传、覆盖与读取头像', () => {
  test('上传 PNG 成功并写入 users.avatar', async () => {
    const res = await upload(userA.token, PNG, 'avatar.png', 'image/png');

    expect(res.status).toBe(200);
    expect(res.body.data.user_id).toBe(userA.id);
    expect(res.body.data.avatar).toBe('/uploads/avatars/' + userA.id + '.png');

    const rows = await query('SELECT avatar FROM users WHERE user_id = ?', [userA.id]);
    expect(rows[0].avatar).toBe(res.body.data.avatar);
    await expect(fsp.access(path.join(AVATAR_DIR, userA.id + '.png'))).resolves.toBeUndefined();
  });

  test('重复上传 WebP 覆盖旧 PNG 并删除旧文件', async () => {
    const res = await upload(userA.token, WEBP, 'avatar.webp', 'image/webp');

    expect(res.status).toBe(200);
    expect(res.body.data.avatar).toBe('/uploads/avatars/' + userA.id + '.webp');

    await expect(fsp.access(path.join(AVATAR_DIR, userA.id + '.webp'))).resolves.toBeUndefined();
    await expect(fsp.access(path.join(AVATAR_DIR, userA.id + '.png'))).rejects.toMatchObject({
      code: 'ENOENT'
    });
  });

  test('再次上传 JPG 覆盖 WebP 并更新登录返回的头像字段', async () => {
    const res = await upload(userA.token, JPEG, 'avatar.jpg', 'image/jpeg');
    expect(res.status).toBe(200);
    expect(res.body.data.avatar).toBe('/uploads/avatars/' + userA.id + '.jpg');

    const login = await request(app)
      .post('/api/user/login')
      .send({ username: userA.username, password: '123456' });
    expect(login.body.data.avatar).toBe('/uploads/avatars/' + userA.id + '.jpg');

    await expect(fsp.access(path.join(AVATAR_DIR, userA.id + '.webp'))).rejects.toMatchObject({
      code: 'ENOENT'
    });
  });

  test('公开读取头像返回正确文件与 Content-Type', async () => {
    const res = await request(app)
      .get('/api/user/avatar/' + userA.id)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.equals(JPEG)).toBe(true);
  });

  test('用户无头像返回 404', async () => {
    const res = await request(app).get('/api/user/avatar/' + userB.id);
    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('头像不存在');
  });

  test('非法 user_id 返回 400，不存在用户返回 404', async () => {
    let res = await request(app).get('/api/user/avatar/0');
    expect(res.status).toBe(400);
    expect(res.body.msg).toContain('user_id');

    res = await request(app).get('/api/user/avatar/not-a-number');
    expect(res.status).toBe(400);

    res = await request(app).get('/api/user/avatar/999999999');
    expect(res.status).toBe(404);
    expect(res.body.msg).toBe('头像不存在');
  });
});
