/**
 * diary.js —— 心动日记解锁系统
 * 职责：
 *   1. 加载 8 位角色的日记文本
 *   2. 依据故事推进天数与角色好感自动解锁
 *   3. 将已解锁记录持久化到 localStorage
 *   4. 为图鉴角色详情页提供日记数据
 */

window.DiaryManager = (function () {
  const STORAGE_KEY = 'diary_unlocks';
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

  let data = null;
  let initPromise = null;
  let records = createDefaultRecords();

  function createDefaultRecords() {
    return {
      unlocked: [],
      maxDay: 1
    };
  }

  function normalizeRecords(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultRecords();

    const unlocked = Array.isArray(raw.unlocked)
      ? raw.unlocked.filter(function (id, index, list) {
          return typeof id === 'string' && list.indexOf(id) === index;
        })
      : [];

    const maxDay = Math.max(
      1,
      Math.min(8, Math.floor(Number(raw.maxDay)) || 1)
    );

    return {
      unlocked: unlocked,
      maxDay: maxDay
    };
  }

  function readRecords() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (raw) records = normalizeRecords(JSON.parse(raw));
    } catch (error) {
      console.warn('[心动日记] 读取解锁记录失败：', error);
    }
  }

  function persistRecords() {
    try {
      window.KCSJStore.set(STORAGE_KEY, JSON.stringify(records));
    } catch (error) {
      console.warn('[心动日记] 保存解锁记录失败：', error);
    }
  }

  async function init() {
    if (initPromise) return initPromise;

    readRecords();

    initPromise = (async function () {
      let loaded = null;

      try {
        const response = await fetch('data/diaries.json', { cache: 'no-store' });
        if (response.ok) loaded = await response.json();
      } catch (error) {
        console.warn('[心动日记] 文案加载失败，使用内置数据。');
      }

      if (!loaded) loaded = window.DIARY_TEXTS_FALLBACK || null;
      if (!loaded) {
        loaded = {
          version: 1,
          characters: {}
        };
      }

      data = loaded;
      return data;
    })();

    return initPromise;
  }

  function ensureLoaded() {
    return initPromise || init();
  }

  function getFavor(characterId) {
    return window.FavorManager ? Number(FavorManager.getFavor(characterId)) || 0 : 0;
  }

  /**
   * 将当前主线节点换算为故事推进天数（1-8）
   * 角色线每 5 个节点视为 1 天；公共章节按章节推进。
   */
  function deriveDayFromNode(nodeId) {
    if (!nodeId || typeof nodeId !== 'string') return 1;

    if (/_perfect_ending$/.test(nodeId)) return 8;
    if (/_hidden_25_/.test(nodeId)) return 1;
    if (/_hidden_45_/.test(nodeId)) return 4;
    if (/^activity_/.test(nodeId) || /^date_/.test(nodeId)) return 0;

    const routeMatch = nodeId.match(/^([a-z_]+)_(\d{2})$/);
    if (routeMatch) {
      const routeKey = routeMatch[1].replace(/_/g, '');
      if (CHARACTER_IDS.indexOf(routeKey) !== -1) {
        const index = Number(routeMatch[2]) || 1;
        const isNewLine = routeMatch[1].indexOf('_') !== -1;

        if (isNewLine) {
          if (index <= 3) return 1;
          if (index <= 7) return 2;
          if (index <= 12) return 3;
          if (index <= 17) return 4;
          if (index <= 22) return 5;
          if (index <= 27) return 6;
          if (index <= 31) return 7;
          return 8;
        }

        return Math.max(1, Math.min(8, Math.ceil(index / 5)));
      }
    }

    if (/^prologue_|^ch1_/.test(nodeId)) return 1;
    if (/^ch2_/.test(nodeId)) return 2;
    if (/^ch3_/.test(nodeId)) return 3;
    if (/^ch4_/.test(nodeId)) return 4;

    return 0;
  }

  function getCurrentDay() {
    const nodeId =
      window.GameCore && GameCore.getCurrentNodeId
        ? GameCore.getCurrentNodeId()
        : '';
    const derived = deriveDayFromNode(nodeId);

    if (derived > records.maxDay) {
      records.maxDay = derived;
      persistRecords();
    }

    return records.maxDay;
  }

  function getUnlockedSet() {
    return new Set(records.unlocked);
  }

  /**
   * 同步解锁状态：天数与好感同时达标时自动解锁并持久化
   */
  function syncUnlocks() {
    if (!data || !data.characters) return;

    const day = getCurrentDay();
    const unlockedSet = getUnlockedSet();
    let changed = false;

    Object.keys(data.characters).forEach(function (characterId) {
      const character = data.characters[characterId];
      const favor = getFavor(characterId);
      const diaries = Array.isArray(character.diaries) ? character.diaries : [];

      diaries.forEach(function (diary) {
        if (
          !unlockedSet.has(diary.id) &&
          day >= Number(diary.day) &&
          favor >= Number(diary.favor)
        ) {
          unlockedSet.add(diary.id);
          records.unlocked.push(diary.id);
          changed = true;
        }
      });
    });

    if (changed) persistRecords();
  }

  function replacePlayer(text) {
    const name = window.playerName || '你';
    return String(text || '').split('{player}').join(name);
  }

  function getCharacterDiaries(characterId) {
    if (!data || !data.characters || !data.characters[characterId]) return [];

    syncUnlocks();
    const unlockedSet = getUnlockedSet();
    const diaries = data.characters[characterId].diaries || [];

    return diaries.map(function (diary) {
      const unlocked = unlockedSet.has(diary.id);
      return {
        id: diary.id,
        day: diary.day,
        favor: diary.favor,
        dateLabel: diary.dateLabel,
        title: unlocked ? diary.title : '???',
        content: unlocked ? replacePlayer(diary.content) : '',
        unlocked: unlocked
      };
    });
  }

  function getCharacterCount(characterId) {
    if (!data || !data.characters || !data.characters[characterId]) return 0;
    return (data.characters[characterId].diaries || []).length;
  }

  function getUnlockedCount(characterId) {
    const diaries = getCharacterDiaries(characterId);
    return diaries.filter(function (diary) {
      return diary.unlocked;
    }).length;
  }

  function reload() {
    records = createDefaultRecords();
    readRecords();
  }

  function reset() {
    records = createDefaultRecords();
    persistRecords();
  }

  readRecords();
  init();

  return {
    ensureLoaded,
    getCurrentDay,
    syncUnlocks,
    getCharacterDiaries,
    getCharacterCount,
    getUnlockedCount,
    reload,
    reset
  };
})();
