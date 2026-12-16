/**
 * message.js —— 每日心动短信系统
 * 职责：
 *   1. 管理每日收信 / 发信状态与历史记录
 *   2. 根据当前好感度排名与区间生成收到的短信
 *   3. 发送短信并累加对应好感度
 *   4. 提供存档快照与恢复接口
 * 说明：短信界面由 ui.js 负责渲染，本模块只处理数据与规则。
 */

window.MessageManager = (function () {
  const STORAGE_KEY = 'messages';
  const MAX_HISTORY = 120;

  let messageData = null;
  let initPromise = null;
  let state = createDefaultState();
  let resumeOnClose = null;
  let currentSource = 'menu';

  function createDefaultState() {
    return {
      day: 1,
      received: null,
      sent: null,
      reply: null,
      guess: null,
      revealedRoles: [],
      history: []
    };
  }

  function normalizeEntry(raw, day, type) {
    if (!raw || typeof raw !== 'object') return null;
    if (Number(raw.day) !== Number(day)) return null;
    if (typeof raw.roleId !== 'string' || typeof raw.text !== 'string') return null;

    const entry = {
      day: Number(day),
      roleId: raw.roleId,
      characterName: String(raw.characterName || ''),
      text: String(raw.text || ''),
      textId: String(raw.textId || ''),
      timestamp: Number(raw.timestamp) || Date.now()
    };

    if (type === 'received') {
      entry.tier = String(raw.tier || 'cold');
      entry.tierLabel = String(raw.tierLabel || '');
      entry.favor = Number(raw.favor) || 0;
    } else {
      entry.favor = Number(raw.favor) || 0;
    }

    return entry;
  }

  function normalizeHistory(history) {
    if (!Array.isArray(history)) return [];

    return history
      .filter(function (entry) {
        return (
          entry &&
          (entry.type === 'sent' || entry.type === 'received' || entry.type === 'reply') &&
          typeof entry.roleId === 'string' &&
          typeof entry.text === 'string'
        );
      })
      .map(function (entry) {
        return {
          day: Number(entry.day) || 1,
          type: entry.type,
          roleId: entry.roleId,
          characterName: String(entry.characterName || ''),
          text: String(entry.text || ''),
          textId: String(entry.textId || ''),
          optionId: String(entry.optionId || ''),
          feedback: String(entry.feedback || ''),
          tier: entry.tier ? String(entry.tier) : '',
          tierLabel: entry.tierLabel ? String(entry.tierLabel) : '',
          favor: Number(entry.favor) || 0,
          timestamp: Number(entry.timestamp) || Date.now()
        };
      })
      .slice(-MAX_HISTORY);
  }

  function normalizeGuess(raw, day) {
    if (!raw || typeof raw !== 'object') return null;
    if (Number(raw.day) !== Number(day)) return null;
    if (typeof raw.roleId !== 'string') return null;

    return {
      day: Number(day),
      roleId: raw.roleId,
      correct: Boolean(raw.correct),
      timestamp: Number(raw.timestamp) || Date.now()
    };
  }

  function normalizeReply(raw, day) {
    if (!raw || typeof raw !== 'object') return null;
    if (Number(raw.day) !== Number(day)) return null;
    if (typeof raw.roleId !== 'string' || typeof raw.text !== 'string') return null;

    return {
      day: Number(day),
      roleId: raw.roleId,
      characterName: String(raw.characterName || ''),
      optionId: String(raw.optionId || ''),
      text: String(raw.text || ''),
      favor: Number(raw.favor) || 0,
      feedback: String(raw.feedback || ''),
      timestamp: Number(raw.timestamp) || Date.now()
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultState();

    const day = Number(raw.day) > 0 ? Math.floor(Number(raw.day)) : 1;
    const revealedRoles = Array.isArray(raw.revealedRoles)
      ? raw.revealedRoles.filter(function (id, index, list) {
          return typeof id === 'string' && list.indexOf(id) === index;
        })
      : [];

    return {
      day: day,
      received: normalizeEntry(raw.received, day, 'received'),
      sent: normalizeEntry(raw.sent, day, 'sent'),
      reply: normalizeReply(raw.reply, day),
      guess: normalizeGuess(raw.guess, day),
      revealedRoles: revealedRoles,
      history: normalizeHistory(raw.history)
    };
  }

  function readStoredState() {
    try {
      const raw = window.KCSJStore.get(STORAGE_KEY);
      if (!raw) return;
      state = normalizeState(JSON.parse(raw));
    } catch (error) {
      console.warn('[心动短信] 读取本地记录失败：', error);
    }
  }

  function persistState() {
    try {
      window.KCSJStore.set(
        STORAGE_KEY,
        JSON.stringify({
          day: state.day,
          received: state.received,
          sent: state.sent,
          reply: state.reply,
          guess: state.guess,
          revealedRoles: state.revealedRoles,
          history: state.history
        })
      );
    } catch (error) {
      console.warn('[心动短信] 保存记录失败：', error);
    }
  }

  function createMinimalData() {
    const tiers = [
      { id: 'cold', label: '有点距离', min: 0, max: 20 },
      { id: 'friendly', label: '渐渐熟悉', min: 21, max: 50 },
      { id: 'heart', label: '心动升温', min: 51, max: null }
    ];

    const sendOptions = [
      {
        id: 'send_light',
        label: '轻轻道晚安',
        text: '今天也辛苦了，记得早点休息。',
        favor: 3
      },
      {
        id: 'send_miss',
        label: '说出想念',
        text: '分开之后，我一直在想明天见到你。',
        favor: 5
      },
      {
        id: 'send_favor',
        label: '直球偏爱',
        text: '今晚的心动只投给你一个人。',
        favor: 8
      },
      {
        id: 'send_share',
        label: '分享今天的小事',
        text: '今天路过花园的时候，突然很想和你一起看看。',
        favor: 4
      },
      {
        id: 'send_brave',
        label: '再靠近一点',
        text: '如果明天还能见到你，我想站得比今天更近一点。',
        favor: 6
      }
    ];

    const characters = {};
    (currentTargetList || []).forEach(function (character) {
      characters[character.id] = {
        name: character.name,
        messages: {
          cold: [{ id: character.id + '_cold_fallback', text: '今晚先到这里，晚安。' }],
          friendly: [{ id: character.id + '_friendly_fallback', text: '今天和你聊天很开心，明天见。' }],
          heart: [{ id: character.id + '_heart_fallback', text: '今晚的心动只给你一个人。' }]
        },
        replyFeedback: {
          reply_warm: '……那明天见面的时候，记得把今晚的话再说一遍。',
          reply_direct: '你这样说，我可要当真了。'
        }
      };
    });

    const replyOptions = [
      {
        id: 'reply_warm',
        label: '温柔回应',
        text: '看到你的短信了，今晚的心情好像变轻了一点。',
        favor: 3
      },
      {
        id: 'reply_direct',
        label: '直球回应',
        text: '我好像知道你是谁了。明天见面的时候，别躲。',
        favor: 5
      }
    ];

    return {
      tiers: tiers,
      sendOptions: sendOptions,
      replyOptions: replyOptions,
      characters: characters
    };
  }

  async function init() {
    if (initPromise) return initPromise;

    readStoredState();

    initPromise = (async function () {
      let loaded = null;

      try {
        const response = await fetch('data/message_texts.json', { cache: 'no-store' });
        if (response.ok) {
          loaded = await response.json();
        }
      } catch (error) {
        console.warn('[心动短信] 文案 JSON 加载失败，使用内置数据。');
      }

      if (!loaded) loaded = window.MESSAGE_TEXTS_FALLBACK || null;
      if (!loaded) loaded = createMinimalData();

      messageData = loaded;
      return messageData;
    })();

    return initPromise;
  }

  function getTierForFavor(favor) {
    const value = Number(favor) || 0;
    if (value >= 51) return 'heart';
    if (value >= 21) return 'friendly';
    return 'cold';
  }

  function getTierMeta(tier) {
    const tiers = (messageData && messageData.tiers) || [];
    return (
      tiers.find(function (item) {
        return item.id === tier;
      }) || { id: tier, label: tier === 'heart' ? '心动升温' : tier === 'friendly' ? '渐渐熟悉' : '有点距离' }
    );
  }

  function getRanking() {
    if (!Array.isArray(currentTargetList)) return [];

    return currentTargetList
      .map(function (character, index) {
        return {
          character: character,
          favor: Number(FavorManager.getFavor(character.id)) || 0,
          index: index
        };
      })
      .sort(function (a, b) {
        return b.favor - a.favor || a.index - b.index;
      });
  }

  function getTopCharacter() {
    const ranking = getRanking();
    return ranking.length ? ranking[0] : null;
  }

  function getCharacterById(roleId) {
    if (!roleId) return null;
    return (
      (currentTargetList || []).find(function (character) {
        return character.id === roleId;
      }) ||
      (window.allCharacters || []).find(function (character) {
        return character.id === roleId;
      }) ||
      null
    );
  }

  function isRevealed(roleId) {
    return Boolean(roleId) && state.revealedRoles.indexOf(roleId) >= 0;
  }

  function addRevealedRole(roleId) {
    if (!roleId || isRevealed(roleId)) return false;
    state.revealedRoles.push(roleId);
    persistState();
    return true;
  }

  /**
   * 好感达到 50 后自动揭晓当前来信身份
   */
  function syncRevealForReceived() {
    if (!state.received) return false;
    const favor = Number(FavorManager.getFavor(state.received.roleId)) || 0;
    if (favor >= 50 && !isRevealed(state.received.roleId)) {
      addRevealedRole(state.received.roleId);
      return true;
    }
    return false;
  }

  function buildReceived() {
    const top = getTopCharacter();
    if (!top) return null;

    const tier = getTierForFavor(top.favor);
    const tierMeta = getTierMeta(tier);
    const characterData =
      messageData &&
      messageData.characters &&
      messageData.characters[top.character.id];
    const pool =
      characterData && characterData.messages && Array.isArray(characterData.messages[tier])
        ? characterData.messages[tier]
        : [];

    const message =
      pool.length > 0
        ? pool[(state.day - 1) % pool.length]
        : {
            id: top.character.id + '_fallback',
            text: '今晚的短信还在路上，晚安。'
          };

    return {
      day: state.day,
      roleId: top.character.id,
      characterName: (characterData && characterData.name) || top.character.name,
      text: message.text,
      textId: message.id,
      tier: tier,
      tierLabel: tierMeta.label,
      favor: top.favor,
      timestamp: Date.now()
    };
  }

  function ensureReceived() {
    if (state.received && state.received.day === state.day) {
      return state.received;
    }

    const received = buildReceived();
    if (!received) return null;

    state.received = received;
    if (Number(received.favor) >= 50) {
      addRevealedRole(received.roleId);
    }
    state.history.push({
      day: state.day,
      type: 'received',
      roleId: received.roleId,
      characterName: received.characterName,
      text: received.text,
      textId: received.textId,
      tier: received.tier,
      tierLabel: received.tierLabel,
      favor: received.favor,
      timestamp: received.timestamp
    });
    state.history = state.history.slice(-MAX_HISTORY);
    persistState();

    return received;
  }

  /**
   * 打开每日短信界面
   * @param {{day?: number, source?: 'menu'|'story', resumeOnClose?: Function}} options
   */
  async function openDaily(options) {
    await init();

    const opts = options || {};
    const requestedDay = Number(opts.day);

    if (Number.isFinite(requestedDay) && requestedDay > state.day) {
      state.day = Math.floor(requestedDay);
      state.received = null;
      state.sent = null;
      state.reply = null;
      state.guess = null;
      persistState();
    }

    ensureReceived();

    currentSource = opts.source === 'story' ? 'story' : 'menu';
    resumeOnClose = typeof opts.resumeOnClose === 'function' ? opts.resumeOnClose : null;

    if (window.SoundManager) {
      SoundManager.playSFX('message');
    }

    if (window.UI && UI.openMessageScreen) {
      UI.openMessageScreen();
    } else {
      document.dispatchEvent(new CustomEvent('kcsj:open-message'));
    }

    return getViewState();
  }

  /**
   * 关闭短信界面；若由剧情触发，则执行剧情继续回调
   */
  function closeDaily() {
    const resume = resumeOnClose;
    resumeOnClose = null;
    currentSource = 'menu';

    if (typeof resume === 'function') {
      resume();
    }
  }

  /**
   * 发送今日短信
   * @param {string} roleId
   * @param {string} optionId
   */
  function sendMessage(roleId, optionId) {
    const recipient = (currentTargetList || []).find(function (character) {
      return character.id === roleId;
    });
    if (!recipient) {
      return { ok: false, message: '请选择一个收信人' };
    }

    if (state.sent && state.sent.day === state.day) {
      return { ok: false, message: '今天的心动短信已经送出了' };
    }

    const options = (messageData && messageData.sendOptions) || [];
    const option = options.find(function (item) {
      return item.id === optionId;
    });
    if (!option) {
      return { ok: false, message: '请选择一条短信内容' };
    }

    // 先确保今日来信已生成，避免发送带来的好感变化影响今日来信对象
    ensureReceived();

    const gain = Number(option.favor) || 0;
    FavorManager.addFavor(roleId, gain);
    syncRevealForReceived();

    const sent = {
      day: state.day,
      roleId: roleId,
      characterName: recipient.name,
      text: option.text,
      textId: option.id,
      favor: gain,
      timestamp: Date.now()
    };

    state.sent = sent;
    state.history.push({
      day: state.day,
      type: 'sent',
      roleId: recipient.id,
      characterName: recipient.name,
      text: option.text,
      textId: option.id,
      favor: gain,
      timestamp: sent.timestamp
    });
    state.history = state.history.slice(-MAX_HISTORY);
    persistState();

    return { ok: true, sent: sent, message: '心动短信已送达' };
  }

  /**
   * 猜测今日匿名来信的发件人；每日 1 次，猜对 +3 好感并解锁真名
   * @param {string} roleId
   */
  function guessSender(roleId) {
    const received = ensureReceived();
    if (!received) {
      return { ok: false, message: '今晚还没有收到短信' };
    }
    if (isRevealed(received.roleId)) {
      return { ok: false, message: 'TA 的身份已经揭晓了' };
    }
    if (state.guess && state.guess.day === state.day) {
      return { ok: false, message: '今天已经猜过一次了' };
    }

    const guessed = getCharacterById(roleId);
    if (!guessed) {
      return { ok: false, message: '请选择一位嘉宾' };
    }
    if (isRevealed(guessed.id)) {
      return { ok: false, message: 'TA 的身份已经揭晓了，换一位吧' };
    }

    const correct = guessed.id === received.roleId;
    state.guess = {
      day: state.day,
      roleId: guessed.id,
      correct: correct,
      timestamp: Date.now()
    };

    if (correct) {
      FavorManager.addFavor(received.roleId, 3);
      addRevealedRole(received.roleId);
    }

    persistState();

    return {
      ok: true,
      correct: correct,
      message: correct ? '猜对了，心动 +3，身份已揭晓' : '猜错了，今晚先保留这份匿名'
    };
  }

  /**
   * 回复今日来信；每日 1 次，+3 / +5 好感并返回对方反馈
   * @param {string} optionId
   */
  function replyMessage(optionId) {
    const received = ensureReceived();
    if (!received) {
      return { ok: false, message: '今晚还没有收到短信' };
    }
    if (state.reply && state.reply.day === state.day) {
      return { ok: false, message: '今天已经回复过了' };
    }

    const options = (messageData && messageData.replyOptions) || [];
    const option = options.find(function (item) {
      return item.id === optionId;
    });
    if (!option) {
      return { ok: false, message: '请选择一条回复内容' };
    }

    const characterData =
      messageData &&
      messageData.characters &&
      messageData.characters[received.roleId];
    const feedbackMap =
      characterData && characterData.replyFeedback
        ? characterData.replyFeedback
        : {};
    const feedback =
      feedbackMap[option.id] ||
      option.feedback ||
      '对方收下了你的回复，隔了一会儿才轻轻回了一句：明天见。';

    const gain = Number(option.favor) || 0;
    FavorManager.addFavor(received.roleId, gain);
    syncRevealForReceived();

    const reply = {
      day: state.day,
      roleId: received.roleId,
      characterName: received.characterName,
      optionId: option.id,
      text: option.text,
      favor: gain,
      feedback: feedback,
      timestamp: Date.now()
    };

    state.reply = reply;
    state.history.push({
      day: state.day,
      type: 'reply',
      roleId: received.roleId,
      characterName: received.characterName,
      text: option.text,
      optionId: option.id,
      feedback: feedback,
      favor: gain,
      timestamp: reply.timestamp
    });
    state.history = state.history.slice(-MAX_HISTORY);
    persistState();

    return { ok: true, reply: reply, message: '回复已送达' };
  }

  function getViewState() {
    syncRevealForReceived();

    const recipients = (currentTargetList || []).map(function (character) {
      return {
        id: character.id,
        name: character.name,
        avatar: character.avatar,
        favor: Number(FavorManager.getFavor(character.id)) || 0,
        revealed: isRevealed(character.id)
      };
    });

    const received =
      state.received && state.received.day === state.day ? state.received : null;
    const sent = state.sent && state.sent.day === state.day ? state.sent : null;
    const reply = state.reply && state.reply.day === state.day ? state.reply : null;
    const guess = state.guess && state.guess.day === state.day ? state.guess : null;
    const receivedRevealed = received ? isRevealed(received.roleId) : false;
    const receivedCharacter = received ? getCharacterById(received.roleId) : null;

    const receivedView = received
      ? Object.assign({}, received, {
          revealed: receivedRevealed,
          anonymous: !receivedRevealed,
          displayName: receivedRevealed ? received.characterName : '匿名嘉宾',
          displayAvatar:
            receivedRevealed && receivedCharacter ? receivedCharacter.avatar : ''
        })
      : null;

    const guessView = guess
      ? Object.assign({}, guess, {
          guessedName: (function () {
            const character = getCharacterById(guess.roleId);
            return character ? character.name : '匿名嘉宾';
          })()
        })
      : null;

    const guessOptions = recipients;

    const characterData =
      messageData &&
      messageData.characters &&
      received &&
      messageData.characters[received.roleId];
    const feedbackMap =
      characterData && characterData.replyFeedback
        ? characterData.replyFeedback
        : {};
    const replyOptions = ((messageData && messageData.replyOptions) || []).map(
      function (option) {
        return Object.assign({}, option, {
          feedback: feedbackMap[option.id] || option.feedback || ''
        });
      }
    );

    return {
      day: state.day,
      received: receivedView,
      sent: sent,
      reply: reply,
      guess: guessView,
      recipients: recipients,
      guessOptions: guessOptions,
      revealedRoles: state.revealedRoles.slice(),
      sendOptions: (messageData && messageData.sendOptions) || [],
      replyOptions: replyOptions,
      replyTarget: receivedView
        ? {
            id: receivedView.roleId,
            name: receivedView.displayName,
            avatar: receivedView.displayAvatar,
            anonymous: receivedView.anonymous
          }
        : null,
      canSend: !sent,
      canGuess: Boolean(
        receivedView &&
          receivedView.anonymous &&
          !guessView &&
          recipients.some(function (recipient) {
            return !recipient.revealed;
          })
      ),
      canReply: Boolean(receivedView && !reply),
      history: state.history
        .slice()
        .sort(function (a, b) {
          return b.timestamp - a.timestamp;
        })
        .map(function (entry) {
          return Object.assign({}, entry);
        })
    };
  }

  function getSnapshot() {
    return JSON.parse(
      JSON.stringify({
        day: state.day,
        received: state.received,
        sent: state.sent,
        reply: state.reply,
        guess: state.guess,
        revealedRoles: state.revealedRoles,
        history: state.history
      })
    );
  }

  function restoreSnapshot(snapshot) {
    state = normalizeState(snapshot);
    resumeOnClose = null;
    currentSource = 'menu';
    persistState();
  }

  function reload() {
    state = createDefaultState();
    resumeOnClose = null;
    currentSource = 'menu';
    readStoredState();
  }

  function reset() {
    state = createDefaultState();
    resumeOnClose = null;
    currentSource = 'menu';
    persistState();
  }

  function getDay() {
    return state.day;
  }

  function getSource() {
    return currentSource;
  }

  // 脚本加载即开始准备文案，UI 初始化时会再次 await
  init();

  return {
    init,
    openDaily,
    closeDaily,
    sendMessage,
    guessSender,
    replyMessage,
    getViewState,
    getSnapshot,
    restoreSnapshot,
    reload,
    reset,
    getDay,
    getSource
  };
})();
