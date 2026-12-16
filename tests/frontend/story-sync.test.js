import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { compareStory } = require('../../scripts/check-story-sync.js');

describe('剧本双数据源一致性', () => {
  it('story.json 与 FALLBACK_STORY 的节点和结局阈值完全一致', () => {
    const r = compareStory();
    expect(r.missingInFallback).toEqual([]);
    expect(r.missingInStory).toEqual([]);
    expect(r.thresholdMismatch).toEqual([]);
  });

  it('比对结果非空，防止解析失败时假绿', () => {
    const r = compareStory();
    expect(r.storyCount).toBeGreaterThan(1000);
    expect(r.fallbackCount).toBeGreaterThan(0);
  });
});
