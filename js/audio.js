(function () {
  'use strict';

  /* ==================== 音频配置 ==================== */
  const SETTINGS_STORAGE_KEY = 'settings';

  const BGM_TRACKS = {
    menu: { src: 'assets/audio/bgm/menu.mp3', volume: 0.30 },
    daily: { src: 'assets/audio/bgm/daily.mp3', volume: 0.25 },
    favor: { src: 'assets/audio/bgm/favor.mp3', volume: 0.35 },
    ending_he: { src: 'assets/audio/bgm/ending_he.mp3', volume: 0.40 },
    ending_be: { src: 'assets/audio/bgm/ending_be.mp3', volume: 0.30 }
  };

  const SFX_TRACKS = {
    click: { src: 'assets/audio/sfx/click.wav', volume: 0.30 },
    select: { src: 'assets/audio/sfx/select.wav', volume: 0.40 },
    favor_up: { src: 'assets/audio/sfx/favor_up.wav', volume: 0.45 },
    message: { src: 'assets/audio/sfx/message.wav', volume: 0.40 },
    favor_node: { src: 'assets/audio/sfx/favor_node.wav', volume: 0.40 },
    unlock: { src: 'assets/audio/sfx/unlock.wav', volume: 0.50 }
  };

  const BGM_FADE_MS = 1000;
  const MUTE_FADE_MS = 260;
  const SFX_POOL_SIZE = 3;

  /* ==================== 内部状态 ==================== */
  let enabled = readEnabledSetting();
  let unlocked = false;
  let currentBgmKey = null;
  let pendingBgmKey = null;
  let queuedBgmKey = null;
  let activeBgmKey = null;
  let activeBgmIndex = -1;
  let loadingBgmKey = null;
  let bgmToken = 0;

  const missingBgm = new Set();
  const missingSfx = new Set();
  const bgmPlayers = [createAudioElement(), createAudioElement()];
  bgmPlayers.forEach(function (audio) {
    audio.volume = 0;
  });
  const sfxPools = {};

  /* ==================== 基础工具 ==================== */
  function createAudioElement() {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    return audio;
  }

  function clampVolume(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(1, number));
  }

  function readEnabledSetting() {
    try {
      const raw = window.KCSJStore.get(SETTINGS_STORAGE_KEY);
      if (!raw) return true;
      const data = JSON.parse(raw);
      return !data || typeof data.soundEnabled !== 'boolean' || data.soundEnabled;
    } catch (error) {
      return true;
    }
  }

  function persistEnabledSetting(value) {
    try {
      const raw = window.KCSJStore.get(SETTINGS_STORAGE_KEY);
      let data = {};
      if (raw) {
        try {
          data = JSON.parse(raw) || {};
        } catch (error) {
          data = {};
        }
      }
      data.soundEnabled = Boolean(value);
      window.KCSJStore.set(SETTINGS_STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      // localStorage 不可用时静默降级
    }
  }

  function applySoundAttribute() {
    document.documentElement.setAttribute('data-sound', enabled ? 'on' : 'off');
  }

  /* ==================== 自动播放解锁 ==================== */
  function handleFirstGesture() {
    unlock();
  }

  function armUnlock() {
    if (unlocked) return;
    const options = { capture: true, once: true };
    document.addEventListener('pointerdown', handleFirstGesture, options);
    document.addEventListener('touchstart', handleFirstGesture, options);
    document.addEventListener('keydown', handleFirstGesture, options);
    document.addEventListener('click', handleFirstGesture, options);
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;

    const options = true;
    document.removeEventListener('pointerdown', handleFirstGesture, options);
    document.removeEventListener('touchstart', handleFirstGesture, options);
    document.removeEventListener('keydown', handleFirstGesture, options);
    document.removeEventListener('click', handleFirstGesture, options);

    if (!enabled) return;

    const key = pendingBgmKey || currentBgmKey;
    pendingBgmKey = null;
    if (key) {
      playBGM(key);
    }
  }

  /* ==================== 音量淡入淡出 ==================== */
  function fadeAudio(audio, from, to, duration, token, onDone) {
    if (!audio) return;
    const startTime = (window.performance && performance.now)
      ? performance.now()
      : Date.now();
    const startVolume = clampVolume(from);
    const targetVolume = clampVolume(to);
    const delta = targetVolume - startVolume;

    function step() {
      if (token !== bgmToken) return;
      const now = (window.performance && performance.now)
        ? performance.now()
        : Date.now();
      const progress = duration <= 0 ? 1 : Math.min(1, (now - startTime) / duration);
      try {
        audio.volume = clampVolume(startVolume + delta * progress);
      } catch (error) {
        // 某些移动端浏览器会忽略 volume 写入
      }
      if (progress < 1) {
        window.requestAnimationFrame(step);
      } else if (typeof onDone === 'function') {
        onDone();
      }
    }

    window.requestAnimationFrame(step);
  }

  function pauseAndReset(audio) {
    if (!audio) return;
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch (error) {
      // 忽略媒体状态异常
    }
  }

  /* ==================== BGM ==================== */
  function playBGM(key) {
    const track = BGM_TRACKS[key];
    if (!track) return false;

    currentBgmKey = key;
    pendingBgmKey = null;

    if (!enabled) {
      pendingBgmKey = key;
      return false;
    }
    if (missingBgm.has(key)) {
      return false;
    }
    if (!unlocked) {
      pendingBgmKey = key;
      armUnlock();
      return false;
    }

    if (activeBgmKey === key && activeBgmIndex >= 0) {
      const active = bgmPlayers[activeBgmIndex];
      if (active && !active.paused) {
        try {
          active.volume = track.volume;
        } catch (error) {
          // 忽略
        }
        return true;
      }
    }

    if (loadingBgmKey === key) {
      return true;
    }
    if (loadingBgmKey && loadingBgmKey !== key) {
      queuedBgmKey = key;
      return true;
    }

    const nextIndex = activeBgmIndex === 0 ? 1 : 0;
    const next = bgmPlayers[nextIndex];
    const previous = activeBgmIndex >= 0 ? bgmPlayers[activeBgmIndex] : null;

    loadingBgmKey = key;
    queuedBgmKey = null;

    try {
      next.pause();
      next.src = track.src;
      next.loop = true;
      next.volume = 0;
      next.currentTime = 0;
    } catch (error) {
      missingBgm.add(key);
      loadingBgmKey = null;
      return false;
    }

    const requestToken = ++bgmToken;
    let playResult = null;

    next.onerror = function () {
      const mediaError = next.error;
      if (!mediaError) return;
      // 1 = MEDIA_ERR_ABORTED，多为切换音频时的主动中断
      if (Number(mediaError.code) === 1) return;

      missingBgm.add(key);
      if (loadingBgmKey === key) loadingBgmKey = null;
      if (activeBgmKey === key) {
        activeBgmKey = null;
        activeBgmIndex = -1;
      }
      pauseAndReset(next);
    };

    try {
      playResult = next.play();
    } catch (error) {
      missingBgm.add(key);
      loadingBgmKey = null;
      return false;
    }

    function handlePlayFailure(error) {
      if (loadingBgmKey === key) loadingBgmKey = null;
      pauseAndReset(next);

      if (error && error.name === 'NotAllowedError') {
        unlocked = false;
        pendingBgmKey = key;
        armUnlock();
        return;
      }

      // 切换音频时主动暂停旧元素可能触发 AbortError，不应判定为文件缺失
      if (error && error.name === 'AbortError') {
        return;
      }

      missingBgm.add(key);
      currentBgmKey = activeBgmKey || currentBgmKey;
    }

    function handlePlaySuccess() {
      if (loadingBgmKey === key) loadingBgmKey = null;

      if (!enabled || requestToken !== bgmToken) {
        pauseAndReset(next);
        return;
      }

      activeBgmKey = key;
      activeBgmIndex = nextIndex;

      if (previous && previous !== next) {
        fadeAudio(previous, previous.volume, 0, BGM_FADE_MS, requestToken, function () {
          if (activeBgmIndex !== bgmPlayers.indexOf(previous)) {
            pauseAndReset(previous);
          }
        });
      }
      fadeAudio(next, 0, track.volume, BGM_FADE_MS, requestToken);

      if (queuedBgmKey && queuedBgmKey !== key) {
        const queued = queuedBgmKey;
        queuedBgmKey = null;
        playBGM(queued);
      }
    }

    if (playResult && typeof playResult.then === 'function') {
      playResult.then(handlePlaySuccess).catch(handlePlayFailure);
    } else {
      handlePlaySuccess();
    }

    return true;
  }

  function stopBGM(fadeMs) {
    const duration = Number.isFinite(Number(fadeMs)) ? Number(fadeMs) : BGM_FADE_MS;
    currentBgmKey = null;
    pendingBgmKey = null;
    queuedBgmKey = null;
    activeBgmKey = null;
    activeBgmIndex = -1;
    const token = ++bgmToken;

    bgmPlayers.forEach(function (audio) {
      if (!audio) return;
      if (!audio.paused) {
        fadeAudio(audio, audio.volume, 0, duration, token, function () {
          pauseAndReset(audio);
        });
      } else {
        pauseAndReset(audio);
      }
    });
  }

  /* ==================== 交互音效 ==================== */
  function preloadSFX() {
    Object.keys(SFX_TRACKS).forEach(function (key) {
      const track = SFX_TRACKS[key];
      const pool = [];

      for (let index = 0; index < SFX_POOL_SIZE; index += 1) {
        const audio = createAudioElement();
        audio.src = track.src;
        audio.volume = track.volume;
        try {
          audio.load();
        } catch (error) {
          // 忽略预加载异常
        }
        pool.push(audio);
      }

      sfxPools[key] = pool;
    });
  }

  function playSFX(key) {
    if (!enabled || !unlocked || missingSfx.has(key)) return false;

    const track = SFX_TRACKS[key];
    const pool = sfxPools[key];
    if (!track || !Array.isArray(pool) || pool.length === 0) return false;

    let audio = pool.find(function (item) {
      return item.paused || item.ended;
    });
    if (!audio) audio = pool[0];

    try {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = track.volume;
    } catch (error) {
      // 忽略媒体状态异常
    }

    let result = null;
    try {
      result = audio.play();
    } catch (error) {
      missingSfx.add(key);
      return false;
    }

    if (result && typeof result.catch === 'function') {
      result.catch(function (error) {
        if (error && error.name === 'NotAllowedError') {
          unlocked = false;
          armUnlock();
          return;
        }
        // 暂停/重置音效时可能触发 AbortError，不应判定为文件缺失
        if (error && error.name === 'AbortError') {
          return;
        }
        missingSfx.add(key);
      });
    }

    return true;
  }

  /* ==================== 开关与页面联动 ==================== */
  function applyEnabledState() {
    if (!enabled) {
      const token = ++bgmToken;
      bgmPlayers.forEach(function (audio) {
        if (!audio) return;
        if (!audio.paused) {
          fadeAudio(audio, audio.volume, 0, MUTE_FADE_MS, token, function () {
            pauseAndReset(audio);
          });
        } else {
          pauseAndReset(audio);
        }
      });
      Object.keys(sfxPools).forEach(function (key) {
        sfxPools[key].forEach(pauseAndReset);
      });
      if (currentBgmKey) {
        pendingBgmKey = currentBgmKey;
      }
      return;
    }

    if (!unlocked) {
      armUnlock();
      if (currentBgmKey) pendingBgmKey = currentBgmKey;
      return;
    }

    if (currentBgmKey) {
      playBGM(currentBgmKey);
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    applySoundAttribute();
    persistEnabledSetting(enabled);
    applyEnabledState();
  }

  function reload() {
    enabled = readEnabledSetting();
    applySoundAttribute();
    applyEnabledState();
  }

  function setScreen(screenName) {
    if (!screenName) return;

    // 游戏页的 BGM 由剧情节点决定（日常 / 偏爱 / 结局），这里不覆盖
    if (screenName === 'game') {
      return;
    }

    if (screenName === 'message' || screenName === 'date' || screenName === 'activity') {
      playBGM('daily');
      return;
    }

    if (
      screenName === 'menu' ||
      screenName === 'create' ||
      screenName === 'gallery' ||
      screenName === 'settings'
    ) {
      playBGM('menu');
    }
  }

  /* ==================== 全局按钮点击音效 ==================== */
  function bindGlobalClickSFX() {
    document.addEventListener(
      'click',
      function (event) {
        const target = event.target && event.target.closest
          ? event.target.closest('button, [role="button"]')
          : null;
        if (!target) return;

        // 剧情选项与偏爱卡由 game.js 播放 select.wav，避免与 click 重叠
        if (target.closest('.dialogue-option, .favor-card')) return;

        const customSFX = target.getAttribute('data-sfx');
        if (customSFX === 'none') return;

        playSFX(customSFX || 'click');
      },
      true
    );
  }

  /* ==================== 初始化与暴露 ==================== */
  applySoundAttribute();
  preloadSFX();
  armUnlock();
  bindGlobalClickSFX();

  function getState() {
    return {
      enabled: enabled,
      unlocked: unlocked,
      bgm: currentBgmKey,
      activeBgm: activeBgmKey,
      pendingBgm: pendingBgmKey,
      volumes: bgmPlayers.map(function (audio) {
        return audio ? audio.volume : 0;
      }),
      paused: bgmPlayers.map(function (audio) {
        return audio ? audio.paused : true;
      }),
      missingBgm: Array.from(missingBgm),
      missingSfx: Array.from(missingSfx)
    };
  }

  window.SoundManager = {
    setEnabled: setEnabled,
    reload: reload,
    isEnabled: function () {
      return enabled;
    },
    unlock: unlock,
    playBGM: playBGM,
    stopBGM: stopBGM,
    setScreen: setScreen,
    playSFX: playSFX,
    play: function (name) {
      if (BGM_TRACKS[name]) return playBGM(name);
      return playSFX(name);
    },
    preloadSFX: preloadSFX,
    getState: getState
  };

  window.AudioManager = window.SoundManager;
})();
