/**
 * favor.js —— 全局好感度管理模块
 * 职责：
 *   1. 根据当前玩家性别对应的 currentTargetList 初始化 4 位角色好感度
 *   2. 提供 addFavor / getFavor / resetAllFavor 核心方法
 *   3. 好感度变化时在屏幕右上角显示浮动提示，1.5 秒后淡出
 *   4. 好感度支持正负值且不设上下限
 */

window.FavorManager = (function () {
  const TOAST_VISIBLE_MS = 1500; // 提示停留时长
  const TOAST_FADE_MS = 320;    // 淡出过渡时长

  let favorMap = Object.create(null);
  let toastLayer = null;

  /**
   * 根据当前玩家性别对应的 4 位角色，初始化好感度（全部为 0）
   * @returns {Object} 好感度映射
   */
  function initForCurrentPlayer() {
    const next = Object.create(null);

    if (Array.isArray(currentTargetList)) {
      currentTargetList.forEach(function (character) {
        next[character.id] = 0;
      });
    }

    favorMap = next;
    return favorMap;
  }

  /**
   * 重置当前 4 位角色的全部好感度
   */
  function resetAllFavor() {
    return initForCurrentPlayer();
  }

  /**
   * 获取指定角色好感度
   * @param {string} roleId 角色 id
   * @returns {number}
   */
  function getFavor(roleId) {
    const value = favorMap[roleId];
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  }

  /**
   * 增减指定角色好感度（正负均可，无上下限）
   * @param {string} roleId 角色 id
   * @param {number} value 变化值
   * @returns {number} 变化后的好感度
   */
  function addFavor(roleId, value) {
    const amount = Number(value);

    if (!roleId || !Number.isFinite(amount) || amount === 0) {
      return getFavor(roleId);
    }

    if (!(roleId in favorMap)) {
      const isValidRole =
        Array.isArray(currentTargetList) &&
        currentTargetList.some(function (character) {
          return character.id === roleId;
        });

      if (!isValidRole) {
        console.warn('[好感度] 未找到当前视角下的角色：', roleId);
        return 0;
      }

      favorMap[roleId] = 0;
    }

    favorMap[roleId] += amount;
    showFavorToast(roleId, amount);

    return favorMap[roleId];
  }

  /**
   * 导出好感度快照（用于游戏存档）
   * @returns {Object}
   */
  function getSnapshot() {
    const snapshot = {};

    Object.keys(favorMap).forEach(function (roleId) {
      snapshot[roleId] = favorMap[roleId];
    });

    return snapshot;
  }

  /**
   * 从存档快照恢复好感度（只恢复当前视角的 4 位角色）
   * @param {Object} snapshot
   */
  function restoreSnapshot(snapshot) {
    const next = Object.create(null);

    if (Array.isArray(currentTargetList)) {
      currentTargetList.forEach(function (character) {
        const savedValue = snapshot ? Number(snapshot[character.id]) : 0;
        next[character.id] = Number.isFinite(savedValue) ? savedValue : 0;
      });
    }

    favorMap = next;
  }

  /* ==================== 浮动提示 ==================== */
  function formatAmount(amount) {
    return Number.isInteger(amount) ? String(amount) : String(Number(amount.toFixed(2)));
  }

  function getCharacterName(roleId) {
    let character = null;

    if (Array.isArray(currentTargetList)) {
      character = currentTargetList.find(function (item) {
        return item.id === roleId;
      });
    }

    if (!character && Array.isArray(allCharacters)) {
      character = allCharacters.find(function (item) {
        return item.id === roleId;
      });
    }

    return character ? character.name : roleId;
  }

  function getToastLayer() {
    if (toastLayer && document.body.contains(toastLayer)) {
      return toastLayer;
    }

    toastLayer = document.getElementById('favorToastLayer');

    if (!toastLayer) {
      toastLayer = document.createElement('div');
      toastLayer.id = 'favorToastLayer';
      toastLayer.className = 'favor-toast-layer';
      toastLayer.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastLayer);
    }

    return toastLayer;
  }

  function showFavorToast(roleId, amount) {
    const layer = getToastLayer();
    if (!layer) return;

    const toast = document.createElement('div');
    toast.className = 'favor-toast' + (amount < 0 ? ' is-negative' : '');

    const nameEl = document.createElement('span');
    nameEl.className = 'favor-toast-name';
    nameEl.textContent = getCharacterName(roleId);

    const valueEl = document.createElement('span');
    valueEl.className = 'favor-toast-value';
    valueEl.textContent = '好感度 ' + (amount > 0 ? '+' : '') + formatAmount(amount);

    toast.appendChild(nameEl);
    toast.appendChild(valueEl);
    layer.appendChild(toast);

    // 强制回流后再添加显示类，确保进入过渡生效
    void toast.offsetWidth;
    toast.classList.add('is-visible');

    window.setTimeout(function () {
      toast.classList.remove('is-visible');
      window.setTimeout(function () {
        toast.remove();
      }, TOAST_FADE_MS);
    }, TOAST_VISIBLE_MS);
  }

  return {
    initForCurrentPlayer,
    addFavor,
    getFavor,
    resetAllFavor,
    getSnapshot,
    restoreSnapshot
  };
})();
