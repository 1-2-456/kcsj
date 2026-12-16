/**
 * 工具函数测试：好感度计算
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadScripts } from './helpers/load-scripts.js';

let PlayerManager;
let FavorManager;

beforeAll(() => {
  loadScripts(['js/store.js', 'js/player.js', 'js/favor.js']);
  PlayerManager = window.PlayerManager;
  FavorManager = window.FavorManager;
});

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  PlayerManager.savePlayer('male', '测试玩家', 'male_refreshing');
  FavorManager.initForCurrentPlayer();
});

describe('好感度初始化', () => {
  it('男玩家初始化为 4 位女嘉宾且好感为 0', () => {
    expect(window.currentTargetList.map((item) => item.id)).toEqual([
      'jiangling',
      'linwanhe',
      'chuzhao',
      'bailing'
    ]);
    expect(FavorManager.getSnapshot()).toEqual({
      jiangling: 0,
      linwanhe: 0,
      chuzhao: 0,
      bailing: 0
    });
  });

  it('女玩家初始化为 4 位男嘉宾', () => {
    PlayerManager.savePlayer('female', '测试玩家');
    FavorManager.initForCurrentPlayer();
    expect(window.currentTargetList.map((item) => item.id)).toEqual([
      'zhangbiao',
      'wangpengxiang',
      'lihonglin',
      'liangzhijie'
    ]);
    expect(FavorManager.getFavor('zhangbiao')).toBe(0);
  });
});

describe('好感度增减', () => {
  it('正常流程：增加好感后读取正确', () => {
    expect(FavorManager.addFavor('jiangling', 8)).toBe(8);
    expect(FavorManager.getFavor('jiangling')).toBe(8);
  });

  it('正常流程：支持负值扣减', () => {
    FavorManager.addFavor('linwanhe', 10);
    expect(FavorManager.addFavor('linwanhe', -3)).toBe(7);
  });

  it('边界值：支持小数好感', () => {
    expect(FavorManager.addFavor('chuzhao', 2.5)).toBe(2.5);
    expect(FavorManager.addFavor('chuzhao', 0.25)).toBe(2.75);
  });

  it('边界值：好感度不设上下限', () => {
    expect(FavorManager.addFavor('bailing', 100000)).toBe(100000);
    expect(FavorManager.addFavor('bailing', -200000)).toBe(-100000);
  });

  it('异常输入：增加 0 或非数字不变', () => {
    FavorManager.addFavor('jiangling', 5);
    expect(FavorManager.addFavor('jiangling', 0)).toBe(5);
    expect(FavorManager.addFavor('jiangling', 'abc')).toBe(5);
    expect(FavorManager.addFavor('jiangling', NaN)).toBe(5);
  });

  it('异常输入：非当前视角角色不会累加', () => {
    expect(FavorManager.addFavor('zhangbiao', 10)).toBe(0);
    expect(FavorManager.getFavor('zhangbiao')).toBe(0);
  });

  it('异常输入：未知角色返回 0', () => {
    expect(FavorManager.addFavor('nobody', 10)).toBe(0);
    expect(FavorManager.getFavor('nobody')).toBe(0);
  });
});

describe('好感度快照与恢复', () => {
  it('快照为当前 4 位角色的副本', () => {
    FavorManager.addFavor('jiangling', 6);
    const snapshot = FavorManager.getSnapshot();
    expect(snapshot).toEqual({
      jiangling: 6,
      linwanhe: 0,
      chuzhao: 0,
      bailing: 0
    });

    snapshot.jiangling = 999;
    expect(FavorManager.getFavor('jiangling')).toBe(6);
  });

  it('恢复快照只接受当前视角角色，非法值归零', () => {
    FavorManager.restoreSnapshot({
      jiangling: 30,
      linwanhe: '18',
      chuzhao: 'invalid',
      bailing: null,
      zhangbiao: 99
    });

    expect(FavorManager.getFavor('jiangling')).toBe(30);
    expect(FavorManager.getFavor('linwanhe')).toBe(18);
    expect(FavorManager.getFavor('chuzhao')).toBe(0);
    expect(FavorManager.getFavor('bailing')).toBe(0);
    expect(FavorManager.getSnapshot()).not.toHaveProperty('zhangbiao');
  });

  it('异常输入：空快照全部归零', () => {
    FavorManager.restoreSnapshot({ jiangling: 10 });
    FavorManager.restoreSnapshot(null);
    expect(FavorManager.getSnapshot()).toEqual({
      jiangling: 0,
      linwanhe: 0,
      chuzhao: 0,
      bailing: 0
    });
  });

  it('resetAllFavor 重置全部好感', () => {
    FavorManager.addFavor('jiangling', 20);
    FavorManager.resetAllFavor();
    expect(FavorManager.getFavor('jiangling')).toBe(0);
  });
});
