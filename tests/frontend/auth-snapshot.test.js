import { describe, test, expect, beforeAll, beforeEach } from 'vitest';

import { loadScripts } from './helpers/load-scripts';

beforeAll(() => {
  loadScripts(['js/auth.js']);
});

beforeEach(() => {
  window.playerGender = null;
  window.playerName = '';
  window.playerAvatar = null;
});

describe('AuthManager.buildSnapshot 云端快照优先级', () => {
  test('row.snapshot 完整时直接使用快照，player 取自快照而非 user 参数', () => {
    const snapshot = {
      schema_version: 1,
      player: { gender: 'female', name: '快照身份', avatar: 'avatar_snapshot' },
      playerGender: 'female',
      playerName: '快照身份',
      playerAvatar: 'avatar_snapshot',
      currentNodeId: 'ch3_25',
      favor: { jiangling: 42 },
      currentFavorTarget: 'jiangling',
      unlockedEndings: ['jiangling_he'],
      metCharacters: ['jiangling'],
      hiddenStories: ['hidden_25'],
      sceneState: { background: 'bg' },
      messages: { day: 2 },
      dates: { week: 3 },
      dailyEvents: { dayKey: 'd3-w2' },
      activity: { day: 3 },
      timestamp: 1764000000400
    };

    const result = window.AuthManager.buildSnapshot(
      {
        save_id: 501,
        snapshot,
        current_node: 'ch1_01'
      },
      {
        gender: 'male',
        player_name: '账号身份',
        avatar: null
      }
    );

    expect(result).toEqual(snapshot);
    expect(result.player.gender).toBe('female');
    expect(result.playerGender).toBe('female');
  });

  test('row.snapshot 为 null 时走旧版兼容路径，结果与现有行为一致', () => {
    const row = {
      save_id: 502,
      current_node: 'ch1_16',
      favor_data: { jiangling: 12 },
      unlocked_endings: ['ch1_he'],
      game_progress: { timestamp: 1764000000500 },
      update_time: '2026-01-01T00:00:00.000Z'
    };
    const user = {
      gender: 'male',
      player_name: '旧版玩家',
      avatar: null,
      avatar_style: null
    };

    const result = window.AuthManager.buildSnapshot(row, user);

    expect(result).toEqual({
      playerGender: 'male',
      playerName: '旧版玩家',
      playerAvatar: null,
      currentNodeId: 'ch1_16',
      favor: { jiangling: 12 },
      currentFavorTarget: null,
      unlockedEndings: ['ch1_he'],
      metCharacters: [],
      hiddenStories: [],
      sceneState: null,
      messages: null,
      dates: null,
      dailyEvents: null,
      activity: null,
      timestamp: 1764000000500
    });
  });

  test('user.gender 与 player_name 为空但快照含 player 时仍能构建', () => {
    const snapshot = {
      schema_version: 1,
      player: { gender: 'female', name: '快照自带身份', avatar: 'avatar_snapshot' },
      currentNodeId: 'ch1_01',
      favor: {},
      timestamp: 1764000000600
    };

    const result = window.AuthManager.buildSnapshot(
      { save_id: 503, snapshot },
      { gender: '', player_name: '', avatar: null }
    );

    expect(result).not.toBeNull();
    expect(result).toEqual(snapshot);
    expect(result.player.gender).toBe('female');
  });
});
