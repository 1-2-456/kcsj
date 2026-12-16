/**
 * store.js —— 本地存储命名空间封装
 *
 * 所有业务数据按当前账号隔离：
 *   账号：kcsj_<user_id>_<逻辑key>
 *   游客：kcsj_guest_<逻辑key>
 *
 * 只做原始字符串读写，不做 JSON 序列化/反序列化；
 * 逻辑 key 只去掉开头的一个 "kcsj_" 前缀，例如：
 *   player             -> kcsj_101_player
 *   kcsj_player        -> kcsj_101_player
 *   kcsj_read_nodes_v1 -> kcsj_101_read_nodes_v1
 */
(function () {
  'use strict';

  if (window.KCSJStore) {
    return;
  }

  const AUTH_USER_KEY = 'kcsj_auth_user';
  const AUTH_TOKEN_KEY = 'kcsj_auth_token';
  const GUEST_MODE_KEY = 'kcsj_guest_mode';
  const LEGACY_BACKUP_KEY = 'kcsj_legacy_backup';
  const GUEST_PREFIX = 'kcsj_guest_';

  let currentUserId = readUserIdFromAuth();

  /**
   * 从登录态推导 user_id；缺 token、JSON 损坏或字段缺失时返回 null
   * @returns {number|string|null}
   */
  function readUserIdFromAuth() {
    try {
      const rawUser = localStorage.getItem(AUTH_USER_KEY);
      const token = localStorage.getItem(AUTH_TOKEN_KEY);

      if (!rawUser || !token) return null;

      const user = JSON.parse(rawUser);
      if (!user) return null;

      const userId = user.user_id;
      if (typeof userId !== 'number' && typeof userId !== 'string') return null;
      if (typeof userId === 'number' && !Number.isFinite(userId)) return null;

      const text = String(userId).trim();
      if (!text) return null;

      return typeof userId === 'number' ? userId : text;
    } catch (error) {
      return null;
    }
  }

  /**
   * 规范化 user_id：仅接受数字或字符串；空值归游客
   * @param {number|string|null|undefined} userId
   * @returns {number|string|null}
   */
  function normalizeUserId(userId) {
    if (userId === null || userId === undefined) return null;
    if (typeof userId !== 'number' && typeof userId !== 'string') return null;
    if (typeof userId === 'number' && !Number.isFinite(userId)) return null;

    const text = String(userId).trim();
    if (!text) return null;

    return typeof userId === 'number' ? userId : text;
  }

  function getPrefix() {
    if (currentUserId === null) return GUEST_PREFIX;
    return 'kcsj_' + String(currentUserId).trim() + '_';
  }

  /**
   * 只去掉开头的一个 "kcsj_" 前缀，保留后面的内容
   * @param {string} key
   * @returns {string}
   */
  function normalizeLogicalKey(key) {
    const text = key === null || key === undefined ? '' : String(key);
    return text.indexOf('kcsj_') === 0 ? text.slice(5) : text;
  }

  function toPhysicalKey(key) {
    return getPrefix() + normalizeLogicalKey(key);
  }

  /**
   * 枚举当前 localStorage 的全部物理 key
   * @returns {string[]}
   */
  function getAllStorageKeys() {
    const result = [];

    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (typeof key === 'string') result.push(key);
      }
    } catch (error) {
      console.warn('[存储] 读取本地 key 列表失败：', error && error.message ? error.message : error);
    }

    return result;
  }

  /**
   * 判断一个物理 key 是否属于旧版全局数据
   * 排除控制面键、当前命名空间、其他账号命名空间、游客命名空间与备份键
   * @param {string} physicalKey
   * @param {string} prefix
   * @returns {boolean}
   */
  function isLegacyDataKey(physicalKey, prefix) {
    if (typeof physicalKey !== 'string' || physicalKey.indexOf('kcsj_') !== 0) {
      return false;
    }

    if (
      physicalKey === AUTH_USER_KEY ||
      physicalKey === AUTH_TOKEN_KEY ||
      physicalKey === GUEST_MODE_KEY ||
      physicalKey === LEGACY_BACKUP_KEY
    ) {
      return false;
    }

    // 不属于当前命名空间
    if (physicalKey.indexOf(prefix) === 0) return false;

    // 其他账号或游客的命名空间属于新格式数据，不作为旧全局数据备份
    if (/^kcsj_\d+_/.test(physicalKey)) return false;
    if (physicalKey.indexOf(GUEST_PREFIX) === 0) return false;

    return true;
  }

  /**
   * 首次初始化时备份旧版全局 key；只备份，不删除、不迁移到任何账号命名空间
   */
  function backupLegacyDataOnce() {
    try {
      // 已备份过则不再重复
      if (localStorage.getItem(LEGACY_BACKUP_KEY) !== null) return;

      const prefix = getPrefix();
      const legacyKeys = getAllStorageKeys().filter(function (key) {
        return isLegacyDataKey(key, prefix);
      });

      if (legacyKeys.length === 0) return;

      const backupKeys = {};
      legacyKeys.forEach(function (key) {
        const value = localStorage.getItem(key);
        if (value !== null) backupKeys[key] = value;
      });

      const count = Object.keys(backupKeys).length;
      if (count === 0) return;

      localStorage.setItem(
        LEGACY_BACKUP_KEY,
        JSON.stringify({
          version: 1,
          created_at: new Date().toISOString(),
          keys: backupKeys
        })
      );

      console.warn(
        '[存储] 检测到旧版存档，已备份 ' + count + ' 项到 ' + LEGACY_BACKUP_KEY
      );
    } catch (error) {
      console.warn('[存储] 旧版数据备份失败：', error && error.message ? error.message : error);
    }
  }

  function setUserId(userId) {
    currentUserId = normalizeUserId(userId);
  }

  function getUserId() {
    return currentUserId;
  }

  /**
   * 读取原始字符串；不存在或读取异常时返回 fallback
   * @param {string} key
   * @param {*} [fallback]
   * @returns {string|null|*}
   */
  function get(key, fallback) {
    const defaultValue = fallback === undefined ? null : fallback;

    try {
      const value = localStorage.getItem(toPhysicalKey(key));
      return value === null ? defaultValue : value;
    } catch (error) {
      console.warn('[存储] 读取失败：', error && error.message ? error.message : error);
      return defaultValue;
    }
  }

  /**
   * 原样写入，不做 JSON 序列化；写入异常时只告警，不阻断页面
   * @param {string} key
   * @param {string} value
   */
  function set(key, value) {
    try {
      localStorage.setItem(toPhysicalKey(key), value);
    } catch (error) {
      console.warn('[存储] 写入失败：', error && error.message ? error.message : error);
    }
  }

  function remove(key) {
    try {
      localStorage.removeItem(toPhysicalKey(key));
    } catch (error) {
      console.warn('[存储] 删除失败：', error && error.message ? error.message : error);
    }
  }

  /**
   * 返回当前命名空间的逻辑 key
   * @returns {string[]}
   */
  function keys() {
    const prefix = getPrefix();

    return rawKeys()
      .filter(function (key) {
        return key.indexOf(prefix) === 0;
      })
      .map(function (key) {
        return key.slice(prefix.length);
      });
  }

  /**
   * 返回当前命名空间的物理 key（仅调试用）
   * @returns {string[]}
   */
  function rawKeys() {
    const prefix = getPrefix();

    return getAllStorageKeys().filter(function (key) {
      return key.indexOf(prefix) === 0;
    });
  }

  window.KCSJStore = {
    setUserId: setUserId,
    getUserId: getUserId,
    getPrefix: getPrefix,
    get: get,
    set: set,
    remove: remove,
    keys: keys,
    rawKeys: rawKeys
  };

  backupLegacyDataOnce();
})();
