/**
 * ui.js —— 页面切换与 UI 交互
 * 职责：
 *   1. 主菜单 / 创建角色 / 游戏 / 图鉴 / 设置之间的页面切换
 *   2. 性别与姓名创建流程
 *   3. 图鉴渲染、游戏菜单、设置与全局提示
 */

window.UI = (function () {
  /* ==================== DOM 引用 ==================== */
  const screens = {
    auth: document.getElementById('screen-auth'),
    menu: document.getElementById('screen-menu'),
    create: document.getElementById('screen-create'),
    game: document.getElementById('screen-game'),
    gallery: document.getElementById('screen-gallery'),
    settings: document.getElementById('screen-settings'),
    activity: document.getElementById('screen-activity'),
    message: document.getElementById('screen-message'),
    date: document.getElementById('screen-date')
  };

  const toastEl = document.getElementById('toast');

  // 登录 / 注册页
  const authTabs = Array.prototype.slice.call(document.querySelectorAll('[data-auth-tab]'));
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginUsername = document.getElementById('loginUsername');
  const loginPassword = document.getElementById('loginPassword');
  const registerUsername = document.getElementById('registerUsername');
  const registerPassword = document.getElementById('registerPassword');
  const registerConfirm = document.getElementById('registerConfirm');
  const loginMessage = document.getElementById('loginMessage');
  const registerMessage = document.getElementById('registerMessage');
  const loginSubmit = document.getElementById('loginSubmit');
  const registerSubmit = document.getElementById('registerSubmit');
  const guestBtn = document.getElementById('guestBtn');

  // 主菜单账号状态
  const accountBar = document.getElementById('accountBar');
  const accountWelcome = document.getElementById('accountWelcome');
  const accountDivider = document.getElementById('accountDivider');
  const logoutBtn = document.getElementById('logoutBtn');
  const accountLoginBtn = document.getElementById('accountLoginBtn');

  let authMode = 'login';
  let authBusy = false;

  // 创建角色页
  const genderButtons = Array.prototype.slice.call(document.querySelectorAll('.gender-card'));
  const nameStep = document.getElementById('nameStep');
  const nameInput = document.getElementById('playerNameInput');
  const nameCount = document.getElementById('nameCount');
  const nameError = document.getElementById('nameError');
  const nameHint = document.getElementById('nameHint');
  const createProgress = document.getElementById('createProgress');
  const confirmCreateBtn = document.getElementById('confirmCreateBtn');
  const stepBackBtn = document.getElementById('stepBackBtn');
  const avatarPicker = document.getElementById('avatarPicker');
  const avatarUploadPanel = document.getElementById('avatarUploadPanel');
  const avatarUploadPreview = document.getElementById('avatarUploadPreview');
  const avatarUploadPlaceholder = document.getElementById('avatarUploadPlaceholder');
  const avatarUploadImage = document.getElementById('avatarUploadImage');
  const avatarUploadHint = document.getElementById('avatarUploadHint');
  const avatarUploadStatus = document.getElementById('avatarUploadStatus');
  const avatarUploadBtn = document.getElementById('avatarUploadBtn');
  const avatarFileInput = document.getElementById('avatarFileInput');

  // 图鉴页
  const gallerySubtitle = document.getElementById('gallerySubtitle');
  const galleryGrid = document.getElementById('galleryGrid');
  const galleryEmpty = document.getElementById('galleryEmpty');
  const galleryPlayer = document.getElementById('galleryPlayer');
  const galleryPlayerAvatar = document.getElementById('galleryPlayerAvatar');
  const galleryPlayerName = document.getElementById('galleryPlayerName');
  const galleryPlayerMeta = document.getElementById('galleryPlayerMeta');
  const collectionOverview = document.getElementById('collectionOverview');
  const collectionTotalPercent = document.getElementById('collectionTotalPercent');
  const collectionTotalCount = document.getElementById('collectionTotalCount');
  const collectionTotalFill = document.getElementById('collectionTotalFill');
  const collectionBadge = document.getElementById('collectionBadge');
  const galleryPrimaryTabs = document.querySelector('.gallery-primary-tabs');
  const galleryCharactersView = document.getElementById('galleryCharactersView');
  const galleryCollectionView = document.getElementById('galleryCollectionView');
  const galleryDashboardView = document.getElementById('galleryDashboardView');
  const collectionProgressList = document.getElementById('collectionProgressList');
  const collectionTabs = document.querySelector('.collection-tabs');
  const collectionPanel = document.getElementById('collectionPanel');

  // 游戏主界面
  const gameMenuWrap = document.querySelector('.game-menu-wrap');
  const gameMenuBtn = document.getElementById('gameMenuBtn');
  const gameMenuPanel = document.getElementById('gameMenuPanel');
  const gamePlayerBadge = document.getElementById('gamePlayerBadge');
  const gamePlayerAvatar = document.getElementById('gamePlayerAvatar');
  const gamePlayerBadgeText = document.getElementById('gamePlayerBadgeText');
  const dialogueBox = document.getElementById('dialogueBox');
  const dialogueOptions = document.getElementById('dialogueOptions');
  const dialogueText = document.getElementById('dialogueText');
  const dialogueContent = document.getElementById('dialogueContent');
  const dialogueSpeaker = document.getElementById('dialogueSpeaker');
  const dialogueToolbar = document.getElementById('dialogueToolbar');
  const autoPlayBtn = document.getElementById('autoPlayBtn');
  const dialogueSkipBtn = document.getElementById('dialogueSkipBtn');
  const dialogueHistoryBtn = document.getElementById('dialogueHistoryBtn');
  const dialogueHistory = document.getElementById('dialogueHistory');
  const dialogueHistoryClose = document.getElementById('dialogueHistoryClose');
  const dialogueHistoryList = document.getElementById('dialogueHistoryList');
  const favorStage = document.getElementById('favorStage');
  const endingStage = document.getElementById('endingStage');
  const favorCards = document.getElementById('favorCards');
  const endingCloseBtn = document.getElementById('endingCloseBtn');
  const dialogueMonologueAvatar = document.getElementById('dialogueMonologueAvatar');
  const dialogueMonologueAvatarImg = document.getElementById('dialogueMonologueAvatarImg');

  // 日常随机事件
  const dailyEvent = document.getElementById('dailyEvent');
  const dailyEventVisual = document.getElementById('dailyEventVisual');
  const dailyEventScene = document.getElementById('dailyEventScene');
  const dailyEventAvatar = document.getElementById('dailyEventAvatar');
  const dailyEventAvatarImg = document.getElementById('dailyEventAvatarImg');
  const dailyEventSpeaker = document.getElementById('dailyEventSpeaker');
  const dailyEventText = document.getElementById('dailyEventText');
  const dailyEventFavor = document.getElementById('dailyEventFavor');
  const dailyEventClose = document.getElementById('dailyEventClose');

  // 小屋自由活动
  const activityGrid = document.getElementById('activityGrid');
  const activityRemaining = document.getElementById('activityRemaining');

  // 存档 / 读档
  const saveModal = document.getElementById('saveModal');
  const saveModalTitle = document.getElementById('saveModalTitle');
  const saveModalClose = document.getElementById('saveModalClose');
  const saveSlots = document.getElementById('saveSlots');
  const saveModalHint = document.getElementById('saveModalHint');
  const saveConfirm = document.getElementById('saveConfirm');
  const saveConfirmTitle = document.getElementById('saveConfirmTitle');
  const saveConfirmDesc = document.getElementById('saveConfirmDesc');
  const saveConfirmCancel = document.getElementById('saveConfirmCancel');
  const saveConfirmOk = document.getElementById('saveConfirmOk');

  // 每日心动短信
  const messageBackBtn = document.getElementById('messageBackBtn');
  const messageHistoryBtn = document.getElementById('messageHistoryBtn');
  const messageDayLabel = document.getElementById('messageDayLabel');
  const messageReceived = document.getElementById('messageReceived');
  const messageReceivedMeta = document.getElementById('messageReceivedMeta');
  const messageSendStatus = document.getElementById('messageSendStatus');
  const messageRecipients = document.getElementById('messageRecipients');
  const messageOptions = document.getElementById('messageOptions');
  const messageSendBtn = document.getElementById('messageSendBtn');
  const messageReplySection = document.getElementById('messageReplySection');
  const messageReplyStatus = document.getElementById('messageReplyStatus');
  const messageReplyTarget = document.getElementById('messageReplyTarget');
  const messageReplyWrap = document.getElementById('messageReplyWrap');
  const messageReplyComposer = document.getElementById('messageReplyComposer');
  const messageReplyOptions = document.getElementById('messageReplyOptions');
  const messageReplyBtn = document.getElementById('messageReplyBtn');
  const messageComposer = document.getElementById('messageComposer');
  const messageSent = document.getElementById('messageSent');
  const messageHistoryModal = document.getElementById('messageHistoryModal');
  const messageHistoryClose = document.getElementById('messageHistoryClose');
  const messageHistoryList = document.getElementById('messageHistoryList');

  // 约会邀约
  const dateTarget = document.getElementById('dateTarget');
  const dateMeta = document.getElementById('dateMeta');
  const dateGrid = document.getElementById('dateGrid');
  const dateBackBtn = document.getElementById('dateBackBtn');
  const dateEyebrow = document.getElementById('dateEyebrow');
  const dateTitle = document.getElementById('dateTitle');
  const dateDesc = document.getElementById('dateDesc');

  // 结局简介
  const endingDetail = document.getElementById('endingDetail');
  const endingDetailType = document.getElementById('endingDetailType');
  const endingDetailTitle = document.getElementById('endingDetailTitle');
  const endingDetailDesc = document.getElementById('endingDetailDesc');
  const endingDetailClose = document.getElementById('endingDetailClose');

  // 角色详情与心动日记
  const characterDetail = document.getElementById('characterDetail');
  const characterDetailClose = document.getElementById('characterDetailClose');
  const characterDetailAvatar = document.getElementById('characterDetailAvatar');
  const characterDetailName = document.getElementById('characterDetailName');
  const characterDetailPersonality = document.getElementById('characterDetailPersonality');
  const characterDetailPanel = document.getElementById('characterDetailPanel');
  let activeDetailCharacterId = '';
  let activeDetailTab = 'profile';

  // 图鉴一级视图与收集页签
  let activeGalleryView = 'characters';
  let activeCollectionTab = 'endings';
  let activeCollectionDiaryId = '';
  let galleryGenderView = 'female';

  // 场景回忆 CG 大图
  const cgDetail = document.getElementById('cgDetail');
  const cgDetailVisual = document.getElementById('cgDetailVisual');
  const cgDetailScene = document.getElementById('cgDetailScene');
  const cgDetailTitle = document.getElementById('cgDetailTitle');
  const cgDetailDesc = document.getElementById('cgDetailDesc');
  const cgDetailClose = document.getElementById('cgDetailClose');
  const cgDetailCloseIcon = document.getElementById('cgDetailCloseIcon');
  const cgDetailAvatar = document.getElementById('cgDetailAvatar');
  const cgDetailType = document.getElementById('cgDetailType');
  const cgDetailCounter = document.getElementById('cgDetailCounter');
  const cgDetailPrev = document.getElementById('cgDetailPrev');
  const cgDetailNext = document.getElementById('cgDetailNext');
  let cgViewerList = [];
  let cgViewerIndex = 0;

  // 设置页
  const textSizeControl = document.getElementById('textSizeControl');
  const textSizeButtons = Array.prototype.slice.call(document.querySelectorAll('[data-text-size]'));
  const textSpeedControl = document.getElementById('textSpeedControl');
  const textSpeedButtons = Array.prototype.slice.call(document.querySelectorAll('[data-text-speed]'));
  const autoSpeedControl = document.getElementById('autoSpeedControl');
  const autoSpeedButtons = Array.prototype.slice.call(document.querySelectorAll('[data-auto-speed]'));
  const soundToggle = document.getElementById('soundToggle');
  const motionToggle = document.getElementById('motionToggle');
  const resetDataBtn = document.getElementById('resetDataBtn');
  const exportDataBtn = document.getElementById('exportDataBtn');

  /* ==================== 音效预留接口 ==================== */
  window.SoundManager = window.SoundManager || {
    enabled: true,
    setEnabled: function (enabled) {
      this.enabled = Boolean(enabled);
      document.documentElement.setAttribute('data-sound', this.enabled ? 'on' : 'off');
    },
    isEnabled: function () {
      return this.enabled;
    },
    play: function () {
      // 预留：后续在此接入背景音乐与交互音效
    }
  };

  /* ==================== 内部状态 ==================== */
  const SETTINGS_STORAGE_KEY = 'kcsj_settings';
  const DEFAULT_SETTINGS = {
    textSize: 'standard',
    textSpeed: 'normal',
    autoSpeed: 'normal',
    soundEnabled: true,
    motionEnabled: true
  };
  const TYPE_SPEED_MAP = { slow: 54, normal: 38, fast: 22 };
  const SAVE_SLOT_LABELS = ['存档一', '存档二', '存档三'];

  // 对话辅助：自动播放 / 已读快进 / 回溯
  const READ_NODES_STORAGE_KEY = 'kcsj_read_nodes_v1';
  const AUTO_SPEED_CONFIG = {
    slow: { base: 1600, perChar: 55, max: 6500 },
    normal: { base: 1000, perChar: 32, max: 4200 },
    fast: { base: 550, perChar: 16, max: 2400 }
  };
  const HISTORY_LIMIT = 15;
  const READ_NODE_LIMIT = 1600;

  let selectedGender = null;
  let selectedAvatarId = null;
  let selectedCustomAvatar = '';
  let avatarUploading = false;
  let appSettings = Object.assign({}, DEFAULT_SETTINGS);
  let toastTimer = null;
  let saveModalMode = 'save';
  let pendingSaveAction = null;
  let lastAutoSaveMarker = '';
  let messageSelectedRoleId = null;
  let messageSelectedOptionId = null;
  let messageSelectedReplyOptionId = null;

  let readNodeSet = new Set();
  let observedNodeId = '';
  let historyEntries = [];
  let lastHistoryKey = '';
  let autoPlayEnabled = false;
  let autoPausedByUser = false;
  let autoTimer = null;
  let fastForwardActive = false;
  let fastForwardTimer = null;
  let fastForwardHoldTimer = null;
  let fastForwardLongPressed = false;
  let dialogueTicker = null;

  /* ==================== 登录 / 注册 ==================== */
  function setAuthMessage(element, message, type) {
    if (!element) return;
    if (!message) {
      element.hidden = true;
      element.textContent = '';
      element.classList.remove('is-success');
      return;
    }
    element.hidden = false;
    element.textContent = message;
    element.classList.toggle('is-success', type === 'success');
  }

  function switchAuthTab(mode) {
    authMode = mode === 'register' ? 'register' : 'login';

    authTabs.forEach(function (tab) {
      const active = tab.dataset.authTab === authMode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    if (loginForm) loginForm.hidden = authMode !== 'login';
    if (registerForm) registerForm.hidden = authMode !== 'register';

    if (authMode === 'login') {
      setAuthMessage(registerMessage, '');
    } else {
      setAuthMessage(loginMessage, '');
    }
  }

  function setAuthBusy(busy) {
    authBusy = busy;
    if (loginSubmit) {
      loginSubmit.disabled = busy;
      loginSubmit.textContent = busy ? '登录中…' : '登录';
    }
    if (registerSubmit) {
      registerSubmit.disabled = busy;
      registerSubmit.textContent = busy ? '注册中…' : '立即注册';
    }
    if (guestBtn) guestBtn.disabled = busy;
  }

  function resetAuthForms() {
    if (loginPassword) loginPassword.value = '';
    if (registerPassword) registerPassword.value = '';
    if (registerConfirm) registerConfirm.value = '';
    setAuthMessage(loginMessage, '');
    setAuthMessage(registerMessage, '');
    switchAuthTab('login');
  }

  function updateAccountBar() {
    if (!accountBar) return;

    const user = window.AuthManager ? AuthManager.getUser() : null;
    const guest = window.AuthManager ? AuthManager.isGuest() : false;

    if (user) {
      accountBar.hidden = false;
      accountBar.classList.remove('is-guest');
      if (accountWelcome) accountWelcome.textContent = '欢迎，' + user.username;
      if (accountDivider) accountDivider.hidden = false;
      if (logoutBtn) logoutBtn.hidden = false;
      if (accountLoginBtn) accountLoginBtn.hidden = true;
      return;
    }

    if (guest) {
      accountBar.hidden = false;
      accountBar.classList.add('is-guest');
      if (accountWelcome) accountWelcome.textContent = '游客身份';
      if (accountDivider) accountDivider.hidden = false;
      if (logoutBtn) logoutBtn.hidden = true;
      if (accountLoginBtn) accountLoginBtn.hidden = false;
      return;
    }

    accountBar.hidden = true;
  }

  /**
   * 将账号上的游戏角色信息恢复到本地
   */
  function applyAccountPlayer(user) {
    if (!user) return;
    const gender = user.gender;
    const name = String(user.player_name || '').trim();

    if ((gender === 'male' || gender === 'female') && name) {
      const avatarValue =
        user.avatar && window.AuthManager
          ? AuthManager.resolveAvatarUrl(user.avatar)
          : user.avatar_style;
      PlayerManager.savePlayer(gender, name, avatarValue);
      if (window.FavorManager) {
        FavorManager.initForCurrentPlayer();
      }
      updateGamePlayerBadge();
      updateGallery();
    }
  }

  /**
   * 拉取当前账号云端存档（异步，不阻断菜单展示）
   */
  function pullAccountSaves() {
    if (!window.AuthManager) return;

    AuthManager.pullSaves()
      .then(function (result) {
        if (result && result.imported > 0) {
          toast('已同步 ' + result.imported + ' 个云端存档');
        }
      })
      .catch(function () {
        toast('云端存档拉取失败，已使用本地存档');
      });
  }

  /**
   * 登录成功或游客进入后统一进入主菜单
   */
  function enterGameEntry(message) {
    updateAccountBar();
    updateGamePlayerBadge();
    updateGallery();
    showScreen('menu');
    if (message) toast(message);
  }

  function enterGuestMode(message) {
    if (window.AuthManager) {
      AuthManager.enterGuest();
    }
    enterGameEntry(message || '已进入游客模式');
  }

  function handleLoginSubmit(event) {
    event.preventDefault();
    if (authBusy) return;

    const username = loginUsername ? loginUsername.value.trim() : '';
    const password = loginPassword ? loginPassword.value : '';

    setAuthMessage(loginMessage, '');

    if (!username || !password) {
      setAuthMessage(loginMessage, '请输入用户名和密码');
      return;
    }

    if (!window.AuthManager) {
      enterGuestMode('登录服务暂不可用，已进入游客模式');
      return;
    }

    setAuthBusy(true);

    AuthManager.login(username, password)
      .then(function (user) {
        setAuthBusy(false);
        applyAccountPlayer(user);
        enterGameEntry('欢迎回来，' + user.username);
        pullAccountSaves();
      })
      .catch(function (error) {
        setAuthBusy(false);
        if (error && error.network) {
          enterGuestMode('暂时无法连接服务器，已进入游客模式');
          return;
        }
        setAuthMessage(loginMessage, (error && error.message) || '登录失败，请稍后重试');
      });
  }

  function handleRegisterSubmit(event) {
    event.preventDefault();
    if (authBusy) return;

    const username = registerUsername ? registerUsername.value.trim() : '';
    const password = registerPassword ? registerPassword.value : '';
    const confirm = registerConfirm ? registerConfirm.value : '';

    setAuthMessage(registerMessage, '');

    if (username.length < 2 || username.length > 20) {
      setAuthMessage(registerMessage, '用户名长度需为 2-20 位');
      return;
    }
    if (password.length < 6 || password.length > 20) {
      setAuthMessage(registerMessage, '密码长度需为 6-20 位');
      return;
    }
    if (password !== confirm) {
      setAuthMessage(registerMessage, '两次输入的密码不一致');
      return;
    }

    if (!window.AuthManager) {
      enterGuestMode('注册服务暂不可用，已进入游客模式');
      return;
    }

    setAuthBusy(true);

    AuthManager.register(username, password)
      .then(function () {
        setAuthBusy(false);
        switchAuthTab('login');
        if (loginUsername) loginUsername.value = username;
        if (loginPassword) loginPassword.value = '';
        setAuthMessage(loginMessage, '注册成功，请登录', 'success');
        toast('注册成功，请登录');
      })
      .catch(function (error) {
        setAuthBusy(false);
        if (error && error.network) {
          enterGuestMode('暂时无法连接服务器，已进入游客模式');
          return;
        }
        setAuthMessage(registerMessage, (error && error.message) || '注册失败，请稍后重试');
      });
  }

  function handleGuestEnter() {
    if (authBusy) return;
    enterGuestMode('已进入游客模式，进度保存在本机');
  }

  function handleLogout() {
    if (window.AuthManager) {
      AuthManager.logout();
    }
    updateAccountBar();
    resetAuthForms();
    showScreen('auth');
    toast('已退出登录');
  }

  function handleAccountLogin() {
    if (window.AuthManager) {
      AuthManager.logout();
    }
    updateAccountBar();
    resetAuthForms();
    showScreen('auth');
  }

  /* ==================== 页面切换 ==================== */
  /**
   * 显示指定页面
   * @param {'menu'|'create'|'game'|'gallery'|'settings'} name
   */
  function showScreen(name) {
    const target = screens[name];
    if (!target) return;

    const wasGameActive = Boolean(
      screens.game && screens.game.classList.contains('is-active')
    );

    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle('is-active', key === name);
    });

    if (name === 'game') {
      if (window.GameDataExporter) GameDataExporter.startPlaySession();
    } else if (wasGameActive) {
      if (window.GameDataExporter) GameDataExporter.pausePlaySession();
    }

    if (name !== 'game') {
      setGameMenuOpen(false);
    }
    if (name === 'game') {
      updateGamePlayerBadge();
      if (GameCore.refreshLayout) {
        window.requestAnimationFrame(GameCore.refreshLayout);
      }
    }
    if (name === 'gallery') {
      updateGallery();
    } else {
      closeEndingDetail();
    }
    if (name !== 'message') {
      closeMessageHistory();
    }

    if (name !== 'gallery') {
      stopCharacterVoice();
    }

    if (window.SoundManager && window.SoundManager.setScreen) {
      window.SoundManager.setScreen(name);
    }

    window.scrollTo(0, 0);
  }

  /**
   * 全局轻提示
   * @param {string} message
   */
  function toast(message, options) {
    if (!toastEl || !message) return;

    const config = options || {};
    toastEl.textContent = message;
    toastEl.classList.toggle('is-center', Boolean(config.center));
    toastEl.classList.add('is-visible');

    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('is-visible');
      toastEl.classList.remove('is-center');
    }, Number(config.duration) || 2400);
  }

  /* ==================== 主菜单交互 ==================== */
  function handleMenuAction(action) {
    switch (action) {
      case 'start':
        openCreateScreen();
        break;
      case 'continue':
        continueGame();
        break;
      case 'gallery':
        showScreen('gallery');
        break;
      case 'settings':
        applySettings();
        showScreen('settings');
        break;
      default:
        break;
    }
  }

  function handleNav(target) {
    if (target === 'create') {
      openCreateScreen();
      return;
    }
    showScreen(target);
  }

  /**
   * 继续游戏：自动读取时间戳最新的一条存档
   */
  function continueGame() {
    const result = SaveManager.loadLatest();
    if (!result.ok) {
      toast(result.message);
      return;
    }

    showScreen('game');
    toast('读档成功', { center: true, duration: 1000 });
  }

  /* ==================== 创建角色流程 ==================== */
  function openCreateScreen() {
    resetCreateForm();

    // 已登录且账号已有头像时，默认展示为自定义头像
    const user = window.AuthManager ? AuthManager.getUser() : null;
    if (user && user.avatar) {
      selectedCustomAvatar = AuthManager.resolveAvatarUrl(user.avatar);
    }

    showScreen('create');
  }

  function resetCreateForm() {
    selectedGender = null;
    selectedAvatarId = null;
    selectedCustomAvatar = '';
    resetAvatarUploadUi();

    genderButtons.forEach(function (button) {
      button.classList.remove('is-selected');
      button.setAttribute('aria-pressed', 'false');
    });

    if (avatarPicker) {
      avatarPicker.innerHTML = '';
    }

    nameStep.hidden = true;
    nameInput.value = '';
    updateNameCounter();
    hideNameError();
    updateCreateProgress(1);
  }

  /**
   * 更新创建流程进度（仅视觉状态，不改变步骤逻辑）
   * @param {1|2} step
   */
  function updateCreateProgress(step) {
    if (!createProgress) return;

    createProgress.classList.toggle('is-step-2', step === 2);

    const createPanel = createProgress.closest('.create-panel');
    if (createPanel) {
      createPanel.classList.toggle('is-step-2', step === 2);
    }

    Array.prototype.forEach.call(
      createProgress.querySelectorAll('[data-step]'),
      function (node) {
        const index = Number(node.dataset.step);
        const isActive = index === step;
        const isDone = index < step;
        node.classList.toggle('is-active', isActive);
        node.classList.toggle('is-done', isDone);
        if (isActive) {
          node.setAttribute('aria-current', 'step');
        } else {
          node.removeAttribute('aria-current');
        }
      }
    );
  }

  /**
   * 按性别渲染 3 套玩家形象，默认选中第一套
   * @param {'male'|'female'} gender
   */
  function renderAvatarPicker(gender) {
    if (!avatarPicker) return;

    const avatars = PlayerManager.getAvatarsByGender(gender);
    const useCustom = Boolean(selectedCustomAvatar);
    avatarPicker.innerHTML = '';
    selectedAvatarId = useCustom ? null : (avatars.length ? avatars[0].id : null);

    avatars.forEach(function (avatar, index) {
      const isSelected = !useCustom && index === 0;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'avatar-option' + (isSelected ? ' is-selected' : '');
      button.dataset.avatarId = avatar.id;
      button.setAttribute('aria-pressed', String(isSelected));
      button.setAttribute('aria-label', '选择形象：' + avatar.name);

      const portrait = document.createElement('span');
      portrait.className = 'avatar-option-portrait';

      const fallback = document.createElement('span');
      fallback.className = 'avatar-option-fallback';
      fallback.textContent = avatar.name.charAt(0);

      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.addEventListener('load', function () {
        portrait.classList.add('is-loaded');
      });
      image.addEventListener('error', function () {
        image.classList.add('is-broken');
      });
      image.src = avatar.avatar;

      portrait.appendChild(fallback);
      portrait.appendChild(image);

      const name = document.createElement('span');
      name.className = 'avatar-option-name';
      name.textContent = avatar.name;

      button.appendChild(portrait);
      button.appendChild(name);
      avatarPicker.appendChild(button);
    });

    if (useCustom) {
      selectCustomAvatar(selectedCustomAvatar, {
        silent: true,
        status: '已使用账号头像'
      });
    } else {
      resetAvatarUploadPreview();
      updateAvatarUploadHint();
    }
  }

  /**
   * 切换玩家形象
   * @param {string} avatarId
   */
  function selectAvatar(avatarId) {
    if (!selectedGender || !avatarPicker) return;

    const avatars = PlayerManager.getAvatarsByGender(selectedGender);
    if (!avatars.some(function (avatar) { return avatar.id === avatarId; })) return;

    selectedAvatarId = avatarId;
    selectedCustomAvatar = '';
    clearAvatarUploadSelection();

    Array.prototype.forEach.call(
      avatarPicker.querySelectorAll('[data-avatar-id]'),
      function (button) {
        const isActive = button.dataset.avatarId === avatarId;
        button.classList.toggle('is-selected', isActive);
        button.setAttribute('aria-pressed', String(isActive));
      }
    );
  }

  /* ==================== 自定义头像上传 ==================== */

  const AVATAR_UPLOAD_MAX_SIZE = 5 * 1024 * 1024;
  const AVATAR_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const AVATAR_UPLOAD_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

  function updateAvatarUploadHint() {
    if (!avatarUploadHint) return;
    const loggedIn = Boolean(
      window.AuthManager &&
      typeof AuthManager.isLoggedIn === 'function' &&
      AuthManager.isLoggedIn()
    );
    avatarUploadHint.textContent = loggedIn
      ? '支持 JPG / PNG / WebP，最大 5MB'
      : '游客可使用默认形象，登录后可上传自定义头像';
  }

  function setAvatarUploadStatus(message, isError) {
    if (!avatarUploadStatus) return;
    avatarUploadStatus.textContent = message || '';
    avatarUploadStatus.hidden = !message;
    avatarUploadStatus.classList.toggle('is-error', Boolean(isError));
  }

  function resetAvatarUploadPreview() {
    if (avatarUploadImage) {
      avatarUploadImage.hidden = true;
      avatarUploadImage.removeAttribute('src');
    }
    if (avatarUploadPlaceholder) {
      avatarUploadPlaceholder.hidden = false;
    }
  }

  function clearAvatarUploadSelection() {
    selectedCustomAvatar = '';
    if (avatarUploadPanel) {
      avatarUploadPanel.classList.remove('is-selected');
    }
    resetAvatarUploadPreview();
    setAvatarUploadStatus('');
    updateAvatarUploadHint();
  }

  function selectCustomAvatar(url, options) {
    const config = options || {};
    if (!url) return;

    selectedCustomAvatar = url;
    selectedAvatarId = null;

    if (avatarUploadPanel) {
      avatarUploadPanel.classList.add('is-selected');
    }
    if (avatarUploadImage) {
      avatarUploadImage.src = url;
      avatarUploadImage.hidden = false;
    }
    if (avatarUploadPlaceholder) {
      avatarUploadPlaceholder.hidden = true;
    }
    if (avatarPicker) {
      Array.prototype.forEach.call(
        avatarPicker.querySelectorAll('[data-avatar-id]'),
        function (button) {
          button.classList.remove('is-selected');
          button.setAttribute('aria-pressed', 'false');
        }
      );
    }
    if (config.status) {
      setAvatarUploadStatus(config.status);
    } else if (!config.silent) {
      setAvatarUploadStatus('');
    }
    updateAvatarUploadHint();
  }

  function resetAvatarUploadUi() {
    avatarUploading = false;
    if (avatarUploadPanel) {
      avatarUploadPanel.classList.remove('is-selected', 'is-uploading');
    }
    if (avatarUploadBtn) {
      avatarUploadBtn.disabled = false;
      avatarUploadBtn.textContent = '选择图片';
    }
    resetAvatarUploadPreview();
    setAvatarUploadStatus('');
    updateAvatarUploadHint();
  }

  function openAvatarFilePicker() {
    if (avatarUploading) return;

    if (!window.AuthManager || !AuthManager.isLoggedIn()) {
      setAvatarUploadStatus('请先登录账号后上传自定义头像', true);
      toast('请先登录账号后上传自定义头像');
      return;
    }

    if (avatarFileInput) {
      avatarFileInput.click();
    }
  }

  async function handleAvatarFileChange(event) {
    const input = event.target;
    const file = input && input.files && input.files[0];
    if (input) input.value = '';
    if (!file || avatarUploading) return;

    const ext = String(file.name || '').split('.').pop().toLowerCase();
    const typeValid =
      AVATAR_UPLOAD_TYPES.indexOf(file.type) !== -1 ||
      AVATAR_UPLOAD_EXTS.indexOf(ext) !== -1;
    if (!typeValid) {
      setAvatarUploadStatus('仅支持 JPG、PNG、WebP 格式', true);
      toast('仅支持 JPG、PNG、WebP 格式');
      return;
    }

    if (file.size > AVATAR_UPLOAD_MAX_SIZE) {
      setAvatarUploadStatus('图片大小不能超过 5MB', true);
      toast('图片大小不能超过 5MB');
      return;
    }

    if (!window.AuthManager || !AuthManager.isLoggedIn()) {
      setAvatarUploadStatus('请先登录账号后上传自定义头像', true);
      toast('请先登录账号后上传自定义头像');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    if (avatarUploadImage) {
      avatarUploadImage.src = previewUrl;
      avatarUploadImage.hidden = false;
    }
    if (avatarUploadPlaceholder) {
      avatarUploadPlaceholder.hidden = true;
    }

    const previousCustomAvatar = selectedCustomAvatar;
    avatarUploading = true;
    if (avatarUploadPanel) avatarUploadPanel.classList.add('is-uploading');
    if (avatarUploadBtn) {
      avatarUploadBtn.disabled = true;
      avatarUploadBtn.textContent = '上传中…';
    }
    setAvatarUploadStatus('正在上传头像…');

    try {
      const data = await AuthManager.uploadAvatar(file);
      const resolved = AuthManager.resolveAvatarUrl(data && data.avatar) || previewUrl;
      selectCustomAvatar(resolved, { status: '头像上传成功' });
      toast('头像上传成功');
    } catch (error) {
      if (previousCustomAvatar) {
        selectCustomAvatar(previousCustomAvatar, { silent: true });
      } else {
        resetAvatarUploadPreview();
        if (selectedAvatarId && avatarPicker) {
          Array.prototype.forEach.call(
            avatarPicker.querySelectorAll('[data-avatar-id]'),
            function (button) {
              const isActive = button.dataset.avatarId === selectedAvatarId;
              button.classList.toggle('is-selected', isActive);
              button.setAttribute('aria-pressed', String(isActive));
            }
          );
        }
      }
      const message = (error && error.message) || '头像上传失败，请重试';
      setAvatarUploadStatus(message, true);
      toast(message);
    } finally {
      URL.revokeObjectURL(previewUrl);
      avatarUploading = false;
      if (avatarUploadPanel) avatarUploadPanel.classList.remove('is-uploading');
      if (avatarUploadBtn) {
        avatarUploadBtn.disabled = false;
        avatarUploadBtn.textContent = '选择图片';
      }
    }
  }

  /**
   * 选择性别：高亮卡片并展开形象/姓名步骤
   * @param {'male'|'female'} gender
   */
  function selectGender(gender) {
    selectedGender = gender;

    genderButtons.forEach(function (button) {
      const isActive = button.dataset.gender === gender;
      button.classList.toggle('is-selected', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });

    nameStep.hidden = false;
    hideNameError();
    renderAvatarPicker(gender);
    updateCreateProgress(2);

    // 桌面端自动聚焦，移动端仅滚动到输入区域，避免键盘遮挡
    if (window.matchMedia('(min-width: 641px)').matches) {
      nameInput.focus();
    } else {
      nameStep.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function updateNameCounter() {
    // 与校验保持一致：忽略首尾空白，按字符（而非 UTF-16 编码单元）计数
    const length = Array.from(nameInput.value.trim()).length;
    nameCount.textContent = String(length);
    nameCount.parentElement.classList.toggle('is-over', length > 10);
    if (nameHint) {
      nameHint.classList.toggle('is-warning', length > 0 && (length < 2 || length > 10));
    }
    updateConfirmState();
  }

  /**
   * 姓名长度合法时启用「进入心动小屋」，否则置灰
   */
  function updateConfirmState() {
    if (!confirmCreateBtn) return;
    const length = Array.from(nameInput.value.trim()).length;
    confirmCreateBtn.disabled = length < 2 || length > 10;
  }

  function showNameError(message) {
    nameError.textContent = message;
    nameError.hidden = false;
  }

  function hideNameError() {
    nameError.textContent = '';
    nameError.hidden = true;
  }

  /**
   * 校验创建表单
   * @returns {boolean}
   */
  function validateCreateForm() {
    if (!selectedGender) {
      toast('请先选择玩家性别');
      return false;
    }

    const name = nameInput.value.trim();
    const length = Array.from(name).length;

    // 禁止空值提交
    if (!name) {
      showNameError('请输入你的名字');
      nameInput.focus();
      return false;
    }

    // 长度不足 / 超出时分别给出提示
    if (length < 2) {
      showNameError('姓名长度不能少于 2 个字符');
      nameInput.focus();
      return false;
    }

    if (length > 10) {
      showNameError('姓名长度不能超过 10 个字符');
      nameInput.focus();
      return false;
    }

    // 仅允许中文或英文字母
    if (!/^[\u4e00-\u9fa5A-Za-z]+$/.test(name)) {
      showNameError('姓名仅支持中文或英文字母');
      nameInput.focus();
      return false;
    }

    return true;
  }

  /**
   * 确认创建：保存玩家信息并开始新游戏
   */
  function handleCreateConfirm() {
    if (avatarUploading) {
      toast('头像上传中，请稍候');
      return;
    }
    if (!validateCreateForm()) return;

    const name = nameInput.value.trim();
    const avatarValue = selectedCustomAvatar || selectedAvatarId;

    PlayerManager.savePlayer(selectedGender, name, avatarValue);

    // 登录状态下把游戏角色信息同步到账号（失败不影响本地创建）
    if (window.AuthManager && AuthManager.isLoggedIn()) {
      const currentUser = AuthManager.getUser();
      const styleForSync =
        selectedAvatarId || (currentUser && currentUser.avatar_style) || '';
      AuthManager.updatePlayerInfo(selectedGender, name, styleForSync).catch(function () {
        // 静默降级：本地角色已创建成功
      });
    }

    if (!GameCore.startNewGame()) {
      toast('剧情数据尚未准备好，请稍后再试');
      return;
    }

    resetDialogueSession();

    showScreen('game');
    toast('欢迎来到心动小屋，' + name);
  }

  /* ==================== 角色图鉴 ==================== */
  function updateGalleryPlayer() {
    if (!galleryPlayer) return;

    if (!playerGender || !playerName) {
      galleryPlayer.hidden = true;
      return;
    }

    const avatar = PlayerManager.getPlayerAvatar();
    const genderLabel = playerGender === 'male' ? '男生' : '女生';

    galleryPlayer.hidden = false;

    if (galleryPlayerAvatar) {
      if (avatar) {
        galleryPlayerAvatar.src = avatar.avatar;
        galleryPlayerAvatar.alt = playerName + '头像';
      } else {
        galleryPlayerAvatar.removeAttribute('src');
        galleryPlayerAvatar.alt = '';
      }
    }
    if (galleryPlayerName) {
      galleryPlayerName.textContent = playerName;
    }
    if (galleryPlayerMeta) {
      galleryPlayerMeta.textContent =
        genderLabel + (avatar ? ' · ' + avatar.name : '');
    }
  }

  /* ==================== 图鉴视角：男 / 女嘉宾 ==================== */
  // 当前玩家可攻略的嘉宾性别（玩家为男时看女嘉宾，反之亦然）
  function getPlayerGuestGender() {
    if (playerGender === 'male') return 'female';
    if (playerGender === 'female') return 'male';
    return '';
  }

  function isGallerySpectator() {
    return !playerGender || galleryGenderView !== getPlayerGuestGender();
  }

  function getGalleryDisplayList() {
    if (playerGender && galleryGenderView === getPlayerGuestGender()) {
      return (currentTargetList || []).slice();
    }

    const list = Array.isArray(window.allCharacters) ? window.allCharacters : [];
    return list.filter(function (character) {
      // “男嘉宾 / 女嘉宾”按角色自身性别筛选，不能使用 targetFor
      return character.gender === galleryGenderView;
    });
  }

  function isCharacterInPlayerPerspective(characterId) {
    return (
      Boolean(characterId) &&
      Array.isArray(currentTargetList) &&
      currentTargetList.some(function (character) {
        return character.id === characterId;
      })
    );
  }

  function syncGalleryGenderTabs() {
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-gallery-gender]'),
      function (tab) {
        const active = tab.dataset.galleryGender === galleryGenderView;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    );
  }

  function updateGallerySubtitle() {
    if (!gallerySubtitle) return;

    if (activeGalleryView === 'dashboard') {
      gallerySubtitle.textContent = '好感度、收集进度与章节推进的实时概览';
      return;
    }

    if (!playerGender) {
      gallerySubtitle.textContent = '根据你的视角，查看专属心动嘉宾';
      return;
    }

    if (isGallerySpectator()) {
      gallerySubtitle.textContent =
        (galleryGenderView === 'male' ? '男嘉宾' : '女嘉宾') +
        '档案 · 仅展示基础立绘与人设';
      return;
    }

    gallerySubtitle.textContent =
      (playerGender === 'male' ? '男生' : '女生') + '视角 · 4 位心动嘉宾';
  }

  function animateGalleryArea(element) {
    if (!element) return;

    element.classList.remove('is-gender-switching');
    // 触发一次重排，确保同一动画可以重复播放
    void element.offsetWidth;
    element.classList.add('is-gender-switching');

    window.setTimeout(function () {
      element.classList.remove('is-gender-switching');
    }, 340);
  }

  /* ==================== 收集图鉴：进度与视图 ==================== */
  function getCharacterPortrait(character) {
    return GALLERY_PORTRAITS[character.id] || character.avatar || '';
  }

  function getCharacterCollectionStats(character, spectator) {
    const endings = EndingManager.getEndingsForCharacter(character.id);
    const cgs = window.MemoryCGManager
      ? MemoryCGManager.getCharacterCGs(character.id)
      : [];
    const diaryTotal = window.DiaryManager
      ? DiaryManager.getCharacterCount(character.id)
      : 0;

    // 非当前攻略视角：不读取真实解锁，也不触发日记解锁检查
    const endingUnlocked = spectator
      ? 0
      : endings.filter(function (ending) {
          return EndingManager.isUnlocked(ending.id);
        }).length;
    const cgUnlocked = spectator
      ? 0
      : cgs.filter(function (cg) {
          return cg.unlocked;
        }).length;
    const diaryUnlocked =
      spectator || !window.DiaryManager
        ? 0
        : DiaryManager.getUnlockedCount(character.id);

    const total = endings.length + cgs.length + diaryTotal;
    const unlocked = endingUnlocked + cgUnlocked + diaryUnlocked;

    return {
      character: character,
      endingTotal: endings.length,
      endingUnlocked: endingUnlocked,
      cgTotal: cgs.length,
      cgUnlocked: cgUnlocked,
      diaryTotal: diaryTotal,
      diaryUnlocked: diaryUnlocked,
      total: total,
      unlocked: unlocked,
      percent: total ? Math.round((unlocked / total) * 100) : 0
    };
  }

  function getCollectionStats(characters, spectator) {
    const list = Array.isArray(characters) ? characters : (currentTargetList || []);
    const perCharacter = list.map(function (character) {
      return getCharacterCollectionStats(character, spectator);
    });
    const summary = perCharacter.reduce(
      function (acc, item) {
        acc.total += item.total;
        acc.unlocked += item.unlocked;
        return acc;
      },
      { total: 0, unlocked: 0 }
    );

    return {
      perCharacter: perCharacter,
      total: summary.total,
      unlocked: summary.unlocked,
      percent: summary.total
        ? Math.round((summary.unlocked / summary.total) * 100)
        : 0,
      complete: summary.total > 0 && summary.unlocked >= summary.total
    };
  }

  function renderCollectionOverview(stats) {
    if (!collectionOverview) return;

    const hasTargets = Boolean(playerGender && stats.perCharacter.length);
    collectionOverview.hidden = !hasTargets;
    if (!hasTargets) return;

    if (collectionTotalPercent) {
      collectionTotalPercent.textContent = stats.percent + '%';
    }
    if (collectionTotalCount) {
      collectionTotalCount.textContent = stats.unlocked + ' / ' + stats.total;
    }
    if (collectionTotalFill) {
      collectionTotalFill.style.width = stats.percent + '%';
    }
    if (collectionBadge) {
      collectionBadge.hidden = !stats.complete;
    }
    collectionOverview.classList.toggle('is-complete', stats.complete);
  }

  function syncGalleryView() {
    const isCollection = activeGalleryView === 'collection';
    const isDashboard = activeGalleryView === 'dashboard';

    if (galleryCharactersView) galleryCharactersView.hidden = isCollection || isDashboard;
    if (galleryCollectionView) galleryCollectionView.hidden = !isCollection;
    if (galleryDashboardView) galleryDashboardView.hidden = !isDashboard;

    Array.prototype.forEach.call(
      document.querySelectorAll('[data-gallery-view]'),
      function (tab) {
        const active = tab.dataset.galleryView === activeGalleryView;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    );

    if (galleryTitle) {
      galleryTitle.textContent = isDashboard
        ? '数据看板'
        : isCollection
          ? '收集图鉴'
          : '角色图鉴';
    }
  }

  function syncCollectionTabs() {
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-collection-tab]'),
      function (tab) {
        const active = tab.dataset.collectionTab === activeCollectionTab;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    );
  }

  function renderCollectionProgressList(stats) {
    if (!collectionProgressList) return;

    if (!stats.perCharacter.length) {
      collectionProgressList.innerHTML = '';
      return;
    }

    collectionProgressList.innerHTML = stats.perCharacter
      .map(function (item) {
        const character = item.character;
        const name = AppUtils.escapeHTML(character.name || '未命名');
        const avatar = AppUtils.escapeHTML(getCharacterPortrait(character));

        return (
          '<article class="collection-progress-card" data-collection-character="' + AppUtils.escapeHTML(character.id) + '">' +
            '<span class="collection-progress-avatar">' +
              (avatar ? '<img src="' + avatar + '" alt="' + name + '头像" loading="lazy" />' : '') +
            '</span>' +
            '<div class="collection-progress-body">' +
              '<div class="collection-progress-head">' +
                '<strong>' + name + '</strong>' +
                '<span>' + item.percent + '%</span>' +
              '</div>' +
              '<div class="collection-progress-track"><span style="width:' + item.percent + '%"></span></div>' +
              '<small>结局 ' + item.endingUnlocked + '/' + item.endingTotal +
                ' · 回忆CG ' + item.cgUnlocked + '/' + item.cgTotal +
                ' · 日记 ' + item.diaryUnlocked + '/' + item.diaryTotal +
              '</small>' +
            '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function buildCollectionSectionHead(character, stats, metaText) {
    const name = AppUtils.escapeHTML(character.name || '未命名');
    const avatar = AppUtils.escapeHTML(getCharacterPortrait(character));

    return (
      '<header class="collection-section-head">' +
        '<span class="collection-section-avatar">' +
          (avatar ? '<img src="' + avatar + '" alt="' + name + '头像" loading="lazy" />' : '') +
        '</span>' +
        '<div class="collection-section-copy">' +
          '<h3>' + name + '</h3>' +
          '<p>' + metaText + ' · 综合收集 ' + stats.percent + '%</p>' +
        '</div>' +
        '<span class="collection-section-percent">' + stats.percent + '%</span>' +
      '</header>'
    );
  }

  function renderCollectionEndings(characters, spectator) {
    return characters
      .map(function (character) {
        const stats = getCharacterCollectionStats(character, spectator);
        const endings = EndingManager.getEndingsForCharacter(character.id);

        const entries = endings
          .map(function (ending) {
            const unlocked = spectator ? false : EndingManager.isUnlocked(ending.id);
            const isPerfect = ending.type === 'PERFECT';

            return (
              '<button class="ending-entry collection-ending-entry' +
                (unlocked ? ' is-unlocked' : '') +
                (isPerfect ? ' ending-entry--perfect' : '') +
                '" type="button"' +
                (unlocked
                  ? ' data-collection-ending-id="' + AppUtils.escapeHTML(ending.id) + '"'
                  : ' disabled') +
                '>' +
                '<span class="ending-type">' + AppUtils.escapeHTML(ending.type) + '</span>' +
                '<span class="ending-name">' +
                  (unlocked ? AppUtils.escapeHTML(ending.title) : '???') +
                '</span>' +
              '</button>'
            );
          })
          .join('');

        return (
          '<section class="collection-section">' +
            buildCollectionSectionHead(
              character,
              stats,
              '结局 ' + stats.endingUnlocked + ' / ' + stats.endingTotal
            ) +
            '<div class="collection-ending-grid">' + entries + '</div>' +
          '</section>'
        );
      })
      .join('');
  }

  function renderCollectionCGs(characters, spectator) {
    return characters
      .map(function (character) {
        const stats = getCharacterCollectionStats(character, spectator);
        const cgs = window.MemoryCGManager
          ? MemoryCGManager.getCharacterCGs(character.id)
          : [];

        const cards = cgs
          .map(function (cg) {
            const typeName = AppUtils.escapeHTML(cg.typeName || '回忆 CG');
            const unlocked = spectator ? false : cg.unlocked;

            if (unlocked) {
              const background = AppUtils.escapeHTML(cg.background || '');
              const avatar = AppUtils.escapeHTML(
                cg.avatar || getCharacterPortrait(character)
              );
              const characterName = AppUtils.escapeHTML(
                cg.characterName || character.name || ''
              );

              return (
                '<button class="memory-cg-card is-unlocked" type="button" data-memory-cg-id="' + AppUtils.escapeHTML(cg.id) + '">' +
                  '<span class="memory-cg-visual" style="background-image:url(\'' + background + '\')">' +
                    (avatar
                      ? '<img class="memory-cg-avatar" src="' + avatar + '" alt="' + characterName + '立绘" loading="lazy" />'
                      : '') +
                    '<span class="memory-cg-type">' + typeName + '</span>' +
                    '<span class="memory-cg-zoom" aria-hidden="true">放大</span>' +
                  '</span>' +
                  '<span class="memory-cg-copy">' +
                    '<strong>' + AppUtils.escapeHTML(cg.title || '未命名回忆') + '</strong>' +
                    '<small>' + typeName + '</small>' +
                  '</span>' +
                '</button>'
              );
            }

            return (
              '<div class="memory-cg-card is-locked">' +
                '<span class="memory-cg-visual">' +
                  '<span class="memory-cg-lock">???</span>' +
                '</span>' +
                '<span class="memory-cg-copy">' +
                  '<strong>???</strong>' +
                  '<small>' + typeName + ' · 未解锁</small>' +
                '</span>' +
              '</div>'
            );
          })
          .join('');

        return (
          '<section class="collection-section">' +
            buildCollectionSectionHead(
              character,
              stats,
              '回忆CG ' + stats.cgUnlocked + ' / ' + stats.cgTotal
            ) +
            '<div class="memory-cg-grid">' + cards + '</div>' +
          '</section>'
        );
      })
      .join('');
  }

  function ensureCollectionDiaryCharacter(characters) {
    const list = Array.isArray(characters) ? characters : getGalleryDisplayList();
    if (!list.length) return null;

    const found = list.find(function (character) {
      return character.id === activeCollectionDiaryId;
    });

    if (found) return found;

    activeCollectionDiaryId = list[0].id;
    return list[0];
  }

  function renderCollectionDiary(characters, spectator) {
    if (!window.DiaryManager) {
      return '<p class="character-detail-note">日记数据暂时不可用。</p>';
    }

    const list = Array.isArray(characters) ? characters : getGalleryDisplayList();
    const character = ensureCollectionDiaryCharacter(list);
    if (!character) return '';

    const chips = list
      .map(function (item) {
        const active = item.id === character.id;
        const stats = getCharacterCollectionStats(item, spectator);

        return (
          '<button class="collection-diary-chip' + (active ? ' is-active' : '') + '" type="button"' +
            ' data-collection-diary-character="' + AppUtils.escapeHTML(item.id) + '"' +
            ' role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' +
            '<span>' + AppUtils.escapeHTML(item.name || '未命名') + '</span>' +
            '<small>' + stats.diaryUnlocked + '/' + stats.diaryTotal + '</small>' +
          '</button>'
        );
      })
      .join('');

    const avatar = AppUtils.escapeHTML(getCharacterPortrait(character));
    const diaryTotal = DiaryManager.getCharacterCount(character.id);

    // 非当前攻略视角：只显示锁定占位，不读取真实日记内容
    if (spectator) {
      const lockedEntries = [];
      for (let index = 0; index < diaryTotal; index += 1) {
        lockedEntries.push(
          '<article class="diary-entry is-locked">' +
            '<div class="diary-entry-head">' +
              '<span class="diary-date">???</span>' +
              '<span class="diary-title">???</span>' +
              '<span class="diary-status is-locked">未解锁</span>' +
            '</div>' +
            '<p class="diary-locked-note">该角色不在当前攻略视角，切换回你的视角后可查看对应日记。</p>' +
          '</article>'
        );
      }

      return (
        '<div class="collection-diary-chips" role="tablist" aria-label="按角色查看心动日记">' + chips + '</div>' +
        '<div class="collection-diary-head">' +
          '<span class="collection-section-avatar">' +
            (avatar ? '<img src="' + avatar + '" alt="" loading="lazy" />' : '') +
          '</span>' +
          '<div class="collection-section-copy">' +
            '<h3>' + AppUtils.escapeHTML(character.name || '未命名') + ' 的心动日记</h3>' +
            '<p>已解锁 0 / ' + diaryTotal + ' · 综合收集 0%</p>' +
          '</div>' +
          '<span class="diary-day-badge">仅档案</span>' +
        '</div>' +
        '<div class="diary-list collection-diary-list">' + lockedEntries.join('') + '</div>'
      );
    }

    const diaries = DiaryManager.getCharacterDiaries(character.id);
    const unlockedCount = diaries.filter(function (diary) {
      return diary.unlocked;
    }).length;
    const currentDay = DiaryManager.getCurrentDay();

    return (
      '<div class="collection-diary-chips" role="tablist" aria-label="按角色查看心动日记">' + chips + '</div>' +
      '<div class="collection-diary-head">' +
        '<span class="collection-section-avatar">' +
          (avatar ? '<img src="' + avatar + '" alt="" loading="lazy" />' : '') +
        '</span>' +
        '<div class="collection-section-copy">' +
          '<h3>' + AppUtils.escapeHTML(character.name || '未命名') + ' 的心动日记</h3>' +
          '<p>已解锁 ' + unlockedCount + ' / ' + diaries.length +
            ' · 综合收集 ' + getCharacterCollectionStats(character, false).percent + '%</p>' +
        '</div>' +
        '<span class="diary-day-badge">第 ' + currentDay + ' 天</span>' +
      '</div>' +
      '<div class="diary-list collection-diary-list">' + buildDiaryEntries(diaries) + '</div>'
    );
  }

  function renderCollectionView() {
    const characters = getGalleryDisplayList();
    const spectator = isGallerySpectator();
    const stats = getCollectionStats(characters, spectator);

    renderCollectionOverview(stats);
    renderCollectionProgressList(stats);
    syncCollectionTabs();

    if (!collectionPanel) return;

    if (!playerGender || !characters.length) {
      collectionPanel.innerHTML =
        '<div class="gallery-empty collection-empty">' +
          '<span class="empty-mark" aria-hidden="true">♡</span>' +
          '<p>请先开始游戏创建角色</p>' +
          '<button class="btn btn--primary" type="button" data-nav="create">去创建角色</button>' +
        '</div>';
      return;
    }

    if (activeCollectionTab === 'cg') {
      collectionPanel.innerHTML = renderCollectionCGs(characters, spectator);
      return;
    }

    if (activeCollectionTab === 'diary') {
      collectionPanel.innerHTML = renderCollectionDiary(characters, spectator);
      return;
    }

    collectionPanel.innerHTML = renderCollectionEndings(characters, spectator);
  }

  async function refreshCollectionView() {
    if (window.DiaryManager) await DiaryManager.ensureLoaded();
    if (window.MemoryCGManager) await MemoryCGManager.ensureLoaded();

    if (activeGalleryView !== 'collection') {
      renderCollectionOverview(
        getCollectionStats(getGalleryDisplayList(), isGallerySpectator())
      );
      return;
    }

    renderCollectionView();
  }

  function switchGalleryView(view) {
    const nextView =
      view === 'collection'
        ? 'collection'
        : view === 'dashboard'
          ? 'dashboard'
          : 'characters';
    if (activeGalleryView === nextView) return;

    activeGalleryView = nextView;
    syncGalleryView();
    updateGallerySubtitle();

    if (nextView === 'dashboard') {
      if (window.GalleryDashboard) {
        GalleryDashboard.render({
          gender: galleryGenderView,
          spectator: isGallerySpectator(),
          sync: true
        });
      }
      return;
    }

    if (nextView === 'collection') {
      if (collectionPanel) {
        collectionPanel.innerHTML = '<p class="collection-loading">正在整理收集进度…</p>';
      }
      refreshCollectionView();
    }
  }

  function switchCollectionTab(tabName) {
    activeCollectionTab =
      tabName === 'cg' || tabName === 'diary' ? tabName : 'endings';
    syncCollectionTabs();
    renderCollectionView();
  }

  function switchGalleryGender(gender) {
    const nextGender = gender === 'male' ? 'male' : 'female';
    if (galleryGenderView === nextGender) return;

    stopCharacterVoice();
    galleryGenderView = nextGender;
    syncGalleryGenderTabs();
    updateGallerySubtitle();

    if (activeGalleryView === 'dashboard') {
      if (window.GalleryDashboard) {
        GalleryDashboard.render({
          gender: galleryGenderView,
          spectator: isGallerySpectator(),
          sync: false
        });
      }
      animateGalleryArea(galleryDashboardView);
      return;
    }

    if (!playerGender) {
      animateGalleryArea(
        activeGalleryView === 'characters' ? galleryGrid : galleryCollectionView
      );
      return;
    }

    if (activeGalleryView === 'collection') {
      renderCollectionView();
      animateGalleryArea(galleryCollectionView);
      return;
    }

    renderCharacterCards();
    renderCollectionOverview(
      getCollectionStats(getGalleryDisplayList(), isGallerySpectator())
    );
    animateGalleryArea(galleryGrid);
  }

  async function updateGallery() {
    updateGalleryPlayer();

    // 默认选中当前玩家对应的嘉宾性别（男玩家默认女嘉宾，反之亦然）
    galleryGenderView = getPlayerGuestGender() || 'female';
    syncGalleryGenderTabs();

    activeGalleryView = 'characters';
    syncGalleryView();

    if (!playerGender) {
      updateGallerySubtitle();
      galleryEmpty.hidden = false;
      galleryGrid.innerHTML = '';
      if (collectionOverview) collectionOverview.hidden = true;
      if (collectionProgressList) collectionProgressList.innerHTML = '';
      if (collectionPanel) collectionPanel.innerHTML = '';
      return;
    }

    galleryEmpty.hidden = true;
    updateGallerySubtitle();

    if (window.DiaryManager) await DiaryManager.ensureLoaded();
    if (window.MemoryCGManager) await MemoryCGManager.ensureLoaded();

    renderCharacterCards();
    renderCollectionOverview(
      getCollectionStats(getGalleryDisplayList(), isGallerySpectator())
    );
  }

  /* 图鉴语音播放：读取 assets/audio/voice 下的本地音频，同一时间仅播放一段 */
  const CHARACTER_VOICE_FILES = {
    jiangling: 'jiang_ling_card.mp3',
    linwanhe: 'lin_wanhe_card.mp3',
    chuzhao: 'chu_zhao_card.mp3',
    bailing: 'bai_ling_card.mp3',
    zhangbiao: 'zhang_biao_card.mp3',
    wangpengxiang: 'wang_pengxiang_card.mp3',
    lihonglin: 'li_honglin_card.mp3',
    liangzhijie: 'liang_zhijie_card.mp3'
  };
  const CHARACTER_VOICE_BASE = 'assets/audio/voice/';

  let voiceCard = null;
  let voiceAudio = null;
  let voiceToken = 0;
  // 角色语音可用性：checking / available / missing
  const voiceAvailability = Object.create(null);
  // 持有预检 Audio 引用，避免加载完成前被回收
  const voiceProbes = [];

  function getCharacterVoiceSrc(characterId) {
    if (!characterId) return '';
    const fileName = CHARACTER_VOICE_FILES[characterId];
    return fileName ? CHARACTER_VOICE_BASE + fileName : '';
  }

  function hideVoiceButton(characterId) {
    if (!characterId || !galleryGrid) return;
    const card = galleryGrid.querySelector(
      '.char-card[data-character-id="' + characterId + '"]'
    );
    if (!card) return;
    const button = card.querySelector('.char-voice-indicator');
    if (button) button.remove();
  }

  /**
   * 预检角色语音文件是否存在；缺失时自动隐藏对应卡片的语音按钮
   */
  function probeCharacterVoice(characterId) {
    const known = voiceAvailability[characterId];
    if (known) return known;

    const fileName = CHARACTER_VOICE_FILES[characterId];
    if (!fileName) {
      voiceAvailability[characterId] = 'missing';
      return 'missing';
    }

    voiceAvailability[characterId] = 'checking';

    try {
      const probe = new Audio();
      probe.preload = 'metadata';
      voiceProbes.push(probe);
      let settled = false;

      const finish = function (status) {
        if (settled) return;
        settled = true;
        voiceAvailability[characterId] = status;

        const index = voiceProbes.indexOf(probe);
        if (index !== -1) {
          voiceProbes.splice(index, 1);
        }

        if (status === 'missing') {
          hideVoiceButton(characterId);
        }
      };

      probe.addEventListener('loadedmetadata', function () {
        finish('available');
      });
      probe.addEventListener('canplaythrough', function () {
        finish('available');
      });
      probe.addEventListener('error', function () {
        finish('missing');
      });

      probe.src = CHARACTER_VOICE_BASE + fileName;
      probe.load();
    } catch (error) {
      voiceAvailability[characterId] = 'missing';
      hideVoiceButton(characterId);
    }

    return voiceAvailability[characterId];
  }

  function ensureVoiceAvailability() {
    if (!appSettings.soundEnabled) return;
    Object.keys(CHARACTER_VOICE_FILES).forEach(probeCharacterVoice);
  }

  function clearVoiceCard(card, token) {
    if (token !== voiceToken) return;
    if (card) card.classList.remove('is-speaking');
    if (voiceCard === card) voiceCard = null;
    voiceAudio = null;
  }

  function stopCharacterVoice() {
    voiceToken += 1;
    if (voiceAudio) {
      try {
        voiceAudio.pause();
        voiceAudio.currentTime = 0;
      } catch (error) {
        // 忽略音频停止异常
      }
      voiceAudio = null;
    }
    if (voiceCard) {
      voiceCard.classList.remove('is-speaking');
    }
    voiceCard = null;
  }

  function handleCharacterVoice(card) {
    if (!card) return;

    if (!appSettings.soundEnabled) {
      return;
    }

    const characterId = card.dataset.characterId;
    const src = getCharacterVoiceSrc(characterId);
    if (!src || voiceAvailability[characterId] === 'missing') return;

    // 再次点击同一张卡片：停止播放
    if (voiceCard === card) {
      stopCharacterVoice();
      return;
    }

    // 切换角色前先停止上一段，保证同一时间只有一段语音
    stopCharacterVoice();

    const token = voiceToken;
    let audio = null;

    try {
      audio = new Audio(src);
    } catch (error) {
      return;
    }

    audio.addEventListener('ended', function () {
      clearVoiceCard(card, token);
    });
    // 音频缺失或解码失败：隐藏该角色语音按钮并恢复卡片状态
    audio.addEventListener('error', function () {
      voiceAvailability[characterId] = 'missing';
      hideVoiceButton(characterId);
      clearVoiceCard(card, token);
    });

    voiceCard = card;
    voiceAudio = audio;
    card.classList.add('is-speaking');

    const playResult = audio.play();
    if (playResult && typeof playResult.catch === 'function') {
      playResult.catch(function () {
        clearVoiceCard(card, token);
      });
    }
  }

  /* 图鉴头像统一使用角色普通表情立绘，避免继续显示占位图 */
  const GALLERY_PORTRAITS = {
    jiangling: 'assets/avatar/jiangling_normal.png',
    linwanhe: 'assets/avatar/linwanhe_normal.png',
    chuzhao: 'assets/avatar/chuzhao_normal.png',
    bailing: 'assets/avatar/bailing_normal.png',
    zhangbiao: 'assets/avatar/zhangbiao_normal.png',
    wangpengxiang: 'assets/avatar/wangpengxiang_normal.png',
    lihonglin: 'assets/avatar/lihonglin_normal.png',
    liangzhijie: 'assets/avatar/liangzhijie_normal.png'
  };

  /**
   * 根据当前性别视角渲染角色卡片
   */
  function renderCharacterCards() {
    stopCharacterVoice();
    ensureVoiceAvailability();

    const characters = getGalleryDisplayList();
    const spectator = isGallerySpectator();

    const cards = characters.map(function (character) {
      const name = AppUtils.escapeHTML(character.name || '未命名');
      const description = AppUtils.escapeHTML(character.description || '');
      const personality = AppUtils.escapeHTML(character.personality || '');
      const characterId = AppUtils.escapeHTML(character.id || '');
      const avatar = AppUtils.escapeHTML(
        GALLERY_PORTRAITS[character.id] || character.avatar || ''
      );

      // 全部 8 位角色均可显示语音按钮；音效关闭或文件缺失时隐藏
      const hasVoiceFile = Boolean(CHARACTER_VOICE_FILES[character.id]);
      const showVoiceButton =
        appSettings.soundEnabled &&
        hasVoiceFile &&
        voiceAvailability[character.id] !== 'missing';
      const voiceButton = showVoiceButton
        ? '<button class="char-voice-indicator" type="button" aria-label="播放角色语音" data-character-voice="' + characterId + '">' +
            '<svg viewBox="0 0 24 24" focusable="false">' +
              '<path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"></path>' +
              '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path>' +
            '</svg>' +
          '</button>'
        : '';

      // 好感度无上下限；进度条仅按 0-100 做可视化填充
      const favorability = spectator
        ? 0
        : (Number(FavorManager.getFavor(character.id)) || 0);
      const favorFill = Math.max(0, Math.min(100, favorability));

      const endings = EndingManager.getEndingsForCharacter(character.id);
      let unlockedEndingCount = 0;
      const collectionStats = getCharacterCollectionStats(character, spectator);

      const endingEntries = endings
        .map(function (ending) {
          const unlocked = spectator ? false : EndingManager.isUnlocked(ending.id);
          if (unlocked) unlockedEndingCount += 1;
          const isPerfect = ending.type === 'PERFECT';

          return (
            '<button class="ending-entry' +
              (unlocked ? ' is-unlocked' : '') +
              (isPerfect ? ' ending-entry--perfect' : '') +
              '" type="button"' +
              ' data-ending-type="' + AppUtils.escapeHTML(ending.type) + '"' +
              (unlocked ? ' data-ending-id="' + AppUtils.escapeHTML(ending.id) + '"' : ' disabled') +
              '>' +
              '<span class="ending-type">' + AppUtils.escapeHTML(ending.type) + '</span>' +
              '<span class="ending-name">' +
                (unlocked ? AppUtils.escapeHTML(ending.title) : '???') +
              '</span>' +
            '</button>'
          );
        })
        .join('');

      return (
        '<article class="char-card" data-character-id="' + characterId + '">' +
          '<div class="char-portrait">' +
            (avatar
              ? '<img src="' + avatar + '" alt="' + name + '立绘" loading="lazy" onerror="this.classList.add(\'is-broken\')" />'
              : '') +
            voiceButton +
          '</div>' +
          '<div class="char-body">' +
            '<div class="char-heading">' +
              '<h3 class="char-name">' + name + '</h3>' +
              '<span class="char-personality">' + personality + '</span>' +
            '</div>' +
            '<p class="char-desc">' + description + '</p>' +
            '<div class="char-meta">' +
              '<div class="favor">' +
                '<div class="favor-label"><span>好感度</span><span>' + favorability + '</span></div>' +
                '<div class="favor-track"><div class="favor-fill" style="width: ' + favorFill + '%"></div></div>' +
              '</div>' +
              '<div class="char-endings">' +
                '<div class="char-endings-head"><span>结局收集</span><span>' +
                  unlockedEndingCount + ' / ' + endings.length +
                '</span></div>' +
                endingEntries +
              '</div>' +
            '</div>' +
            '<div class="char-collection">' +
              '<div class="char-collection-head"><span>综合收集</span><strong>' +
                collectionStats.percent + '%' +
              '</strong></div>' +
              '<div class="char-collection-track"><span style="width:' +
                collectionStats.percent + '%"></span></div>' +
            '</div>' +
            '<button class="char-detail-btn" type="button" data-character-detail="' + characterId + '">' +
              (spectator ? '查看人物档案' : '人物档案 · 回忆收集 · 心动日记') +
              ' <span aria-hidden="true">›</span>' +
            '</button>' +
          '</div>' +
        '</article>'
      );
    });

    galleryGrid.innerHTML = cards.join('');
  }

  /* ==================== 对话辅助：自动播放 / 已读快进 / 回溯 ==================== */
  function loadReadNodes() {
    try {
      const raw = window.KCSJStore.get(READ_NODES_STORAGE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        readNodeSet = new Set(
          list.filter(function (id) { return typeof id === 'string'; })
        );
      }
    } catch (error) {
      console.warn('[对话辅助] 读取已读记录失败：', error);
    }
  }

  function persistReadNodes() {
    try {
      let list = Array.from(readNodeSet);
      if (list.length > READ_NODE_LIMIT) {
        list = list.slice(-READ_NODE_LIMIT);
        readNodeSet = new Set(list);
      }
      window.KCSJStore.set(READ_NODES_STORAGE_KEY, JSON.stringify(list));
    } catch (error) {
      console.warn('[对话辅助] 保存已读记录失败：', error);
    }
  }

  function markNodeRead(nodeId) {
    if (!nodeId || readNodeSet.has(nodeId)) return;
    readNodeSet.add(nodeId);
    persistReadNodes();
  }

  function isGameScreenActive() {
    return Boolean(screens.game && screens.game.classList.contains('is-active'));
  }

  function isDialogueTyping() {
    return Boolean(dialogueText && dialogueText.classList.contains('is-typing'));
  }

  function isDialogueBlocked() {
    if (!isGameScreenActive() || !dialogueBox) return true;
    if (dialogueOptions && !dialogueOptions.hidden) return true;
    if (favorStage && !favorStage.hidden) return true;
    if (endingStage && !endingStage.hidden) return true;
    if (dialogueHistory && !dialogueHistory.hidden) return true;
    if (gameMenuPanel && !gameMenuPanel.hidden) return true;
    if (saveModal && !saveModal.hidden) return true;
    if (endingDetail && !endingDetail.hidden) return true;
    return false;
  }

  function getDialogueSnapshot() {
    return {
      nodeId:
        window.GameCore && GameCore.getCurrentNodeId
          ? GameCore.getCurrentNodeId()
          : '',
      typing: isDialogueTyping(),
      speaker: dialogueSpeaker ? dialogueSpeaker.textContent.trim() : '',
      content: dialogueContent ? dialogueContent.textContent.trim() : ''
    };
  }

  function captureDialogue(snapshot) {
    if (!snapshot || !snapshot.nodeId || snapshot.typing || !snapshot.content) {
      return;
    }
    if (favorStage && !favorStage.hidden) return;
    if (endingStage && !endingStage.hidden) return;

    const key = snapshot.nodeId + '|' + snapshot.content;
    if (key === lastHistoryKey) return;

    lastHistoryKey = key;
    historyEntries.push({
      speaker: snapshot.speaker || '旁白',
      content: snapshot.content
    });

    if (historyEntries.length > HISTORY_LIMIT * 2) {
      historyEntries = historyEntries.slice(-HISTORY_LIMIT * 2);
    }

    if (dialogueHistory && !dialogueHistory.hidden) {
      renderDialogueHistory(false);
    }
  }

  function renderDialogueHistory(scrollToBottom) {
    if (!dialogueHistoryList) return;

    const items = historyEntries.slice(-HISTORY_LIMIT);
    if (!items.length) {
      dialogueHistoryList.innerHTML =
        '<p class="dialogue-history-empty">还没有对话记录</p>';
      return;
    }

    dialogueHistoryList.innerHTML = items
      .map(function (item) {
        return (
          '<article class="dialogue-history-item">' +
            '<span class="dialogue-history-speaker">' +
              AppUtils.escapeHTML(item.speaker) +
            '</span>' +
            '<p class="dialogue-history-text">' +
              AppUtils.escapeHTML(item.content) +
            '</p>' +
          '</article>'
        );
      })
      .join('');

    if (scrollToBottom) {
      window.requestAnimationFrame(function () {
        dialogueHistoryList.scrollTop = dialogueHistoryList.scrollHeight;
      });
    }
  }

  function openDialogueHistory() {
    if (!dialogueHistory) return;
    stopFastForward();
    clearAutoTimer();
    renderDialogueHistory(true);
    dialogueHistory.hidden = false;
    if (dialogueHistoryClose) {
      window.requestAnimationFrame(function () {
        dialogueHistoryClose.focus();
      });
    }
  }

  function closeDialogueHistory() {
    if (dialogueHistory) dialogueHistory.hidden = true;
  }

  function getAutoDelay(text) {
    const config =
      AUTO_SPEED_CONFIG[appSettings.autoSpeed] || AUTO_SPEED_CONFIG.normal;
    const length = Array.from(String(text || '')).length;
    return Math.min(config.max, config.base + length * config.perChar);
  }

  function updateAutoButton() {
    if (!autoPlayBtn) return;
    autoPlayBtn.classList.toggle('is-active', autoPlayEnabled);
    autoPlayBtn.classList.toggle('is-paused', autoPlayEnabled && autoPausedByUser);
    autoPlayBtn.setAttribute('aria-pressed', String(autoPlayEnabled));
    if (dialogueBox) {
      dialogueBox.classList.toggle('is-auto', autoPlayEnabled);
    }
    const label = autoPlayBtn.querySelector('.dialogue-tool-label');
    if (label) {
      label.textContent = autoPausedByUser ? '继续' : '自动';
    }
  }

  function clearAutoTimer() {
    if (autoTimer !== null) {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function scheduleAutoAdvance(snapshot) {
    if (
      !autoPlayEnabled ||
      autoPausedByUser ||
      autoTimer !== null ||
      !snapshot ||
      !snapshot.nodeId
    ) {
      return;
    }

    const nodeId = snapshot.nodeId;
    const delay = getAutoDelay(snapshot.content);
    autoTimer = window.setTimeout(function () {
      autoTimer = null;
      if (!autoPlayEnabled || autoPausedByUser) return;
      if (GameCore.getCurrentNodeId() !== nodeId) return;
      if (isDialogueBlocked() || isDialogueTyping()) return;

      markNodeRead(nodeId);
      const result = GameCore.advance();
      if (result && result.message) {
        toast(result.message);
      }
    }, delay);
  }

  function toggleAutoPlay() {
    autoPlayEnabled = !autoPlayEnabled;
    autoPausedByUser = false;
    clearAutoTimer();
    updateAutoButton();
    toast(autoPlayEnabled ? '自动播放已开启' : '自动播放已关闭');
  }

  function startFastForward() {
    if (fastForwardActive) return;

    const nodeId = GameCore.getCurrentNodeId();
    if (!nodeId || isDialogueBlocked()) return;
    if (!readNodeSet.has(nodeId)) {
      toast('未读剧情无法快进');
      return;
    }

    fastForwardActive = true;
    clearAutoTimer();
    if (dialogueSkipBtn) dialogueSkipBtn.classList.add('is-active');
    fastForwardTimer = window.setInterval(fastForwardStep, 90);
    fastForwardStep();
  }

  function stopFastForward() {
    fastForwardActive = false;
    if (fastForwardTimer !== null) {
      window.clearInterval(fastForwardTimer);
      fastForwardTimer = null;
    }
    if (dialogueSkipBtn) dialogueSkipBtn.classList.remove('is-active');
  }

  function fastForwardStep() {
    if (!fastForwardActive) return;
    if (!isGameScreenActive() || isDialogueBlocked()) {
      stopFastForward();
      return;
    }

    const nodeId = GameCore.getCurrentNodeId();
    if (!nodeId) {
      stopFastForward();
      return;
    }

    if (!readNodeSet.has(nodeId)) {
      stopFastForward();
      toast('遇到未读剧情，快进已停止');
      return;
    }

    const snapshot = getDialogueSnapshot();
    if (snapshot.typing) {
      GameCore.advance();
      return;
    }

    captureDialogue(snapshot);
    const result = GameCore.advance();
    if (result && result.message) {
      toast(result.message);
    }
    if (
      result &&
      (result.awaitingChoice ||
        result.awaitingMessage ||
        result.awaitingActivity ||
        result.awaitingDate ||
        result.awaitingExclusiveDate ||
        result.awaitingGroup ||
        result.ended)
    ) {
      stopFastForward();
    }
  }

  function maybeAutoSave(snapshot) {
    if (!window.SaveManager || !PlayerManager.hasPlayer()) return;
    if (!isGameScreenActive() || !snapshot || !snapshot.nodeId) return;

    const chapterReasons = {
      prologue_01: '序章开始',
      ch1_01: '第一章开始',
      ch2_01: '第二章开始',
      ch3_01: '第三章开始',
      ch4_01: '第四章开始'
    };

    let reason = chapterReasons[snapshot.nodeId] || '';
    if (!reason && favorStage && !favorStage.hidden) {
      reason = '偏爱抉择前';
    }
    if (!reason && endingStage && !endingStage.hidden) {
      reason = '结局触发前';
    }
    if (!reason) return;

    const marker = snapshot.nodeId + '|' + reason;
    if (marker === lastAutoSaveMarker) return;
    lastAutoSaveMarker = marker;

    SaveManager.saveAuto(reason);
  }

  function handleDialogueTick() {
    const currentNodeId =
      window.GameCore && GameCore.getCurrentNodeId
        ? GameCore.getCurrentNodeId()
        : '';

    if (!isGameScreenActive()) {
      clearAutoTimer();
      stopFastForward();
      observedNodeId = currentNodeId || observedNodeId;
      return;
    }

    if (observedNodeId && currentNodeId && currentNodeId !== observedNodeId) {
      markNodeRead(observedNodeId);
      observedNodeId = currentNodeId;
      clearAutoTimer();
    } else if (!observedNodeId) {
      observedNodeId = currentNodeId;
    }

    const snapshot = getDialogueSnapshot();
    maybeAutoSave(snapshot);

    if (!snapshot.typing) {
      captureDialogue(snapshot);
    }

    if (fastForwardActive) return;

    if (isDialogueBlocked()) {
      clearAutoTimer();
      return;
    }

    if (autoPlayEnabled && !autoPausedByUser) {
      if (!snapshot.typing && autoTimer === null) {
        scheduleAutoAdvance(snapshot);
      }
    } else {
      clearAutoTimer();
    }
  }

  function initDialogueTools() {
    loadReadNodes();
    updateAutoButton();
    if (dialogueTicker === null) {
      dialogueTicker = window.setInterval(handleDialogueTick, 120);
    }
  }

  function resetDialogueSession() {
    historyEntries = [];
    lastHistoryKey = '';
    observedNodeId =
      window.GameCore && GameCore.getCurrentNodeId
        ? GameCore.getCurrentNodeId()
        : '';
    autoPlayEnabled = false;
    autoPausedByUser = false;
    lastAutoSaveMarker = '';
    clearAutoTimer();
    stopFastForward();
    updateAutoButton();
    if (dialogueHistory) dialogueHistory.hidden = true;
  }

  /* ==================== 游戏主界面 ==================== */
  /**
   * 预留剧情内心独白头像接口
   * @param {boolean} visible
   */
  function showMonologueAvatar(visible) {
    if (!dialogueMonologueAvatar || !dialogueMonologueAvatarImg) return;

    const avatar = PlayerManager.getPlayerAvatar();
    if (!avatar) {
      dialogueMonologueAvatar.hidden = true;
      return;
    }

    dialogueMonologueAvatarImg.src = avatar.avatar;
    dialogueMonologueAvatarImg.alt = (playerName || '玩家') + '头像';
    dialogueMonologueAvatar.hidden = !visible;
  }

  function updateGamePlayerBadge() {
    if (!gamePlayerBadge) return;

    if (!playerGender || !playerName) {
      if (gamePlayerAvatar) {
        gamePlayerAvatar.hidden = true;
        gamePlayerAvatar.removeAttribute('src');
      }
      if (gamePlayerBadgeText) {
        gamePlayerBadgeText.textContent = '旅人';
      } else {
        gamePlayerBadge.textContent = '旅人';
      }
      return;
    }

    const avatar = PlayerManager.getPlayerAvatar();
    if (gamePlayerAvatar) {
      if (avatar && avatar.avatar) {
        gamePlayerAvatar.src = avatar.avatar;
        gamePlayerAvatar.alt = playerName + '头像';
        gamePlayerAvatar.hidden = false;
      } else {
        gamePlayerAvatar.hidden = true;
        gamePlayerAvatar.removeAttribute('src');
      }
    }

    const text = playerName + ' · ' + (playerGender === 'male' ? '男生' : '女生');
    if (gamePlayerBadgeText) {
      gamePlayerBadgeText.textContent = text;
    } else {
      gamePlayerBadge.textContent = text;
    }
  }

  function setGameMenuOpen(open) {
    if (!gameMenuBtn || !gameMenuPanel) return;
    gameMenuPanel.hidden = !open;
    gameMenuBtn.setAttribute('aria-expanded', String(open));
  }

  function handleGameMenuAction(action) {
    if (window.FreeActivityManager && FreeActivityManager.isActive()) {
      toast('自由活动进行中，请先完成当前互动');
      return;
    }
    if (window.GameCore && GameCore.isGroupMode && GameCore.isGroupMode()) {
      toast('集体剧情进行中，请先完成当前互动');
      return;
    }

    // 返回主菜单
    if (action === 'home') {
      setGameMenuOpen(false);
      showScreen('menu');
      return;
    }

    // 约会邀约
    if (action === 'dates') {
      setGameMenuOpen(false);
      if (GameCore.isDateMode && GameCore.isDateMode()) {
        toast('这次约会还没有结束');
        return;
      }
      const result = DateManager.openHub({
        source: 'menu',
        returnNodeId: GameCore.getCurrentNodeId()
      });
      if (!result.ok) {
        toast(result.message);
      }
      return;
    }

    // 偏爱专属约会
    if (action === 'exclusive-dates') {
      setGameMenuOpen(false);
      if (GameCore.isDateMode && GameCore.isDateMode()) {
        toast('这次约会还没有结束');
        return;
      }
      const result = DateManager.openHub({
        mode: 'premium',
        source: 'menu',
        returnNodeId: GameCore.getCurrentNodeId()
      });
      if (!result.ok) {
        toast(result.message);
      }
      return;
    }

    // 每日心动短信
    if (action === 'messages') {
      setGameMenuOpen(false);
      if (window.MessageManager) {
        MessageManager.openDaily({ source: 'menu' });
      }
      return;
    }

    // 日常随机事件
    if (action === 'events') {
      setGameMenuOpen(false);
      if (window.DailyEventManager) {
        DailyEventManager.openRandom().then(function (result) {
          if (!result.ok) {
            toast(result.message);
          }
        });
      }
      return;
    }

    // 存档 / 读档：打开三档位面板
    if (action === 'save' || action === 'load') {
      setGameMenuOpen(false);
      openSaveModal(action);
    }
  }

  /* ==================== 每日心动短信 ==================== */
  function findMessageCharacter(roleId) {
    return (
      (window.currentTargetList || []).find(function (character) {
        return character.id === roleId;
      }) ||
      (window.allCharacters || []).find(function (character) {
        return character.id === roleId;
      }) ||
      null
    );
  }

  function createMessageAvatar(character, extraClass) {
    const wrap = document.createElement('span');
    wrap.className = (extraClass || 'message-avatar') + ' message-avatar--small';
    const image = document.createElement('img');
    image.alt = character ? character.name + '头像' : '';
    image.src = character ? character.avatar : '';
    wrap.appendChild(image);
    return wrap;
  }

  function createAnonymousAvatar(extraClass) {
    const wrap = document.createElement('span');
    wrap.className =
      (extraClass || 'message-avatar') +
      ' message-avatar--small message-avatar--anonymous';
    wrap.textContent = '?';
    wrap.setAttribute('aria-hidden', 'true');
    return wrap;
  }

  function renderMessageGuess(view) {
    const received = view.received;
    if (!received) return null;

    if (received.revealed) {
      if (view.guess && view.guess.correct) {
        const result = document.createElement('p');
        result.className = 'message-guess-result is-correct';
        result.textContent = '猜对了！心动 +3 · 身份已揭晓';
        return result;
      }
      return null;
    }

    const wrap = document.createElement('div');
    wrap.className = 'message-guess';

    const label = document.createElement('p');
    label.className = 'message-guess-label';
    label.textContent = view.canGuess
      ? '猜猜这条短信是谁发的？'
      : '今晚的猜测已经用过了';
    wrap.appendChild(label);

    const row = document.createElement('div');
    row.className = 'message-guess-row';

    (view.guessOptions.length ? view.guessOptions : view.recipients).forEach(
      function (option) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'message-guess-option';
        button.dataset.guessRole = option.id;
        button.disabled = !view.canGuess || option.revealed;

        if (option.revealed) {
          button.classList.add('is-revealed');
        }

        if (view.guess && view.guess.roleId === option.id) {
          button.classList.add(view.guess.correct ? 'is-correct' : 'is-wrong');
        }

        const character = findMessageCharacter(option.id) || option;
        button.appendChild(createMessageAvatar(character, 'message-guess-avatar'));

        const name = document.createElement('span');
        name.textContent = option.name;
        button.appendChild(name);

        row.appendChild(button);
      }
    );

    wrap.appendChild(row);

    if (view.guess) {
      const result = document.createElement('p');
      result.className =
        'message-guess-result' + (view.guess.correct ? ' is-correct' : '');
      result.textContent = view.guess.correct
        ? '猜对了！心动 +3 · 身份已揭晓'
        : '猜错了，今晚先保留这份匿名';
      wrap.appendChild(result);
    }

    return wrap;
  }

  function renderMessageReceived(view) {
    if (!messageReceived) return;

    messageReceived.innerHTML = '';
    const received = view.received;

    if (!received) {
      const empty = document.createElement('p');
      empty.className = 'message-empty';
      empty.textContent = '今晚的短信还在路上。';
      messageReceived.appendChild(empty);
      if (messageReceivedMeta) messageReceivedMeta.textContent = '今日来信';
      return;
    }

    const character = findMessageCharacter(received.roleId);
    if (messageReceivedMeta) {
      messageReceivedMeta.textContent = received.anonymous
        ? '来自 匿名嘉宾 · 身份待揭晓'
        : '来自 ' + received.displayName + ' · ' + (received.tierLabel || '心动短信');
    }

    const row = document.createElement('div');
    row.className = 'message-bubble-row message-bubble-row--left';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble message-bubble--received';

    const head = document.createElement('div');
    head.className = 'message-bubble-head';
    head.appendChild(
      received.anonymous
        ? createAnonymousAvatar('message-avatar')
        : createMessageAvatar(character, 'message-avatar')
    );

    const name = document.createElement('strong');
    name.textContent = received.displayName;
    head.appendChild(name);

    const tier = document.createElement('span');
    tier.className = 'message-tier';
    tier.textContent = received.anonymous ? '匿名来信' : received.tierLabel || '';
    head.appendChild(tier);

    const text = document.createElement('p');
    text.className = 'message-bubble-text';
    text.textContent = received.text;

    const foot = document.createElement('small');
    foot.className = 'message-bubble-foot';
    foot.textContent = received.anonymous
      ? '第 ' + received.day + ' 天 · 心动值 ???'
      : '第 ' + received.day + ' 天 · 心动值 ' + received.favor;

    bubble.appendChild(head);
    bubble.appendChild(text);
    bubble.appendChild(foot);
    row.appendChild(bubble);
    messageReceived.appendChild(row);

    const guess = renderMessageGuess(view);
    if (guess) {
      messageReceived.appendChild(guess);
    }
  }

  function renderMessageSent(view) {
    if (!messageSent || !messageComposer) return;

    if (!view.sent) {
      messageSent.hidden = true;
      messageSent.innerHTML = '';
      messageComposer.hidden = false;
      return;
    }

    messageSent.hidden = false;
    messageComposer.hidden = true;
    messageSent.innerHTML = '';

    const row = document.createElement('div');
    row.className = 'message-bubble-row message-bubble-row--right';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble message-bubble--sent';

    const head = document.createElement('div');
    head.className = 'message-bubble-head';
    const who = document.createElement('strong');
    who.textContent = '你 → ' + view.sent.characterName;
    head.appendChild(who);
    const gain = document.createElement('span');
    gain.className = 'message-favor';
    gain.textContent = '+' + view.sent.favor;
    head.appendChild(gain);

    const text = document.createElement('p');
    text.className = 'message-bubble-text';
    text.textContent = view.sent.text;

    const foot = document.createElement('small');
    foot.className = 'message-bubble-foot';
    foot.textContent = '第 ' + view.sent.day + ' 天 · 今日已发送';

    bubble.appendChild(head);
    bubble.appendChild(text);
    bubble.appendChild(foot);
    row.appendChild(bubble);
    messageSent.appendChild(row);
  }

  function renderMessageComposer(view) {
    if (!messageRecipients || !messageOptions || !messageSendBtn) return;

    if (!view.recipients.length || !view.sendOptions.length) {
      messageRecipients.innerHTML = '';
      messageOptions.innerHTML = '';
      messageSendBtn.disabled = true;
      return;
    }

    if (!view.recipients.some(function (item) { return item.id === messageSelectedRoleId; })) {
      messageSelectedRoleId = view.recipients[0].id;
    }
    if (!view.sendOptions.some(function (item) { return item.id === messageSelectedOptionId; })) {
      messageSelectedOptionId = view.sendOptions[0].id;
    }

    messageRecipients.innerHTML = '';
    view.recipients.forEach(function (recipient) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'message-recipient' + (recipient.id === messageSelectedRoleId ? ' is-selected' : '');
      button.dataset.messageRole = recipient.id;
      button.setAttribute('aria-pressed', String(recipient.id === messageSelectedRoleId));

      const character = findMessageCharacter(recipient.id);
      button.appendChild(createMessageAvatar(character, 'message-recipient-avatar'));

      const name = document.createElement('span');
      name.className = 'message-recipient-name';
      name.textContent = recipient.name;
      button.appendChild(name);

      const favor = document.createElement('span');
      favor.className = 'message-recipient-favor';
      favor.textContent = '好感 ' + recipient.favor;
      button.appendChild(favor);

      messageRecipients.appendChild(button);
    });

    messageOptions.innerHTML = '';
    view.sendOptions.forEach(function (option) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'message-option' + (option.id === messageSelectedOptionId ? ' is-selected' : '');
      button.dataset.messageOption = option.id;
      button.setAttribute('aria-pressed', String(option.id === messageSelectedOptionId));

      const copy = document.createElement('span');
      copy.className = 'message-option-copy';
      const label = document.createElement('strong');
      label.textContent = option.label;
      const text = document.createElement('small');
      text.textContent = option.text;
      copy.appendChild(label);
      copy.appendChild(text);

      const favor = document.createElement('span');
      favor.className = 'message-option-favor';
      favor.textContent = '+' + option.favor;

      button.appendChild(copy);
      button.appendChild(favor);
      messageOptions.appendChild(button);
    });

    updateMessageSendButton(view);
  }

  function updateMessageSendButton(view) {
    if (!messageSendBtn) return;

    const option = (view.sendOptions || []).find(function (item) {
      return item.id === messageSelectedOptionId;
    });

    messageSendBtn.disabled = !messageSelectedRoleId || !option || !view.canSend;
    messageSendBtn.textContent = option
      ? '发送心动短信 · +' + option.favor
      : '发送心动短信';
  }

  function renderMessageReply(view) {
    if (!messageReplySection) return;

    const received = view.received;
    if (!received) {
      messageReplySection.hidden = true;
      return;
    }

    messageReplySection.hidden = false;
    if (messageReplyStatus) {
      messageReplyStatus.textContent = view.reply ? '今日已回复' : '今日可回复 1 次';
    }

    if (messageReplyTarget) {
      messageReplyTarget.innerHTML = '';
      const target = view.replyTarget;
      if (target) {
        const inner = document.createElement('span');
        inner.className = 'message-reply-target-inner';
        inner.appendChild(
          target.anonymous
            ? createAnonymousAvatar('message-reply-avatar')
            : createMessageAvatar(findMessageCharacter(target.id), 'message-reply-avatar')
        );
        const copy = document.createElement('span');
        copy.className = 'message-reply-target-copy';
        copy.appendChild(document.createTextNode('回复：'));
        const name = document.createElement('strong');
        name.textContent = target.name;
        copy.appendChild(name);
        inner.appendChild(copy);
        messageReplyTarget.appendChild(inner);
      }
    }

    if (!messageReplyWrap || !messageReplyComposer) return;

    if (view.reply) {
      messageReplyWrap.hidden = false;
      messageReplyComposer.hidden = true;
      messageReplyWrap.innerHTML = '';

      const target = view.replyTarget || { name: '匿名嘉宾', anonymous: true };

      const rightRow = document.createElement('div');
      rightRow.className = 'message-bubble-row message-bubble-row--right';
      const rightBubble = document.createElement('div');
      rightBubble.className = 'message-bubble message-bubble--sent';
      const rightHead = document.createElement('div');
      rightHead.className = 'message-bubble-head';
      const rightWho = document.createElement('strong');
      rightWho.textContent = '你 → ' + target.name;
      rightHead.appendChild(rightWho);
      const rightGain = document.createElement('span');
      rightGain.className = 'message-favor';
      rightGain.textContent = '+' + view.reply.favor;
      rightHead.appendChild(rightGain);
      const rightText = document.createElement('p');
      rightText.className = 'message-bubble-text';
      rightText.textContent = view.reply.text;
      const rightFoot = document.createElement('small');
      rightFoot.className = 'message-bubble-foot';
      rightFoot.textContent = '第 ' + view.reply.day + ' 天 · 回复已送达';
      rightBubble.appendChild(rightHead);
      rightBubble.appendChild(rightText);
      rightBubble.appendChild(rightFoot);
      rightRow.appendChild(rightBubble);
      messageReplyWrap.appendChild(rightRow);

      const leftRow = document.createElement('div');
      leftRow.className = 'message-bubble-row message-bubble-row--left';
      const leftBubble = document.createElement('div');
      leftBubble.className = 'message-bubble message-bubble--received';
      const leftHead = document.createElement('div');
      leftHead.className = 'message-bubble-head';
      leftHead.appendChild(
        target.anonymous
          ? createAnonymousAvatar('message-avatar')
          : createMessageAvatar(findMessageCharacter(target.id), 'message-avatar')
      );
      const leftWho = document.createElement('strong');
      leftWho.textContent = target.name;
      leftHead.appendChild(leftWho);
      const leftTier = document.createElement('span');
      leftTier.className = 'message-tier';
      leftTier.textContent = '对方的回复';
      leftHead.appendChild(leftTier);
      const leftText = document.createElement('p');
      leftText.className = 'message-bubble-text';
      leftText.textContent = view.reply.feedback;
      const leftFoot = document.createElement('small');
      leftFoot.className = 'message-bubble-foot';
      leftFoot.textContent = '第 ' + view.reply.day + ' 天 · 心动值 +' + view.reply.favor;
      leftBubble.appendChild(leftHead);
      leftBubble.appendChild(leftText);
      leftBubble.appendChild(leftFoot);
      leftRow.appendChild(leftBubble);
      messageReplyWrap.appendChild(leftRow);
      return;
    }

    messageReplyWrap.hidden = true;
    messageReplyWrap.innerHTML = '';
    messageReplyComposer.hidden = false;

    if (!view.replyOptions.length || !messageReplyOptions) {
      messageReplyOptions.innerHTML = '';
      if (messageReplyBtn) {
        messageReplyBtn.disabled = true;
        messageReplyBtn.textContent = '回复心动短信';
      }
      return;
    }

    if (
      !view.replyOptions.some(function (item) {
        return item.id === messageSelectedReplyOptionId;
      })
    ) {
      messageSelectedReplyOptionId = view.replyOptions[0].id;
    }

    messageReplyOptions.innerHTML = '';
    view.replyOptions.forEach(function (option) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'message-option' +
        (option.id === messageSelectedReplyOptionId ? ' is-selected' : '');
      button.dataset.messageReplyOption = option.id;
      button.setAttribute(
        'aria-pressed',
        String(option.id === messageSelectedReplyOptionId)
      );

      const copy = document.createElement('span');
      copy.className = 'message-option-copy';
      const label = document.createElement('strong');
      label.textContent = option.label;
      const text = document.createElement('small');
      text.textContent = option.text;
      copy.appendChild(label);
      copy.appendChild(text);

      const favor = document.createElement('span');
      favor.className = 'message-option-favor';
      favor.textContent = '+' + option.favor;

      button.appendChild(copy);
      button.appendChild(favor);
      messageReplyOptions.appendChild(button);
    });

    if (messageReplyBtn) {
      const selected = view.replyOptions.find(function (item) {
        return item.id === messageSelectedReplyOptionId;
      });
      messageReplyBtn.disabled = !view.canReply || !selected;
      messageReplyBtn.textContent = selected
        ? '回复心动短信 · +' + selected.favor
        : '回复心动短信';
    }
  }

  function renderMessageScreen() {
    if (!window.MessageManager) return;

    const view = MessageManager.getViewState();

    document.getElementById('messageDayLabel').textContent =
      '第 ' + view.day + ' 天 · 只属于今晚的心动';

    renderMessageReceived(view);
    renderMessageReply(view);
    renderMessageSent(view);

    if (messageSendStatus) {
      messageSendStatus.textContent = view.sent ? '今日已发送' : '今日可发送 1 次';
    }

    if (!view.sent) {
      renderMessageComposer(view);
    }
  }

  function renderMessageHistory() {
    if (!messageHistoryList || !window.MessageManager) return;

    const view = MessageManager.getViewState();
    messageHistoryList.innerHTML = '';

    if (!view.history.length) {
      const empty = document.createElement('p');
      empty.className = 'message-empty';
      empty.textContent = '还没有短信记录，今晚就是第一条。';
      messageHistoryList.appendChild(empty);
      return;
    }

    view.history.forEach(function (entry) {
      const item = document.createElement('article');
      item.className = 'message-history-item message-history-item--' + entry.type;

      const head = document.createElement('div');
      head.className = 'message-history-item-head';

      const type = document.createElement('span');
      type.className = 'message-history-type';
      type.textContent =
        entry.type === 'received' ? '收到' : entry.type === 'reply' ? '回复' : '发出';
      head.appendChild(type);

      const entryRevealed =
        entry.type !== 'sent' &&
        view.revealedRoles &&
        view.revealedRoles.indexOf(entry.roleId) >= 0;
      const displayName = entryRevealed ? entry.characterName : '匿名嘉宾';

      const who = document.createElement('strong');
      if (entry.type === 'sent') {
        who.textContent = '你 → ' + entry.characterName;
      } else if (entry.type === 'reply') {
        who.textContent = '你 → ' + displayName;
      } else {
        who.textContent = displayName;
      }
      head.appendChild(who);

      const meta = document.createElement('span');
      meta.className = 'message-history-meta';
      if (entry.type === 'received') {
        meta.textContent =
          '第 ' + entry.day + ' 天' +
          (entryRevealed
            ? entry.tierLabel ? ' · ' + entry.tierLabel : ''
            : ' · 匿名来信');
      } else {
        meta.textContent = '第 ' + entry.day + ' 天 · 好感 +' + entry.favor;
      }
      head.appendChild(meta);

      const text = document.createElement('p');
      text.textContent = entry.text;

      item.appendChild(head);
      item.appendChild(text);

      if (entry.type === 'reply' && entry.feedback) {
        const feedback = document.createElement('small');
        feedback.className = 'message-history-feedback';
        feedback.textContent = '对方：' + entry.feedback;
        item.appendChild(feedback);
      }

      messageHistoryList.appendChild(item);
    });
  }

  function openMessageHistory() {
    renderMessageHistory();
    if (messageHistoryModal) {
      messageHistoryModal.hidden = false;
    }
  }

  function closeMessageHistory() {
    if (messageHistoryModal) {
      messageHistoryModal.hidden = true;
    }
  }

  function openMessageScreen() {
    closeMessageHistory();

    if (window.MessageManager) {
      const view = MessageManager.getViewState();
      if (
        !messageSelectedRoleId &&
        view.recipients.length > 0
      ) {
        messageSelectedRoleId = view.recipients[0].id;
      }
      if (
        !messageSelectedOptionId &&
        view.sendOptions.length > 0
      ) {
        messageSelectedOptionId = view.sendOptions[0].id;
      }
      if (
        !messageSelectedReplyOptionId &&
        view.replyOptions &&
        view.replyOptions.length > 0
      ) {
        messageSelectedReplyOptionId = view.replyOptions[0].id;
      }
    }

    showScreen('message');
    renderMessageScreen();

    const shell = document.querySelector('#screen-message .message-shell');
    if (shell) {
      shell.scrollTop = 0;
    }
  }

  function closeMessageScreen() {
    closeMessageHistory();
    showScreen('game');
    if (window.MessageManager) {
      MessageManager.closeDaily();
    }
  }

  function selectMessageRole(roleId) {
    messageSelectedRoleId = roleId;
    if (!messageRecipients) return;

    Array.prototype.forEach.call(
      messageRecipients.querySelectorAll('[data-message-role]'),
      function (button) {
        const active = button.dataset.messageRole === roleId;
        button.classList.toggle('is-selected', active);
        button.setAttribute('aria-pressed', String(active));
      }
    );

    if (window.MessageManager) {
      updateMessageSendButton(MessageManager.getViewState());
    }
  }

  function selectMessageOption(optionId) {
    messageSelectedOptionId = optionId;
    if (!messageOptions) return;

    Array.prototype.forEach.call(
      messageOptions.querySelectorAll('[data-message-option]'),
      function (button) {
        const active = button.dataset.messageOption === optionId;
        button.classList.toggle('is-selected', active);
        button.setAttribute('aria-pressed', String(active));
      }
    );

    if (window.MessageManager) {
      updateMessageSendButton(MessageManager.getViewState());
    }
  }

  function selectMessageReplyOption(optionId) {
    messageSelectedReplyOptionId = optionId;
    if (!messageReplyOptions) return;

    Array.prototype.forEach.call(
      messageReplyOptions.querySelectorAll('[data-message-reply-option]'),
      function (button) {
        const active = button.dataset.messageReplyOption === optionId;
        button.classList.toggle('is-selected', active);
        button.setAttribute('aria-pressed', String(active));
      }
    );

    if (window.MessageManager && messageReplyBtn) {
      const view = MessageManager.getViewState();
      const selected = (view.replyOptions || []).find(function (item) {
        return item.id === optionId;
      });
      messageReplyBtn.disabled = !view.canReply || !selected;
      messageReplyBtn.textContent = selected
        ? '回复心动短信 · +' + selected.favor
        : '回复心动短信';
    }
  }

  function handleMessageReply() {
    if (!window.MessageManager) return;

    const result = MessageManager.replyMessage(messageSelectedReplyOptionId);
    if (!result.ok) {
      toast(result.message);
      return;
    }

    renderMessageScreen();
    toast(result.message);

    if (messageReplyWrap) {
      messageReplyWrap.classList.add('is-new');
      window.setTimeout(function () {
        messageReplyWrap.classList.remove('is-new');
      }, 650);
    }
  }

  function handleMessageGuess(roleId) {
    if (!window.MessageManager) return;

    const result = MessageManager.guessSender(roleId);
    if (result.message) {
      toast(result.message);
    }
    if (result.ok) {
      renderMessageScreen();
    }
  }

  function handleMessageSend() {
    if (!window.MessageManager) return;

    const result = MessageManager.sendMessage(
      messageSelectedRoleId,
      messageSelectedOptionId
    );

    if (!result.ok) {
      toast(result.message);
      return;
    }

    renderMessageScreen();
    toast(result.message);

    if (messageSent) {
      messageSent.classList.add('is-new');
      window.setTimeout(function () {
        messageSent.classList.remove('is-new');
      }, 650);
    }
  }

  /* ==================== 约会邀约 ==================== */
  function renderDateTarget(target) {
    if (!dateTarget) return;
    dateTarget.innerHTML = '';

    if (!target) {
      const empty = document.createElement('span');
      empty.className = 'date-target-empty';
      empty.textContent = '完成第一次偏爱抉择后解锁';
      dateTarget.appendChild(empty);
      return;
    }

    const avatar = document.createElement('span');
    avatar.className = 'date-target-avatar';
    const image = document.createElement('img');
    image.src = target.avatar;
    image.alt = target.name + '头像';
    avatar.appendChild(image);

    const copy = document.createElement('span');
    copy.className = 'date-target-copy';
    const name = document.createElement('strong');
    name.textContent = target.name;
    const favor = document.createElement('small');
    favor.textContent = '心动值 ' + target.favor;
    copy.appendChild(name);
    copy.appendChild(favor);

    dateTarget.appendChild(avatar);
    dateTarget.appendChild(copy);
  }

  function renderDateScreen() {
    if (!window.DateManager) return;

    const view = DateManager.getViewState();
    const isPremium = view.mode === 'premium';

    renderDateTarget(view.target);

    if (dateEyebrow) {
      dateEyebrow.textContent = isPremium ? 'EXCLUSIVE DATE' : 'DATE INVITATION';
    }
    if (dateTitle) {
      dateTitle.textContent = isPremium ? '偏爱专属约会' : '约会邀约';
    }
    if (dateDesc) {
      dateDesc.textContent = isPremium
        ? '二级偏爱已确认，可以随时邀请TA共度一段只属于你们的时光。'
        : '把偏爱变成一场只属于你们的约会。';
    }

    if (dateMeta) {
      if (isPremium) {
        dateMeta.textContent = view.unlocked && view.target
          ? '偏爱目标：' + view.target.name + ' · 已解锁回忆 CG ' +
            view.completedCount + '/5 · 可重复进入'
          : '完成二级偏爱抉择后解锁偏爱专属约会';
      } else {
        dateMeta.textContent = view.unlocked
          ? '第 ' + view.week + ' 周 · 已完成 ' + view.completedCount + '/5' +
            (view.allCompleted ? ' · 全部场景已解锁，可重温' : ' · 本周可邀约 1 次')
          : '完成第一次偏爱抉择后解锁约会邀约';
      }
    }

    if (!dateGrid) return;
    dateGrid.innerHTML = '';

    if (!view.unlocked) {
      const empty = document.createElement('p');
      empty.className = 'date-empty';
      empty.textContent = isPremium
        ? '完成二级偏爱抉择后，就能开启偏爱专属约会。'
        : '完成第一次偏爱抉择后，就能和TA去约会了。';
      dateGrid.appendChild(empty);
      return;
    }

    view.scenes.forEach(function (scene) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'date-card' +
        (scene.completed ? ' is-completed' : '') +
        (!scene.playable ? ' is-locked' : '');
      button.dataset.dateScene = scene.id;
      button.disabled = !scene.playable;
      button.setAttribute(
        'aria-label',
        scene.name + ' · ' + scene.status
      );

      const media = document.createElement('span');
      media.className = 'date-card-media';
      const image = document.createElement('img');
      image.src = scene.background;
      image.alt = '';
      image.loading = 'lazy';
      media.appendChild(image);

      const overlay = document.createElement('span');
      overlay.className = 'date-card-overlay';
      const status = document.createElement('span');
      status.className = 'date-card-status';
      status.textContent = scene.status;
      overlay.appendChild(status);

      const body = document.createElement('span');
      body.className = 'date-card-body';
      const name = document.createElement('strong');
      name.textContent = scene.name;
      const desc = document.createElement('small');
      desc.textContent = scene.desc;
      body.appendChild(name);
      body.appendChild(desc);

      media.appendChild(overlay);
      button.appendChild(media);
      button.appendChild(body);
      dateGrid.appendChild(button);
    });
  }

  function openDateScreen() {
    showScreen('date');
    renderDateScreen();
  }

  function closeDateScreen() {
    if (!window.DateManager) return;

    const context = DateManager.closeHub();
    showScreen('game');

    if (context.source === 'story') {
      if (context.continueNodeId && GameCore.hasNode(context.continueNodeId)) {
        GameCore.loadSaveNode(
          context.continueNodeId,
          GameCore.getMetCharacters(),
          GameCore.getHiddenStories()
        );
      } else if (context.cancelNodeId) {
        GameCore.replayCurrentNode();
      }
    }
  }

  function selectDateScene(sceneId) {
    if (!window.DateManager) return;

    const result = DateManager.startDate(sceneId);
    if (!result.ok) {
      toast(result.message);
      return;
    }

    showScreen('game');
  }

  /* ==================== 存档 / 读档面板 ==================== */
  const SAVE_CHAPTER_NAMES = {
    prologue: '序章 · 心动初见',
    ch1: '第一章 · 初见小屋',
    ch2: '第二章 · 日常升温',
    ch3: '第三章 · 偏爱夜降临',
    ch4: '第四章 · 最终告白'
  };
  const SAVE_CHAPTER_TOTALS = {
    prologue: 12,
    ch1: 30,
    ch2: 25,
    ch3: 25,
    ch4: 25
  };
  const SAVE_CHARACTER_NAMES = {
    jiangling: '江玲',
    linwanhe: '林晚禾',
    chuzhao: '楚昭',
    bailing: '白伶',
    zhangbiao: '张标',
    wangpengxiang: '王鹏翔',
    lihonglin: '李泓霖',
    liangzhijie: '梁智杰'
  };
  const SAVE_TARGET_IDS = {
    male: ['jiangling', 'linwanhe', 'chuzhao', 'bailing'],
    female: ['zhangbiao', 'wangpengxiang', 'lihonglin', 'liangzhijie']
  };

  function getSaveChapterInfo(nodeId) {
    const id = String(nodeId || '');
    if (!id) return { name: '心动小屋', progress: '—' };

    const chapterMatch = id.match(/^(prologue|ch1|ch2|ch3|ch4)_(\d{2})$/);
    if (chapterMatch) {
      const chapter = chapterMatch[1];
      const index = Number(chapterMatch[2]) || 1;
      return {
        name: SAVE_CHAPTER_NAMES[chapter] || '心动小屋',
        progress: index + ' / ' + (SAVE_CHAPTER_TOTALS[chapter] || '—')
      };
    }

    const groupMatch = id.match(/^group_truth_(\d{2})$/);
    if (groupMatch) {
      return {
        name: '集体互动 · 真心话大冒险',
        progress: (Number(groupMatch[1]) || 1) + ' / 10'
      };
    }

    if (/^date_/.test(id)) {
      return { name: '偏爱专属约会', progress: '约会剧情' };
    }
    if (/^activity_/.test(id)) {
      return { name: '小屋自由活动', progress: '日常互动' };
    }
    if (/_perfect_ending$/.test(id)) {
      return { name: '完美隐藏结局', progress: '终章' };
    }
    if (/_hidden_/.test(id)) {
      return { name: '隐藏剧情', progress: '角色专属' };
    }
    if (/_ending$/.test(id)) {
      return { name: '角色结局', progress: '终章' };
    }

    const routeMatch = id.match(/^([a-z_]+)_(\d{2})$/);
    if (routeMatch) {
      const characterId = routeMatch[1].replace(/_/g, '');
      if (SAVE_CHARACTER_NAMES[characterId]) {
        const index = Number(routeMatch[2]) || 1;
        const total = routeMatch[1].indexOf('_') !== -1 ? 35 : 40;
        return {
          name: SAVE_CHARACTER_NAMES[characterId] + ' · 偏爱线',
          progress: index + ' / ' + total
        };
      }
    }

    return { name: '心动轨迹', progress: id };
  }

  function getSaveSceneBackground(data) {
    const background = data && data.sceneState && data.sceneState.background;
    if (typeof background === 'string' && /^assets\/background\//.test(background)) {
      return background;
    }
    return 'assets/background/living_room.png';
  }

  function getSaveFavorOverview(data, gender) {
    const ids =
      SAVE_TARGET_IDS[gender || (data && data.playerGender)] ||
      SAVE_TARGET_IDS.male;

    return ids.map(function (id) {
      const value =
        data && data.favor ? Number(data.favor[id]) || 0 : 0;
      return {
        id: id,
        name: SAVE_CHARACTER_NAMES[id] || id,
        value: value
      };
    });
  }

  function renderSaveFavorChips(data, gender) {
    const overview = getSaveFavorOverview(data, gender);
    return overview
      .map(function (item) {
        return (
          '<span class="save-favor-chip">' +
            AppUtils.escapeHTML(item.name) +
            ' <strong>' + item.value + '</strong>' +
          '</span>'
        );
      })
      .join('');
  }

  function formatSaveTime(timestamp) {
    if (window.DateUtils && typeof DateUtils.formatSaveTime === 'function') {
      return DateUtils.formatSaveTime(timestamp);
    }
    return '未知时间';
  }

  function renderSaveSlotCard(entry) {
    const data = entry.data;
    const isAuto = Boolean(entry.isAuto);
    const label = isAuto
      ? '自动存档'
      : SAVE_SLOT_LABELS[entry.slot - 1] || '存档' + entry.slot;
    const disabled =
      (isAuto && saveModalMode === 'save') ||
      (!data && (saveModalMode === 'load' || isAuto));

    const savedAvatar = data
      ? PlayerManager.getAvatarForValue(data.playerAvatar, data.playerGender)
      : null;
    const chapter = data
      ? getSaveChapterInfo(data.currentNodeId)
      : { name: '尚未记录心动轨迹', progress: '' };
    const background = data ? getSaveSceneBackground(data) : '';
    const genderLabel = data
      ? (data.playerGender === 'male' ? '男生' : '女生')
      : '';
    const time = data ? formatSaveTime(data.timestamp) : '空存档';

    const actionText = isAuto
      ? (data
          ? (saveModalMode === 'load'
              ? '点击读取 · 不可删除'
              : '自动存档 · 不可删除')
          : '等待关键节点自动保存')
      : data
        ? (saveModalMode === 'load' ? '点击读取此档' : '点击覆盖保存')
        : (saveModalMode === 'load' ? '暂无存档' : '点击保存到此档');

    const autoBadge = isAuto
      ? '<span class="save-slot-auto-badge">AUTO</span>'
      : '';

    const thumbs = data
      ? '<span class="save-slot-thumb" style="background-image: url(\'' +
          AppUtils.escapeHTML(background) +
        '\')">' + autoBadge + '</span>'
      : '<span class="save-slot-thumb is-empty" aria-hidden="true">♡' +
        autoBadge + '</span>';

    const playerLine = data
      ? '<span class="save-slot-player">' +
          (savedAvatar
            ? '<img class="save-slot-player-avatar" src="' +
                AppUtils.escapeHTML(savedAvatar.avatar) +
              '" alt="" loading="lazy" />'
            : '') +
          '<span>' +
            AppUtils.escapeHTML(data.playerName) +
            ' · ' + genderLabel +
            (savedAvatar ? ' · ' + AppUtils.escapeHTML(savedAvatar.name) : '') +
          '</span>' +
        '</span>'
      : '<span class="save-slot-player is-empty">尚未记录玩家信息</span>';

    const favorLine = data
      ? '<span class="save-slot-favors">' +
          renderSaveFavorChips(data, data.playerGender) +
        '</span>'
      : '<span class="save-slot-favors is-empty">暂无好感记录</span>';

    const deleteButton =
      !isAuto && data
        ? '<button class="save-slot-delete" type="button" data-delete-slot="' +
            entry.slot +
          '" aria-label="删除' + label + '">×</button>'
        : '';

    return (
      '<div class="save-slot' +
        (data ? ' is-filled' : ' is-empty') +
        (isAuto ? ' is-auto' : '') +
      '">' +
        '<button class="save-slot-main" type="button" data-save-slot="' +
          (isAuto ? 'auto' : entry.slot) +
        '"' + (disabled ? ' disabled' : '') + '>' +
          thumbs +
          '<span class="save-slot-body">' +
            '<span class="save-slot-top">' +
              '<strong>' + label + '</strong>' +
              '<span class="save-slot-time">' + time + '</span>' +
            '</span>' +
            '<span class="save-slot-chapter">' +
              AppUtils.escapeHTML(chapter.name) +
              (chapter.progress
                ? '<em>' + AppUtils.escapeHTML(chapter.progress) + '</em>'
                : '') +
            '</span>' +
            playerLine +
            favorLine +
            '<span class="save-slot-action">' + actionText + '</span>' +
          '</span>' +
        '</button>' +
        deleteButton +
      '</div>'
    );
  }

  function renderSaveSlots() {
    if (!saveSlots) return;

    const entries = [SaveManager.getAutoSlot()].concat(SaveManager.listSlots());
    saveSlots.innerHTML = entries.map(renderSaveSlotCard).join('');
  }

  function openSaveModal(mode) {
    saveModalMode = mode === 'load' ? 'load' : 'save';

    if (saveModalTitle) {
      saveModalTitle.textContent = saveModalMode === 'save' ? '选择存档位' : '选择读档位';
    }
    if (saveModalHint) {
      saveModalHint.textContent =
        saveModalMode === 'save'
          ? '自动存档独立保存；手动覆盖已有存档前会再次确认'
          : '点击已有存档读取进度，自动存档同样可以读取';
    }

    renderSaveSlots();

    if (saveModal) {
      saveModal.hidden = false;
    }
  }

  function closeSaveModal() {
    closeSaveConfirm();
    if (saveModal) {
      saveModal.hidden = true;
    }
  }

  function openSaveConfirm(type, slot) {
    if (!saveConfirm) return;

    pendingSaveAction = { type: type, slot: slot };
    const isDelete = type === 'delete';
    const label = SAVE_SLOT_LABELS[slot - 1] || '存档' + slot;

    if (saveConfirmTitle) {
      saveConfirmTitle.textContent = isDelete ? '删除这个存档？' : '覆盖这个存档？';
    }
    if (saveConfirmDesc) {
      saveConfirmDesc.textContent = isDelete
        ? '删除后，' + label + '的进度将无法恢复。'
        : label + '已有进度，继续保存会覆盖原来的记录。';
    }
    if (saveConfirmOk) {
      saveConfirmOk.textContent = isDelete ? '确认删除' : '确认覆盖';
    }

    saveConfirm.hidden = false;
  }

  function closeSaveConfirm() {
    if (saveConfirm) saveConfirm.hidden = true;
    pendingSaveAction = null;
  }

  function doSaveToSlot(slot) {
    const result = SaveManager.saveToSlot(slot);
    if (!result.ok) {
      if (saveModalHint) saveModalHint.textContent = result.message;
      return;
    }

    if (saveModalHint) {
      saveModalHint.textContent =
        '已保存至' + (SAVE_SLOT_LABELS[slot - 1] || '存档' + slot);
    }
    renderSaveSlots();
  }

  function doLoadSlot(slot) {
    const result =
      slot === 'auto' ? SaveManager.loadAuto() : SaveManager.loadSlot(slot);
    if (!result.ok) {
      if (saveModalHint) saveModalHint.textContent = result.message;
      return;
    }

    closeSaveConfirm();
    closeSaveModal();
    showScreen('game');
    toast('读档成功', { center: true, duration: 1000 });
  }

  function handleSaveSlotClick(slot) {
    if (slot === 'auto') {
      if (saveModalMode === 'save') {
        if (saveModalHint) saveModalHint.textContent = '自动存档由关键节点自动写入，无需手动保存';
        return;
      }
      doLoadSlot('auto');
      return;
    }

    const normalized = Number(slot);
    if (!Number.isInteger(normalized)) return;

    if (saveModalMode === 'save') {
      const existing = SaveManager.listSlots().find(function (entry) {
        return entry.slot === normalized && entry.data;
      });
      if (existing) {
        openSaveConfirm('overwrite', normalized);
        return;
      }
      doSaveToSlot(normalized);
      return;
    }

    doLoadSlot(normalized);
  }

  async function handleSaveConfirm() {
    if (!pendingSaveAction) {
      closeSaveConfirm();
      return;
    }

    const action = pendingSaveAction;
    closeSaveConfirm();

    if (action.type === 'delete') {
      // 删除期间禁用确认按钮，防止重复提交
      if (saveConfirmOk) saveConfirmOk.disabled = true;

      try {
        const result = await SaveManager.deleteSlot(action.slot);

        if (saveModalHint) saveModalHint.textContent = result.message;

        // 只有确实删除成功才重绘存档列表；失败时存档仍在，不能重绘
        if (result.ok) {
          renderSaveSlots();
        }
      } catch (error) {
        console.error('[存档] 删除失败：', error);
        if (saveModalHint) {
          saveModalHint.textContent = '删除失败，请稍后重试';
        }
      } finally {
        if (saveConfirmOk) saveConfirmOk.disabled = false;
      }
      return;
    }

    if (action.type === 'overwrite') {
      doSaveToSlot(action.slot);
    }
  }

  /* ==================== 结局简介弹窗 ==================== */
  /* ==================== 角色详情与心动日记 ==================== */
  let detailRequestId = 0;

  function getDetailCharacter(characterId) {
    return (
      (currentTargetList || []).find(function (character) {
        return character.id === characterId;
      }) ||
      (window.allCharacters || []).find(function (character) {
        return character.id === characterId;
      }) ||
      null
    );
  }

  function renderProfilePanel(character) {
    const spectator = !isCharacterInPlayerPerspective(character.id);
    const favorability = spectator
      ? 0
      : (Number(FavorManager.getFavor(character.id)) || 0);
    const favorFill = Math.max(0, Math.min(100, favorability));
    const diaryUnlocked =
      spectator || !window.DiaryManager
        ? 0
        : DiaryManager.getUnlockedCount(character.id);
    const diaryTotal = window.DiaryManager
      ? DiaryManager.getCharacterCount(character.id)
      : 0;
    const endings = EndingManager.getEndingsForCharacter(character.id);
    const unlockedEndings = spectator
      ? 0
      : endings.filter(function (ending) {
          return EndingManager.isUnlocked(ending.id);
        }).length;
    const cgs = window.DateCGManager
      ? DateCGManager.getCharacterCGs(character.id)
      : [];
    const unlockedCGs = spectator
      ? 0
      : cgs.filter(function (cg) {
          return cg.unlocked;
        }).length;

    return (
      '<p class="character-detail-desc">' +
        AppUtils.escapeHTML(character.description || '关于这个人的故事，还在慢慢写。') +
      '</p>' +
      '<div class="character-detail-favor">' +
        '<div class="favor-label"><span>好感度</span><span>' + favorability + '</span></div>' +
        '<div class="favor-track"><div class="favor-fill" style="width: ' + favorFill + '%"></div></div>' +
      '</div>' +
      '<div class="character-detail-stats">' +
        '<div class="character-detail-stat"><span>心动日记</span><strong>' +
          diaryUnlocked + ' / ' + diaryTotal +
        '</strong></div>' +
        '<div class="character-detail-stat"><span>结局收集</span><strong>' +
          unlockedEndings + ' / ' + endings.length +
        '</strong></div>' +
        '<div class="character-detail-stat"><span>回忆 CG</span><strong>' +
          unlockedCGs + ' / ' + cgs.length +
        '</strong></div>' +
        '<div class="character-detail-stat"><span>当前天数</span><strong>' +
          (spectator || !window.DiaryManager ? '-' : DiaryManager.getCurrentDay()) +
        '</strong></div>' +
      '</div>' +
      '<p class="character-detail-note">' +
        (spectator
          ? '该角色不在当前攻略视角，仅展示基础档案。切换回你的视角后可查看好感与收集内容。'
          : '日记会随着故事推进与好感提升自动解锁，解锁记录会保存在本地。') +
      '</p>'
    );
  }

  function renderMemoryPanel(character) {
    const endings = EndingManager.getEndingsForCharacter(character.id);
    const entries = endings
      .map(function (ending) {
        const unlocked = EndingManager.isUnlocked(ending.id);
        const isPerfect = ending.type === 'PERFECT';

        return (
          '<button class="ending-entry' +
            (unlocked ? ' is-unlocked' : '') +
            (isPerfect ? ' ending-entry--perfect' : '') +
            '" type="button"' +
            (unlocked ? ' data-detail-ending-id="' + AppUtils.escapeHTML(ending.id) + '"' : ' disabled') +
            '>' +
            '<span class="ending-type">' + AppUtils.escapeHTML(ending.type) + '</span>' +
            '<span class="ending-name">' +
              (unlocked ? AppUtils.escapeHTML(ending.title) : '???') +
            '</span>' +
          '</button>'
        );
      })
      .join('');

    const cgs = window.DateCGManager
      ? DateCGManager.getCharacterCGs(character.id)
      : [];
    const cgCards = cgs
      .map(function (cg) {
        if (cg.unlocked) {
          return (
            '<button class="cg-slot is-unlocked" type="button" data-cg-id="' + AppUtils.escapeHTML(cg.id) + '">' +
              '<span class="cg-slot-media" style="background-image: url(\'' + AppUtils.escapeHTML(cg.background) + '\')"></span>' +
              '<span class="cg-slot-copy">' +
                '<strong>' + AppUtils.escapeHTML(cg.title) + '</strong>' +
                '<small>' + AppUtils.escapeHTML(cg.sceneName) + '</small>' +
              '</span>' +
            '</button>'
          );
        }

        return (
          '<div class="cg-slot is-locked">' +
            '<span class="cg-slot-media"></span>' +
            '<span class="cg-slot-copy">' +
              '<strong>???</strong>' +
              '<small>' + AppUtils.escapeHTML(cg.sceneName) + ' · 未解锁</small>' +
            '</span>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="character-detail-endings">' + entries + '</div>' +
      '<p class="character-detail-note">点击已解锁的结局，可以查看这一条心动轨迹的简介。</p>' +
      '<p class="character-detail-subtitle">场景回忆 CG</p>' +
      '<div class="cg-grid">' + cgCards + '</div>' +
      '<p class="character-detail-note">完成对应场景的偏爱专属约会后，即可解锁这张回忆 CG。</p>'
    );
  }

  function buildDiaryEntries(diaries) {
    return diaries
      .map(function (diary) {
        if (diary.unlocked) {
          return (
            '<article class="diary-entry is-unlocked" data-diary-entry="' + AppUtils.escapeHTML(diary.id) + '">' +
              '<button class="diary-entry-head" type="button" data-diary-toggle="' + AppUtils.escapeHTML(diary.id) + '" aria-expanded="false">' +
                '<span class="diary-date">' + AppUtils.escapeHTML(diary.dateLabel) + '</span>' +
                '<span class="diary-title">' + AppUtils.escapeHTML(diary.title) + '</span>' +
                '<span class="diary-status">已解锁</span>' +
                '<span class="diary-arrow" aria-hidden="true">›</span>' +
              '</button>' +
              '<div class="diary-entry-body"><p>' + AppUtils.escapeHTML(diary.content) + '</p></div>' +
            '</article>'
          );
        }

        return (
          '<article class="diary-entry is-locked">' +
            '<div class="diary-entry-head">' +
              '<span class="diary-date">' + AppUtils.escapeHTML(diary.dateLabel) + '</span>' +
              '<span class="diary-title">???</span>' +
              '<span class="diary-status is-locked">未解锁</span>' +
            '</div>' +
            '<p class="diary-locked-note">推进到第 ' + diary.day + ' 天，并让好感达到 ' + diary.favor + ' 后解锁。</p>' +
          '</article>'
        );
      })
      .join('');
  }

  function renderDiaryPanel(character) {
    if (!window.DiaryManager) {
      return '<p class="character-detail-note">日记数据暂时不可用。</p>';
    }

    const diaries = DiaryManager.getCharacterDiaries(character.id);
    const unlockedCount = diaries.filter(function (diary) {
      return diary.unlocked;
    }).length;
    const currentDay = DiaryManager.getCurrentDay();

    return (
      '<div class="diary-summary">' +
        '<span>已解锁 <strong>' + unlockedCount + ' / ' + diaries.length + '</strong></span>' +
        '<span class="diary-day-badge">第 ' + currentDay + ' 天</span>' +
      '</div>' +
      '<div class="diary-list">' + buildDiaryEntries(diaries) + '</div>'
    );
  }

  function renderCharacterDetail() {
    const character = getDetailCharacter(activeDetailCharacterId);
    if (!character || !characterDetailPanel) return;

    const spectator = !isCharacterInPlayerPerspective(character.id);
    if (spectator) {
      activeDetailTab = 'profile';
    }

    if (characterDetail) {
      characterDetail.classList.toggle('is-spectator', spectator);
    }

    Array.prototype.forEach.call(
      characterDetail.querySelectorAll('[data-detail-tab]'),
      function (tab) {
        const active = tab.dataset.detailTab === activeDetailTab;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.hidden = spectator && tab.dataset.detailTab !== 'profile';
      }
    );

    if (activeDetailTab === 'memory') {
      characterDetailPanel.innerHTML = renderMemoryPanel(character);
      return;
    }

    if (activeDetailTab === 'diary') {
      characterDetailPanel.innerHTML = renderDiaryPanel(character);
      return;
    }

    characterDetailPanel.innerHTML = renderProfilePanel(character);
  }

  async function openCharacterDetail(characterId) {
    const character = getDetailCharacter(characterId);
    if (!character || !characterDetail) return;

    const spectator = !isCharacterInPlayerPerspective(character.id);
    const requestId = ++detailRequestId;
    activeDetailCharacterId = character.id;
    activeDetailTab = 'profile';

    if (window.DiaryManager) {
      await DiaryManager.ensureLoaded();
      if (requestId !== detailRequestId) return;
      // 非当前攻略视角不触发日记解锁检查，避免误改解锁数据
      if (!spectator) {
        DiaryManager.syncUnlocks();
      }
    }

    if (window.DateCGManager) {
      await DateCGManager.ensureLoaded();
      if (requestId !== detailRequestId) return;
    }

    if (characterDetailAvatar) {
      const avatar = GALLERY_PORTRAITS[character.id] || character.avatar || '';
      characterDetailAvatar.src = avatar;
      characterDetailAvatar.alt = (character.name || '角色') + '头像';
    }
    if (characterDetailName) {
      characterDetailName.textContent = character.name || '未命名';
    }
    if (characterDetailPersonality) {
      characterDetailPersonality.textContent = character.personality || '';
    }

    characterDetail.hidden = false;
    renderCharacterDetail();

    if (characterDetailClose) {
      window.requestAnimationFrame(function () {
        characterDetailClose.focus();
      });
    }
  }

  function closeCharacterDetail() {
    detailRequestId += 1;
    activeDetailCharacterId = '';
    activeDetailTab = 'profile';
    if (characterDetail) {
      characterDetail.hidden = true;
    }
  }

  function showCGInViewer(cg) {
    if (!cg) return;

    if (cgDetailVisual) {
      cgDetailVisual.style.backgroundImage = cg.background
        ? 'url("' + cg.background + '")'
        : '';
    }
    if (cgDetailAvatar) {
      const avatar = cg.avatar || GALLERY_PORTRAITS[cg.characterId] || '';
      if (avatar) {
        cgDetailAvatar.src = avatar;
        cgDetailAvatar.alt = (cg.characterName || '角色') + '立绘';
        cgDetailAvatar.hidden = false;
      } else {
        cgDetailAvatar.removeAttribute('src');
        cgDetailAvatar.alt = '';
        cgDetailAvatar.hidden = true;
      }
    }
    if (cgDetailType) {
      const typeLabel = cg.typeName || '';
      cgDetailType.textContent = typeLabel;
      cgDetailType.hidden = !typeLabel;
    }
    if (cgDetailScene) {
      cgDetailScene.textContent =
        (cg.characterName || '') + ' · ' + (cg.sceneName || cg.typeName || '回忆 CG');
    }
    if (cgDetailTitle) {
      cgDetailTitle.textContent = cg.title || '场景回忆';
    }
    if (cgDetailDesc) {
      cgDetailDesc.textContent = cg.description || '';
    }

    const hasMultiple = cgViewerList.length > 1;
    if (cgDetailPrev) cgDetailPrev.hidden = !hasMultiple;
    if (cgDetailNext) cgDetailNext.hidden = !hasMultiple;
    if (cgDetailCounter) {
      cgDetailCounter.hidden = !hasMultiple;
      cgDetailCounter.textContent = hasMultiple
        ? cgViewerIndex + 1 + ' / ' + cgViewerList.length
        : '';
    }
  }

  function openCGDetail(cg, options) {
    if (!cgDetail || !cg) return;

    const config = options || {};
    cgViewerList =
      Array.isArray(config.list) && config.list.length ? config.list.slice() : [cg];

    let index = cgViewerList.findIndex(function (item) {
      return item.id === cg.id;
    });
    if (index === -1) {
      cgViewerList = [cg];
      index = 0;
    }
    cgViewerIndex = index;

    showCGInViewer(cgViewerList[cgViewerIndex]);
    cgDetail.hidden = false;

    if (cgDetailCloseIcon) {
      window.requestAnimationFrame(function () {
        cgDetailCloseIcon.focus();
      });
    }
  }

  function navigateCG(step) {
    if (!cgDetail || cgDetail.hidden || !cgViewerList.length) return;

    const length = cgViewerList.length;
    cgViewerIndex = (cgViewerIndex + step + length) % length;
    showCGInViewer(cgViewerList[cgViewerIndex]);
  }

  function closeCGDetail() {
    if (cgDetail) {
      cgDetail.hidden = true;
    }
    cgViewerList = [];
    cgViewerIndex = 0;
  }

  function openEndingDetail(ending) {
    if (!ending || !EndingManager.isUnlocked(ending.id)) return;

    if (endingDetailType) {
      endingDetailType.textContent = ending.type + ' ENDING';
    }
    if (endingDetailTitle) {
      endingDetailTitle.textContent = ending.title;
    }
    if (endingDetailDesc) {
      endingDetailDesc.textContent = ending.description;
    }
    if (endingDetail) {
      endingDetail.hidden = false;
    }
  }

  function closeEndingDetail() {
    if (endingDetail) {
      endingDetail.hidden = true;
    }
  }

  /* ==================== 日常随机事件 ==================== */
  function showDailyEvent(event) {
    if (!dailyEvent || !event) return;

    if (dailyEventVisual) {
      dailyEventVisual.style.backgroundImage = event.background
        ? 'url("' + event.background + '")'
        : '';
    }
    if (dailyEventScene) {
      dailyEventScene.textContent = event.sceneName || '心动小屋';
    }

    const character = event.characterId
      ? (currentTargetList || []).find(function (item) {
          return item.id === event.characterId;
        }) ||
        (window.allCharacters || []).find(function (item) {
          return item.id === event.characterId;
        })
      : null;

    if (dailyEventAvatar && dailyEventAvatarImg) {
      if (character && character.avatar) {
        dailyEventAvatarImg.src = character.avatar;
        dailyEventAvatarImg.alt = character.name + '头像';
        dailyEventAvatar.hidden = false;
      } else {
        dailyEventAvatarImg.removeAttribute('src');
        dailyEventAvatarImg.alt = '';
        dailyEventAvatar.hidden = true;
      }
    }

    if (dailyEventSpeaker) {
      dailyEventSpeaker.textContent = event.speaker || '旁白';
    }
    if (dailyEventText) {
      dailyEventText.textContent = event.content || '';
    }

    const gain = Number(event.favorGain) || 0;
    if (dailyEventFavor) {
      if (gain) {
        dailyEventFavor.hidden = false;
        dailyEventFavor.textContent = '心动 ' + (gain > 0 ? '+' : '') + gain;
        dailyEventFavor.classList.toggle('is-negative', gain < 0);
      } else {
        dailyEventFavor.hidden = true;
      }
    }

    if (dailyEvent) {
      dailyEvent.style.setProperty(
        '--speaker-color',
        event.characterColor || 'var(--rose-600)'
      );
      dailyEvent.hidden = false;
    }

    if (window.SoundManager) {
      SoundManager.playSFX('select');
    }

    if (dailyEventClose) {
      window.requestAnimationFrame(function () {
        dailyEventClose.focus();
      });
    }
  }

  function closeDailyEvent() {
    if (dailyEvent) {
      dailyEvent.hidden = true;
    }
  }

  /* ==================== 小屋自由活动 ==================== */
  function openActivityScreen() {
    if (!window.FreeActivityManager) return;

    const view = FreeActivityManager.getViewState();

    if (activityRemaining) {
      activityRemaining.textContent = '今日剩余行动次数：' + view.remaining;
    }

    (view.scenes || []).forEach(function (scene) {
      const hint = document.querySelector(
        '[data-activity-people="' + scene.id + '"]'
      );
      if (hint) {
        hint.textContent = scene.characterNames.length
          ? '可能遇见 ' + scene.characterNames.join(' / ')
          : '今天这里很安静';
      }

      const card = document.querySelector(
        '[data-activity-scene="' + scene.id + '"]'
      );
      if (card) {
        card.disabled = !scene.playable;
      }
    });

    showScreen('activity');
  }

  /* ==================== 设置 ==================== */
  function loadSettings() {
    try {
      const raw = window.KCSJStore.get(SETTINGS_STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data && (data.textSize === 'standard' || data.textSize === 'large')) {
          appSettings.textSize = data.textSize;
        }
        if (data && (data.textSpeed === 'slow' || data.textSpeed === 'normal' || data.textSpeed === 'fast')) {
          appSettings.textSpeed = data.textSpeed;
        }
        if (data && (data.autoSpeed === 'slow' || data.autoSpeed === 'normal' || data.autoSpeed === 'fast')) {
          appSettings.autoSpeed = data.autoSpeed;
        }
        if (data && typeof data.soundEnabled === 'boolean') {
          appSettings.soundEnabled = data.soundEnabled;
        }
        if (data && typeof data.motionEnabled === 'boolean') {
          appSettings.motionEnabled = data.motionEnabled;
        }
      }
    } catch (error) {
      console.warn('[设置] 读取失败：', error);
    }

    applySettings();
  }

  function applySettings() {
    document.documentElement.setAttribute('data-text-size', appSettings.textSize);
    document.documentElement.setAttribute(
      'data-motion',
      appSettings.motionEnabled ? 'on' : 'off'
    );

    textSizeButtons.forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.textSize === appSettings.textSize);
    });

    textSpeedButtons.forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.textSpeed === appSettings.textSpeed);
    });

    autoSpeedButtons.forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.autoSpeed === appSettings.autoSpeed);
    });

    if (GameCore && GameCore.setTypeSpeed) {
      GameCore.setTypeSpeed(TYPE_SPEED_MAP[appSettings.textSpeed] || TYPE_SPEED_MAP.normal);
    }

    if (window.SoundManager) {
      window.SoundManager.setEnabled(appSettings.soundEnabled);
    }

    if (!appSettings.soundEnabled) {
      stopCharacterVoice();

      // 音效关闭时同步隐藏图鉴语音按钮（再次打开图鉴也会重新渲染）
      if (galleryGrid) {
        Array.prototype.forEach.call(
          galleryGrid.querySelectorAll('.char-voice-indicator'),
          function (button) {
            button.remove();
          }
        );
      }
    }

    if (soundToggle) {
      soundToggle.classList.toggle('is-on', appSettings.soundEnabled);
      soundToggle.setAttribute('aria-checked', String(appSettings.soundEnabled));
    }

    if (motionToggle) {
      motionToggle.classList.toggle('is-on', appSettings.motionEnabled);
      motionToggle.setAttribute('aria-checked', String(appSettings.motionEnabled));
    }
  }

  function saveSettings() {
    try {
      window.KCSJStore.set(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings));
    } catch (error) {
      console.warn('[设置] 保存失败：', error);
    }
  }

  function handleTextSizeChange(size) {
    appSettings.textSize = size === 'large' ? 'large' : 'standard';
    applySettings();
    saveSettings();
  }

  function handleTextSpeedChange(speed) {
    appSettings.textSpeed =
      speed === 'slow' || speed === 'fast' ? speed : 'normal';
    applySettings();
    saveSettings();
  }

  function handleAutoSpeedChange(speed) {
    appSettings.autoSpeed =
      speed === 'slow' || speed === 'fast' ? speed : 'normal';
    applySettings();
    saveSettings();
  }

  function handleSoundToggle() {
    appSettings.soundEnabled = !appSettings.soundEnabled;
    applySettings();
    saveSettings();
  }

  function handleMotionToggle() {
    appSettings.motionEnabled = !appSettings.motionEnabled;
    applySettings();
    saveSettings();
  }

  function handleExportData() {
    if (!window.GameDataExporter) {
      toast('导出功能暂不可用');
      return;
    }

    try {
      const filename = GameDataExporter.exportToCsv();
      toast('已导出：' + filename, { duration: 2600 });
    } catch (error) {
      console.error('[导出] 生成 CSV 失败：', error);
      toast('导出失败，请稍后重试');
    }
  }

  async function handleResetData() {
    const confirmed = window.confirm('确定要清除玩家信息、游戏存档与设置吗？此操作无法撤销。');
    if (!confirmed) return;

    // 登录状态下先清云端，云端失败则本地一律不动
    const isLoggedIn = Boolean(
      window.AuthManager &&
      typeof AuthManager.isLoggedIn === 'function' &&
      AuthManager.isLoggedIn()
    );

    if (isLoggedIn) {
      let remoteResult;
      try {
        remoteResult = await AuthManager.deleteAllRemoteSaves();
      } catch (error) {
        console.error('[设置] 云端数据清除失败：', error);
        toast('云端数据清除失败，操作已取消');
        return;
      }

      if (!remoteResult || remoteResult.ok !== true) {
        toast('云端数据清除失败，操作已取消');
        return;
      }
    }

    PlayerManager.reset();
    GameCore.resetProgress();

    if (window.FavorManager) {
      FavorManager.initForCurrentPlayer();
    }

    SaveManager.clearAll();
    EndingManager.clearAll();
    if (window.MessageManager) {
      MessageManager.reset();
    }
    if (window.DateManager) {
      DateManager.reset();
    }
    if (window.DailyEventManager) {
      DailyEventManager.reset();
    }
    if (window.FreeActivityManager) {
      FreeActivityManager.reset();
    }
    if (window.DiaryManager) {
      DiaryManager.reset();
    }
    if (window.MemoryCGManager) {
      MemoryCGManager.reset();
    }
    if (window.GameDataExporter) {
      GameDataExporter.clear();
    }
    closeDailyEvent();
    closeSaveModal();
    closeEndingDetail();
    closeMessageHistory();

    appSettings = Object.assign({}, DEFAULT_SETTINGS);
    applySettings();

    readNodeSet.clear();
    historyEntries = [];
    lastHistoryKey = '';
    observedNodeId = '';
    lastAutoSaveMarker = '';
    autoPlayEnabled = false;
    autoPausedByUser = false;
    clearAutoTimer();
    stopFastForward();
    updateAutoButton();
    try {
      window.KCSJStore.remove(SETTINGS_STORAGE_KEY);
      window.KCSJStore.remove(READ_NODES_STORAGE_KEY);
    } catch (error) {
      console.warn('[设置] 清除失败：', error);
    }

    updateGamePlayerBadge();
    toast('本地数据已清除');
    showScreen('menu');
  }

  /* ==================== 事件绑定 ==================== */
  function bindEvents() {
    // 统一处理 data-nav（页面跳转）与 data-action（主菜单按钮）
    document.addEventListener('click', function (event) {
      const navTarget = event.target.closest('[data-nav]');
      if (navTarget) {
        handleNav(navTarget.dataset.nav);
        return;
      }

      const actionTarget = event.target.closest('[data-action]');
      if (actionTarget) {
        handleMenuAction(actionTarget.dataset.action);
      }
    });

    // 登录 / 注册页签与表单
    authTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        if (authBusy) return;
        switchAuthTab(tab.dataset.authTab);
      });
    });
    if (loginForm) {
      loginForm.addEventListener('submit', handleLoginSubmit);
    }
    if (registerForm) {
      registerForm.addEventListener('submit', handleRegisterSubmit);
    }
    if (guestBtn) {
      guestBtn.addEventListener('click', handleGuestEnter);
    }
    if (logoutBtn) {
      logoutBtn.addEventListener('click', handleLogout);
    }
    if (accountLoginBtn) {
      accountLoginBtn.addEventListener('click', handleAccountLogin);
    }

    // 性别选择
    genderButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        selectGender(button.dataset.gender);
      });
    });

    // 姓名输入
    nameInput.addEventListener('input', function () {
      updateNameCounter();
      hideNameError();
    });
    nameInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleCreateConfirm();
      }
    });

    confirmCreateBtn.addEventListener('click', handleCreateConfirm);

    if (stepBackBtn) {
      stepBackBtn.addEventListener('click', function () {
        resetCreateForm();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    if (avatarPicker) {
      avatarPicker.addEventListener('click', function (event) {
        const option = event.target.closest('[data-avatar-id]');
        if (!option) return;
        selectAvatar(option.dataset.avatarId);
      });
    }

    if (avatarUploadBtn) {
      avatarUploadBtn.addEventListener('click', openAvatarFilePicker);
    }
    if (avatarFileInput) {
      avatarFileInput.addEventListener('change', handleAvatarFileChange);
    }

    // 每日心动短信
    if (messageBackBtn) {
      messageBackBtn.addEventListener('click', closeMessageScreen);
    }
    if (messageHistoryBtn) {
      messageHistoryBtn.addEventListener('click', openMessageHistory);
    }
    if (messageHistoryClose) {
      messageHistoryClose.addEventListener('click', closeMessageHistory);
    }
    if (messageHistoryModal) {
      messageHistoryModal.addEventListener('click', function (event) {
        if (event.target === messageHistoryModal) closeMessageHistory();
      });
    }
    if (messageRecipients) {
      messageRecipients.addEventListener('click', function (event) {
        const button = event.target.closest('[data-message-role]');
        if (!button) return;
        selectMessageRole(button.dataset.messageRole);
      });
    }
    if (messageOptions) {
      messageOptions.addEventListener('click', function (event) {
        const button = event.target.closest('[data-message-option]');
        if (!button) return;
        selectMessageOption(button.dataset.messageOption);
      });
    }
    if (messageReplyOptions) {
      messageReplyOptions.addEventListener('click', function (event) {
        const button = event.target.closest('[data-message-reply-option]');
        if (!button) return;
        selectMessageReplyOption(button.dataset.messageReplyOption);
      });
    }
    if (messageReceived) {
      messageReceived.addEventListener('click', function (event) {
        const button = event.target.closest('[data-guess-role]');
        if (!button) return;
        handleMessageGuess(button.dataset.guessRole);
      });
    }
    if (messageReplyBtn) {
      messageReplyBtn.addEventListener('click', handleMessageReply);
    }
    if (messageSendBtn) {
      messageSendBtn.addEventListener('click', handleMessageSend);
    }

    // 约会邀约
    if (dateBackBtn) {
      dateBackBtn.addEventListener('click', closeDateScreen);
    }
    if (dateGrid) {
      dateGrid.addEventListener('click', function (event) {
        const card = event.target.closest('[data-date-scene]');
        if (!card || card.disabled) return;
        selectDateScene(card.dataset.dateScene);
      });
    }

    // 游戏菜单开合
    gameMenuBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      setGameMenuOpen(gameMenuPanel.hidden);
    });
    gameMenuPanel.addEventListener('click', function (event) {
      const actionButton = event.target.closest('[data-game-action]');
      if (!actionButton) return;
      handleGameMenuAction(actionButton.dataset.gameAction);
    });

    // 点击菜单区域外或按 Esc 关闭游戏菜单
    document.addEventListener('click', function (event) {
      if (gameMenuPanel.hidden) return;
      if (gameMenuWrap && gameMenuWrap.contains(event.target)) return;
      setGameMenuOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (dialogueHistory && !dialogueHistory.hidden) {
          closeDialogueHistory();
          return;
        }
        if (cgDetail && !cgDetail.hidden) {
          closeCGDetail();
          return;
        }
        if (dailyEvent && !dailyEvent.hidden) {
          closeDailyEvent();
          return;
        }
        if (messageHistoryModal && !messageHistoryModal.hidden) {
          closeMessageHistory();
          return;
        }
        if (endingDetail && !endingDetail.hidden) {
          closeEndingDetail();
          return;
        }
        if (characterDetail && !characterDetail.hidden) {
          closeCharacterDetail();
          return;
        }
        if (saveConfirm && !saveConfirm.hidden) {
          closeSaveConfirm();
          return;
        }
        if (saveModal && !saveModal.hidden) {
          closeSaveModal();
          return;
        }
        if (screens.message.classList.contains('is-active')) {
          closeMessageScreen();
          return;
        }
        if (screens.date.classList.contains('is-active')) {
          closeDateScreen();
          return;
        }
        setGameMenuOpen(false);
        return;
      }

      // 回忆 CG 大图：左右方向键切换
      if (cgDetail && !cgDetail.hidden) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          navigateCG(-1);
          return;
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          navigateCG(1);
          return;
        }
      }

      // 游戏主界面内按空格键推进对话
      const isSpace =
        event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar';
      if (!isSpace) return;
      if (!screens.game.classList.contains('is-active')) return;
      if (!gameMenuPanel.hidden) return;
      if (saveModal && !saveModal.hidden) return;
      if (endingDetail && !endingDetail.hidden) return;
      if (dialogueHistory && !dialogueHistory.hidden) return;

      const target = event.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('button, input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }

      event.preventDefault();

      const result = GameCore.advance();
      if (result && result.message) {
        toast(result.message);
      }
    });

    // 点击剧情选项：阻止冒泡，避免同时触发对话框推进
    if (dialogueOptions) {
      dialogueOptions.addEventListener('click', function (event) {
        const optionButton = event.target.closest('[data-option-index]');
        if (!optionButton) return;

        event.stopPropagation();
        setGameMenuOpen(false);

        markNodeRead(GameCore.getCurrentNodeId());
        const result = GameCore.chooseOption(Number(optionButton.dataset.optionIndex));
        if (result && result.message) {
          toast(result.message);
        }
      });
    }

    // 点击偏爱角色卡：执行偏爱规则并锁定专属线路
    if (favorCards) {
      favorCards.addEventListener('click', function (event) {
        const card = event.target.closest('[data-favor-index]');
        if (!card || card.disabled) return;

        event.stopPropagation();
        setGameMenuOpen(false);

        const result = GameCore.chooseFavorOption(Number(card.dataset.favorIndex));
        if (result && result.message) {
          toast(result.message);
        }
      });
    }

    // 存档 / 读档档位
    if (saveSlots) {
      saveSlots.addEventListener('click', function (event) {
        const deleteButton = event.target.closest('[data-delete-slot]');
        if (deleteButton) {
          event.stopPropagation();
          openSaveConfirm('delete', Number(deleteButton.dataset.deleteSlot));
          return;
        }

        const slotButton = event.target.closest('[data-save-slot]');
        if (!slotButton || slotButton.disabled) return;
        handleSaveSlotClick(slotButton.dataset.saveSlot);
      });
    }
    if (saveModalClose) {
      saveModalClose.addEventListener('click', closeSaveModal);
    }
    if (saveModal) {
      saveModal.addEventListener('click', function (event) {
        if (event.target === saveModal) closeSaveModal();
      });
    }

    // 覆盖 / 删除二次确认
    if (saveConfirmCancel) {
      saveConfirmCancel.addEventListener('click', closeSaveConfirm);
    }
    if (saveConfirmOk) {
      saveConfirmOk.addEventListener('click', handleSaveConfirm);
    }
    if (saveConfirm) {
      saveConfirm.addEventListener('click', function (event) {
        if (event.target === saveConfirm) closeSaveConfirm();
      });
    }

    // 结局展示返回主菜单：先让菜单淡入，再收起结局层，避免露出后方对话
    if (endingCloseBtn) {
      endingCloseBtn.addEventListener('click', function () {
        showScreen('menu');
        window.setTimeout(function () {
          GameCore.closeEndingScreen();
        }, 350);
      });
    }

    // 图鉴：点击已解锁结局查看简介；点击语音按钮播放角色图鉴语音
    if (galleryGrid) {
      galleryGrid.addEventListener('click', function (event) {
        const detailButton = event.target.closest('[data-character-detail]');
        if (detailButton) {
          stopCharacterVoice();
          openCharacterDetail(detailButton.dataset.characterDetail);
          return;
        }

        const endingButton = event.target.closest('[data-ending-id]');
        if (endingButton) {
          const ending = EndingManager.getEndingById(endingButton.dataset.endingId);
          if (!ending || !EndingManager.isUnlocked(ending.id)) return;

          stopCharacterVoice();
          openEndingDetail(ending);
          return;
        }

        const voiceButton = event.target.closest('[data-character-voice]');
        if (voiceButton) {
          const voiceCard = voiceButton.closest('.char-card');
          if (voiceCard) handleCharacterVoice(voiceCard);
          return;
        }

        const card = event.target.closest('.char-card[data-character-id]');
        if (!card) return;
        stopCharacterVoice();
        openCharacterDetail(card.dataset.characterId);
      });
    }

    // 图鉴：男 / 女嘉宾切换
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-gallery-gender]'),
      function (tab) {
        tab.addEventListener('click', function () {
          switchGalleryGender(tab.dataset.galleryGender);
        });
      }
    );

    // 图鉴一级导航：角色图鉴 / 收集图鉴
    if (galleryPrimaryTabs) {
      galleryPrimaryTabs.addEventListener('click', function (event) {
        const tab = event.target.closest('[data-gallery-view]');
        if (!tab) return;
        stopCharacterVoice();
        switchGalleryView(tab.dataset.galleryView);
      });
    }

    // 收集图鉴二级页签
    if (collectionTabs) {
      collectionTabs.addEventListener('click', function (event) {
        const tab = event.target.closest('[data-collection-tab]');
        if (!tab) return;
        switchCollectionTab(tab.dataset.collectionTab);
      });
    }

    // 收集图鉴内容交互
    if (collectionPanel) {
      collectionPanel.addEventListener('click', function (event) {
        const diaryCharacter = event.target.closest('[data-collection-diary-character]');
        if (diaryCharacter) {
          activeCollectionDiaryId =
            diaryCharacter.dataset.collectionDiaryCharacter || '';
          renderCollectionView();
          return;
        }

        const endingButton = event.target.closest('[data-collection-ending-id]');
        if (endingButton) {
          const ending = EndingManager.getEndingById(
            endingButton.dataset.collectionEndingId
          );
          if (ending && EndingManager.isUnlocked(ending.id)) {
            openEndingDetail(ending);
          }
          return;
        }

        const cgButton = event.target.closest('[data-memory-cg-id]');
        if (cgButton && window.MemoryCGManager) {
          const cg = MemoryCGManager.getCGById(cgButton.dataset.memoryCgId);
          if (cg && cg.unlocked) {
            const list = MemoryCGManager.getCharacterCGs(cg.characterId).filter(
              function (item) {
                return item.unlocked;
              }
            );
            openCGDetail(cg, { list: list });
          }
          return;
        }

        const diaryToggle = event.target.closest('[data-diary-toggle]');
        if (diaryToggle) {
          const entry = diaryToggle.closest('.diary-entry');
          if (!entry) return;
          const open = entry.classList.toggle('is-open');
          diaryToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
      });
    }
    if (endingDetailClose) {
      endingDetailClose.addEventListener('click', closeEndingDetail);
    }
    if (endingDetail) {
      endingDetail.addEventListener('click', function (event) {
        if (event.target === endingDetail) closeEndingDetail();
      });
    }

    if (characterDetailClose) {
      characterDetailClose.addEventListener('click', closeCharacterDetail);
    }
    if (characterDetail) {
      characterDetail.addEventListener('click', function (event) {
        if (event.target === characterDetail) {
          closeCharacterDetail();
          return;
        }

        const tab = event.target.closest('[data-detail-tab]');
        if (tab) {
          activeDetailTab = tab.dataset.detailTab || 'profile';
          renderCharacterDetail();
          return;
        }

        const diaryToggle = event.target.closest('[data-diary-toggle]');
        if (diaryToggle) {
          const entry = diaryToggle.closest('.diary-entry');
          if (!entry) return;
          const open = entry.classList.toggle('is-open');
          diaryToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
          return;
        }

        const endingButton = event.target.closest('[data-detail-ending-id]');
        if (endingButton) {
          const ending = EndingManager.getEndingById(endingButton.dataset.detailEndingId);
          if (ending && EndingManager.isUnlocked(ending.id)) {
            openEndingDetail(ending);
          }
          return;
        }

        const cgButton = event.target.closest('[data-cg-id]');
        if (cgButton && window.DateCGManager) {
          const cg = DateCGManager.getCGById(cgButton.dataset.cgId);
          if (cg && cg.unlocked) {
            const list = DateCGManager.getCharacterCGs(cg.characterId).filter(
              function (item) {
                return item.unlocked;
              }
            );
            openCGDetail(cg, { list: list });
          }
        }
      });
    }

    if (cgDetailClose) {
      cgDetailClose.addEventListener('click', closeCGDetail);
    }
    if (cgDetailCloseIcon) {
      cgDetailCloseIcon.addEventListener('click', closeCGDetail);
    }
    if (cgDetailPrev) {
      cgDetailPrev.addEventListener('click', function () {
        navigateCG(-1);
      });
    }
    if (cgDetailNext) {
      cgDetailNext.addEventListener('click', function () {
        navigateCG(1);
      });
    }
    if (cgDetail) {
      cgDetail.addEventListener('click', function (event) {
        if (event.target === cgDetail) closeCGDetail();
      });
    }

    if (dailyEventClose) {
      dailyEventClose.addEventListener('click', closeDailyEvent);
    }
    if (dailyEvent) {
      dailyEvent.addEventListener('click', function (event) {
        if (event.target === dailyEvent) closeDailyEvent();
      });
    }

    if (activityGrid) {
      activityGrid.addEventListener('click', function (event) {
        const card = event.target.closest('[data-activity-scene]');
        if (!card) return;
        const result = FreeActivityManager.startScene(card.dataset.activityScene);
        if (!result.ok) {
          toast(result.message);
        }
      });
    }

    // 点击对话框：自动播放时切换暂停/继续，否则正常推进剧情
    if (dialogueBox) {
      dialogueBox.addEventListener('click', function (event) {
        if (
          event.target.closest('.dialogue-tool') ||
          event.target.closest('.dialogue-history')
        ) {
          return;
        }

        if (autoPlayEnabled) {
          autoPausedByUser = !autoPausedByUser;
          clearAutoTimer();
          updateAutoButton();
          toast(autoPausedByUser ? '自动播放已暂停' : '自动播放继续');
          return;
        }

        markNodeRead(GameCore.getCurrentNodeId());
        const result = GameCore.advance();
        if (result && result.message) {
          toast(result.message);
        }
      });
    }

    // 工具栏内的点击不触发对话框推进
    if (dialogueToolbar) {
      dialogueToolbar.addEventListener('click', function (event) {
        event.stopPropagation();
      });
    }

    // 自动播放
    if (autoPlayBtn) {
      autoPlayBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleAutoPlay();
      });
    }

    // 对话回溯
    if (dialogueHistoryBtn) {
      dialogueHistoryBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        openDialogueHistory();
      });
    }
    if (dialogueHistoryClose) {
      dialogueHistoryClose.addEventListener('click', closeDialogueHistory);
    }
    if (dialogueHistory) {
      dialogueHistory.addEventListener('click', function (event) {
        if (event.target === dialogueHistory) {
          closeDialogueHistory();
        }
      });
    }

    // 已读快进：长按触发，松手停止
    if (dialogueSkipBtn) {
      dialogueSkipBtn.addEventListener('pointerdown', function (event) {
        event.preventDefault();
        event.stopPropagation();
        clearAutoTimer();
        fastForwardLongPressed = false;
        if (fastForwardHoldTimer !== null) {
          window.clearTimeout(fastForwardHoldTimer);
        }
        fastForwardHoldTimer = window.setTimeout(function () {
          fastForwardLongPressed = true;
          startFastForward();
        }, 320);
      });

      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
        dialogueSkipBtn.addEventListener(type, function () {
          if (fastForwardHoldTimer !== null) {
            window.clearTimeout(fastForwardHoldTimer);
            fastForwardHoldTimer = null;
          }
          stopFastForward();
        });
      });

      dialogueSkipBtn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (fastForwardLongPressed) {
          fastForwardLongPressed = false;
          return;
        }
        toast('长按快进已读剧情');
      });

      dialogueSkipBtn.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      });
    }

    // 设置：字号切换
    textSizeControl.addEventListener('click', function (event) {
      const sizeButton = event.target.closest('[data-text-size]');
      if (!sizeButton) return;
      handleTextSizeChange(sizeButton.dataset.textSize);
    });

    // 设置：文字速度
    if (textSpeedControl) {
      textSpeedControl.addEventListener('click', function (event) {
        const speedButton = event.target.closest('[data-text-speed]');
        if (!speedButton) return;
        handleTextSpeedChange(speedButton.dataset.textSpeed);
      });
    }

    // 设置：自动播放速度
    if (autoSpeedControl) {
      autoSpeedControl.addEventListener('click', function (event) {
        const speedButton = event.target.closest('[data-auto-speed]');
        if (!speedButton) return;
        handleAutoSpeedChange(speedButton.dataset.autoSpeed);
      });
    }

    // 设置：音效开关（预留）
    if (soundToggle) {
      soundToggle.addEventListener('click', handleSoundToggle);
    }

    if (motionToggle) {
      motionToggle.addEventListener('click', handleMotionToggle);
    }

    // 对话框入场动画结束后重新校准立绘底部对齐
    if (dialogueBox) {
      dialogueBox.addEventListener('animationend', function (event) {
        if (event.animationName === 'dialogue-enter' && GameCore.refreshLayout) {
          GameCore.refreshLayout();
        }
      });
    }

    // 设置：导出游戏数据 / 清除本地数据
    if (exportDataBtn) {
      exportDataBtn.addEventListener('click', handleExportData);
    }
    resetDataBtn.addEventListener('click', handleResetData);

    // 游戏时长统计：页面隐藏时暂停，回到游戏页时继续
    document.addEventListener('visibilitychange', function () {
      if (!window.GameDataExporter) return;
      if (document.hidden) {
        GameDataExporter.pausePlaySession();
      } else if (screens.game && screens.game.classList.contains('is-active')) {
        GameDataExporter.startPlaySession();
      }
    });
    window.addEventListener('pagehide', function () {
      if (window.GameDataExporter) {
        GameDataExporter.pausePlaySession();
      }
    });
  }

  /* ==================== 账号切换 ==================== */
  /**
   * 账号/游客切换后，在不刷新页面的前提下恢复干净的界面状态
   * 只做内存与 DOM 清理，不删除任何命名空间数据
   */
  function onAccountChanged() {
    appSettings = Object.assign({}, DEFAULT_SETTINGS);
    loadSettings();

    closeSaveModal();
    closeMessageHistory();
    closeDialogueHistory();
    closeCGDetail();
    closeCharacterDetail();
    closeEndingDetail();
    closeDailyEvent();

    if (favorStage) favorStage.hidden = true;
    if (endingStage) endingStage.hidden = true;

    const favorConfirmEl = document.getElementById('favorConfirm');
    if (favorConfirmEl) {
      favorConfirmEl.classList.remove('is-visible');
      favorConfirmEl.hidden = true;
    }

    if (window.GameCore && typeof GameCore.closeEndingScreen === 'function') {
      GameCore.closeEndingScreen();
    }

    resetDialogueSession();
    observedNodeId = '';
    messageSelectedRoleId = null;
    messageSelectedOptionId = null;
    messageSelectedReplyOptionId = null;
    readNodeSet = new Set();
    loadReadNodes();

    showScreen('menu');

    updateGamePlayerBadge();
    updateAccountBar();
    renderSaveSlots();

    try {
      const galleryTask = updateGallery();
      if (galleryTask && typeof galleryTask.catch === 'function') {
        galleryTask.catch(function (error) {
          console.error('[账号切换] 刷新图鉴失败：', error);
        });
      }
    } catch (error) {
      console.error('[账号切换] 刷新图鉴失败：', error);
    }
  }

  /* ==================== 初始化 ==================== */
  async function initApp() {
    bindEvents();
    loadSettings();
    initDialogueTools();
    PlayerManager.restore();

    // 根据恢复出的玩家性别，初始化对应 4 位角色的好感度
    if (window.FavorManager) {
      FavorManager.initForCurrentPlayer();
    }

    // 先用内置数据完成首屏渲染，避免等待网络 / 文件读取
    updateGamePlayerBadge();
    updateGallery();
    updateAccountBar();

    // 启动鉴权：已登录 / 游客直接进主菜单，其余强制进入登录页
    const authUser = window.AuthManager ? AuthManager.getUser() : null;
    const guestMode = window.AuthManager ? AuthManager.isGuest() : false;

    if (authUser) {
      showScreen('menu');
      pullAccountSaves();
    } else if (guestMode) {
      showScreen('menu');
    } else {
      showScreen(window.AuthManager ? 'auth' : 'menu');
    }

    // 并行加载角色、剧情与短信数据（file:// 下会自动使用内置兜底数据）
    await Promise.all([
      PlayerManager.loadCharacters(),
      GameCore.init(),
      window.MessageManager ? MessageManager.init() : Promise.resolve()
    ]);

    // 数据加载完成后刷新玩家信息与图鉴（不强制切回主菜单，避免打断用户操作）
    updateGamePlayerBadge();
    updateGallery();
  }

  document.addEventListener('DOMContentLoaded', initApp);

  /* 暴露少量方法，便于后续扩展或调试 */
  return {
    showScreen,
    toast,
    showMonologueAvatar,
    showDailyEvent,
    openActivityScreen,
    openMessageScreen,
    openDateScreen,
    onAccountChanged
  };
})();
