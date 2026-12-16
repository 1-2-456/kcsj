/**
 * 工具函数测试：存档数据解析与校验
 * 直接复用 SaveManager 的本地存储读取逻辑，不触发剧情渲染。
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts } from './helpers/load-scripts.js';

let SaveManager;

function createSave(overrides = {}) {
  return Object.assign(
    {
      playerGender: 'male',
      playerName: '测试玩家',
      playerAvatar: 'male_refreshing',
      currentNodeId: 'ch1_01',
      favor: { jiangling: 10, linwanhe: 5, chuzhao: 0, bailing: 0 },
      currentFavorTarget: 'jiangling',
      unlockedEndings: ['jiangling_he'],
      metCharacters: ['jiangling'],
      hiddenStories: [],
      sceneState: null,
      messages: null,
      dates: null,
      dailyEvents: null,
      activity: null,
      timestamp: 1764000000000
    },
    overrides
  );
}

function seedSlot(slot, data) {
  window.KCSJStore.set('save_slot_' + slot, JSON.stringify(data));
}

beforeAll(() => {
  loadScripts(['js/store.js', 'js/player.js', 'js/save.js']);
  SaveManager = window.SaveManager;
});

beforeEach(() => {
  localStorage.clear();
  window.KCSJStore.setUserId(null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('存档列表读取', () => {
  it('空环境返回 3 个空档位与空自动存档', () => {
    expect(SaveManager.getSlotCount()).toBe(3);
    expect(SaveManager.listSlots()).toEqual([
      { slot: 1, data: null },
      { slot: 2, data: null },
      { slot: 3, data: null }
    ]);
    expect(SaveManager.getAutoSlot()).toEqual({
      slot: 'auto',
      isAuto: true,
      data: null
    });
  });

  it('正常流程：正确解析有效存档', () => {
    const save = createSave();
    seedSlot(1, save);

    const slots = SaveManager.listSlots();
    expect(slots[0].data).toMatchObject({
      playerGender: 'male',
      playerName: '测试玩家',
      currentNodeId: 'ch1_01',
      favor: { jiangling: 10 }
    });
    expect(slots[0].data.timestamp).toBe(save.timestamp);
    expect(slots[1].data).toBeNull();
  });

  it('正常流程：解析自动存档', () => {
    window.KCSJStore.set('save_auto', JSON.stringify(createSave({ save_slot: 0 })));
    expect(SaveManager.getAutoSlot().data.currentNodeId).toBe('ch1_01');
  });

  it('getLatestSlot 返回时间戳最新的存档', () => {
    seedSlot(1, createSave({ timestamp: 1000, currentNodeId: 'ch1_01' }));
    seedSlot(2, createSave({ timestamp: 3000, currentNodeId: 'ch2_01' }));
    window.KCSJStore.set(
      'save_auto',
      JSON.stringify(createSave({ timestamp: 2000, currentNodeId: 'ch1_20' }))
    );

    const latest = SaveManager.getLatestSlot();
    expect(latest.slot).toBe(2);
    expect(latest.data.currentNodeId).toBe('ch2_01');
  });

  it('边界值：时间戳为 0 的存档仍有效', () => {
    seedSlot(1, createSave({ timestamp: 0 }));
    expect(SaveManager.listSlots()[0].data.timestamp).toBe(0);
  });
});

describe('异常存档数据', () => {
  it('非法 JSON 被丢弃', () => {
    window.KCSJStore.set('save_slot_1', '{bad json');
    expect(SaveManager.listSlots()[0].data).toBeNull();
  });

  it.each([
    ['非法性别', { playerGender: 'other' }],
    ['空角色名', { playerName: '   ' }],
    ['缺少当前节点', { currentNodeId: '' }],
    ['好感不是对象', { favor: [] }],
    ['时间戳非法', { timestamp: 'not-a-number' }]
  ])('%s 的存档被判定无效', (label, overrides) => {
    seedSlot(1, Object.assign(createSave(), overrides));
    expect(SaveManager.listSlots()[0].data).toBeNull();
  });

  it('JSON 为数组或其他类型时被丢弃', () => {
    window.KCSJStore.set('save_slot_1', JSON.stringify([1, 2, 3]));
    window.KCSJStore.set('save_slot_2', JSON.stringify('text'));
    expect(SaveManager.listSlots()[0].data).toBeNull();
    expect(SaveManager.listSlots()[1].data).toBeNull();
  });
});

describe('云端存档导入解析', () => {
  it('正常流程：较新的云端存档写入本地', () => {
    seedSlot(1, createSave({ timestamp: 1000 }));
    const imported = SaveManager.importRemoteSave(1, createSave({ timestamp: 2000 }));

    expect(imported).toBe(true);
    expect(SaveManager.listSlots()[0].data.timestamp).toBe(2000);
  });

  it('边界值：云端存档不比本地新时不覆盖', () => {
    seedSlot(1, createSave({ timestamp: 2000 }));
    expect(SaveManager.importRemoteSave(1, createSave({ timestamp: 2000 }))).toBe(false);
    expect(SaveManager.listSlots()[0].data.timestamp).toBe(2000);
  });

  it('自动存档可导入', () => {
    const imported = SaveManager.importRemoteSave(
      'auto',
      createSave({ timestamp: 5000 })
    );
    expect(imported).toBe(true);
    expect(SaveManager.getAutoSlot().data.timestamp).toBe(5000);
  });

  it('异常输入：非法存档或非法档位被拒绝', () => {
    expect(SaveManager.importRemoteSave(1, null)).toBe(false);
    expect(SaveManager.importRemoteSave(9, createSave())).toBe(false);
    expect(
      SaveManager.importRemoteSave(1, createSave({ playerGender: 'unknown' }))
    ).toBe(false);
    expect(SaveManager.listSlots()[0].data).toBeNull();
  });
});
