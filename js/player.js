/**
 * player.js —— 玩家信息管理
 * 职责：
 *   1. 维护全局玩家信息：playerGender / playerName / currentTargetList
 *   2. 玩家信息的本地持久化（KCSJStore）
 *   3. 加载角色数据，并根据玩家性别生成可攻略角色列表
 *
 * 注意：直接双击 index.html（file:// 协议）打开时，浏览器会拦截 fetch 读取本地 JSON，
 * 因此内置了与 data/characters.json 一致的兜底数据，保证页面可以离线直接运行。
 */

/* ==================== 全局变量（需求指定） ==================== */
window.playerGender = null;      // 玩家性别：'male' | 'female' | null
window.playerName = '';          // 玩家自定义姓名
window.playerAvatar = null;      // 玩家形象 ID，如 male_refreshing
window.currentTargetList = [];   // 当前视角下可攻略的 4 位角色

window.allCharacters = [];       // 全部 8 位角色（供图鉴与后续扩展使用）

/* 玩家预设形象：按性别各 3 套 */
window.PLAYER_AVATARS = {
  male: [
    { id: 'male_refreshing', name: '清爽学长', avatar: 'assets/player/male_refreshing.png' },
    { id: 'male_sporty', name: '沉稳运动风', avatar: 'assets/player/male_sporty.png' },
    { id: 'male_literary', name: '文艺少年', avatar: 'assets/player/male_literary.png' }
  ],
  female: [
    { id: 'female_sweet', name: '温柔甜妹', avatar: 'assets/player/female_sweet.png' },
    { id: 'female_elegant', name: '清冷知性', avatar: 'assets/player/female_elegant.png' },
    { id: 'female_energetic', name: '元气活泼', avatar: 'assets/player/female_energetic.png' }
  ]
};

/* ==================== 通用工具（供各模块复用） ==================== */
window.AppUtils = (function () {
  /**
   * 读取 JSON，失败时回退到内置数据
   * @param {string} url JSON 文件路径
   * @param {*} fallback 内置兜底数据
   * @returns {Promise<*>}
   */
  async function fetchJSON(url, fallback) {
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      return await response.json();
    } catch (error) {
      console.warn('[数据加载] 已使用内置兜底数据：' + url, error);
      return fallback;
    }
  }

  /**
   * 转义 HTML 特殊字符，避免动态内容破坏页面结构
   * @param {*} value
   * @returns {string}
   */
  function escapeHTML(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  return { fetchJSON, escapeHTML };
})();

/* ==================== 内置角色数据（与 data/characters.json 同步） ==================== */
const FALLBACK_CHARACTERS = {
  characters: [
    {
      id: 'jiangling',
      name: '江玲',
      gender: 'female',
      targetFor: 'male',
      avatar: 'assets/avatar/jiangling.png',
      description: '心动小屋的甜品担当，笑起来有浅浅的梨涡，总能用一块刚出炉的蛋糕化解所有尴尬。',
      personality: '温柔知性 · 慢热',
      themeColor: '#c9778f'
    },
    {
      id: 'linwanhe',
      name: '林晚禾',
      gender: 'female',
      targetFor: 'male',
      avatar: 'assets/avatar/linwanhe.png',
      description: '夜色电台的主播，声音低柔，习惯把没说出口的心事写进深夜歌单里。',
      personality: '清冷文艺 · 细腻',
      themeColor: '#8578a8'
    },
    {
      id: 'chuzhao',
      name: '楚昭',
      gender: 'female',
      targetFor: 'male',
      avatar: 'assets/avatar/chuzhao.png',
      description: '户外运动博主，直球又热烈，喜欢一个人的时候，全世界都能看出来。',
      personality: '元气直球 · 护短',
      themeColor: '#d2835f'
    },
    {
      id: 'bailing',
      name: '白伶',
      gender: 'female',
      targetFor: 'male',
      avatar: 'assets/avatar/bailing.png',
      description: '独立乐队的键盘手，嘴硬心软，在舞台上很酷，私下却会为一句夸奖红耳朵。',
      personality: '傲娇酷飒 · 反差',
      themeColor: '#5f8f8f'
    },
    {
      id: 'zhangbiao',
      name: '张标',
      gender: 'male',
      targetFor: 'female',
      avatar: 'assets/avatar/zhangbiao.png',
      description: '心动小屋的常驻主厨，做事利落，习惯用一日三餐照顾身边所有人。',
      personality: '沉稳可靠 · 行动派',
      themeColor: '#a97a58'
    },
    {
      id: 'wangpengxiang',
      name: '王鹏翔',
      gender: 'male',
      targetFor: 'female',
      avatar: 'assets/avatar/wangpengxiang.png',
      description: '建筑系研究生，话不多，却把你的每一个小习惯都悄悄记在随身笔记本里。',
      personality: '内敛细腻 · 观察者',
      themeColor: '#6c86b4'
    },
    {
      id: 'lihonglin',
      name: '李泓霖',
      gender: 'male',
      targetFor: 'female',
      avatar: 'assets/avatar/lihonglin.png',
      description: '电台音乐编辑，会说并不好笑的冷笑话，却能稳稳接住你所有的情绪。',
      personality: '幽默随性 · 高情商',
      themeColor: '#b9824b'
    },
    {
      id: 'liangzhijie',
      name: '梁智杰',
      gender: 'male',
      targetFor: 'female',
      avatar: 'assets/avatar/liangzhijie.png',
      description: '健身教练兼潜水教练，阳光直率，喜欢就大方说出来，从不绕弯子。',
      personality: '阳光直球 · 占有欲',
      themeColor: '#5f9370'
    }
  ]
};

/* 初始化时先使用内置数据，保证图鉴可立即渲染 */
window.allCharacters = FALLBACK_CHARACTERS.characters.slice();

/* ==================== 玩家信息管理器 ==================== */
window.PlayerManager = (function () {
  if (typeof window.KCSJStore === 'undefined') {
    throw new Error('KCSJStore 未加载：请检查 index.html 中 js/store.js 的引入顺序');
  }

  const PLAYER_STORAGE_KEY = 'kcsj_player';

  function getAvatarsByGender(gender) {
    return (PLAYER_AVATARS[gender] || []).slice();
  }

  function getAvatarById(avatarId) {
    if (!avatarId) return null;

    const genders = Object.keys(PLAYER_AVATARS);
    for (let i = 0; i < genders.length; i += 1) {
      const found = PLAYER_AVATARS[genders[i]].find(function (avatar) {
        return avatar.id === avatarId;
      });
      if (found) return found;
    }

    return null;
  }

  const CUSTOM_AVATAR_PATTERN = /^(https?:\/\/|\/uploads\/avatars\/|data:image\/)/i;

  function isCustomAvatarValue(value) {
    return typeof value === 'string' && CUSTOM_AVATAR_PATTERN.test(value);
  }

  function getCustomAvatar(value) {
    if (!isCustomAvatarValue(value)) return null;
    return {
      id: 'custom',
      name: '自定义头像',
      avatar: value,
      custom: true
    };
  }

  function resolveAvatarValue(gender, avatarValue) {
    if (isCustomAvatarValue(avatarValue)) return avatarValue;
    return resolveAvatarId(gender, avatarValue);
  }

  function getAvatarForValue(value, gender) {
    return getCustomAvatar(value) || getAvatarById(value) || getDefaultAvatar(gender);
  }

  function getDefaultAvatar(gender) {
    const avatars = getAvatarsByGender(gender);
    return avatars.length ? avatars[0] : null;
  }

  function resolveAvatarId(gender, avatarId) {
    const avatars = getAvatarsByGender(gender);
    if (avatarId && avatars.some(function (avatar) { return avatar.id === avatarId; })) {
      return avatarId;
    }
    return avatars.length ? avatars[0].id : null;
  }

  /**
   * 当前玩家形象对象（含 id / name / avatar 路径）
   */
  function getPlayerAvatar() {
    return getCustomAvatar(playerAvatar) || getAvatarById(playerAvatar) || getDefaultAvatar(playerGender);
  }

  /**
   * 根据当前玩家性别，筛选出 4 位可攻略角色
   * @returns {Array} currentTargetList
   */
  function buildTargetList() {
    currentTargetList = playerGender
      ? allCharacters.filter(function (character) {
          return character.targetFor === playerGender;
        })
      : [];
    return currentTargetList;
  }

  /**
   * 从当前命名空间恢复玩家信息（刷新页面后保留身份）
   */
  function restore() {
    try {
      const raw = window.KCSJStore.get(PLAYER_STORAGE_KEY);
      if (!raw) return;

      const data = JSON.parse(raw);
      const validGender = data && (data.gender === 'male' || data.gender === 'female');
      const validName = data && typeof data.name === 'string' && data.name.trim().length > 0;

      if (validGender && validName) {
        playerGender = data.gender;
        playerName = data.name.trim();
        playerAvatar = resolveAvatarValue(playerGender, data.avatar);
        buildTargetList();
      }
    } catch (error) {
      console.error('[玩家信息] 恢复失败：', error);
    }
  }

  /**
   * 保存玩家信息（内存 + KCSJStore）
   * @param {'male'|'female'} gender 玩家性别
   * @param {string} name 玩家姓名
   * @param {string} [avatarId] 玩家形象 ID，缺省时使用该性别第一个形象
   */
  function savePlayer(gender, name, avatarId) {
    if (gender !== 'male' && gender !== 'female') {
      console.warn('[玩家信息] 非法性别：', gender);
      return currentTargetList;
    }

    playerGender = gender;
    playerName = String(name || '').trim();
    playerAvatar = resolveAvatarValue(gender, avatarId);
    buildTargetList();

    try {
      const raw = JSON.stringify({
        gender: playerGender,
        name: playerName,
        avatar: playerAvatar
      });

      window.KCSJStore.set(PLAYER_STORAGE_KEY, raw);
      if (window.KCSJStore.get(PLAYER_STORAGE_KEY) !== raw) {
        throw new Error('玩家信息写入本地存储失败');
      }
    } catch (error) {
      console.error('[玩家信息] 本地保存失败：', error);
    }

    return currentTargetList;
  }

  /**
   * 加载角色数据；失败时使用内置兜底数据
   */
  async function loadCharacters() {
    const data = await AppUtils.fetchJSON('data/characters.json', FALLBACK_CHARACTERS);
    const list = data && Array.isArray(data.characters) ? data.characters : FALLBACK_CHARACTERS.characters;

    if (list.length > 0) {
      allCharacters = list;
    }
    buildTargetList();
  }

  /**
   * 是否已经创建过玩家身份
   * @returns {boolean}
   */
  function hasPlayer() {
    return Boolean(playerGender && playerName);
  }

  /**
   * 清空内存中的玩家信息
   */
  function clearMemory() {
    playerGender = null;
    playerName = '';
    playerAvatar = null;
    currentTargetList = [];
  }

  /**
   * 切换账号/游客后重新加载当前命名空间的玩家信息
   * 没有数据时保持空状态，不写入默认值
   */
  function reload() {
    clearMemory();
    restore();
    return currentTargetList;
  }

  /**
   * 清除当前命名空间下的玩家信息
   */
  function reset() {
    clearMemory();

    try {
      window.KCSJStore.remove(PLAYER_STORAGE_KEY);
      if (window.KCSJStore.get(PLAYER_STORAGE_KEY) !== null) {
        throw new Error('玩家信息删除失败');
      }
    } catch (error) {
      console.error('[玩家信息] 清除失败：', error);
    }
  }

  return {
    restore,
    reload,
    savePlayer,
    loadCharacters,
    buildTargetList,
    getAvatarsByGender,
    getAvatarById,
    getAvatarForValue,
    isCustomAvatarValue,
    getDefaultAvatar,
    getPlayerAvatar,
    hasPlayer,
    reset
  };
})();
