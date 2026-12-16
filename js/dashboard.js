/**
 * dashboard.js —— 角色图鉴 · 数据看板
 * 使用 Chart.js（CDN）展示：
 *   1. 当前性别 4 位可攻略角色的好感度雷达图
 *   2. 结局 / 回忆CG / 心动日记三类收集进度环形图（中心为总进度）
 *   3. 主线章节推进柱状图
 *
 * 数据来源：本地存档 + 收集记录；登录状态下先拉取云端存档再渲染。
 * 本模块只读取既有数据，不修改图鉴、存档与收集逻辑。
 */
window.GalleryDashboard = (function () {
  const CHAPTERS = [
    { key: 'prologue', shortName: '序章', fullName: '序章 · 心动初见', total: 8 },
    { key: 'ch1', shortName: '第一章', fullName: '第一章 · 初见小屋', total: 30 },
    { key: 'ch2', shortName: '第二章', fullName: '第二章 · 日常升温', total: 25 },
    { key: 'ch3', shortName: '第三章', fullName: '第三章 · 偏爱夜降临', total: 25 },
    { key: 'ch4', shortName: '第四章', fullName: '第四章 · 最终告白', total: 25 }
  ];

  const COLLECTION_META = [
    { key: 'endings', label: '结局', color: '#cf5478', soft: 'rgba(196, 75, 113, 0.12)' },
    { key: 'cgs', label: '回忆CG', color: '#b98bd9', soft: 'rgba(185, 139, 217, 0.14)' },
    { key: 'diary', label: '心动日记', color: '#d7a35f', soft: 'rgba(215, 163, 95, 0.16)' }
  ];

  const COLOR_ROSE = '#d75c80';
  const COLOR_ROSE_SOFT = 'rgba(236, 131, 164, 0.18)';
  const COLOR_GRID = 'rgba(196, 75, 113, 0.13)';
  const COLOR_TEXT_SOFT = '#8e7080';
  const COLOR_TEXT_FAINT = '#b197a4';

  let charts = { favor: null, collection: null, chapter: null };
  let lastOptions = { gender: 'female', spectator: false, sync: false };
  let renderSeq = 0;
  let elements = null;

  function getElements() {
    if (elements) return elements;
    elements = {
      root: document.getElementById('galleryDashboardView'),
      syncHint: document.getElementById('dashboardSyncHint'),
      refresh: document.getElementById('dashboardRefreshBtn'),
      favorTag: document.getElementById('dashboardFavorTag'),
      favorFoot: document.getElementById('dashboardFavorFoot'),
      favorCanvas: document.getElementById('dashboardFavorChart'),
      collectionTag: document.getElementById('dashboardCollectionTag'),
      donutPercent: document.getElementById('dashboardDonutPercent'),
      donutCanvas: document.getElementById('dashboardCollectionChart'),
      legend: document.getElementById('dashboardLegend'),
      chapterCanvas: document.getElementById('dashboardChapterChart'),
      chapterFoot: document.getElementById('dashboardChapterFoot'),
      fallback: document.getElementById('dashboardFallback')
    };
    return elements;
  }

  /* ==================== 存档与收集数据 ==================== */

  function readAllSaveData() {
    const list = [];
    if (!window.SaveManager) return list;

    if (typeof SaveManager.getAutoSlot === 'function') {
      const auto = SaveManager.getAutoSlot();
      if (auto && auto.data) list.push(auto.data);
    }
    if (typeof SaveManager.listSlots === 'function') {
      SaveManager.listSlots().forEach(function (entry) {
        if (entry && entry.data) list.push(entry.data);
      });
    }
    return list;
  }

  function getLatestSaveData() {
    if (window.SaveManager && typeof SaveManager.getLatestSlot === 'function') {
      const latest = SaveManager.getLatestSlot();
      if (latest && latest.data) return latest.data;
    }
    return null;
  }

  /**
   * 合并多份好感快照，逐角色取最大值
   */
  function mergeFavorSnapshots(list) {
    const merged = {};
    (Array.isArray(list) ? list : []).forEach(function (source) {
      if (!source) return;
      Object.keys(source).forEach(function (roleId) {
        const value = Number(source[roleId]);
        if (!Number.isFinite(value)) return;
        merged[roleId] = Math.max(merged[roleId] || 0, value);
      });
    });
    return merged;
  }

  /**
   * 好感度快照：合并当前游戏内数值、自动档与全部手动档，逐角色取较高值
   */
  function getFavorSnapshot() {
    const sources = [];
    if (window.FavorManager && typeof FavorManager.getSnapshot === 'function') {
      sources.push(FavorManager.getSnapshot());
    }

    if (window.SaveManager && typeof SaveManager.getAutoSlot === 'function') {
      const auto = SaveManager.getAutoSlot();
      if (auto && auto.data && auto.data.favor && typeof auto.data.favor === 'object') {
        sources.push(auto.data.favor);
      }
    }

    if (window.SaveManager && typeof SaveManager.listSlots === 'function') {
      SaveManager.listSlots().forEach(function (entry) {
        if (entry && entry.data && entry.data.favor && typeof entry.data.favor === 'object') {
          sources.push(entry.data.favor);
        }
      });
    }

    return mergeFavorSnapshots(sources);
  }

  function getDisplayCharacters(gender, spectator) {
    if (
      !spectator &&
      Array.isArray(window.currentTargetList) &&
      window.currentTargetList.length
    ) {
      return window.currentTargetList.slice(0, 4);
    }

    const all = Array.isArray(window.allCharacters) ? window.allCharacters : [];
    return all
      .filter(function (character) {
        return character.gender === gender;
      })
      .slice(0, 4);
  }

  function getCharacterCollectionStats(character, spectator) {
    const endings = window.EndingManager
      ? EndingManager.getEndingsForCharacter(character.id)
      : [];
    const cgs = window.MemoryCGManager
      ? MemoryCGManager.getCharacterCGs(character.id)
      : [];
    const diaryTotal = window.DiaryManager
      ? DiaryManager.getCharacterCount(character.id)
      : 0;

    // 旁观视角不展示真实解锁数量，与收集图鉴保持一致
    const endingUnlocked = spectator
      ? 0
      : endings.filter(function (ending) {
          return EndingManager.isUnlocked(ending.id);
        }).length;
    const cgUnlocked = spectator
      ? 0
      : cgs.filter(function (cg) {
          return cg.unlocked;
        }).length;
    const diaryUnlocked =
      spectator || !window.DiaryManager
        ? 0
        : DiaryManager.getUnlockedCount(character.id);

    return {
      endingTotal: endings.length,
      endingUnlocked: endingUnlocked,
      cgTotal: cgs.length,
      cgUnlocked: cgUnlocked,
      diaryTotal: diaryTotal,
      diaryUnlocked: diaryUnlocked
    };
  }

  /**
   * 当前视角 4 位角色的收集汇总：结局 / 回忆CG / 心动日记
   */
  function getCollectionStats(characters, spectator) {
    const summary = {
      endings: { unlocked: 0, total: 0 },
      cgs: { unlocked: 0, total: 0 },
      diary: { unlocked: 0, total: 0 }
    };

    (characters || []).forEach(function (character) {
      const stats = getCharacterCollectionStats(character, spectator);
      summary.endings.unlocked += stats.endingUnlocked;
      summary.endings.total += stats.endingTotal;
      summary.cgs.unlocked += stats.cgUnlocked;
      summary.cgs.total += stats.cgTotal;
      summary.diary.unlocked += stats.diaryUnlocked;
      summary.diary.total += stats.diaryTotal;
    });

    let unlocked = 0;
    let total = 0;
    COLLECTION_META.forEach(function (meta) {
      const item = summary[meta.key];
      item.percent = item.total
        ? Math.round((item.unlocked / item.total) * 100)
        : 0;
      unlocked += item.unlocked;
      total += item.total;
    });

    return {
      items: summary,
      unlocked: unlocked,
      total: total,
      percent: total ? Math.round((unlocked / total) * 100) : 0
    };
  }

  /* ==================== 章节推进 ==================== */

  function parseChapterNode(nodeId) {
    const match = String(nodeId || '').match(/^(prologue|ch1|ch2|ch3|ch4)_(\d{1,2})$/);
    if (!match) return null;

    const index = CHAPTERS.findIndex(function (chapter) {
      return chapter.key === match[1];
    });
    if (index === -1) return null;

    return {
      chapterIndex: index,
      nodeIndex: Math.max(1, Number(match[2]) || 1)
    };
  }

  /**
   * 从一批节点 id 计算各章节状态
   */
  function computeChapterStates(nodeIds) {
    let best = null;
    (Array.isArray(nodeIds) ? nodeIds : []).forEach(function (nodeId) {
      const parsed = parseChapterNode(nodeId);
      if (!parsed) return;
      if (
        !best ||
        parsed.chapterIndex > best.chapterIndex ||
        (parsed.chapterIndex === best.chapterIndex && parsed.nodeIndex > best.nodeIndex)
      ) {
        best = parsed;
      }
    });

    return CHAPTERS.map(function (chapter, index) {
      if (!best) {
        return {
          chapter: chapter,
          percent: 0,
          done: false,
          current: false,
          nodeIndex: 0,
          status: '暂无进度'
        };
      }

      if (index < best.chapterIndex) {
        return {
          chapter: chapter,
          percent: 100,
          done: true,
          current: false,
          nodeIndex: chapter.total,
          status: '已完成'
        };
      }

      if (index > best.chapterIndex) {
        return {
          chapter: chapter,
          percent: 0,
          done: false,
          current: false,
          nodeIndex: 0,
          status: '未开始'
        };
      }

      const nodeIndex = Math.min(best.nodeIndex, chapter.total);
      const percent = Math.min(100, Math.round((nodeIndex / chapter.total) * 100));
      return {
        chapter: chapter,
        percent: percent,
        done: percent >= 100,
        current: true,
        nodeIndex: nodeIndex,
        status: percent >= 100 ? '已完成' : '推进中'
      };
    });
  }

  /**
   * 取所有本地存档与当前游戏节点中推进得最远的主线章节位置
   */
  function getChapterStates() {
    const nodeIds = [];
    if (window.GameCore && typeof GameCore.getCurrentNodeId === 'function') {
      const current = GameCore.getCurrentNodeId();
      if (current) nodeIds.push(current);
    }
    readAllSaveData().forEach(function (data) {
      if (data && data.currentNodeId) nodeIds.push(data.currentNodeId);
    });

    return computeChapterStates(nodeIds);
  }

  /* ==================== 图表渲染 ==================== */

  function applyChartDefaults() {
    if (!window.Chart) return;
    const computed = window.getComputedStyle
      ? window.getComputedStyle(document.body)
      : null;
    Chart.defaults.font.family =
      (computed && computed.fontFamily) || '"PingFang SC", "Microsoft YaHei", sans-serif';
    Chart.defaults.color = COLOR_TEXT_SOFT;
  }

  function createChart(key, canvas, config) {
    if (!canvas) return;
    if (charts[key]) {
      charts[key].destroy();
      charts[key] = null;
    }
    charts[key] = new Chart(canvas.getContext('2d'), config);
  }

  function renderFavor(gender, spectator) {
    const el = getElements();
    const characters = getDisplayCharacters(gender, spectator);
    const favor = getFavorSnapshot();
    const labels = characters.map(function (character) {
      return character.name || '未命名';
    });
    const values = characters.map(function (character) {
      return Math.max(0, Number(favor[character.id]) || 0);
    });

    const maxValue = values.reduce(function (max, value) {
      return Math.max(max, value);
    }, 0);
    const suggestedMax = Math.max(20, Math.ceil(maxValue / 10) * 10);

    if (el.favorTag) {
      el.favorTag.textContent = gender === 'male' ? '男嘉宾' : '女嘉宾';
    }
    if (el.favorFoot) {
      el.favorFoot.textContent = spectator
        ? '旁观视角 · ' + (gender === 'male' ? '男嘉宾' : '女嘉宾') + ' 基础好感对比'
        : '当前视角 4 位心动嘉宾的好感对比';
    }

    createChart('favor', el.favorCanvas, {
      type: 'radar',
      data: {
        labels: labels,
        datasets: [
          {
            label: '好感度',
            data: values,
            borderColor: COLOR_ROSE,
            borderWidth: 2,
            backgroundColor: COLOR_ROSE_SOFT,
            pointBackgroundColor: COLOR_ROSE,
            pointBorderColor: '#fffafb',
            pointBorderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 650 },
        layout: { padding: 6 },
        scales: {
          r: {
            beginAtZero: true,
            suggestedMax: suggestedMax,
            angleLines: { color: COLOR_GRID },
            grid: { color: COLOR_GRID },
            pointLabels: {
              color: COLOR_TEXT_SOFT,
              font: { size: 13, weight: '600' }
            },
            ticks: {
              display: true,
              backdropColor: 'transparent',
              color: COLOR_TEXT_FAINT,
              font: { size: 10 },
              stepSize: Math.max(5, Math.ceil(suggestedMax / 4))
            }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(92, 57, 72, 0.9)',
            padding: 10,
            cornerRadius: 10,
            displayColors: false,
            callbacks: {
              label: function (context) {
                return '好感度 ' + context.parsed.r;
              }
            }
          }
        }
      }
    });
  }

  function renderCollection(gender, spectator) {
    const el = getElements();
    const characters = getDisplayCharacters(gender, spectator);
    const stats = getCollectionStats(characters, spectator);

    if (el.collectionTag) {
      el.collectionTag.textContent = gender === 'male' ? '男嘉宾' : '女嘉宾';
    }

    if (el.donutPercent) {
      el.donutPercent.textContent = stats.percent + '%';
    }

    if (el.legend) {
      el.legend.innerHTML = COLLECTION_META.map(function (meta) {
        const item = stats.items[meta.key];
        return (
          '<span class="dashboard-legend-item">' +
            '<i class="dashboard-legend-dot" style="background:' + meta.color + '"></i>' +
            meta.label +
            '<strong>' + item.unlocked + ' / ' + item.total + '</strong>' +
            '<em>' + item.percent + '%</em>' +
          '</span>'
        );
      }).join('');
    }

    const datasets = COLLECTION_META.map(function (meta) {
      const item = stats.items[meta.key];
      const locked = Math.max(0, item.total - item.unlocked);
      return {
        label: meta.label,
        data: [item.unlocked, locked],
        backgroundColor: [meta.color, meta.soft],
        borderColor: '#fffafb',
        borderWidth: 2,
        hoverOffset: 4
      };
    });

    createChart('collection', el.donutCanvas, {
      type: 'doughnut',
      data: {
        labels: ['已解锁', '未收集'],
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        spacing: 2,
        animation: { duration: 650 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(92, 57, 72, 0.9)',
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              title: function (items) {
                return items.length ? items[0].dataset.label : '';
              },
              label: function (context) {
                const meta = COLLECTION_META[context.datasetIndex];
                const item = stats.items[meta.key];
                if (context.dataIndex === 0) {
                  return '已解锁 ' + item.unlocked + ' / ' + item.total + '（' + item.percent + '%）';
                }
                return '未收集 ' + (item.total - item.unlocked) + ' 项';
              }
            }
          }
        }
      }
    });
  }

  function renderChapter() {
    const el = getElements();
    const states = getChapterStates();
    const active = states.find(function (state) {
      return state.current && !state.done;
    });
    const allDone = states.every(function (state) {
      return state.done;
    });

    if (el.chapterFoot) {
      if (active) {
        el.chapterFoot.textContent =
          '最近进度：' + active.chapter.fullName + ' · ' +
          active.nodeIndex + ' / ' + active.chapter.total + ' 节点';
      } else if (allDone) {
        el.chapterFoot.textContent = '主线章节已全部完成';
      } else {
        el.chapterFoot.textContent = '暂无章节存档，推进剧情后自动更新';
      }
    }

    createChart('chapter', el.chapterCanvas, {
      type: 'bar',
      data: {
        labels: states.map(function (state) {
          return state.chapter.shortName;
        }),
        datasets: [
          {
            label: '章节进度',
            data: states.map(function (state) {
              return state.percent;
            }),
            backgroundColor: states.map(function (state) {
              return state.done ? '#e4708f' : 'rgba(196, 75, 113, 0.16)';
            }),
            hoverBackgroundColor: states.map(function (state) {
              return state.done ? '#cf5478' : 'rgba(196, 75, 113, 0.3)';
            }),
            borderRadius: 8,
            maxBarThickness: 48
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 650 },
        layout: { padding: { top: 6 } },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: COLOR_TEXT_SOFT,
              font: { size: 12, weight: '600' }
            }
          },
          y: {
            beginAtZero: true,
            max: 100,
            ticks: {
              stepSize: 25,
              color: COLOR_TEXT_FAINT,
              font: { size: 10 },
              callback: function (value) {
                return value + '%';
              }
            },
            grid: { color: COLOR_GRID },
            border: { display: false }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(92, 57, 72, 0.9)',
            padding: 10,
            cornerRadius: 10,
            displayColors: false,
            callbacks: {
              title: function (items) {
                return items.length ? states[items[0].dataIndex].chapter.fullName : '';
              },
              label: function (context) {
                const state = states[context.dataIndex];
                if (state.done) {
                  return '已完成 · ' + state.chapter.total + ' / ' + state.chapter.total + ' 节点';
                }
                if (state.nodeIndex > 0) {
                  return '推进中 · ' + state.nodeIndex + ' / ' + state.chapter.total +
                    ' 节点（' + state.percent + '%）';
                }
                return '未开始';
              }
            }
          }
        }
      }
    });
  }

  /* ==================== 数据同步与入口 ==================== */

  function setSyncHint(text) {
    const el = getElements();
    if (el.syncHint) el.syncHint.textContent = text;
  }

  function nowText() {
    try {
      return new Date().toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return '';
    }
  }

  async function render(options) {
    const config = options || {};
    const el = getElements();
    if (!el.root) return;

    lastOptions = {
      gender: config.gender === 'male' ? 'male' : 'female',
      spectator: Boolean(config.spectator)
    };

    if (!window.Chart) {
      if (el.fallback) el.fallback.hidden = false;
      setSyncHint('图表组件加载失败，请检查网络后刷新页面');
      return;
    }
    if (el.fallback) el.fallback.hidden = true;

    const seq = ++renderSeq;
    const loggedIn = Boolean(
      window.AuthManager &&
      typeof AuthManager.isLoggedIn === 'function' &&
      AuthManager.isLoggedIn()
    );

    if (config.sync) {
      if (loggedIn) {
        setSyncHint('正在从云端同步存档…');
        try {
          const result = await AuthManager.pullSaves();
          if (seq !== renderSeq) return;
          setSyncHint(
            '已同步云端存档' +
            (result && result.imported > 0 ? ' · 导入 ' + result.imported + ' 条' : '') +
            ' · ' + nowText()
          );
        } catch (error) {
          if (seq !== renderSeq) return;
          setSyncHint('云端同步失败，当前展示本地数据 · ' + nowText());
        }
      } else {
        setSyncHint('游客模式 · 数据来自本地存档与收集记录 · ' + nowText());
      }
    } else {
      setSyncHint(
        loggedIn
          ? '已登录 · 点击「刷新数据」同步云端存档'
          : '游客模式 · 数据来自本地存档与收集记录'
      );
    }

    // 收集数据来自异步加载的本地数据文件
    if (window.DiaryManager && typeof DiaryManager.ensureLoaded === 'function') {
      await DiaryManager.ensureLoaded();
    }
    if (window.MemoryCGManager && typeof MemoryCGManager.ensureLoaded === 'function') {
      await MemoryCGManager.ensureLoaded();
    }
    if (seq !== renderSeq) return;

    applyChartDefaults();
    renderFavor(lastOptions.gender, lastOptions.spectator);
    renderCollection(lastOptions.gender, lastOptions.spectator);
    renderChapter();
  }

  function refresh() {
    return render({
      gender: lastOptions.gender,
      spectator: lastOptions.spectator,
      sync: true
    });
  }

  function bindEvents() {
    const el = getElements();
    if (!el.refresh || el.refresh.dataset.bound === '1') return;
    el.refresh.dataset.bound = '1';
    el.refresh.addEventListener('click', function () {
      refresh();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }

  window.KCSJDashboard = window.KCSJDashboard || {};
  window.KCSJDashboard._internal = {
    computeChapterStates: computeChapterStates,
    mergeFavorSnapshots: mergeFavorSnapshots
  };

  return {
    render: render,
    refresh: refresh
  };
})();
