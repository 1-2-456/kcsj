/**
 * ending.js —— 结局数据与解锁管理
 * 职责：
 *   1. 为 8 位可攻略角色各定义 HE / BE 两个结局
 *   2. 全局记录已解锁结局 id，并持久化到 localStorage
 *   3. 根据角色当前好感度判定 HE / BE
 *   4. 为图鉴与存档提供结局查询、快照与合并恢复
 */

window.EndingManager = (function () {
  const UNLOCK_STORAGE_KEY = 'unlocked_endings';

  /* 结局定义：HE 需要好感达标，BE 为好感不足 */
  const ENDINGS = {
    jiangling: [
      {
        id: 'jiangling_he',
        type: 'HE',
        title: '曲奇香里的偏爱',
        description:
          '你读懂了江玲藏在甜点里的心意。心动小屋的最后一晚，她把第一块写着「偏爱」的曲奇放进你手里，轻声说以后也想一直做给你吃。',
        minFavor: 30
      },
      {
        id: 'jiangling_be',
        type: 'BE',
        title: '放凉的曲奇',
        description:
          '你把心意留在了没说出口的犹豫里。离开那天，厨房的烤箱还温着，那盘曲奇却再也没有等到品尝它的人。',
        minFavor: 0
      }
    ],
    linwanhe: [
      {
        id: 'linwanhe_he',
        type: 'HE',
        title: '深夜电台的回音',
        description:
          '最后一晚，林晚禾把耳机分给你一只。电台里播放的，是你们第一次见面时的那首歌，她轻声说，这次不想再错过。',
        minFavor: 30
      },
      {
        id: 'linwanhe_be',
        type: 'BE',
        title: '未寄出的歌单',
        description:
          '你把心动藏进了很长的沉默里。林晚禾的深夜歌单停留在最后一首未命名的歌，像一句没来得及说出口的晚安。',
        minFavor: 0
      }
    ],
    chuzhao: [
      {
        id: 'chuzhao_he',
        type: 'HE',
        title: '奔向你的晴天',
        description:
          '楚昭在花园尽头朝你挥手，像每一次直球又热烈的靠近。你终于跑向她，也跑进了那个永远晴朗的夏天。',
        minFavor: 30
      },
      {
        id: 'chuzhao_be',
        type: 'BE',
        title: '错过的出发',
        description:
          '你们约好一起去看日出，却谁也没有先开口。后来楚昭背着行囊去了很远的地方，照片里只剩下一个人的天空。',
        minFavor: 0
      }
    ],
    bailing: [
      {
        id: 'bailing_he',
        type: 'HE',
        title: '写给偏爱的副歌',
        description:
          '白伶在舞台上为你弹了那首新歌。副歌响起时，她抬眼看向你，嘴硬地说只是顺手写的，耳尖却红得很诚实。',
        minFavor: 30
      },
      {
        id: 'bailing_be',
        type: 'BE',
        title: '散场的安可',
        description:
          '演出结束，白伶在空荡的舞台坐到很晚。她没有等到那句挽留，只把没唱完的安可留在了熄灭的灯里。',
        minFavor: 0
      }
    ],
    zhangbiao: [
      {
        id: 'zhangbiao_he',
        type: 'HE',
        title: '一日三餐的偏爱',
        description:
          '张标把最后一顿晚餐做成你最喜欢的味道。他解下围裙，认真地说，想把往后每一餐都留给你。',
        minFavor: 30
      },
      {
        id: 'zhangbiao_be',
        type: 'BE',
        title: '冷掉的晚餐',
        description:
          '你离开的那天，张标还是做了一桌菜。热气一点点散掉，像那些没被回应的照顾，最后只剩下安静的厨房。',
        minFavor: 0
      }
    ],
    wangpengxiang: [
      {
        id: 'wangpengxiang_he',
        type: 'HE',
        title: '每场比赛都有你',
        description:
          '王鹏翔把一张折得皱巴巴的球票放进你手心，紧张得声音都在发抖。他说以后每一场比赛，都想在看台上第一眼看到你。',
        minFavor: 30
      },
      {
        id: 'wangpengxiang_be',
        type: 'BE',
        title: '散场后的球场',
        description:
          '他挠着头笑说没事，转身后却在空球场坐到很晚。第二天见面，他还是那个最会活跃气氛的人，只是不再把最后一瓶水留给你。',
        minFavor: 0
      }
    ],
    lihonglin: [
      {
        id: 'lihonglin_he',
        type: 'HE',
        title: '只对你运行的代码',
        description:
          '李泓霖把电脑转过来，屏幕上是一个只写了你名字的小程序。他别开脸，声音很低：「运行一下。结果……是我喜欢你。」',
        minFavor: 30
      },
      {
        id: 'lihonglin_be',
        type: 'BE',
        title: '未响应的请求',
        description:
          '李泓霖沉默了几秒，只说了一句「知道了」。后来他依旧坐在角落写代码，只是不再主动把修好的东西发给你。',
        minFavor: 0
      }
    ],
    liangzhijie: [
      {
        id: 'liangzhijie_he',
        type: 'HE',
        title: '只唱给你的歌',
        description:
          '梁智杰抱着吉他坐在灯下，把一首从未公开的歌唱给你听。唱到最后一句，他抬头看你：「以后，只唱给你一个人听。」',
        minFavor: 30
      },
      {
        id: 'liangzhijie_be',
        type: 'BE',
        title: '写进歌里的祝福',
        description:
          '梁智杰听完，温柔地笑了笑，说会把这份心意写成一首歌。后来你偶尔听见那段旋律，温暖，却始终没有再唱到结尾。',
        minFavor: 0
      }
    ]
  };

  /* 完美隐藏结局：好感≥90 且触发过该角色全部隐藏剧情 */
  const PERFECT_ENDINGS = {
    jiangling: {
      id: 'jiangling_perfect',
      type: 'PERFECT',
      title: '把偏爱写进片尾曲',
      description:
        '小屋最后一场放映会上，江玲把镜头留给了你们一起做过的每一件小事。片尾亮起时，她递来一只系着缎带的木盒，里面是第一块写着「偏爱」的曲奇，还有一张新节目的嘉宾邀请函。她认真地看着你：「这一次，不是学姐照顾后辈，是我想把往后每一段故事，都和你一起拍完。」',
      minFavor: 90,
      requiresHiddenStories: true
    },
    linwanhe: {
      id: 'linwanhe_perfect',
      type: 'PERFECT',
      title: '深夜电台永不落幕',
      description:
        '最后一晚，林晚禾把直播间搬到阳台，只留一盏小灯和两只耳机。她念完写给自己的最后一封信，又把频道的备用钥匙放进你手心：「以后不管多晚，只要你按下播放键，我都会在。」频道没有关闭，片尾音乐里藏着你们第一次见面时的那首歌，也藏着她没说完的余生。',
      minFavor: 90,
      requiresHiddenStories: true
    },
    chuzhao: {
      id: 'chuzhao_perfect',
      type: 'PERFECT',
      title: '晴天终点是你',
      description:
        '楚昭兑现了那个看日出的约定。山顶风很大，她把第一块完赛奖牌挂到你脖子上，又把自己的外套披到你肩上。太阳跃出云海时，她笑着大声喊你的名字：「以后每一场比赛、每一段路，我都想在看台上第一眼找到你。」这一次，终点不是奖杯，是你。',
      minFavor: 90,
      requiresHiddenStories: true
    },
    bailing: {
      id: 'bailing_perfect',
      type: 'PERFECT',
      title: '偏爱是唯一安可',
      description:
        '散场后的 livehouse 只剩一盏顶灯，白伶却重新抱起键盘，把你叫到舞台中央。她唱了一首从未公开的歌，唱到副歌时耳尖通红：「这首歌没有名字，因为我想等你来取。」灯灭之前，她把唯一的 demo 放进你手里，嘴硬地补了一句：「以后安可只唱给你，听见没有。」',
      minFavor: 90,
      requiresHiddenStories: true
    },
    zhangbiao: {
      id: 'zhangbiao_perfect',
      type: 'PERFECT',
      title: '三餐四季都有你',
      description:
        '张标把最后一顿晚餐做成四菜一汤，桌角放着一本手写菜谱和一把系着红绳的钥匙。他解下围裙，第一次没有急着收拾厨房，而是认真地说：「菜谱里留了空白页，想和你一起写。以后三餐、四季、逢年过节，都让我来照顾你，好不好？」窗外的灯亮起来，像一桌永远不会散的晚饭。',
      minFavor: 90,
      requiresHiddenStories: true
    },
    wangpengxiang: {
      id: 'wangpengxiang_perfect',
      type: 'PERFECT',
      title: '冠军看台与你',
      description:
        '最后一场比赛结束，王鹏翔穿过人群，把冠军奖杯塞进你怀里，又把一件印着你名字的球衣披到你肩上。他喘着气笑：「他们都说我是今天的关键先生，可我知道，是因为看台上有人一直在。」他郑重地牵起你的手：「下一场、下下场，还有以后每一场，你愿意一直坐我的第一排吗？」',
      minFavor: 90,
      requiresHiddenStories: true
    },
    lihonglin: {
      id: 'lihonglin_perfect',
      type: 'PERFECT',
      title: '只为你开源的未来',
      description:
        '李泓霖把电脑转向你，屏幕上是运行了一整个夏天的程序。输入你的名字，画面里便亮起小屋的灯、厨房的热气、花园的晚风，还有每一天的晚安。他把代码最后一行留给你亲手按下运行键：「这个项目没有备份，也没有别人。我的未来只对你开源。」说完，他轻轻握住了你的手。',
      minFavor: 90,
      requiresHiddenStories: true
    },
    liangzhijie: {
      id: 'liangzhijie_perfect',
      type: 'PERFECT',
      title: '写给你的最后一首',
      description:
        '告别篝火燃到最亮时，梁智杰抱着吉他坐到你对面的木椅上。他把整个夏天写进一首歌，最后一句没有唱出来，只是看着你轻声说：「这首歌叫《偏爱轨迹》。谱子只写了一份，送给你。」火光里，他把手伸向你，像把往后的每一段旋律都交到你掌心。',
      minFavor: 90,
      requiresHiddenStories: true
    }
  };

  let unlocked = readUnlocked();

  function getAllDefinitions() {
    const list = [];
    Object.keys(ENDINGS).forEach(function (characterId) {
      ENDINGS[characterId].forEach(function (ending) {
        list.push(ending);
      });
    });
    Object.keys(PERFECT_ENDINGS).forEach(function (characterId) {
      list.push(PERFECT_ENDINGS[characterId]);
    });
    return list;
  }

  function getEndingById(endingId) {
    if (!endingId) return null;
    const all = getAllDefinitions();
    return (
      all.find(function (ending) {
        return ending.id === endingId;
      }) || null
    );
  }

  function getEndingsForCharacter(characterId) {
    const endings = ENDINGS[characterId];
    const list = Array.isArray(endings) ? endings.slice() : [];
    if (PERFECT_ENDINGS[characterId]) {
      list.push(PERFECT_ENDINGS[characterId]);
    }
    return list;
  }

  function getEndingByType(characterId, type) {
    const endings = getEndingsForCharacter(characterId);
    return (
      endings.find(function (ending) {
        return ending.type === type;
      }) || null
    );
  }

  /**
   * 按好感度判定结局：达到 HE 门槛返回 HE，否则返回 BE
   * @param {string} characterId
   * @param {number} favor
   * @returns {Object|null}
   */
  function getEndingForFavor(characterId, favor) {
    const he = getEndingByType(characterId, 'HE');
    const be = getEndingByType(characterId, 'BE');

    if (!he) return be || null;
    return Number(favor) >= Number(he.minFavor || 0) ? he : be || null;
  }

  function readUnlocked() {
    let stored = [];

    try {
      const raw = window.KCSJStore.get(UNLOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) stored = parsed;
      }
    } catch (error) {
      console.warn('[结局] 读取解锁记录失败：', error);
    }

    const result = [];
    stored.forEach(function (endingId) {
      if (getEndingById(endingId) && result.indexOf(endingId) === -1) {
        result.push(endingId);
      }
    });

    return result;
  }

  function persist() {
    try {
      window.KCSJStore.set(UNLOCK_STORAGE_KEY, JSON.stringify(unlocked));
    } catch (error) {
      console.warn('[结局] 保存解锁记录失败：', error);
    }
  }

  function isUnlocked(endingId) {
    return unlocked.indexOf(endingId) !== -1;
  }

  /**
   * 解锁结局；返回是否为本次新解锁
   * @param {string} endingId
   * @returns {boolean}
   */
  function unlock(endingId) {
    if (!endingId || !getEndingById(endingId) || isUnlocked(endingId)) {
      return false;
    }

    unlocked.push(endingId);
    persist();

    // 登录状态下同步记录到数据库（失败静默，不影响结局展示）
    if (window.AuthManager) {
      AuthManager.recordEnding(endingId);
    }

    return true;
  }

  /**
   * 合并一组结局解锁记录（读档时使用，保留之后新解锁的结局）
   * @param {string[]} endingIds
   */
  function mergeUnlocked(endingIds) {
    if (!Array.isArray(endingIds)) return getUnlockedEndings();

    let changed = false;
    endingIds.forEach(function (endingId) {
      if (endingId && getEndingById(endingId) && !isUnlocked(endingId)) {
        unlocked.push(endingId);
        changed = true;
      }
    });

    if (changed) persist();
    return getUnlockedEndings();
  }

  function getUnlockedEndings() {
    return unlocked.slice();
  }

  function reload() {
    unlocked = readUnlocked();
  }

  function clearAll() {
    unlocked = [];
    try {
      window.KCSJStore.remove(UNLOCK_STORAGE_KEY);
    } catch (error) {
      console.warn('[结局] 清除解锁记录失败：', error);
    }
  }

  return {
    getEndingsForCharacter,
    getEndingById,
    getEndingByType,
    getEndingForFavor,
    isUnlocked,
    unlock,
    mergeUnlocked,
    getUnlockedEndings,
    reload,
    clearAll
  };
})();
