/**
 * memoryCG.js —— 回忆 CG 收集系统
 * 职责：
 *   1. 加载 8 位角色 × 3 张回忆 CG（初次见面 / 约会名场面 / 最终告白）
 *   2. 依据剧情节点与角色首次登场自动解锁
 *   3. 将解锁记录持久化到 localStorage（kcsj_memory_cg_unlocks）
 */

window.MemoryCGManager = (function () {
  const STORAGE_KEY = 'memory_cg_unlocks';

  let data = null;
  let initPromise = null;
  let unlocked = readUnlocked();
  let pendingNodes = [];
  let pendingMeetIds = [];
  let pendingMetLists = [];

  function readUnlocked() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (!raw) return [];

      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.unlocked)
          ? parsed.unlocked
          : [];

      const result = [];
      list.forEach(function (id) {
        if (typeof id === 'string' && result.indexOf(id) === -1) {
          result.push(id);
        }
      });
      return result;
    } catch (error) {
      console.warn('[回忆CG] 读取解锁记录失败：', error);
      return [];
    }
  }

  function persist() {
    try {
      window.KCSJStore.set(STORAGE_KEY, JSON.stringify(unlocked));
    } catch (error) {
      console.warn('[回忆CG] 保存解锁记录失败：', error);
    }
  }

  async function init() {
    if (initPromise) return initPromise;

    initPromise = (async function () {
      let loaded = null;

      try {
        const response = await fetch('data/memory_cgs.json', { cache: 'no-store' });
        if (response.ok) loaded = await response.json();
      } catch (error) {
        console.warn('[回忆CG] 数据加载失败，使用内置数据。');
      }

      if (!loaded) loaded = window.MEMORY_CGS_FALLBACK || null;
      if (!loaded) loaded = { version: 1, characters: {} };

      data = loaded;
      flushPending();
      return data;
    })();

    return initPromise;
  }

  function ensureLoaded() {
    return initPromise || init();
  }

  function isUnlocked(cgId) {
    return unlocked.indexOf(cgId) !== -1;
  }

  function unlockCG(cgId) {
    if (!cgId || isUnlocked(cgId)) return false;

    unlocked.push(cgId);
    persist();
    return true;
  }

  function getCharacterCGs(characterId) {
    if (!data || !data.characters || !data.characters[characterId]) return [];

    const character = data.characters[characterId];
    const cgs = Array.isArray(character.cgs) ? character.cgs : [];

    return cgs.map(function (cg) {
      return Object.assign({}, cg, {
        characterName: cg.characterName || character.name || '',
        unlocked: isUnlocked(cg.id)
      });
    });
  }

  function getCGById(cgId) {
    if (!data || !data.characters) return null;

    const characterIds = Object.keys(data.characters);
    for (let i = 0; i < characterIds.length; i += 1) {
      const character = data.characters[characterIds[i]];
      const cgs = Array.isArray(character.cgs) ? character.cgs : [];
      const cg = cgs.find(function (item) {
        return item.id === cgId;
      });

      if (cg) {
        return Object.assign({}, cg, {
          characterName: cg.characterName || character.name || '',
          unlocked: isUnlocked(cg.id)
        });
      }
    }

    return null;
  }

  function getCharacterCount(characterId) {
    if (!data || !data.characters || !data.characters[characterId]) return 0;
    const cgs = data.characters[characterId].cgs;
    return Array.isArray(cgs) ? cgs.length : 0;
  }

  function getUnlockedCount(characterId) {
    return getCharacterCGs(characterId).filter(function (cg) {
      return cg.unlocked;
    }).length;
  }

  /**
   * 解锁某位角色的「初次见面」CG
   * @param {string} characterId
   */
  function unlockMeet(characterId) {
    if (!characterId) return false;

    if (!data) {
      if (pendingMeetIds.indexOf(characterId) === -1) {
        pendingMeetIds.push(characterId);
      }
      ensureLoaded();
      return false;
    }

    const cg = getCharacterCGs(characterId).find(function (item) {
      return item.type === 'meet';
    });
    return cg ? unlockCG(cg.id) : false;
  }

  /**
   * 按首次登场记录补齐「初次见面」CG（读档时使用）
   * @param {string[]} characterIds
   */
  function syncMetCharacters(characterIds) {
    if (!Array.isArray(characterIds) || !characterIds.length) return false;

    if (!data) {
      pendingMetLists.push(characterIds.slice());
      ensureLoaded();
      return false;
    }

    let changed = false;
    characterIds.forEach(function (characterId) {
      const cg = getCharacterCGs(characterId).find(function (item) {
        return item.type === 'meet';
      });
      if (cg && unlockCG(cg.id)) changed = true;
    });
    return changed;
  }

  function processNode(nodeId) {
    if (!data || !data.characters) return false;

    let changed = false;
    Object.keys(data.characters).forEach(function (characterId) {
      const cgs = data.characters[characterId].cgs || [];
      cgs.forEach(function (cg) {
        const nodes = Array.isArray(cg.unlockNodes)
          ? cg.unlockNodes
          : cg.unlockNode
            ? [cg.unlockNode]
            : [];

        if (nodes.indexOf(nodeId) !== -1 && unlockCG(cg.id)) {
          changed = true;
        }
      });
    });
    return changed;
  }

  /**
   * 剧情进入新节点：命中约会 / 最终告白节点时自动解锁
   * @param {string} nodeId
   */
  function onNodeEntered(nodeId) {
    if (!nodeId || typeof nodeId !== 'string') return;

    if (!data) {
      if (pendingNodes.indexOf(nodeId) === -1) {
        pendingNodes.push(nodeId);
      }
      ensureLoaded();
      return;
    }

    processNode(nodeId);
  }

  function flushPending() {
    const nodes = pendingNodes.slice();
    const meetIds = pendingMeetIds.slice();
    const metLists = pendingMetLists.slice();

    pendingNodes = [];
    pendingMeetIds = [];
    pendingMetLists = [];

    nodes.forEach(processNode);
    meetIds.forEach(unlockMeet);
    metLists.forEach(syncMetCharacters);
  }

  function getUnlockedIds() {
    return unlocked.slice();
  }

  function reload() {
    unlocked = [];
    pendingNodes = [];
    pendingMeetIds = [];
    pendingMetLists = [];
    unlocked = readUnlocked();
  }

  function reset() {
    unlocked = [];
    pendingNodes = [];
    pendingMeetIds = [];
    pendingMetLists = [];
    try {
      window.KCSJStore.remove(STORAGE_KEY);
    } catch (error) {
      console.warn('[回忆CG] 清除解锁记录失败：', error);
    }
  }

  init();

  return {
    ensureLoaded,
    getCharacterCGs,
    getCGById,
    getCharacterCount,
    getUnlockedCount,
    isUnlocked,
    unlockMeet,
    syncMetCharacters,
    onNodeEntered,
    getUnlockedIds,
    reload,
    reset
  };
})();
