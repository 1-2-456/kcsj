/**
 * 状态逻辑测试：剧情节点跳转、选项分支、结局条件判定
 * 直接加载游戏现有脚本，使用 data/story.json 的真实节点数据。
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadJSON, loadScripts } from './helpers/load-scripts.js';

let PlayerManager;
let FavorManager;
let EndingManager;
let GameCore;

const TYPE_ADVANCE_MS = 10000;

function finishTyping() {
  vi.advanceTimersByTime(TYPE_ADVANCE_MS);
}

function setTargetFavor(targetId, favor) {
  window.currentFavorTarget = targetId;
  FavorManager.restoreSnapshot({ [targetId]: favor });
}

beforeAll(async () => {
  loadScripts(['js/store.js', 'js/player.js', 'js/favor.js', 'js/ending.js', 'js/game.js']);
  PlayerManager = window.PlayerManager;
  FavorManager = window.FavorManager;
  EndingManager = window.EndingManager;
  GameCore = window.GameCore;

  const story = loadJSON('data/story.json');
  globalThis.fetch = vi.fn(async function () {
    return {
      ok: true,
      status: 200,
      json: async function () {
        return story;
      }
    };
  });

  await GameCore.init();
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.currentFavorTarget = null;
  PlayerManager.savePlayer('male', '测试玩家', 'male_refreshing');
  FavorManager.initForCurrentPlayer();
  GameCore.setTypeSpeed(10);
  GameCore.resetProgress();
});

afterEach(() => {
  GameCore.resetProgress();
  vi.useRealTimers();
});

describe('剧情节点跳转', () => {
  it('正常流程：点击推进沿 nextNode 进入下一节点', () => {
    expect(GameCore.loadSaveNode('ch1_01', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('ch1_01');

    expect(GameCore.advance()).toEqual({ ok: true, completed: true });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_01');

    expect(GameCore.advance()).toEqual({ ok: true });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_02');
  });

  it('边界值：节点不存在时读档失败', () => {
    expect(GameCore.loadSaveNode('not_exist_node', [], [])).toBe(false);
    expect(GameCore.getCurrentNodeId()).toBeNull();
  });

  it('正常流程：偏爱分发节点按 target 序号跳转', () => {
    window.currentFavorTarget = 'linwanhe';
    expect(GameCore.loadSaveNode('prologue_09_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_09_exclusive_2');

    GameCore.resetProgress();
    FavorManager.initForCurrentPlayer();
    window.currentFavorTarget = 'chuzhao';
    expect(GameCore.loadSaveNode('prologue_09_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_09_exclusive_3');
  });

  it('边界值：未锁定偏爱目标时停留在分发节点', () => {
    window.currentFavorTarget = null;
    expect(GameCore.loadSaveNode('prologue_09_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_09_route');
  });

  it('异常输入：非法偏爱目标不跳转', () => {
    window.currentFavorTarget = 'unknown_character';
    expect(GameCore.loadSaveNode('prologue_09_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_09_route');
  });

  it('正常流程：角色专属分支按偏爱目标跳转', () => {
    PlayerManager.savePlayer('female', '测试玩家');
    FavorManager.initForCurrentPlayer();
    window.currentFavorTarget = 'zhangbiao';

    expect(GameCore.loadSaveNode('jiang_ling_01', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('zhang_biao_01');
  });
});

describe('选项分支判断', () => {
  it('正常流程：选择第一个选项进入对应节点并结算好感', () => {
    GameCore.loadSaveNode('ch1_10', [], []);
    finishTyping();

    expect(GameCore.chooseOption(0)).toEqual({ ok: true });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_11');
    expect(FavorManager.getFavor('jiangling')).toBe(8);
    expect(FavorManager.getFavor('linwanhe')).toBe(2);
    expect(FavorManager.getFavor('chuzhao')).toBe(0);
    expect(FavorManager.getFavor('bailing')).toBe(-2);
  });

  it('正常流程：选择第二个选项进入另一分支', () => {
    GameCore.loadSaveNode('ch1_10', [], []);
    finishTyping();

    expect(GameCore.chooseOption(1)).toEqual({ ok: true });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_12');
    expect(FavorManager.getFavor('linwanhe')).toBe(8);
    expect(FavorManager.getFavor('chuzhao')).toBe(2);
    expect(FavorManager.getFavor('jiangling')).toBe(0);
  });

  it('边界值：打字过程中选择选项被拒绝', () => {
    GameCore.loadSaveNode('ch1_10', [], []);
    expect(GameCore.chooseOption(0)).toEqual({
      ok: false,
      message: '请等待对话结束'
    });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_10');
  });

  it('异常输入：剧情未开始时选择选项被拒绝', () => {
    GameCore.resetProgress();
    expect(GameCore.chooseOption(0)).toEqual({
      ok: false,
      message: '剧情尚未开始'
    });
  });

  it('异常输入：不存在的选项索引被拒绝', () => {
    GameCore.loadSaveNode('ch1_10', [], []);
    finishTyping();

    expect(GameCore.chooseOption(99)).toEqual({ ok: false });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_10');
  });

  it('异常输入：无选项节点不能通过选项推进', () => {
    GameCore.loadSaveNode('ch1_01', [], []);
    finishTyping();
    expect(GameCore.chooseOption(0)).toEqual({ ok: false });
    expect(GameCore.getCurrentNodeId()).toBe('ch1_01');
  });
});

describe('结局条件判定', () => {
  it('结局管理：好感达到 HE 门槛返回 HE', () => {
    expect(EndingManager.getEndingForFavor('jiangling', 30).type).toBe('HE');
    expect(EndingManager.getEndingForFavor('jiangling', 100).type).toBe('HE');
  });

  it('边界值：好感低于 HE 门槛返回 BE', () => {
    expect(EndingManager.getEndingForFavor('jiangling', 29).type).toBe('BE');
    expect(EndingManager.getEndingForFavor('jiangling', 0).type).toBe('BE');
    expect(EndingManager.getEndingForFavor('jiangling', -10).type).toBe('BE');
  });

  it('异常输入：未知角色返回 null', () => {
    expect(EndingManager.getEndingForFavor('unknown_character', 100)).toBeNull();
  });

  it('结局分支：好感达标进入 HE 节点，未达标进入 BE 节点', () => {
    setTargetFavor('jiangling', 30);
    expect(GameCore.loadSaveNode('prologue_10_ending_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_10_he_ending');

    GameCore.resetProgress();
    FavorManager.restoreSnapshot({ jiangling: 29 });
    window.currentFavorTarget = 'jiangling';
    expect(GameCore.loadSaveNode('prologue_10_ending_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_10_be_ending');
  });

  it('结局分支：未锁定目标时按最高好感角色判定', () => {
    window.currentFavorTarget = null;
    FavorManager.restoreSnapshot({ jiangling: 35, linwanhe: 10 });
    expect(GameCore.loadSaveNode('prologue_10_ending_route', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('prologue_10_he_ending');
  });

  it('好感阈值：30 分进入 HE 线，29 分进入 BE 线', () => {
    setTargetFavor('jiangling', 30);
    expect(GameCore.loadSaveNode('jiangling_38', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('jiangling_39');

    GameCore.resetProgress();
    FavorManager.restoreSnapshot({ jiangling: 29 });
    window.currentFavorTarget = 'jiangling';
    expect(GameCore.loadSaveNode('jiangling_38', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('jiangling_40');
  });

  it('隐藏结局条件：90 分且触发全部隐藏剧情进入完美结局', () => {
    setTargetFavor('jiangling', 90);
    expect(
      GameCore.loadSaveNode('jiangling_38', [], [
        'jiangling_hidden_25',
        'jiangling_hidden_45'
      ])
    ).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('jiangling_perfect_ending');
  });

  it('隐藏结局条件：90 分但隐藏剧情不全时降级为 HE 线', () => {
    setTargetFavor('jiangling', 90);
    expect(
      GameCore.loadSaveNode('jiangling_38', [], ['jiangling_hidden_25'])
    ).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('jiangling_39');
  });

  it('边界值：未锁定目标时阈值节点保持原节点', () => {
    window.currentFavorTarget = null;
    FavorManager.restoreSnapshot({ jiangling: 90 });
    expect(GameCore.loadSaveNode('jiangling_38', [], [])).toBe(true);
    expect(GameCore.getCurrentNodeId()).toBe('jiangling_38');
  });
});
