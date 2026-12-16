/**
 * data-export.js —— 游戏数据统计与 CSV 导出
 * 记录剧情选择历史、累计游戏时长，并生成带 BOM 的 CSV 文件。
 */
window.GameDataExporter = (function () {
  const PLAY_TIME_KEY = 'play_time_ms';
  const CHOICE_HISTORY_KEY = 'choice_history';
  const CHOICE_LIMIT = 500;

  let sessionStartedAt = null;
  let sessionUserId = null;

  function sameUserId(left, right) {
    const a = left === null || left === undefined ? null : String(left);
    const b = right === null || right === undefined ? null : String(right);
    return a === b;
  }

  function readNumber(key) {
    try {
      const value = Number(window.KCSJStore.get(key));
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch (error) {
      return 0;
    }
  }

  function writeNumber(key, value) {
    try {
      window.KCSJStore.set(key, String(Math.max(0, Math.round(value))));
    } catch (error) {
      console.warn('[导出] 保存统计失败：', error);
    }
  }

  /**
   * 把当前会话时长结算到会话开始时的账号命名空间
   * @param {number|string|null} userId
   * @param {number} elapsed
   */
  function writePlayTimeForUser(userId, elapsed) {
    const currentUserId = window.KCSJStore.getUserId();
    const shouldSwitch = !sameUserId(currentUserId, userId);

    try {
      if (shouldSwitch) {
        window.KCSJStore.setUserId(userId);
      }
      writeNumber(PLAY_TIME_KEY, readNumber(PLAY_TIME_KEY) + elapsed);
    } finally {
      if (shouldSwitch) {
        window.KCSJStore.setUserId(currentUserId);
      }
    }
  }

  function startPlaySession() {
    if (sessionStartedAt === null) {
      sessionStartedAt = Date.now();
      sessionUserId = window.KCSJStore.getUserId();
    }
  }

  function pausePlaySession() {
    if (sessionStartedAt === null) return;

    const elapsed = Date.now() - sessionStartedAt;
    const targetUserId = sessionUserId;

    sessionStartedAt = null;
    sessionUserId = null;

    if (elapsed > 0) {
      writePlayTimeForUser(targetUserId, elapsed);
    }
  }

  function getPlayTimeMs() {
    const stored = readNumber(PLAY_TIME_KEY);
    const currentUserId = window.KCSJStore.getUserId();
    const activeForCurrentUser =
      sessionStartedAt !== null && sameUserId(sessionUserId, currentUserId);
    const current = activeForCurrentUser ? Date.now() - sessionStartedAt : 0;
    return stored + current;
  }

  function reload() {
    sessionStartedAt = null;
    sessionUserId = null;
  }

  function readChoiceHistory() {
    try {
      const parsed = JSON.parse(window.KCSJStore.get(CHOICE_HISTORY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function recordChoice(entry) {
    if (!entry || !entry.nodeId) return;
    const history = readChoiceHistory();
    history.push({
      timestamp: entry.timestamp || Date.now(),
      source: entry.source === 'favor' ? 'favor' : 'story',
      nodeId: String(entry.nodeId),
      optionIndex: Number(entry.optionIndex) || 0,
      optionText: String(entry.optionText || ''),
      favorChange: entry.favorChange && typeof entry.favorChange === 'object'
        ? entry.favorChange
        : {},
      nextNode: entry.nextNode ? String(entry.nextNode) : ''
    });

    try {
      window.KCSJStore.set(
        CHOICE_HISTORY_KEY,
        JSON.stringify(history.slice(-CHOICE_LIMIT))
      );
    } catch (error) {
      console.warn('[导出] 保存选择历史失败：', error);
    }
  }

  function getChoiceHistory() {
    return readChoiceHistory();
  }

  function clear() {
    sessionStartedAt = null;
    sessionUserId = null;
    try {
      window.KCSJStore.remove(PLAY_TIME_KEY);
      window.KCSJStore.remove(CHOICE_HISTORY_KEY);
    } catch (error) {
      console.warn('[导出] 清除统计数据失败：', error);
    }
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function formatDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '未知时间';
    return (
      date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
    );
  }

  function formatDuration(ms) {
    const totalSeconds = Math.max(0, Math.floor(Number(ms) / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return pad(hours) + ':' + pad(minutes) + ':' + pad(seconds);
  }

  function fileNameTimestamp(date) {
    return (
      date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) +
      '_' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds())
    );
  }

  function csvCell(value) {
    if (value === undefined || value === null) return '';
    const text = String(value);
    if (/[",\r\n]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function buildRows() {
    const rows = [];
    const now = new Date();
    const user = window.AuthManager ? AuthManager.getUser() : null;
    const playerAvatar = window.PlayerManager ? PlayerManager.getPlayerAvatar() : null;
    const genderLabel = window.playerGender === 'male'
      ? '男'
      : window.playerGender === 'female'
        ? '女'
        : '未创建';

    rows.push(['心动信号簿 游戏数据导出']);
    rows.push(['导出时间', formatDateTime(now)]);
    rows.push([]);

    rows.push(['【玩家基本信息】']);
    rows.push(['用户ID', user ? user.user_id : '游客']);
    rows.push(['用户名', user ? user.username : '游客']);
    rows.push(['角色名', window.playerName || '未创建']);
    rows.push(['性别', genderLabel]);
    rows.push(['当前形象', playerAvatar ? playerAvatar.name : '未设置']);
    rows.push(['头像路径', playerAvatar ? playerAvatar.avatar : '']);
    rows.push([]);

    rows.push(['【角色好感度记录】']);
    rows.push(['角色ID', '角色名', '性别', '好感度']);
    const characters = Array.isArray(window.allCharacters) ? window.allCharacters : [];
    characters.forEach(function (character) {
      const favor = window.FavorManager ? FavorManager.getFavor(character.id) : 0;
      rows.push([
        character.id,
        character.name || '',
        character.gender === 'female' ? '女' : '男',
        favor
      ]);
    });
    if (characters.length === 0) rows.push(['暂无角色数据']);
    rows.push([]);

    rows.push(['【已解锁结局】']);
    rows.push(['结局ID', '角色ID', '角色名', '类型', '标题', '简介']);
    const unlockedEndings = window.EndingManager ? EndingManager.getUnlockedEndings() : [];
    unlockedEndings.forEach(function (endingId) {
      const ending = EndingManager.getEndingById(endingId);
      if (!ending) return;
      const character = characters.find(function (item) {
        return item.id === ending.characterId;
      });
      rows.push([
        ending.id,
        ending.characterId || '',
        character ? character.name : '',
        ending.type || '',
        ending.title || '',
        ending.description || ''
      ]);
    });
    if (unlockedEndings.length === 0) rows.push(['暂无已解锁结局']);
    rows.push([]);

    rows.push(['【剧情选择历史】']);
    rows.push(['时间', '节点ID', '选项序号', '选项内容', '好感变化', '下一节点']);
    const choices = getChoiceHistory();
    choices.forEach(function (entry) {
      rows.push([
        formatDateTime(entry.timestamp),
        entry.nodeId,
        Number(entry.optionIndex) + 1,
        entry.optionText,
        JSON.stringify(entry.favorChange || {}),
        entry.nextNode
      ]);
    });
    if (choices.length === 0) rows.push(['暂无剧情选择记录']);
    rows.push([]);

    rows.push(['【游戏统计】']);
    rows.push(['游戏时长', formatDuration(getPlayTimeMs())]);
    rows.push(['通关次数', String(unlockedEndings.length)]);
    rows.push(['统计说明', '通关次数按已解锁结局数统计；游戏时长为游戏界面的累计活跃时长']);

    return rows;
  }

  function buildCsv() {
    return buildRows()
      .map(function (row) {
        return row.map(csvCell).join(',');
      })
      .join('\r\n');
  }

  function exportToCsv() {
    const now = new Date();
    const filename = '心动信号簿_' + fileNameTimestamp(now) + '.csv';
    const content = '\uFEFF' + buildCsv();
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    return filename;
  }

  return {
    startPlaySession,
    pausePlaySession,
    getPlayTimeMs,
    recordChoice,
    getChoiceHistory,
    reload,
    clear,
    buildCsv,
    exportToCsv
  };
})();
