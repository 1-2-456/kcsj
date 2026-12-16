/**
 * events.js —— 随机日常事件
 * 职责：
 *   1. 加载场景日常事件与角色专属日常事件
 *   2. 按天记录已触发事件，保证同一天内不重复
 *   3. 触发时应用 ±2~5 的好感波动并交给 UI 展示
 *   4. 提供存档快照与恢复接口
 * 说明：事件仅作为日常补充，不改变任何主线节点与剧情跳转。
 */

window.DailyEventManager = (function () {
  const STORAGE_KEY = 'daily_events';
  const MAX_HISTORY = 80;

  let data = null;
  let initPromise = null;
  let state = createDefaultState();

  function createDefaultState() {
    return {
      dayKey: '',
      seenToday: [],
      history: []
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultState();

    const seenToday = Array.isArray(raw.seenToday)
      ? raw.seenToday.filter(function (id, index, list) {
          return typeof id === 'string' && list.indexOf(id) === index;
        })
      : [];

    const history = Array.isArray(raw.history)
      ? raw.history
          .filter(function (entry) {
            return entry && typeof entry.id === 'string';
          })
          .map(function (entry) {
            return {
              id: String(entry.id),
              dayKey: String(entry.dayKey || ''),
              timestamp: Number(entry.timestamp) || Date.now()
            };
          })
          .slice(-MAX_HISTORY)
      : [];

    return {
      dayKey: typeof raw.dayKey === 'string' ? raw.dayKey : '',
      seenToday: seenToday,
      history: history
    };
  }

  function readStoredState() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (raw) state = normalizeState(JSON.parse(raw));
    } catch (error) {
      console.warn('[日常事件] 读取本地记录失败：', error);
    }
  }

  function persistState() {
    try {
      window.KCSJStore.set(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('[日常事件] 保存本地记录失败：', error);
    }
  }

  /**
   * 当前游戏日：优先使用短信天数，并结合约会周数，避免不同章节共用同一记录
   */
  function getDayKey() {
    const messageDay =
      window.MessageManager && MessageManager.getDay
        ? Number(MessageManager.getDay()) || 1
        : 1;
    const week =
      window.DateManager && DateManager.getWeek
        ? Number(DateManager.getWeek()) || 1
        : 1;
    return 'd' + messageDay + '-w' + week;
  }

  function syncDay() {
    const key = getDayKey();
    if (state.dayKey !== key) {
      state.dayKey = key;
      state.seenToday = [];
      persistState();
    }
  }

  function createEmptyData() {
    return {
      version: 1,
      sceneEvents: [],
      characterEvents: []
    };
  }

  async function init() {
    if (initPromise) return initPromise;

    readStoredState();

    initPromise = (async function () {
      let loaded = null;

      try {
        const response = await fetch('data/daily_events.json', { cache: 'no-store' });
        if (response.ok) loaded = await response.json();
      } catch (error) {
        console.warn('[日常事件] 文案 JSON 加载失败，使用内置数据。');
      }

      if (!loaded) loaded = window.DAILY_EVENTS_FALLBACK || null;
      if (!loaded) loaded = createEmptyData();

      data = loaded;
      return data;
    })();

    return initPromise;
  }

  function getAllEvents() {
    if (!data) return [];
    const scenes = Array.isArray(data.sceneEvents) ? data.sceneEvents : [];
    const characters = Array.isArray(data.characterEvents) ? data.characterEvents : [];
    return scenes.concat(characters);
  }

  function getValidCharacterIds() {
    return new Set(
      (window.currentTargetList || []).map(function (character) {
        return character.id;
      })
    );
  }

  function getPool() {
    syncDay();
    const validIds = getValidCharacterIds();

    return getAllEvents().filter(function (event) {
      if (!event || typeof event.id !== 'string') return false;
      if (event.characterId) return validIds.has(event.characterId);
      return true;
    });
  }

  function pickRandom(list) {
    if (!list.length) return null;
    return list[Math.floor(Math.random() * list.length)];
  }

  function findCharacter(characterId) {
    if (!characterId) return null;
    return (
      (window.currentTargetList || []).find(function (character) {
        return character.id === characterId;
      }) ||
      (window.allCharacters || []).find(function (character) {
        return character.id === characterId;
      }) ||
      null
    );
  }

  function getFavorDelta(event) {
    if (!event || !event.favorChange || typeof event.favorChange !== 'object') {
      return { targetId: '', gain: 0 };
    }

    const keys = Object.keys(event.favorChange);
    if (!keys.length) return { targetId: '', gain: 0 };

    const targetId = keys[0];
    const gain = Number(event.favorChange[targetId]) || 0;
    return { targetId: targetId, gain: gain };
  }

  /**
   * 随机触发一条今日尚未发生的日常事件
   * @returns {Promise<{ok:boolean,event?:Object,message?:string}>}
   */
  async function openRandom() {
    await init();
    syncDay();

    const pool = getPool().filter(function (event) {
      return state.seenToday.indexOf(event.id) === -1;
    });

    if (!pool.length) {
      return {
        ok: false,
        message: '今天的日常已经都发生过了，明天再来吧'
      };
    }

    // 避免短时间内重复抽到同一条，同时保持场景事件与角色事件的混合
    const recentIds = state.history.slice(-6).map(function (entry) {
      return entry.id;
    });
    const fresh = pool.filter(function (event) {
      return recentIds.indexOf(event.id) === -1;
    });
    const candidates = fresh.length ? fresh : pool;

    const characterEvents = candidates.filter(function (event) {
      return Boolean(event.characterId);
    });
    const sceneEvents = candidates.filter(function (event) {
      return !event.characterId;
    });

    let event = null;
    if (characterEvents.length && (!sceneEvents.length || Math.random() < 0.55)) {
      event = pickRandom(characterEvents);
    } else {
      event = pickRandom(sceneEvents.length ? sceneEvents : candidates);
    }

    if (!event) {
      return { ok: false, message: '今天的日常还在准备中' };
    }

    const favor = getFavorDelta(event);
    const character = findCharacter(event.characterId);

    if (favor.targetId && favor.gain && window.FavorManager) {
      FavorManager.addFavor(favor.targetId, favor.gain);
    }

    state.seenToday.push(event.id);
    state.history.push({
      id: event.id,
      dayKey: state.dayKey,
      timestamp: Date.now()
    });
    state.history = state.history.slice(-MAX_HISTORY);
    persistState();

    const payload = Object.assign({}, event, {
      favorGain: favor.gain,
      favorTargetId: favor.targetId,
      characterColor: character && character.themeColor ? character.themeColor : ''
    });

    if (window.UI && UI.showDailyEvent) {
      UI.showDailyEvent(payload);
    }

    return { ok: true, event: payload };
  }

  function getSnapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  function restoreSnapshot(snapshot) {
    state = normalizeState(snapshot);
    persistState();
  }

  function reload() {
    state = createDefaultState();
    readStoredState();
  }

  function reset() {
    state = createDefaultState();
    persistState();
  }

  function getTodaySeenIds() {
    syncDay();
    return state.seenToday.slice();
  }

  readStoredState();
  init();

  return {
    init,
    openRandom,
    getSnapshot,
    restoreSnapshot,
    reload,
    reset,
    getDayKey,
    getTodaySeenIds
  };
})();
