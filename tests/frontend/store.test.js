/**
 * 存储命名空间隔离测试（先写测试，暂不提供实现）
 *
 * 期望的 window.KCSJStore 接口：
 *   setUserId(userId|null)
 *   get(key)
 *   set(key, value)
 *   remove(key)
 *   keys()  // 只返回当前命名空间的逻辑 key
 */
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { loadScripts } from './helpers/load-scripts.js';

const LEGACY_PLAYER_KEY = 'kcsj_player';
const LEGACY_PLAYER_VALUE = '旧版全局玩家数据';
const LEGACY_BACKUP_KEY = 'kcsj_legacy_backup';

// 必须在加载 store.js 之前写入旧版全局 key，才能验证首次初始化备份
localStorage.clear();
localStorage.setItem(LEGACY_PLAYER_KEY, LEGACY_PLAYER_VALUE);

const warnMessages = [];
let originalWindowConsoleWarn = null;

beforeAll(function () {
  originalWindowConsoleWarn = window.console.warn;

  window.console.warn = function () {
    const message = Array.prototype.slice
      .call(arguments)
      .map(function (arg) {
        return String(arg);
      })
      .join(' ');

    warnMessages.push(message);
  };

  loadScripts(['js/store.js']);
});

beforeEach(function () {
  if (!window.KCSJStore) return;

  [101, 202, 303, 404, 505].forEach(function (userId) {
    window.KCSJStore.setUserId(userId);
    ['player', 'save_slot_1', 'messages'].forEach(function (key) {
      window.KCSJStore.remove(key);
    });
  });

  window.KCSJStore.setUserId(null);
  ['player', 'save_slot_1', 'messages'].forEach(function (key) {
    window.KCSJStore.remove(key);
  });

  window.KCSJStore.setUserId(101);
});

afterAll(function () {
  if (originalWindowConsoleWarn) {
    window.console.warn = originalWindowConsoleWarn;
  }
});

describe('KCSJStore 账号命名空间隔离', () => {
  it('1. setUserId(101) 写入 player 后切到 202，读取应为空', function () {
    const store = window.KCSJStore;

    store.setUserId(101);
    store.set('player', 'A');

    store.setUserId(202);
    expect(store.get('player')).toBeNull();
  });

  it('2. 202 写入 player 后切回 101，仍应读到 101 的 A', function () {
    const store = window.KCSJStore;

    store.setUserId(101);
    store.set('player', 'A');

    store.setUserId(202);
    store.set('player', 'B');

    store.setUserId(101);
    expect(store.get('player')).toBe('A');
  });

  it('3. setUserId(null) 为游客，游客与账号数据互不可见', function () {
    const store = window.KCSJStore;

    store.setUserId(null);
    store.set('player', 'GUEST');

    store.setUserId(101);
    expect(store.get('player')).toBeNull();

    store.setUserId(null);
    expect(store.get('player')).toBe('GUEST');
  });

  it('4. set/get 对称，字符串原样返回，不自动 JSON.parse', function () {
    const store = window.KCSJStore;
    const raw = '{"name":"小标","level":"01"}';

    store.setUserId(303);
    store.set('raw', raw);

    const value = store.get('raw');
    expect(value).toBe(raw);
    expect(typeof value).toBe('string');
  });

  it('5. keys() 只返回当前命名空间的逻辑 key', function () {
    const store = window.KCSJStore;

    store.setUserId(404);
    store.set('alpha', '1');
    store.set('beta', '2');

    expect(store.keys().sort()).toEqual(['alpha', 'beta']);
  });

  it('6. player 与 kcsj_player 指向同一条物理记录', function () {
    const store = window.KCSJStore;

    store.setUserId(505);
    store.set('player', 'A');
    expect(store.get('kcsj_player')).toBe('A');

    store.set('kcsj_player', 'A2');
    expect(store.get('player')).toBe('A2');

    const physicalKeys = Object.keys(localStorage).filter(function (key) {
      return key === 'kcsj_505_player';
    });
    expect(physicalKeys).toHaveLength(1);
  });

  it('7. 旧全局 key 首次初始化时整条备份，且不自动归属账号', function () {
    const store = window.KCSJStore;
    const backupRaw = localStorage.getItem(LEGACY_BACKUP_KEY);

    expect(backupRaw).toBeTruthy();

    const backup = JSON.parse(backupRaw);
    expect(backup.keys).toBeTruthy();
    expect(backup.keys[LEGACY_PLAYER_KEY]).toBe(LEGACY_PLAYER_VALUE);

    store.setUserId(101);
    expect(store.get('player')).toBeNull();

    const backupWarnings = warnMessages.filter(function (message) {
      return message.indexOf('检测到旧版存档，已备份') !== -1;
    });
    expect(backupWarnings.length).toBeGreaterThan(0);
    expect(backupWarnings.length).toBe(1);
  });
});
