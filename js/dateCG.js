/**
 * dateCG.js —— 偏爱专属约会回忆 CG
 * 职责：加载 8 位角色 × 5 个场景的 CG 数据，并与 DateManager 的解锁进度合并。
 */

window.DateCGManager = (function () {
  let data = null;
  let initPromise = null;

  async function init() {
    if (initPromise) return initPromise;

    initPromise = (async function () {
      let loaded = null;

      try {
        const response = await fetch('data/date_cgs.json', { cache: 'no-store' });
        if (response.ok) loaded = await response.json();
      } catch (error) {
        console.warn('[回忆CG] 数据加载失败，使用内置数据。');
      }

      if (!loaded) loaded = window.DATE_CGS_FALLBACK || null;
      if (!loaded) loaded = { version: 1, characters: {}, scenes: [] };

      data = loaded;
      return data;
    })();

    return initPromise;
  }

  function ensureLoaded() {
    return initPromise || init();
  }

  function isUnlocked(characterId, sceneId) {
    return Boolean(
      window.DateManager &&
        DateManager.isCGUnlocked &&
        DateManager.isCGUnlocked(characterId, sceneId)
    );
  }

  function getCharacterCGs(characterId) {
    if (!data || !data.characters || !data.characters[characterId]) return [];
    const cgs = data.characters[characterId].cgs || [];
    return cgs.map(function (cg) {
      return Object.assign({}, cg, {
        unlocked: isUnlocked(characterId, cg.scene)
      });
    });
  }

  function getCG(characterId, sceneId) {
    const list = getCharacterCGs(characterId);
    return (
      list.find(function (cg) {
        return cg.scene === sceneId;
      }) || null
    );
  }

  function getCGById(cgId) {
    if (!data || !data.characters) return null;
    const characterIds = Object.keys(data.characters);
    for (let i = 0; i < characterIds.length; i += 1) {
      const cgs = data.characters[characterIds[i]].cgs || [];
      const cg = cgs.find(function (item) {
        return item.id === cgId;
      });
      if (cg) {
        return Object.assign({}, cg, {
          unlocked: isUnlocked(cg.characterId, cg.scene)
        });
      }
    }
    return null;
  }

  init();

  return {
    ensureLoaded,
    getCharacterCGs,
    getCG,
    getCGById
  };
})();
