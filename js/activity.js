/**
 * activity.js —— 小屋自由活动日程
 * 职责：
 *   1. 每章日常结束后开启自由活动，每次 1 次行动机会
 *   2. 4 个场景按固定角色映射随机抽取 1 段互动
 *   3. 记录每日行动、已触发互动与历史，并提供存档快照
 * 说明：互动剧情节点存放在 story.json，以 activity_{场景}_{角色}_01-04 命名。
 */

window.FreeActivityManager = (function () {
  const STORAGE_KEY = 'free_activity';
  const MAX_HISTORY = 80;

  const SCENES = [
    {
      id: 'living_room',
      name: '小屋客厅',
      background: 'assets/background/living_room.png',
      desc: '暖灯、沙发与没说完的话',
      characters: ['jiangling', 'chuzhao', 'bailing', 'zhangbiao', 'wangpengxiang', 'liangzhijie']
    },
    {
      id: 'kitchen',
      name: '开放式厨房',
      background: 'assets/background/kitchen.png',
      desc: '甜香与并肩忙碌的傍晚',
      characters: ['jiangling', 'bailing', 'zhangbiao', 'lihonglin']
    },
    {
      id: 'balcony',
      name: '观景阳台',
      background: 'assets/background/balcony.png',
      desc: '晚风、灯火与靠得很近的影子',
      characters: ['linwanhe', 'bailing', 'lihonglin', 'liangzhijie']
    },
    {
      id: 'garden',
      name: '户外花园',
      background: 'assets/background/garden.png',
      desc: '花香、路灯与走过花园的路',
      characters: ['jiangling', 'linwanhe', 'chuzhao', 'zhangbiao', 'wangpengxiang', 'liangzhijie']
    }
  ];

  let state = createDefaultState();
  let active = false;
  let activeSceneId = null;
  let activeReturnNodeId = null;

  function createDefaultState() {
    return {
      day: 0,
      remaining: 0,
      seenEvents: [],
      history: []
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultState();

    const seenEvents = Array.isArray(raw.seenEvents)
      ? raw.seenEvents.filter(function (id, index, list) {
          return typeof id === 'string' && list.indexOf(id) === index;
        })
      : [];

    const history = Array.isArray(raw.history)
      ? raw.history
          .filter(function (entry) {
            return entry && typeof entry.eventId === 'string';
          })
          .map(function (entry) {
            return {
              day: Number(entry.day) || 0,
              eventId: String(entry.eventId),
              characterId: String(entry.characterId || ''),
              sceneId: String(entry.sceneId || ''),
              timestamp: Number(entry.timestamp) || Date.now()
            };
          })
          .slice(-MAX_HISTORY)
      : [];

    return {
      day: Number(raw.day) > 0 ? Math.floor(Number(raw.day)) : 0,
      remaining: Number(raw.remaining) === 1 ? 1 : 0,
      seenEvents: seenEvents,
      history: history
    };
  }

  function readStoredState() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (raw) state = normalizeState(JSON.parse(raw));
    } catch (error) {
      console.warn('[自由活动] 读取本地记录失败：', error);
    }
  }

  function persistState() {
    try {
      window.KCSJStore.set(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('[自由活动] 保存本地记录失败：', error);
    }
  }

  function getCurrentCharacters() {
    return Array.isArray(window.currentTargetList) ? window.currentTargetList : [];
  }

  function getSceneById(sceneId) {
    return (
      SCENES.find(function (scene) {
        return scene.id === sceneId;
      }) || null
    );
  }

  function getSceneCharacters(sceneId) {
    const scene = getSceneById(sceneId);
    if (!scene) return [];
    const current = getCurrentCharacters();
    return scene.characters
      .map(function (id) {
        return current.find(function (character) {
          return character.id === id;
        });
      })
      .filter(Boolean);
  }

  function getViewState() {
    return {
      day: state.day,
      remaining: state.remaining,
      scenes: SCENES.map(function (scene) {
        const characters = getSceneCharacters(scene.id);
        return {
          id: scene.id,
          name: scene.name,
          background: scene.background,
          desc: scene.desc,
          characterNames: characters.map(function (character) {
            return character.name;
          }),
          playable: characters.length > 0 && state.remaining > 0
        };
      })
    };
  }

  /**
   * 章节日常结束：开启新一天的自由活动
   * @param {{returnNodeId?: string}} options
   * @returns {{ok: boolean, message?: string}}
   */
  function beginDay(options) {
    if (active) {
      return { ok: false, message: '自由活动正在进行中' };
    }

    const opts = options || {};

    state.day += 1;
    state.remaining = 1;
    activeReturnNodeId = opts.returnNodeId || null;
    persistState();

    if (window.UI && UI.openActivityScreen) {
      UI.openActivityScreen();
      return { ok: true };
    }

    return { ok: false, message: '自由活动界面暂时不可用' };
  }

  /**
   * 选择场景并开始一段随机角色互动
   * @param {string} sceneId
   * @returns {{ok: boolean, message?: string, nodeId?: string}}
   */
  function startScene(sceneId) {
    if (state.remaining <= 0) {
      return { ok: false, message: '今日的行动次数已经用完了' };
    }
    if (active) {
      return { ok: false, message: '当前互动还没有结束' };
    }

    const scene = getSceneById(sceneId);
    if (!scene) {
      return { ok: false, message: '请选择一个活动场景' };
    }

    const characters = getSceneCharacters(sceneId);
    if (!characters.length) {
      return { ok: false, message: '这里暂时没有可以遇见的人' };
    }

    const unseen = characters.filter(function (character) {
      return state.seenEvents.indexOf('activity_' + sceneId + '_' + character.id) === -1;
    });
    const pool = unseen.length ? unseen : characters;
    const character = pool[Math.floor(Math.random() * pool.length)];
    const eventId = 'activity_' + sceneId + '_' + character.id;
    const nodeId = eventId + '_01';

    if (!window.GameCore || !GameCore.hasNode(nodeId)) {
      return { ok: false, message: '这段互动剧情暂时还没有准备好' };
    }

    const returnNodeId =
      activeReturnNodeId ||
      (GameCore.getCurrentNodeId ? GameCore.getCurrentNodeId() : null);

    state.remaining = 0;
    if (state.seenEvents.indexOf(eventId) === -1) {
      state.seenEvents.push(eventId);
    }
    state.history.push({
      day: state.day,
      eventId: eventId,
      characterId: character.id,
      sceneId: sceneId,
      timestamp: Date.now()
    });
    state.history = state.history.slice(-MAX_HISTORY);
    persistState();

    active = true;
    activeSceneId = sceneId;

    const started = GameCore.startActivityStory(nodeId, returnNodeId, sceneId);
    if (!started) {
      active = false;
      activeSceneId = null;
      return { ok: false, message: '这段互动剧情暂时还没有准备好' };
    }

    activeReturnNodeId = returnNodeId;

    if (window.UI && UI.showScreen) {
      UI.showScreen('game');
    }

    return { ok: true, nodeId: nodeId };
  }

  function completeActivity() {
    active = false;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();
  }

  function isActive() {
    return active;
  }

  function getActiveSceneId() {
    return activeSceneId;
  }

  function getSnapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  function restoreSnapshot(snapshot) {
    state = normalizeState(snapshot);
    active = false;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();
  }

  function reload() {
    state = createDefaultState();
    active = false;
    activeSceneId = null;
    activeReturnNodeId = null;
    readStoredState();
  }

  function reset() {
    state = createDefaultState();
    active = false;
    activeSceneId = null;
    activeReturnNodeId = null;
    persistState();
  }

  readStoredState();

  return {
    SCENES: SCENES.map(function (scene) {
      return {
        id: scene.id,
        name: scene.name,
        background: scene.background,
        desc: scene.desc
      };
    }),
    beginDay,
    startScene,
    completeActivity,
    isActive,
    getActiveSceneId,
    getViewState,
    getSceneCharacters,
    getSnapshot,
    restoreSnapshot,
    reload,
    reset
  };
})();
