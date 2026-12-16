#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const STORY_PATH = path.join(ROOT, 'data', 'story.json');
const ENDING_PATH = path.join(ROOT, 'js', 'ending.js');

const CHARACTER_IDS = [
  'jiangling',
  'linwanhe',
  'chuzhao',
  'bailing',
  'zhangbiao',
  'wangpengxiang',
  'lihonglin',
  'liangzhijie'
];
const EXPECTED_THRESHOLDS = [90, 30, 0];
const MAX_NEXT_JUMPS = 3;

function readStory() {
  return JSON.parse(fs.readFileSync(STORY_PATH, 'utf8'));
}

function isEndingNode(node) {
  return Boolean(node && (node.isEnding || node.endingId));
}

/**
 * 从 nodeId 出发，最多跟随 MAX_NEXT_JUMPS 条 nextNode 边，判断能否到达结局节点。
 */
function canReachEnding(nodeId, nodes, depth, visited) {
  if (depth > MAX_NEXT_JUMPS) return false;
  if (visited.has(nodeId)) return false;
  visited.add(nodeId);

  const node = nodes[nodeId];
  if (!node) return false;
  if (isEndingNode(node)) return true;
  if (!node.nextNode) return false;

  return canReachEnding(node.nextNode, nodes, depth + 1, visited);
}

/**
 * 分类：任一分支在 3 跳内可到达结局节点，即归为「结局出口」；否则为「剧情分流」。
 */
function classifyNode(node, nodes) {
  return node.favorThresholdBranches.some(function (item) {
    return (
      item &&
      item.nextNode &&
      canReachEnding(item.nextNode, nodes, 0, new Set())
    );
  })
    ? 'ending'
    : 'plot';
}

/**
 * 结局出口严格校验：90/30/0、90 档隐藏标记、nextNode 存在、出口可达结局。
 */
function checkEndingExit(nodeId, node, nodes) {
  const branches = node.favorThresholdBranches;
  const issues = [];

  const thresholds = branches.map(function (item) {
    return Number(item && item.minFavor);
  });
  const sorted = thresholds.slice().sort(function (a, b) {
    return b - a;
  });

  if (
    sorted.length !== EXPECTED_THRESHOLDS.length ||
    sorted.some(function (value, index) {
      return value !== EXPECTED_THRESHOLDS[index];
    })
  ) {
    issues.push('阈值序列应为 90 / 30 / 0，实际为 ' + thresholds.join(' / '));
  }

  const perfectBranch = branches.find(function (item) {
    return Number(item && item.minFavor) === 90;
  });

  if (!perfectBranch || perfectBranch.requiresAllHiddenStories !== true) {
    issues.push('90 档缺少 requiresAllHiddenStories: true');
  }

  const exits = [];
  branches.forEach(function (item, index) {
    const nextNode = item && item.nextNode;
    exits.push(nextNode || '(空)');

    if (!nextNode || !nodes[nextNode]) {
      issues.push('第 ' + (index + 1) + ' 档 nextNode 不存在：' + (nextNode || '(空)'));
      return;
    }

    if (!canReachEnding(nextNode, nodes, 0, new Set())) {
      issues.push(
        '第 ' +
          (index + 1) +
          ' 档出口 ' +
          nextNode +
          ' 在 ' +
          MAX_NEXT_JUMPS +
          ' 跳内未到达结局节点'
      );
    }
  });

  return {
    nodeId: nodeId,
    thresholds: thresholds.join(' / '),
    perfectFlag:
      perfectBranch && perfectBranch.requiresAllHiddenStories === true ? '是' : '否',
    exits: exits.join(' / '),
    ok: issues.length === 0,
    issues: issues
  };
}

/**
 * 剧情分流轻量校验：nextNode 存在、minFavor 严格降序且无重复。
 */
function checkPlotBranch(nodeId, node, nodes) {
  const branches = node.favorThresholdBranches;
  const issues = [];

  const thresholds = branches.map(function (item) {
    return Number(item && item.minFavor);
  });

  branches.forEach(function (item, index) {
    const nextNode = item && item.nextNode;
    if (!nextNode || !nodes[nextNode]) {
      issues.push('第 ' + (index + 1) + ' 档 nextNode 不存在：' + (nextNode || '(空)'));
    }
  });

  for (let i = 1; i < thresholds.length; i += 1) {
    if (!(thresholds[i - 1] > thresholds[i])) {
      issues.push('minFavor 未严格降序：' + thresholds.join(' / '));
      break;
    }
  }

  if (new Set(thresholds).size !== thresholds.length) {
    issues.push('minFavor 存在重复值：' + thresholds.join(' / '));
  }

  return {
    nodeId: nodeId,
    thresholds: thresholds.join(' / '),
    branchCount: branches.length,
    ok: issues.length === 0,
    issues: issues
  };
}

function loadEndingManagerByVm() {
  const source = fs.readFileSync(ENDING_PATH, 'utf8');
  const sandbox = {
    window: {},
    console: {
      log: function () {},
      warn: function () {},
      error: function () {}
    }
  };

  sandbox.window.KCSJStore = {
    get: function () {
      return null;
    },
    set: function () {},
    remove: function () {}
  };
  sandbox.window.AuthManager = {
    recordEnding: function () {}
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: ENDING_PATH });

  const manager = sandbox.window.EndingManager;
  if (!manager || typeof manager.getEndingByType !== 'function') {
    throw new Error('ending.js 未导出可用的 window.EndingManager');
  }

  return manager;
}

function loadEndingConfigByRegex() {
  const source = fs.readFileSync(ENDING_PATH, 'utf8');
  const config = {};
  const blockPattern =
    /\{\s*id:\s*'([^']+)'[\s\S]*?type:\s*'(HE|BE|PERFECT)'[\s\S]*?minFavor:\s*(\d+)[\s\S]*?\}/g;
  let match = blockPattern.exec(source);

  while (match !== null) {
    config[match[1]] = {
      id: match[1],
      type: match[2],
      minFavor: Number(match[3])
    };
    match = blockPattern.exec(source);
  }

  if (Object.keys(config).length === 0) {
    throw new Error('无法从 ending.js 中提取结局配置');
  }

  return config;
}

function loadEndingConfig() {
  try {
    const manager = loadEndingManagerByVm();
    return {
      source: 'vm',
      getEnding: function (characterId, type) {
        return manager.getEndingByType(characterId, type);
      }
    };
  } catch (error) {
    const config = loadEndingConfigByRegex();
    return {
      source: 'regex',
      getEnding: function (characterId, type) {
        const found = Object.keys(config)
          .map(function (key) {
            return config[key];
          })
          .find(function (item) {
            return (
              item.type === type && item.id.indexOf(characterId + '_') === 0
            );
          });
        return found || null;
      }
    };
  }
}

function checkEndingConfig(endingConfig) {
  const rows = [];
  const issues = [];

  CHARACTER_IDS.forEach(function (characterId) {
    const he = endingConfig.getEnding(characterId, 'HE');
    const perfect = endingConfig.getEnding(characterId, 'PERFECT');
    const heFavor = he ? Number(he.minFavor) : null;
    const perfectFavor = perfect ? Number(perfect.minFavor) : null;

    if (heFavor !== 30) {
      issues.push(characterId + ' 的 HE 门槛为 ' + heFavor + '，应为 30');
    }
    if (perfectFavor !== 90) {
      issues.push(characterId + ' 的 PERFECT 门槛为 ' + perfectFavor + '，应为 90');
    }

    rows.push({
      characterId: characterId,
      he: heFavor,
      perfect: perfectFavor
    });
  });

  return { rows: rows, issues: issues };
}

function pad(value, width) {
  const text = String(value == null ? '' : value);
  return text + ' '.repeat(Math.max(0, width - text.length));
}

function main() {
  const story = readStory();
  const nodes = story && story.nodes && typeof story.nodes === 'object' ? story.nodes : {};
  const nodeIds = Object.keys(nodes).sort();

  const endingRows = [];
  const plotRows = [];
  let endingFailed = 0;
  let plotFailed = 0;

  nodeIds.forEach(function (nodeId) {
    const node = nodes[nodeId];
    if (!node || !Array.isArray(node.favorThresholdBranches)) return;

    if (classifyNode(node, nodes) === 'ending') {
      const result = checkEndingExit(nodeId, node, nodes);
      endingRows.push(result);
      if (!result.ok) endingFailed += 1;
    } else {
      const result = checkPlotBranch(nodeId, node, nodes);
      plotRows.push(result);
      if (!result.ok) plotFailed += 1;
    }
  });

  const endingConfig = loadEndingConfig();
  const endingResult = checkEndingConfig(endingConfig);

  console.log('');
  console.log('【结局出口校验】');
  console.log(
    [
      pad('节点 id', 24),
      pad('阈值序列', 18),
      pad('90档带隐藏剧情', 16),
      pad('出口节点', 52),
      '结论'
    ].join(' | ')
  );
  console.log(
    ['-'.repeat(24), '-'.repeat(18), '-'.repeat(16), '-'.repeat(52), '-'.repeat(20)].join(
      '-+-'
    )
  );
  endingRows.forEach(function (row) {
    console.log(
      [
        pad(row.nodeId, 24),
        pad(row.thresholds, 18),
        pad(row.perfectFlag, 16),
        pad(row.exits, 52),
        row.ok ? 'OK' : '不合规：' + row.issues.join('；')
      ].join(' | ')
    );
  });

  console.log('');
  console.log('【剧情分流（非结局出口）】');
  console.log('结构性校验，不参与结局规则');
  console.log(
    [pad('节点 id', 30), pad('阈值序列', 18), pad('分支数', 8), '结论'].join(' | ')
  );
  console.log(
    ['-'.repeat(30), '-'.repeat(18), '-'.repeat(8), '-'.repeat(24)].join('-+-')
  );
  plotRows.forEach(function (row) {
    console.log(
      [
        pad(row.nodeId, 30),
        pad(row.thresholds, 18),
        pad(row.branchCount, 8),
        row.ok ? 'OK' : '结构异常：' + row.issues.join('；')
      ].join(' | ')
    );
  });

  console.log('');
  console.log('ending.js 配置来源：' + endingConfig.source);
  console.log('');
  console.log(
    [pad('角色', 20), pad('HE 门槛', 12), pad('PERFECT 门槛', 16), '结论'].join(' | ')
  );
  console.log(
    ['-'.repeat(20), '-'.repeat(12), '-'.repeat(16), '-'.repeat(20)].join('-+-')
  );

  endingResult.rows.forEach(function (row) {
    const ok = row.he === 30 && row.perfect === 90;
    console.log(
      [
        pad(row.characterId, 20),
        pad(row.he == null ? '(缺失)' : row.he, 12),
        pad(row.perfect == null ? '(缺失)' : row.perfect, 16),
        ok ? 'OK' : '不合规'
      ].join(' | ')
    );
  });

  if (endingResult.issues.length > 0) {
    console.log('');
    console.log('ending.js 门槛问题：');
    endingResult.issues.forEach(function (issue) {
      console.log('  - ' + issue);
    });
  }

  console.log('');
  console.log('结局出口 ' + endingRows.length + ' 个，不合规 ' + endingFailed + ' 个');
  console.log('剧情分流 ' + plotRows.length + ' 个，结构异常 ' + plotFailed + ' 个');

  const failed = endingFailed + plotFailed + endingResult.issues.length;
  if (failed > 0) {
    process.exit(1);
  }
}

try {
  main();
} catch (error) {
  console.error('❌ 校验失败：' + (error && error.message ? error.message : error));
  process.exit(1);
}
