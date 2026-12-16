/**
 * date.js —— 约会邀约 / 偏爱专属约会
 * 职责：
 *   1. 管理 5 个约会场景、每周邀约次数与场景完成进度
 *   2. 二级偏爱后解锁「偏爱专属约会」，支持重复进入与场景 CG 解锁
 *   3. 与剧情引擎协作播放角色专属约会剧情
 *   4. 提供存档快照与恢复接口
 * 说明：约会剧情节点存放在 story.json 中，本模块只负责邀约流程与状态。
 */

window.DateManager = (function () {
  const STORAGE_KEY = 'dates';
  const CHARACTER_IDS = [
    'jiangling',
    'linwanhe',
    'chuzhao',
    'bailing',
    'zhangbiao',
    'wangpengxiang',
    'lihonglin',
    'liangzhijie'
  ];

  const SCENES = [
    {
      id: 'living_room',
      name: '小屋客厅',
      background: 'assets/background/living_room.png',
      desc: '暖灯、沙发与没说完的话'
    },
    {
      id: 'kitchen',
      name: '开放式厨房',
      background: 'assets/background/kitchen.png',
      desc: '甜香与并肩忙碌的夜晚'
    },
    {
      id: 'balcony',
      name: '观景阳台',
      background: 'assets/background/balcony.png',
      desc: '晚风、灯火与靠得很近的影子'
    },
    {
      id: 'entrance',
      name: '入户玄关',
      background: 'assets/background/entrance.png',
      desc: '雨声、灯影与临别前的停留'
    },
    {
      id: 'garden',
      name: '户外花园',
      background: 'assets/background/garden.png',
      desc: '花香、路灯与走过花园的路'
    }
  ];

  let state = createDefaultState();
  let hubContext = null;
  let hubMode = null;
  let activeMode = null;
  let activeCharacterId = null;
  let activeSceneId = null;
  let activeReturnNodeId = null;

  function createDefaultState() {
    return {
      week: 1,
      completedScenes: [],
      totalDates: 0,
      lastSceneId: null,
      premiumUnlocked: false,
      premiumCompleted: {},
      premiumCGs: {},
      premiumTotal: 0
    };
  }

  function normalizeSceneMap(raw, validScenes) {
    const result = {};
    if (!raw || typeof raw !== 'object') return result;

    Object.keys(raw).forEach(function (characterId) {
      if (CHARACTER_IDS.indexOf(characterId) === -1) return;
      const list = Array.isArray(raw[characterId])
        ? raw[characterId].filter(function (id, index, array) {
            return validScenes.indexOf(id) >= 0 && array.indexOf(id) === index;
          })
        : [];
      if (list.length) result[characterId] = list;
    });

    return result;
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultState();

    const validScenes = SCENES.map(function (scene) { return scene.id; });
    const completed = Array.isArray(raw.completedScenes)
      ? raw.completedScenes.filter(function (id, index, list) {
          return validScenes.indexOf(id) >= 0 && list.indexOf(id) === index;
        })
      : [];

    return {
      week: Number(raw.week) > 0 ? Math.floor(Number(raw.week)) : 1,
      completedScenes: completed,
      totalDates: Number(raw.totalDates) > 0 ? Math.floor(Number(raw.totalDates)) : 0,
      lastSceneId: validScenes.indexOf(raw.lastSceneId) >= 0 ? raw.lastSceneId : null,
      premiumUnlocked: Boolean(raw.premiumUnlocked),
      premiumCompleted: normalizeSceneMap(raw.premiumCompleted, validScenes),
      premiumCGs: normalizeSceneMap(raw.premiumCGs, validScenes),
      premiumTotal: Number(raw.premiumTotal) > 0 ? Math.floor(Number(raw.premiumTotal)) : 0
    };
  }

  function readStoredState() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (raw) state = normalizeState(JSON.parse(raw));
    } catch (error) {
      console.warn('[约会邀约] 读取进度失败：', error);
    }
  }

  function persistState() {
    try {
      window.KCSJStore.set(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('[约会邀约] 保存进度失败：', error);
    }
  }

  function getTarget() {
    const targetId = window.currentFavorTarget;
    if (!targetId) return null;

    const character =
      (window.currentTargetList || []).find(function (item) {
        return item.id === targetId;
      }) ||
      (window.allCharacters || []).find(function (item) {
        return item.id === targetId;
      }) ||
      null;

    if (!character) return null;

    return {
      id: character.id,
      name: character.name,
      avatar: character.avatar,
      themeColor: character.themeColor || '',
      favor: Number(FavorManager.getFavor(character.id)) || 0
    };
  }

  function resolveMode(mode) {
    if (mode === 'premium' || mode === 'normal') return mode;
    return hubMode || 'normal';
  }

  function isUnlocked(mode) {
    const currentMode = resolveMode(mode);
    if (!getTarget()) return false;
    if (currentMode === 'premium') return state.premiumUnlocked;
    return true;
  }

  function isActive() {
    return Boolean(activeSceneId);
  }

  function getPremiumCompleted(characterId) {
    return (state.premiumCompleted[characterId] || []).slice();
  }

  function getPremiumCGs(characterId) {
    return (state.premiumCGs[characterId] || []).slice();
  }

  function getScenes(mode) {
    const currentMode = resolveMode(mode);
    const target = getTarget();
    const premiumCGs = target ? getPremiumCGs(target.id) : [];
    const allPremiumCompleted = premiumCGs.length >= SCENES.length;
    const allCompleted = state.completedScenes.length >= SCENES.length;

    return SCENES.map(function (scene) {
      if (currentMode === 'premium') {
        const completed = premiumCGs.indexOf(scene.id) >= 0;
        return {
          id: scene.id,
          name: scene.name,
          background: scene.background,
          desc: scene.desc,
          completed: completed,
          playable: Boolean(target),
          status: completed ? '已解锁' : '可邀约'
        };
      }

      const completed = state.completedScenes.indexOf(scene.id) >= 0;
      return {
        id: scene.id,
        name: scene.name,
        background: scene.background,
        desc: scene.desc,
        completed: completed,
        playable: !completed || allCompleted,
        status: completed ? (allCompleted ? '已解锁 · 可重温' : '已解锁') : '可邀约'
      };
    });
  }

  function getViewState(mode) {
    const currentMode = resolveMode(mode);
    const target = getTarget();
    const premiumCGs = target ? getPremiumCGs(target.id) : [];

    return {
      mode: currentMode,
      week: state.week,
      unlocked: isUnlocked(currentMode),
      target: target,
      scenes: getScenes(currentMode),
      completedCount:
        currentMode === 'premium'
          ? premiumCGs.length
          : state.completedScenes.length,
      allCompleted:
        currentMode === 'premium'
          ? premiumCGs.length >= SCENES.length
          : state.completedScenes.length >= SCENES.length,
      totalDates: state.totalDates,
      lastSceneId: state.lastSceneId,
      premiumUnlocked: state.premiumUnlocked,
      premiumTotal: state.premiumTotal
    };
  }

  function unlockPremium() {
    if (state.premiumUnlocked) return;
    state.premiumUnlocked = true;
    persistState();
  }

  function isPremiumUnlocked() {
    return state.premiumUnlocked;
  }

  function isCGUnlocked(characterId, sceneId) {
    return getPremiumCGs(characterId).indexOf(sceneId) >= 0;
  }

  /**
   * 打开约会场景选择页
   * @param {{source?: 'story'|'menu', returnNodeId?: string, cancelNodeId?: string, continueNodeId?: string, mode?: 'normal'|'premium'}} options
   */
  function openHub(options) {
    const opts = options || {};
    const mode = opts.mode === 'premium' ? 'premium' : 'normal';
    const target = getTarget();

    if (!target) {
      return {
        ok: false,
        message:
          mode === 'premium'
            ? '还没有锁定偏爱目标，暂时不能开启专属约会'
            : '完成第一次偏爱抉择后，才能解锁约会邀约'
      };
    }

    if (mode === 'premium' && !state.premiumUnlocked) {
      return {
        ok: false,
        message: '完成二级偏爱抉择后，才能解锁偏爱专属约会'
      };
    }

    hubMode = mode;
    hubContext = {
      mode: mode,
      source: opts.source === 'story' ? 'story' : 'menu',
      returnNodeId:
        opts.returnNodeId ||
        (window.GameCore && GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null),
      cancelNodeId: opts.cancelNodeId || null,
      continueNodeId: opts.continueNodeId || null
    };

    if (window.UI && UI.openDateScreen) {
      UI.openDateScreen();
    } else {
      document.dispatchEvent(new CustomEvent('kcsj:open-dates'));
    }

    return { ok: true };
  }

  /**
   * 关闭场景选择页，返回剧情或当前游戏节点
   */
  function closeHub() {
    const context = hubContext || { mode: hubMode || 'normal' };
    hubContext = null;
    hubMode = null;
    return context;
  }

  /**
   * 选择场景并开始专属约会剧情
   * @param {string} sceneId
   * @param {{force?: boolean, returnNodeId?: string, mode?: 'normal'|'premium'}} [options]
   */
  function startDate(sceneId, options) {
    const opts = options || {};
    const mode = resolveMode(opts.mode);
    const target = getTarget();

    if (!isUnlocked(mode)) {
      return {
        ok: false,
        message:
          mode === 'premium'
            ? '完成二级偏爱抉择后，才能开启偏爱专属约会'
            : '完成第一次偏爱抉择后，才能解锁约会邀约'
      };
    }
    if (isActive()) {
      return { ok: false, message: '这次约会还没有结束' };
    }

    const scene = SCENES.find(function (item) { return item.id === sceneId; });
    if (!scene) {
      return { ok: false, message: '请选择一个约会场景' };
    }

    if (!target) {
      return { ok: false, message: '还没有锁定偏爱目标' };
    }

    if (mode === 'normal') {
      const allCompleted = state.completedScenes.length >= SCENES.length;
      if (!opts.force && state.completedScenes.indexOf(sceneId) >= 0 && !allCompleted) {
        return { ok: false, message: '这个场景已解锁，等全部场景解锁后可重温' };
      }
    }

    const dateNodeId = 'date_' + target.id + '_' + sceneId;
    if (!window.GameCore || !GameCore.hasNode(dateNodeId)) {
      return { ok: false, message: '这段约会剧情暂时还没有准备好' };
    }

    const context = hubContext || {};
    const returnNodeId =
      opts.returnNodeId ||
      context.returnNodeId ||
      (GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null);

    activeMode = mode;
    activeCharacterId = target.id;
    activeSceneId = sceneId;
    activeReturnNodeId = returnNodeId || null;
    hubContext = null;
    hubMode = null;

    const started = GameCore.startDateStory(
      dateNodeId,
      activeReturnNodeId,
      sceneId
    );

    if (!started) {
      activeMode = null;
      activeCharacterId = null;
      activeSceneId = null;
      activeReturnNodeId = null;
      return { ok: false, message: '这段约会剧情暂时还没有准备好' };
    }

    return { ok: true, nodeId: dateNodeId, sceneId: sceneId, mode: mode };
  }

  /**
   * 约会结束：普通约会记录场景并推进到下一周；专属约会记录场景 CG，可重复进入
   */
  function completeDate() {
    if (!activeSceneId) return null;

    const sceneId = activeSceneId;
    const mode = activeMode || 'normal';
    const characterId = activeCharacterId || (getTarget() ? getTarget().id : null);

    if (mode === 'premium' && characterId) {
      if (!state.premiumCompleted[characterId]) {
        state.premiumCompleted[characterId] = [];
      }
      if (!state.premiumCGs[characterId]) {
        state.premiumCGs[characterId] = [];
      }
      if (state.premiumCompleted[characterId].indexOf(sceneId) < 0) {
        state.premiumCompleted[characterId].push(sceneId);
      }
      if (state.premiumCGs[characterId].indexOf(sceneId) < 0) {
        state.premiumCGs[characterId].push(sceneId);
      }
      state.premiumTotal += 1;
      state.lastSceneId = sceneId;
    } else {
      if (state.completedScenes.indexOf(sceneId) < 0) {
        state.completedScenes.push(sceneId);
      }
      state.totalDates += 1;
      state.lastSceneId = sceneId;
      state.week += 1;
    }

    activeMode = null;
    activeCharacterId = null;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();

    return sceneId;
  }

  function getActiveSceneId() {
    return activeSceneId;
  }

  function getActiveMode() {
    return activeMode;
  }

  function getSnapshot() {
    return JSON.parse(
      JSON.stringify({
        week: state.week,
        completedScenes: state.completedScenes,
        totalDates: state.totalDates,
        lastSceneId: state.lastSceneId,
        premiumUnlocked: state.premiumUnlocked,
        premiumCompleted: state.premiumCompleted,
        premiumCGs: state.premiumCGs,
        premiumTotal: state.premiumTotal
      })
    );
  }

  function restoreSnapshot(snapshot) {
    state = normalizeState(snapshot);
    hubContext = null;
    hubMode = null;
    activeMode = null;
    activeCharacterId = null;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();
  }

  function reload() {
    state = createDefaultState();
    hubContext = null;
    hubMode = null;
    activeMode = null;
    activeCharacterId = null;
    activeSceneId = null;
    activeReturnNodeId = null;
    readStoredState();
  }

  function reset() {
    state = createDefaultState();
    hubContext = null;
    hubMode = null;
    activeMode = null;
    activeCharacterId = null;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();
  }

  function getWeek() {
    return state.week;
  }

  readStoredState();

  return {
    SCENES: SCENES.slice(),
    openHub,
    closeHub,
    startDate,
    completeDate,
    getTarget,
    isUnlocked,
    isActive,
    getScenes,
    getViewState,
    getActiveSceneId,
    getActiveMode,
    getSnapshot,
    restoreSnapshot,
    reload,
    reset,
    getWeek,
    unlockPremium,
    isPremiumUnlocked,
    getPremiumCompleted,
    getPremiumCGs,
    isCGUnlocked
  };
})();
