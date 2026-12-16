/**
 * auth.js —— 账号登录状态与后端接口封装
 * 职责：
 *   1. 登录 / 注册 / 退出登录 / 游客模式状态管理
 *   2. 调用后端用户与存档接口（失败时静默降级，不影响本地游戏）
 *   3. 登录后将云端存档导入本地存档位，本地保存时同步到账号
 *
 * 说明：所有网络请求都带超时保护，并在失败时抛出带 network 标记的错误，
 * 由页面层决定是提示、降级游客还是继续使用本地数据。
 */
window.AuthManager = (function () {
  const API_BASE = 'http://127.0.0.1:3000/api';
  const AUTH_STORAGE_KEY = 'kcsj_auth_user';
  const TOKEN_STORAGE_KEY = 'kcsj_auth_token';
  const GUEST_STORAGE_KEY = 'kcsj_guest_mode';
  const REQUEST_TIMEOUT = 6000;
  const DIARY_STORAGE_KEY = 'diary_unlocks';

  // 本地档位 -> 云端 save_id 的映射，用于删除存档
  let remoteSaveIds = {};
  let syncWarned = false;
  const warnedLegacySnapshotIds = new Set();

  /* ==================== 登录态 ==================== */

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch (error) {
      console.warn('[账号] 保存访问令牌失败：', error);
    }
  }

  // 同时存在用户信息与访问令牌才视为已登录
  function getUser() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const user = JSON.parse(raw);
      return user && user.user_id && getToken() ? user : null;
    } catch (error) {
      return null;
    }
  }

  function setUser(user) {
    if (!user || !user.user_id) return null;
    // 令牌单独存储，用户信息中不再冗余保存
    if (user.token) {
      setToken(user.token);
    }
    const profile = Object.assign({}, user);
    delete profile.token;
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(profile));
      sessionStorage.removeItem(GUEST_STORAGE_KEY);
    } catch (error) {
      console.warn('[账号] 保存登录状态失败：', error);
    }
    return user;
  }

  function isLoggedIn() {
    return Boolean(getUser());
  }

  /**
   * 从控制面键读取当前登录用户（用于登录成功后的账号切换）
   * @returns {Object|null}
   */
  function readStoredAuthProfile() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const user = JSON.parse(raw);
      return user && user.user_id ? user : null;
    } catch (error) {
      return null;
    }
  }

  function pauseGameTiming() {
    if (window.GameDataExporter && typeof GameDataExporter.pausePlaySession === 'function') {
      GameDataExporter.pausePlaySession();
    }
  }

  function clearRemoteSaveRefs() {
    remoteSaveIds = {};
    syncWarned = false;
  }

  /**
   * 从当前命名空间重新加载各 Manager 的内存状态
   * 第二批 A 的会话类 Manager 已提供 reload()，按当前命名空间重新读取
   */
  function resetManagersForAccountSwitch() {
    window.currentFavorTarget = null;

    if (window.PlayerManager && typeof PlayerManager.reload === 'function') {
      PlayerManager.reload();
    }
    if (window.FavorManager) {
      FavorManager.initForCurrentPlayer();
    }
    if (window.GameCore && typeof GameCore.clearRuntimeState === 'function') {
      GameCore.clearRuntimeState();
    }

    if (window.MessageManager) MessageManager.reload();
    if (window.DateManager) DateManager.reload();
    if (window.DailyEventManager) DailyEventManager.reload();
    if (window.FreeActivityManager) FreeActivityManager.reload();
    if (window.DiaryManager) DiaryManager.reload();
    if (window.MemoryCGManager) MemoryCGManager.reload();
    if (window.EndingManager) EndingManager.reload();
  }

  /**
   * 离开账号前只清内存，不碰任何存档数据
   */
  function clearTransientMemoryForLeave() {
    window.currentFavorTarget = null;
    window.playerGender = null;
    window.playerName = '';
    window.playerAvatar = null;
    window.currentTargetList = [];

    if (window.FavorManager) {
      FavorManager.initForCurrentPlayer();
    }
    if (window.GameCore && typeof GameCore.clearRuntimeState === 'function') {
      GameCore.clearRuntimeState();
    }
  }

  function notifyUiAccountChanged() {
    if (window.UI && typeof UI.onAccountChanged === 'function') {
      UI.onAccountChanged();
      return;
    }
    document.dispatchEvent(new CustomEvent('kcsj:account-changed'));
  }

  /**
   * 登录成功后的账号切换：顺序固定
   * a) 设置命名空间 -> b) 暂停计时 -> c) 清 remoteSaveIds
   * -> d) 重置 Manager 内存 -> e) 通知 UI
   */
  function activateStoredAccount() {
    if (!window.KCSJStore) {
      throw new Error('KCSJStore 未加载：请检查 index.html 中 js/store.js 的引入顺序');
    }

    const stored = readStoredAuthProfile();
    if (!stored || !stored.user_id) return;

    window.KCSJStore.setUserId(stored.user_id);
    pauseGameTiming();
    clearRemoteSaveRefs();
    resetManagersForAccountSwitch();
    notifyUiAccountChanged();
  }

  function isGuest() {
    try {
      return sessionStorage.getItem(GUEST_STORAGE_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function enterGuest() {
    // 先暂停计时、清 remoteSaveIds、重置内存，再切到游客命名空间
    pauseGameTiming();
    clearRemoteSaveRefs();
    clearTransientMemoryForLeave();

    try {
      sessionStorage.setItem(GUEST_STORAGE_KEY, '1');
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (error) {
      console.warn('[账号] 进入游客模式失败：', error);
    }

    if (window.KCSJStore) {
      window.KCSJStore.setUserId(null);
    }
    resetManagersForAccountSwitch();
    notifyUiAccountChanged();
  }

  function logout() {
    // 先暂停计时、清 remoteSaveIds、重置内存，再切到游客命名空间
    pauseGameTiming();
    clearRemoteSaveRefs();
    clearTransientMemoryForLeave();

    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(GUEST_STORAGE_KEY);
    } catch (error) {
      console.warn('[账号] 退出登录失败：', error);
    }

    if (window.KCSJStore) {
      window.KCSJStore.setUserId(null);
    }
    resetManagersForAccountSwitch();
    notifyUiAccountChanged();
  }

  /* ==================== 网络请求 ==================== */

  async function request(path, options) {
    const config = options || {};
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, REQUEST_TIMEOUT)
      : null;

    try {
      const headers = {};
      const isFormData =
        typeof FormData !== 'undefined' && config.body instanceof FormData;
      if (config.body && !isFormData) {
        headers['Content-Type'] = 'application/json';
      }
      // 受保护接口统一携带 JWT；注册 / 登录等公开接口传 auth: false
      const token = getToken();
      if (config.auth !== false && token) {
        headers['Authorization'] = 'Bearer ' + token;
      }

      const response = await fetch(API_BASE + path, {
        method: config.method || 'GET',
        headers: headers,
        body: config.body
          ? (isFormData ? config.body : JSON.stringify(config.body))
          : undefined,
        signal: controller ? controller.signal : undefined,
        cache: 'no-store'
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch (error) {
        payload = null;
      }

      if (!payload) {
        const error = new Error('服务器响应异常');
        error.network = true;
        throw error;
      }

      if (!response.ok) {
        const error = new Error(payload.msg || '服务器响应异常');
        error.code = payload.code || response.status;
        error.network = response.status >= 500;
        // 4xx 属于业务/参数错误，不应被当作网络异常降级为游客
        error.business = response.status < 500;
        throw error;
      }

      if (payload.code !== 200) {
        const error = new Error(payload.msg || '请求失败');
        error.code = payload.code;
        error.business = true;
        throw error;
      }

      return payload.data || {};
    } catch (error) {
      if (error.name === 'AbortError') {
        const timeoutError = new Error('连接服务器超时');
        timeoutError.network = true;
        throw timeoutError;
      }
      if (!error.network && !error.business) {
        // fetch 本身的网络异常（断网、后端未启动等）
        error.network = true;
      }
      throw error;
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }

  /* ==================== 账号接口 ==================== */

  /**
   * 将服务端返回的相对头像路径解析为可直接展示的地址
   * @param {string} value
   * @returns {string}
   */
  function resolveAvatarUrl(value) {
    if (!value) return '';
    const text = String(value);
    if (/^(https?:)?\/\//i.test(text) || /^data:image\//i.test(text)) {
      return text;
    }
    const origin = API_BASE.replace(/\/api\/?$/, '');
    return origin + (text.charAt(0) === '/' ? text : '/' + text);
  }

  async function uploadAvatar(file) {
    if (!file) {
      const error = new Error('请选择要上传的头像');
      error.business = true;
      throw error;
    }

    const form = new FormData();
    form.append('avatar', file);

    const data = await request('/user/uploadAvatar', {
      method: 'POST',
      body: form
    });

    const user = getUser();
    if (user && data && data.avatar) {
      setUser(Object.assign({}, user, { avatar: data.avatar }));
    }
    return data;
  }

  async function register(username, password) {
    return request('/user/register', {
      method: 'POST',
      auth: false,
      body: { username: username, password: password }
    });
  }

  async function login(username, password) {
    const user = await request('/user/login', {
      method: 'POST',
      auth: false,
      body: { username: username, password: password }
    });
    setUser(user);
    activateStoredAccount();
    return user;
  }

  async function updatePlayerInfo(gender, playerName, avatarStyle) {
    const user = getUser();
    if (!user) return null;

    const data = await request('/user/updateInfo', {
      method: 'POST',
      body: {
        player_name: playerName,
        gender: gender,
        avatar_style: avatarStyle || ''
      }
    });

    setUser(Object.assign({}, user, data, { user_id: user.user_id }));
    return data;
  }

  /* ==================== 存档同步 ==================== */

  function parseMaybeJson(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function readDiaryUnlocks() {
    try {
      const parsed = JSON.parse(window.KCSJStore.get(DIARY_STORAGE_KEY) || '{}');
      return Array.isArray(parsed.unlocked) ? parsed.unlocked : [];
    } catch (error) {
      return [];
    }
  }

  function notify(message) {
    if (window.UI && typeof UI.toast === 'function') {
      UI.toast(message, { duration: 2600 });
    }
  }

  function normalizeGender(gender) {
    if (gender === 'male' || gender === 'female') return gender;
    return '';
  }

  /**
   * 将云端存档行转换为本地存档结构
   */
  function buildSnapshot(row, user) {
    // 新快照：直接以云端 snapshot 为准，身份从 snapshot.player 读取，不再依赖账号资料
    if (
      row &&
      row.snapshot &&
      typeof row.snapshot === 'object' &&
      !Array.isArray(row.snapshot) &&
      typeof row.snapshot.currentNodeId === 'string' &&
      row.snapshot.currentNodeId.trim() !== ''
    ) {
      return JSON.parse(JSON.stringify(row.snapshot));
    }

    if (!row) return null;

    // 旧版云端存档：沿用原来的反向拼装逻辑，身份缺失时用空字符串兜底
    if (!warnedLegacySnapshotIds.has(String(row.save_id))) {
      warnedLegacySnapshotIds.add(String(row.save_id));
      console.warn('检测到旧版云端存档：save_id=' + row.save_id);
    }

    const userInfo = user || {};
    const gender =
      normalizeGender(userInfo.gender) ||
      normalizeGender(window.playerGender) ||
      '';
    const name = String(userInfo.player_name || window.playerName || '').trim();
    if (!row.current_node) return null;

    const progress = parseMaybeJson(row.game_progress, {});
    const timestamp =
      Number(progress && progress.timestamp) ||
      Date.parse(row.update_time) ||
      Date.now();

    return {
      playerGender: gender,
      playerName: name,
      playerAvatar: userInfo.avatar
        ? resolveAvatarUrl(userInfo.avatar)
        : (userInfo.avatar_style || window.playerAvatar || null),
      currentNodeId: row.current_node,
      favor: parseMaybeJson(row.favor_data, {}),
      currentFavorTarget: null,
      unlockedEndings: parseMaybeJson(row.unlocked_endings, []),
      metCharacters: [],
      hiddenStories: [],
      sceneState: null,
      messages: null,
      dates: null,
      dailyEvents: null,
      activity: null,
      timestamp: timestamp
    };
  }

  /**
   * 拉取当前账号的存档，并导入本地存档位（仅当云端更新时覆盖）
   * @returns {Promise<{imported: number, total: number}>}
   */
  async function pullSaves() {
    const user = getUser();
    if (!user || !window.SaveManager) {
      return { imported: 0, total: 0 };
    }

    // 只操作当前账号命名空间
    if (
      !window.KCSJStore ||
      String(window.KCSJStore.getUserId()) !== String(user.user_id)
    ) {
      return { imported: 0, total: 0 };
    }

    const data = await request('/save/getList');
    const list = Array.isArray(data.list) ? data.list : [];
    const maxSlot = SaveManager.getSlotCount ? SaveManager.getSlotCount() : 3;

    remoteSaveIds = {};
    let imported = 0;

    list.forEach(function (row) {
      const isAuto = row.is_auto === 1 || row.is_auto === true || Number(row.save_slot) === 0;
      const slot = isAuto ? 'auto' : Number(row.save_slot);
      if (slot !== 'auto' && (!Number.isInteger(slot) || slot < 1 || slot > maxSlot)) {
        return;
      }

      const key = String(slot);
      if (!remoteSaveIds[key]) remoteSaveIds[key] = row.save_id;

      const snapshot = buildSnapshot(row, user);
      if (snapshot && SaveManager.importRemoteSave(slot, snapshot)) {
        imported += 1;
      }
    });

    return { imported: imported, total: list.length };
  }

  /**
   * 将本地存档同步到云端（登录状态下调用，失败不阻断本地流程）
   */
  async function syncSave(slot, data) {
    const user = getUser();
    if (!user || !data) return null;

    const saveSlot = slot === 'auto' ? 0 : Number(slot);
    if (!Number.isInteger(saveSlot) || saveSlot < 0) return null;

    try {
      // data 就是刚写入本地档位的 collectSaveData() 结果，保证云端与本地同一份快照
      const snapshot = Object.assign({}, data, {
        schema_version: 1,
        player: {
          gender: window.playerGender || '',
          name: window.playerName || '',
          avatar: window.playerAvatar || null
        }
      });

      const result = await request('/save/saveGame', {
        method: 'POST',
        body: {
          save_slot: saveSlot,
          is_auto: slot === 'auto' ? 1 : 0,
          snapshot: snapshot
        }
      });

      remoteSaveIds[String(slot)] = result.save_id;
      return result;
    } catch (error) {
      if (!syncWarned) {
        syncWarned = true;
        notify('云端存档同步失败，进度已保存在本地');
      }
      return null;
    }
  }

  /**
   * 删除账号下的对应档位存档
   * 直接按 save_slot 请求，不再依赖本地 remoteSaveIds 映射
   * @param {number} slot 存档位 0-3（0 为自动档）
   * @returns {Promise<{ok: boolean, message?: string}>}
   */
  async function deleteRemoteSave(slot) {
    try {
      await request('/save/delete', {
        method: 'POST',
        body: { save_slot: slot }
      });

      const key = String(slot);
      if (Object.prototype.hasOwnProperty.call(remoteSaveIds, key)) {
        delete remoteSaveIds[key];
      }

      return { ok: true };
    } catch (error) {
      const message =
        error && !error.network && error.message
          ? error.message
          : '网络异常，云端存档未删除';
      return { ok: false, message: message };
    }
  }

  /**
   * 清除账号下的全部云端存档
   * @returns {Promise<{ok: boolean, deleted?: number, message?: string}>}
   */
  async function deleteAllRemoteSaves() {
    try {
      const result = await request('/save/deleteAll', {
        method: 'POST'
      });

      remoteSaveIds = {};

      return { ok: true, deleted: result.deleted };
    } catch (error) {
      const message =
        error && !error.network && error.message
          ? error.message
          : '网络异常，云端数据未清除';
      return { ok: false, message: message };
    }
  }

  /**
   * 记录结局解锁到数据库（静默失败，不影响结局展示）
   */
  async function recordEnding(endingId) {
    const user = getUser();
    if (!user || !endingId || !window.EndingManager) return null;

    const ending = EndingManager.getEndingById(endingId);
    if (!ending) return null;

    try {
      return await request('/save/recordEnding', {
        method: 'POST',
        body: {
          ending_id: ending.id,
          ending_name: ending.title || ending.id,
          ending_type: ending.type || ''
        }
      });
    } catch (error) {
      return null;
    }
  }

  return {
    API_BASE,
    getUser,
    setUser,
    getToken,
    resolveAvatarUrl,
    isLoggedIn,
    isGuest,
    enterGuest,
    logout,
    register,
    login,
    uploadAvatar,
    updatePlayerInfo,
    buildSnapshot,
    pullSaves,
    syncSave,
    deleteRemoteSave,
    deleteAllRemoteSaves,
    recordEnding
  };
})();
