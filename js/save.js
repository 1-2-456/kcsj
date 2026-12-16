/**
 * save.js —— 存档 / 读档系统
 * 职责：
 *   1. 管理 3 个手动本地存档位与 1 个独立自动存档位（KCSJStore）
 *   2. 单条存档包含玩家、剧情节点、好感度、偏爱目标、结局解锁与时间戳
 *   3. 读档时完整刷新玩家、好感度、偏爱锁定、结局记录与剧情节点
 *   4. 提供“读取最新存档”供主菜单继续游戏
 *   5. 存档读写限定在当前账号/游客命名空间
 */

window.SaveManager = (function () {
  if (typeof window.KCSJStore === 'undefined') {
    throw new Error('KCSJStore 未加载：请检查 index.html 中 js/store.js 的引入顺序');
  }

  const SLOT_COUNT = 3;
  const SLOT_KEY_PREFIX = 'kcsj_save_slot_';
  const AUTO_SAVE_KEY = 'kcsj_save_auto';
  const AUTO_SLOT_ID = 'auto';

  function normalizeSlot(slot) {
    const value = Number(slot);
    return Number.isInteger(value) && value >= 1 && value <= SLOT_COUNT ? value : null;
  }

  function getSlotKey(slot) {
    return SLOT_KEY_PREFIX + slot;
  }

  /**
   * 写入后回读校验，避免 KCSJStore 内部吞掉异常后误报成功
   * @param {string} key
   * @param {string} value
   */
  function writeStoreValue(key, value) {
    window.KCSJStore.set(key, value);
    if (window.KCSJStore.get(key) !== value) {
      throw new Error('本地存储写入失败：' + key);
    }
  }

  /**
   * 删除后回读校验
   * @param {string} key
   */
  function removeStoreValue(key) {
    window.KCSJStore.remove(key);
    if (window.KCSJStore.get(key) !== null) {
      throw new Error('本地存储删除失败：' + key);
    }
  }

  function isValidSaveData(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.playerGender !== 'male' && data.playerGender !== 'female') return false;
    if (typeof data.playerName !== 'string' || !data.playerName.trim()) return false;
    if (typeof data.currentNodeId !== 'string' || !data.currentNodeId) return false;
    if (!data.favor || typeof data.favor !== 'object' || Array.isArray(data.favor)) return false;
    if (!Number.isFinite(Number(data.timestamp))) return false;
    return true;
  }

  function parseSave(raw) {
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      return isValidSaveData(data) ? data : null;
    } catch (error) {
      console.warn('[存档] 解析存档失败：', error);
      return null;
    }
  }

  function readSlot(slot) {
    const normalized = normalizeSlot(slot);
    if (!normalized) return null;

    try {
      return parseSave(window.KCSJStore.get(getSlotKey(normalized)));
    } catch (error) {
      console.error('[存档] 读取档位失败：', error);
      return null;
    }
  }

  function readAuto() {
    try {
      return parseSave(window.KCSJStore.get(AUTO_SAVE_KEY));
    } catch (error) {
      console.error('[存档] 读取自动存档失败：', error);
      return null;
    }
  }

  function collectSaveData(extra) {
    return Object.assign({
      playerGender: playerGender,
      playerName: playerName,
      playerAvatar: window.playerAvatar || null,
      currentNodeId: GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null,
      favor: FavorManager.getSnapshot(),
      currentFavorTarget: window.currentFavorTarget || null,
      unlockedEndings: EndingManager.getUnlockedEndings(),
      metCharacters: GameCore.getMetCharacters ? GameCore.getMetCharacters() : [],
      hiddenStories: GameCore.getHiddenStories ? GameCore.getHiddenStories() : [],
      sceneState: GameCore.getSceneState ? GameCore.getSceneState() : null,
      messages: window.MessageManager ? MessageManager.getSnapshot() : null,
      dates: window.DateManager ? DateManager.getSnapshot() : null,
      dailyEvents: window.DailyEventManager ? DailyEventManager.getSnapshot() : null,
      activity: window.FreeActivityManager ? FreeActivityManager.getSnapshot() : null,
      timestamp: Date.now()
    }, extra || {});
  }

  /**
   * 保存当前游戏进度到指定手动档位
   * @param {number} slot 1-3
   * @returns {{ok: boolean, message: string, slot?: number, data?: Object}}
   */
  function saveToSlot(slot) {
    const normalized = normalizeSlot(slot);
    if (!normalized) {
      return { ok: false, message: '无效的存档位' };
    }

    if (!PlayerManager.hasPlayer()) {
      return { ok: false, message: '请先创建角色再存档' };
    }

    const currentNodeId = GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null;
    if (!currentNodeId) {
      return { ok: false, message: '当前没有可保存的进度' };
    }

    const data = collectSaveData();

    try {
      writeStoreValue(getSlotKey(normalized), JSON.stringify(data));

      // 登录状态下同步到账号云端存档（异步，不阻断本地保存）
      if (window.AuthManager) {
        AuthManager.syncSave(normalized, data);
      }

      return {
        ok: true,
        message: '已保存至存档' + normalized,
        slot: normalized,
        data: data
      };
    } catch (error) {
      console.error('[存档] 保存失败：', error);
      return { ok: false, message: '存档失败，请检查浏览器存储权限' };
    }
  }

  /**
   * 写入自动存档（覆盖旧的自动存档，不影响 3 个手动档位）
   * @param {string} reason 触发原因
   */
  function saveAuto(reason) {
    if (!PlayerManager.hasPlayer()) {
      return { ok: false, message: '请先创建角色再自动存档' };
    }

    const currentNodeId = GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null;
    if (!currentNodeId) {
      return { ok: false, message: '当前没有可保存的进度' };
    }

    const data = collectSaveData({
      isAuto: true,
      autoReason: String(reason || '自动存档')
    });

    try {
      writeStoreValue(AUTO_SAVE_KEY, JSON.stringify(data));

      // 登录状态下同步自动存档到账号（异步，不阻断本地保存）
      if (window.AuthManager) {
        AuthManager.syncSave(AUTO_SLOT_ID, data);
      }

      return {
        ok: true,
        message: '自动存档已更新',
        slot: AUTO_SLOT_ID,
        data: data
      };
    } catch (error) {
      console.error('[存档] 自动存档失败：', error);
      return { ok: false, message: '自动存档失败，请检查浏览器存储权限' };
    }
  }

  /**
   * 读取指定档位，并刷新全部游戏状态
   * @param {number} slot 1-3
   * @returns {{ok: boolean, message: string, slot?: number, data?: Object}}
   */
  function loadData(data, slotId) {
    if (!data) {
      return { ok: false, message: '该档位暂无存档' };
    }

    if (!GameCore.hasNode || !GameCore.hasNode(data.currentNodeId)) {
      return { ok: false, message: '存档对应的剧情节点已失效' };
    }

    // 恢复玩家身份与形象（同时重建 currentTargetList）
    // 新快照优先读取 snapshot.player，旧快照回退到扁平字段；缺失时用空字符串兜底
    const snapshotPlayer =
      data.player && typeof data.player === 'object' && !Array.isArray(data.player)
        ? data.player
        : null;
    const playerGender =
      snapshotPlayer && snapshotPlayer.gender !== undefined
        ? snapshotPlayer.gender
        : data.playerGender;
    const playerName =
      snapshotPlayer && snapshotPlayer.name !== undefined
        ? snapshotPlayer.name
        : data.playerName;
    const playerAvatar =
      snapshotPlayer && snapshotPlayer.avatar !== undefined
        ? snapshotPlayer.avatar
        : data.playerAvatar;
    PlayerManager.savePlayer(
      playerGender || '',
      String(playerName || '').trim(),
      playerAvatar || null
    );

    // 恢复好感度
    FavorManager.initForCurrentPlayer();
    FavorManager.restoreSnapshot(data.favor);

    // 恢复偏爱锁定目标（只接受当前视角下的 4 位角色）
    const validTargetIds = new Set(
      currentTargetList.map(function (character) {
        return character.id;
      })
    );
    window.currentFavorTarget =
      typeof data.currentFavorTarget === 'string' && validTargetIds.has(data.currentFavorTarget)
        ? data.currentFavorTarget
        : null;

    // 合并结局解锁记录，保留之后新解锁的结局
    EndingManager.mergeUnlocked(data.unlockedEndings);

    // 恢复每日心动短信记录与今日发送状态
    if (window.MessageManager) {
      MessageManager.restoreSnapshot(data.messages || null);
    }

    // 恢复约会场景完成进度与周数
    if (window.DateManager) {
      DateManager.restoreSnapshot(data.dates || null);
    }

    // 恢复日常事件触发记录
    if (window.DailyEventManager) {
      DailyEventManager.restoreSnapshot(data.dailyEvents || null);
    }

    // 恢复自由活动每日行动与触发记录
    if (window.FreeActivityManager) {
      FreeActivityManager.restoreSnapshot(data.activity || null);
    }

    // sceneState 由当前节点渲染时派生，读档不还原，避免旧场景覆盖新节点
    // 渲染存档节点；偏爱 / 结局节点会由引擎恢复对应界面
    const rendered = GameCore.loadSaveNode(
      data.currentNodeId,
      data.metCharacters || [],
      data.hiddenStories || []
    );
    if (!rendered) {
      return { ok: false, message: '存档剧情加载失败' };
    }

    return {
      ok: true,
      message: slotId === AUTO_SLOT_ID ? '自动存档读取成功' : '读档成功',
      slot: slotId,
      data: data,
      isAuto: slotId === AUTO_SLOT_ID
    };
  }

  function loadSlot(slot) {
    const normalized = normalizeSlot(slot);
    if (!normalized) {
      return { ok: false, message: '无效的存档位' };
    }

    return loadData(readSlot(normalized), normalized);
  }

  function loadAuto() {
    return loadData(readAuto(), AUTO_SLOT_ID);
  }

  /**
   * 删除手动档位；自动存档不可删除
   * 登录状态下先删除云端，云端失败时本地存档一律保留
   * @param {number|string} slot
   * @returns {Promise<{ok: boolean, message: string, slot?: number}>}
   */
  async function deleteSlot(slot) {
    if (slot === AUTO_SLOT_ID || slot === 'auto') {
      return { ok: false, message: '自动存档不可删除' };
    }

    const normalized = normalizeSlot(slot);
    if (!normalized) {
      return { ok: false, message: '无效的存档位' };
    }

    const key = getSlotKey(normalized);
    const isLoggedIn = Boolean(
      window.AuthManager &&
      typeof AuthManager.isLoggedIn === 'function' &&
      AuthManager.isLoggedIn()
    );

    // 登录状态下先删云端，云端失败则本地不删
    if (isLoggedIn) {
      let remoteResult;
      try {
        remoteResult = await AuthManager.deleteRemoteSave(normalized);
      } catch (error) {
        console.error('[存档] 云端删除失败：', error);
        remoteResult = { ok: false, message: '网络异常，云端存档未删除' };
      }

      if (!remoteResult || remoteResult.ok !== true) {
        return {
          ok: false,
          message: (remoteResult && remoteResult.message) || '网络异常，云端存档未删除',
          slot: normalized
        };
      }
    }

    try {
      window.KCSJStore.remove(key);

      // 删除后回读确认，避免存储写入被浏览器静默忽略
      if (window.KCSJStore.get(key) !== null) {
        return { ok: false, message: '删除未生效，请检查浏览器存储权限' };
      }

      return { ok: true, message: '已删除存档' + normalized, slot: normalized };
    } catch (error) {
      console.error('[存档] 删除失败：', error);
      return { ok: false, message: '删除失败，请检查浏览器存储权限' };
    }
  }

  /**
   * 列出 3 个手动档位
   * @returns {Array<{slot: number, data: Object|null}>}
   */
  function listSlots() {
    const slots = [];

    for (let slot = 1; slot <= SLOT_COUNT; slot += 1) {
      slots.push({
        slot: slot,
        data: readSlot(slot)
      });
    }

    return slots;
  }

  function getAutoSlot() {
    return {
      slot: AUTO_SLOT_ID,
      isAuto: true,
      data: readAuto()
    };
  }

  /**
   * 获取时间戳最新的有效存档（包含自动存档）
   * @returns {{slot: number|string, data: Object}|null}
   */
  function getLatestSlot() {
    const filled = [getAutoSlot()]
      .concat(listSlots())
      .filter(function (entry) {
        return Boolean(entry.data);
      });

    if (filled.length === 0) return null;

    filled.sort(function (a, b) {
      return Number(b.data.timestamp) - Number(a.data.timestamp);
    });

    return filled[0];
  }

  /**
   * 读取时间戳最新的存档
   */
  function loadLatest() {
    const latest = getLatestSlot();
    if (!latest) {
      return { ok: false, message: '暂无存档，请先开始游戏' };
    }

    const result =
      latest.slot === AUTO_SLOT_ID ? loadAuto() : loadSlot(latest.slot);
    if (result.ok) {
      result.message =
        latest.slot === AUTO_SLOT_ID ? '已读取最近自动存档' : '已读取最近存档';
    }
    return result;
  }

  /**
   * 清除当前命名空间下的全部本地数据
   */
  function clearAll() {
    try {
      window.KCSJStore.keys().forEach(function (key) {
        window.KCSJStore.remove(key);
      });

      const remaining = window.KCSJStore.keys();
      if (remaining.length > 0) {
        throw new Error('本地存储清除不完整，剩余 ' + remaining.length + ' 项');
      }
    } catch (error) {
      console.error('[存档] 清除本地数据失败：', error);
    }
  }

  function getSlotCount() {
    return SLOT_COUNT;
  }

  /**
   * 导入云端存档：仅当本地没有或云端时间更新时写入
   * @param {number|string} slot 1-3 或 'auto'
   * @param {Object} data 云端还原出的存档数据
   * @returns {boolean} 是否写入本地
   */
  function importRemoteSave(slot, data) {
    if (!isValidSaveData(data)) return false;

    const isAuto = slot === AUTO_SLOT_ID || slot === 'auto';
    const normalized = isAuto ? null : normalizeSlot(slot);
    if (!isAuto && !normalized) return false;

    const key = isAuto ? AUTO_SAVE_KEY : getSlotKey(normalized);

    try {
      const existing = parseSave(window.KCSJStore.get(key));
      if (existing && Number(existing.timestamp) >= Number(data.timestamp)) {
        return false;
      }
      writeStoreValue(key, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error('[存档] 导入云端存档失败：', error);
      return false;
    }
  }

  return {
    saveToSlot,
    saveAuto,
    loadSlot,
    loadAuto,
    loadLatest,
    listSlots,
    getAutoSlot,
    getLatestSlot,
    deleteSlot,
    clearAll,
    getSlotCount,
    importRemoteSave
  };
})();
