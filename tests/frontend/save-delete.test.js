/**
 * 存档删除测试：登录态必须先删云端，云端失败时本地存档保留
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts } from './helpers/load-scripts.js';

let SaveManager;

const USER_ID = 101;
const SLOT_KEY = 'save_slot_1';
const PHYSICAL_KEY = 'kcsj_101_save_slot_1';

const SAVE_DATA = {
  playerGender: 'male',
  playerName: '删除测试玩家',
  playerAvatar: 'male_refreshing',
  currentNodeId: 'ch1_01',
  favor: { jiangling: 10, linwanhe: 0, chuzhao: 0, bailing: 0 },
  currentFavorTarget: 'jiangling',
  unlockedEndings: [],
  metCharacters: ['jiangling'],
  hiddenStories: [],
  sceneState: null,
  messages: null,
  dates: null,
  dailyEvents: null,
  activity: null,
  timestamp: 1764000000000
};

beforeAll(() => {
  loadScripts(['js/store.js', 'js/player.js', 'js/save.js']);
  SaveManager = window.SaveManager;
});

beforeEach(() => {
  localStorage.clear();
  window.KCSJStore.setUserId(USER_ID);
  localStorage.setItem(PHYSICAL_KEY, JSON.stringify(SAVE_DATA));
});

afterEach(() => {
  delete window.AuthManager;
  window.KCSJStore.setUserId(null);
});

describe('登录态删除存档', () => {
  it('云端删除成功后删除本地存档', async () => {
    const deleteRemoteSave = vi.fn().mockResolvedValue({ ok: true });
    window.AuthManager = {
      isLoggedIn: function () {
        return true;
      },
      deleteRemoteSave: deleteRemoteSave
    };

    const result = await SaveManager.deleteSlot(1);

    expect(result).toEqual({
      ok: true,
      message: '已删除存档1',
      slot: 1
    });
    expect(deleteRemoteSave).toHaveBeenCalledTimes(1);
    expect(deleteRemoteSave).toHaveBeenCalledWith(1);
    expect(localStorage.getItem(PHYSICAL_KEY)).toBeNull();
    expect(window.KCSJStore.keys()).not.toContain(SLOT_KEY);
  });

  it('云端删除失败时保留本地存档', async () => {
    const deleteRemoteSave = vi
      .fn()
      .mockResolvedValue({ ok: false, message: '网络异常' });
    window.AuthManager = {
      isLoggedIn: function () {
        return true;
      },
      deleteRemoteSave: deleteRemoteSave
    };

    const result = await SaveManager.deleteSlot(1);

    expect(result).toEqual({
      ok: false,
      message: '网络异常',
      slot: 1
    });
    expect(deleteRemoteSave).toHaveBeenCalledTimes(1);
    expect(deleteRemoteSave).toHaveBeenCalledWith(1);
    expect(localStorage.getItem(PHYSICAL_KEY)).toBe(JSON.stringify(SAVE_DATA));
    expect(window.KCSJStore.keys()).toContain(SLOT_KEY);
  });
});
