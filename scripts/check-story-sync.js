#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STORY_PATH = path.join(ROOT, 'data', 'story.json');
const GAME_PATH = path.join(ROOT, 'js', 'game.js');
const MAX_DIFFS = 20;

/**
 * 从 js/game.js 中截取 FALLBACK_STORY 对象字面量并求值。
 * 通过括号配平定位结尾，跳过字符串内部的 { } 与转义字符。
 * 任何读取、截取或求值失败都直接抛出，不返回空结果。
 */
function readFallbackStory() {
  const source = fs.readFileSync(GAME_PATH, 'utf8');
  const marker = 'const FALLBACK_STORY = ';
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) {
    throw new Error('未找到 const FALLBACK_STORY = 定义');
  }

  const start = source.indexOf('{', markerIndex + marker.length);
  if (start === -1) {
    throw new Error('FALLBACK_STORY 后未找到对象起始 {');
  }

  let depth = 0;
  let inString = false;
  let quote = '';
  let escaped = false;

  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        inString = false;
        quote = '';
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      inString = true;
      quote = ch;
      continue;
    }

    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const literal = source.slice(start, i + 1);
        try {
          return new Function('return ' + literal)();
        } catch (error) {
          throw new Error(
            'FALLBACK_STORY 字面量求值失败：' +
              (error && error.message ? error.message : error)
          );
        }
      }
    }
  }

  throw new Error('FALLBACK_STORY 对象括号未闭合');
}

function normalizeBranches(node) {
  const branches = node && node.favorThresholdBranches;
  if (!Array.isArray(branches)) return null;
  return branches.map(function (item) {
    return {
      minFavor: item && item.minFavor,
      nextNode: item && item.nextNode
    };
  });
}

function formatBranches(branches) {
  if (branches === null) return '缺少 favorThresholdBranches';
  return branches
    .map(function (branch) {
      return 'minFavor=' + branch.minFavor + ', nextNode=' + branch.nextNode;
    })
    .join(' | ');
}

/**
 * 比对 data/story.json 与 js/game.js 的 FALLBACK_STORY。
 * 读取、JSON 解析或 FALLBACK 截取失败时直接抛出，避免测试假绿。
 */
function compareStory() {
  const story = JSON.parse(fs.readFileSync(STORY_PATH, 'utf8'));
  const fallback = readFallbackStory();

  const storyNodes =
    story && story.nodes && typeof story.nodes === 'object' ? story.nodes : {};
  const fallbackNodes =
    fallback && fallback.nodes && typeof fallback.nodes === 'object' ? fallback.nodes : {};

  const storyIds = Object.keys(storyNodes).sort();
  const fallbackIds = Object.keys(fallbackNodes).sort();
  const storySet = new Set(storyIds);
  const fallbackSet = new Set(fallbackIds);

  const missingInFallback = storyIds
    .filter(function (id) {
      return !fallbackSet.has(id);
    })
    .slice(0, MAX_DIFFS)
    .map(function (nodeId) {
      return { nodeId: nodeId, detail: '仅在 story.json 中存在' };
    });

  const missingInStory = fallbackIds
    .filter(function (id) {
      return !storySet.has(id);
    })
    .slice(0, MAX_DIFFS)
    .map(function (nodeId) {
      return { nodeId: nodeId, detail: '仅在 FALLBACK_STORY 中存在' };
    });

  const thresholdMismatch = [];
  const commonIds = storyIds.filter(function (id) {
    return fallbackSet.has(id);
  });

  for (const id of commonIds) {
    if (thresholdMismatch.length >= MAX_DIFFS) break;

    const storyBranches = normalizeBranches(storyNodes[id]);
    const fallbackBranches = normalizeBranches(fallbackNodes[id]);

    if (storyBranches === null && fallbackBranches === null) continue;

    const storyText = formatBranches(storyBranches);
    const fallbackText = formatBranches(fallbackBranches);

    if (storyText !== fallbackText) {
      thresholdMismatch.push({
        nodeId: id,
        detail: 'story.json: ' + storyText + '；FALLBACK: ' + fallbackText
      });
    }
  }

  return {
    storyCount: storyIds.length,
    fallbackCount: fallbackIds.length,
    missingInFallback: missingInFallback,
    missingInStory: missingInStory,
    thresholdMismatch: thresholdMismatch
  };
}

function runCli() {
  const result = compareStory();

  console.log(
    'story.json 节点数=' +
      result.storyCount +
      '，FALLBACK 节点数=' +
      result.fallbackCount
  );

  let diffCount = 0;

  if (result.missingInFallback.length > 0) {
    diffCount += result.missingInFallback.length;
    console.log(
      '\n仅在 story.json 中的节点（' +
        result.missingInFallback.length +
        ' 个，最多列出 ' +
        MAX_DIFFS +
        ' 个）：'
    );
    result.missingInFallback.forEach(function (item) {
      console.log('  - ' + item.nodeId + '：' + item.detail);
    });
  }

  if (result.missingInStory.length > 0) {
    diffCount += result.missingInStory.length;
    console.log(
      '\n仅在 FALLBACK_STORY 中的节点（' +
        result.missingInStory.length +
        ' 个，最多列出 ' +
        MAX_DIFFS +
        ' 个）：'
    );
    result.missingInStory.forEach(function (item) {
      console.log('  - ' + item.nodeId + '：' + item.detail);
    });
  }

  if (result.thresholdMismatch.length > 0) {
    diffCount += result.thresholdMismatch.length;
    console.log(
      '\nfavorThresholdBranches 不一致（' +
        result.thresholdMismatch.length +
        ' 个节点，最多列出 ' +
        MAX_DIFFS +
        ' 个）：'
    );
    result.thresholdMismatch.forEach(function (item) {
      console.log('  - ' + item.nodeId);
      console.log('      ' + item.detail);
    });
  }

  if (diffCount === 0) {
    console.log('✅ 剧本数据一致');
    process.exit(0);
  }

  process.exit(1);
}

if (require.main === module) {
  try {
    runCli();
  } catch (error) {
    console.error('❌ 校验失败：' + (error && error.message ? error.message : error));
    process.exit(1);
  }
}

module.exports = { compareStory };
