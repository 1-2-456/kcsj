/**
 * game.js —— 剧情对话与选项分支引擎
 * 职责：
 *   1. 加载剧情节点数据，按 nextNode / options.nextNode 顺序播放
 *   2. 逐字打字、点击补全、空格 / 点击推进
 *   3. 根据节点 background 切换场景色调与场景标识
 *   4. 识别角色首次登场、使用角色主题色渲染姓名
 *   5. 渲染剧情选项，应用好感度变更并跳转分支
 *   6. 本地存档 / 读档（含好感度与已登场角色）
 *
 * 占位符：
 *   {playerName}         → 玩家自定义姓名
 *   {target1}-{target4}  → 当前性别视角下的 4 位攻略角色姓名
 *
 * 说明：直接以 file:// 打开时 fetch 会被浏览器拦截，因此内置了与 data/story.json 同步的兜底剧情。
 */

/* 全局偏爱锁定目标（角色 id），用于专属剧情路由与存档恢复 */
window.currentFavorTarget = null;

window.GameCore = (function () {
  let typeSpeed = 38; // 逐字打字速度（毫秒 / 字），可由设置页动态调整

  const DEFAULT_SPEAKER_COLOR = '#8e7080';
  const PLAYER_SPEAKER_COLOR = '#c44b71';
  const CHARACTER_FALLBACK_COLOR = '#c44b71';

  /* 偏爱等级配置：奖励/惩罚、高阶好感门槛与仪式标题 */
  const FAVOR_LEVELS = {
    1: {
      title: '初次心动短信',
      bonus: 30,
      penalty: -10,
      minFavor: -Infinity,
      note: '匿名发送 · 只有月光知道你的答案'
    },
    2: {
      title: '偏爱夜抉择',
      bonus: 50,
      penalty: -20,
      minFavor: 20,
      note: '公开选择 · 今夜所有人都会看见你的偏爱'
    },
    3: {
      title: '最终告白',
      bonus: 80,
      penalty: -30,
      minFavor: 50,
      note: '最终告白 · 这一次，选择将写下结局'
    }
  };

  const FAVOR_CONFIRM_HOLD_MS = 1200;
  const FAVOR_CONFIRM_FADE_MS = 350;

  /* 场景背景：既支持旧版场景 key，也支持 background 直接填写图片路径 */
  const DEFAULT_BACKGROUND = {
    color: '#f3dde5',
    label: '星榆心动小屋',
    image: ''
  };

  const SCENE_BACKGROUNDS = {
    house_entry: {
      color: '#f4dce6',
      label: '星榆心动小屋 · 玄关',
      image: 'assets/background/entrance.png'
    },
    living_room: {
      color: '#f7e5d9',
      label: '星榆心动小屋 · 客厅',
      image: 'assets/background/living_room.png'
    },
    kitchen: {
      color: '#f5ead6',
      label: '星榆心动小屋 · 厨房',
      image: 'assets/background/kitchen.png'
    },
    garden: {
      color: '#e9e7d7',
      label: '星榆心动小屋 · 户外花园',
      image: 'assets/background/garden.png'
    },
    rooftop: {
      color: '#efe0e8',
      label: '星榆心动小屋 · 阳台',
      image: 'assets/background/balcony.png'
    },
    ending: {
      color: '#f0dfe6',
      label: '星榆心动小屋 · 心动终章',
      image: 'assets/background/living_room.png'
    }
  };

  const BACKGROUND_LABELS = {
    'assets/background/entrance.png': '星榆心动小屋 · 玄关',
    'assets/background/living_room.png': '星榆心动小屋 · 客厅',
    'assets/background/kitchen.png': '星榆心动小屋 · 厨房',
    'assets/background/garden.png': '星榆心动小屋 · 户外花园',
    'assets/background/balcony.png': '星榆心动小屋 · 阳台'
  };

  /* 内置剧情数据（与 data/story.json 同步） */
  // ⚠️ 本对象是兜底剧本，仅在 data/story.json 加载失败时生效。
  // 运行时真正使用的是 data/story.json（见 init() 里的 fetchJSON('data/story.json')）。
  // 修改任何节点、nextNode、favorThresholdBranches 时必须同步修改 data/story.json，否则线上不生效。
  const FALLBACK_STORY = {
  "meta": {
    "title": "心动信号簿",
    "version": "3.13.0",
    "note": "节点文本支持 {playerName} 与 {target1}-{target4} 占位符。background 支持 assets/background 图片路径，也兼容旧场景 key。characters / speakerPosition / expression 为可选立绘字段：characters 数组支持 {target1}-{target4}，speakerPosition 为 left/right，expression 为 normal/smile/sad。普通选项的 favorChange 键可填写真实角色 id 或 {target1}-{target4}；偏爱节点使用 isFavorNode + favorLevel，options 固定 4 项并以 targetIndex 对应 currentTargetList，favorBranches 按 target 序号加载已锁定角色的专属分支。在章节结束节点上添加 dailyMessage: true 与 messageDay 可自动触发每日心动短信；结局节点使用 isEnding + endingType + endingId/endingTitle（支持 {endingHEId}/{endingHETitle}/{endingBEId}/{endingBETitle} 占位符），endingBranches 依据当前偏爱目标好感度选择 HE/BE。 约会系统：date_{角色id}_{场景id} 为角色专属约会节点，选项可带 dateInvite（打开场景选择）或普通好感分支；date_end_{场景id} 使用 isDateEnd 标记约会结束，由 DateManager 负责记录完成进度并返回主线。 第一章公共主线 ch1_01-ch1_30，章节末衔接 prologue_09_favor 的首次心动短信。 第二章公共主线 ch2_01-ch2_25（日常升温），接在 prologue_09_end 之后；包含小屋分工、厨房互助、集体游戏、阳台闲聊与睡前互动，ch2_16 触发真心话大冒险群像，ch2_25 触发第二日心动短信并衔接 ch3_01。 第三章公共主线 ch3_01-ch3_25（偏爱夜降临），接在 ch2_25 之后；包含规则公布、分组准备、公开偏爱选择与配对约会，ch3_24 使用 favorLevel 2，ch3_25 通过 pairDateScene/dateReturnNode 自动进入当前偏爱目标的专属约会并衔接 ch4_01。 第四章公共主线 ch4_01-ch4_25（最终告白），接在 ch3_25 专属约会之后；包含小屋最后一日、集体回忆、各自准备与最终告白；ch4_24 使用 favorLevel 3 与 finalConfession，不额外加减好感，最终由累积好感度经 prologue_10_ending_route 分流 HE/BE。 江玲专属偏爱线 jiang_ling_01-jiang_ling_35，自 ch3_24 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含厨房甜品、阳台编导企划、花园散步三场约会与 HE/完美/BE 三结局。旧版 jiangling_01-jiangling_40 保留用于历史存档兼容。 林晚禾专属偏爱线 lin_wanhe_01-lin_wanhe_35，自 ch3_24 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含客厅共读、阳台日落摄影、花园文学散步三场约会与 HE/完美/BE 三结局。旧版 linwanhe_01-linwanhe_40 保留用于历史存档兼容。 楚昭专属偏爱线 chu_zhao_01-chu_zhao_35，自 ch3_24 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含花园晨练、厨房健身餐、阳台夜聊三场约会与 HE/完美/BE 三结局。旧版 chuzhao_01-chuzhao_40 保留用于历史存档兼容。 白伶专属偏爱线 bai_ling_01-bai_ling_35，自 ch3_24 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含厨房小蛋糕、客厅恋综、花园秋千三场约会与 HE/完美/BE 三结局。旧版 bailing_01-bailing_40 保留用于历史存档兼容。 张标专属偏爱线 zhang_biao_01-zhang_biao_35，自 ch3_24 target1 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含客厅组装家具、厨房家常菜、阳台职业规划三场约会与 HE/完美/BE 三结局。旧版 zhangbiao_01-zhangbiao_40 保留用于历史存档兼容。 王鹏翔专属偏爱线 wang_pengxiang_01-wang_pengxiang_35，自 ch3_24 target2 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含花园打球、厨房运动便当、阳台篮球梦想三场约会与 HE/完美/BE 三结局。旧版 wangpengxiang_01-wangpengxiang_40 保留用于历史存档兼容。 李泓霖专属偏爱线 li_honglin_01-li_honglin_35，自 ch3_24 target3 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含客厅科技纪录片、厨房咖啡、阳台编程三场约会与 HE/完美/BE 三结局。旧版 lihonglin_01-lihonglin_40 保留用于历史存档兼容。 梁智杰专属偏爱线 liang_zhijie_01-liang_zhijie_35，自 ch3_24 target4 偏爱抉择接入；按好感 20-40 / 41-70 / 71+ 分朋友期、暧昧期、心动期三段，包含客厅弹唱、花园听歌、阳台音乐梦想三场约会与 HE/完美/BE 三结局。旧版 liangzhijie_01-liangzhijie_40 保留用于历史存档兼容。 3.0 增量：每位角色新增 25/45 好感隐藏剧情（hidden_gate_25、hidden_dispatch_25、{角色id}_hidden_25_01-05、{角色id}_hidden_gate_45、{角色id}_hidden_45_01-05）；每人新增完美隐藏结局 {角色id}_perfect_ending，需好感≥90 且两条隐藏剧情均已触发；每日随机事件见 data/daily_events.json。 3.1 增量：新增小屋自由活动。章节节点通过 freeActivity 字段触发，进入 4 场景选择后播放 activity_{场景}_{角色}_01-04 互动节点，互动响应节点使用 isActivityEnd 返回主线；每日行动与触发记录由 FreeActivityManager 管理。 3.2 增量：新增偏爱专属约会。角色线 {角色id}_31 与公共线 ch3_25 通过 exclusiveDateInvite 触发专属约会入口；5 个场景复用 date_{角色id}_{场景} 节点，客厅约会升级为 3 个角色专属选项，其余场景好感波动统一为 8~15；完成约会由 DateManager 记录场景进度并解锁对应回忆 CG。 3.3 增量：第一章晚餐新增 ch1_dinner_group_01 性格群像与 ch1_dinner_group_02 第二个集体选择；第二章新增共享真心话大冒险 group_truth_01-10，通过 ch2_15 / {角色id}_21 的 groupEvent 触发，isGroupEnd 节点结束后返回原主线。 3.5 增量：新增江玲专属偏爱线 jiang_ling_01-jiang_ling_35；ch2_01 不再分流江玲，江玲玩家沿公共线至 ch3_24 偏爱抉择后经 jiang_ling_01 进入专属线；新增 jiang_ling_hidden_gate_45 与 jiang_ling_hidden_45_01-05，完美结局需好感≥90 且已触发江玲 hidden_25 / hidden_45。 3.6 增量：新增林晚禾专属偏爱线 lin_wanhe_01-lin_wanhe_35；ch2_01 不再分流林晚禾，林晚禾玩家沿公共线至 ch3_24 偏爱抉择后经 lin_wanhe_01 进入专属线；新增 lin_wanhe_hidden_gate_45 与 lin_wanhe_hidden_45_01-05，完美结局需好感≥90 且已触发林晚禾 hidden_25 / hidden_45。 3.7 增量：新增楚昭专属偏爱线 chu_zhao_01-chu_zhao_35；ch2_01 不再分流楚昭，楚昭玩家沿公共线至 ch3_24 偏爱抉择后经 chu_zhao_01 进入专属线；新增 chu_zhao_hidden_gate_45 与 chu_zhao_hidden_45_01-05，完美结局需好感≥90 且已触发楚昭 hidden_25 / hidden_45。 3.8 增量：新增白伶专属偏爱线 bai_ling_01-bai_ling_35；ch2_01 不再分流白伶，白伶玩家沿公共线至 ch3_24 偏爱抉择后经 bai_ling_01 进入专属线；新增 bai_ling_hidden_gate_45 与 bai_ling_hidden_45_01-05，完美结局需好感≥90 且已触发白伶 hidden_25 / hidden_45。 3.9 增量：新增张标专属偏爱线 zhang_biao_01-zhang_biao_35；ch2_01 不再分流张标，女性视角 target1 经 jiang_ling_01 守卫进入 zhang_biao_01；新增 zhang_biao_hidden_gate_45 与 zhang_biao_hidden_45_01-05，完美结局需好感≥90 且已触发张标 hidden_25 / hidden_45。 3.10 增量：新增王鹏翔专属偏爱线 wang_pengxiang_01-wang_pengxiang_35；ch2_01 不再分流王鹏翔，女性视角 target2 经 lin_wanhe_01 守卫进入 wang_pengxiang_01；新增 wang_pengxiang_hidden_gate_45 与 wang_pengxiang_hidden_45_01-05，完美结局需好感≥90 且已触发王鹏翔 hidden_25 / hidden_45。 3.11 增量：新增李泓霖专属偏爱线 li_honglin_01-li_honglin_35；ch2_01 不再分流李泓霖，女性视角 target3 经 chu_zhao_01 守卫进入 li_honglin_01；新增 li_honglin_hidden_gate_45 与 li_honglin_hidden_45_01-05，完美结局需好感≥90 且已触发李泓霖 hidden_25 / hidden_45。 3.12 增量：新增梁智杰专属偏爱线 liang_zhijie_01-liang_zhijie_35；ch2_01 不再分流梁智杰，女性视角 target4 经 bai_ling_01 守卫进入 liang_zhijie_01；新增 liang_zhijie_hidden_gate_45 与 liang_zhijie_hidden_45_01-05，完美结局需好感≥90 且已触发梁智杰 hidden_25 / hidden_45。 3.4 增量：重写第二至四章公共主线为每章 25 节点；第二章 3 个、第三章 2 个、第四章 2 个多角色好感选择，全部节点配齐场景、立绘、表情与站位，并保持章节自动衔接。 3.4 增量：重写第二至四章公共主线为每章 25 节点；第二章 3 个、第三章 2 个、第四章 2 个多角色好感选择，全部节点配齐场景、立绘、表情与站位，并保持章节自动衔接。 3.13 增量：为 8 位可攻略角色各新增 2 段好感阈值隐藏剧情 {角色id}_hidden_01（好感≥25，厨房日常）与 {角色id}_hidden_02（好感≥45，阳台夜聊）；通过 ch2_10 后的 hidden_low_gate / hidden_low_dispatch 与 ch2_19-21 后的 hidden_high_gate / hidden_high_dispatch 按当前偏爱目标自动分流，未达标直接继续主线。"
  },
  "nodes": {
    "ch1_01": {
      "speaker": "旁白",
      "content": "夏末的风掠过星榆心动小屋的白色栅栏。你拖着行李箱站在玄关前，门内传来隐约的笑声。属于{playerName}的恋综第一天，就这样开始了。",
      "background": "assets/background/entrance.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_02"
    },
    "ch1_02": {
      "speaker": "旁白",
      "content": "门被从里面拉开。客厅的暖灯下，四道身影同时看向你——有人端着刚出炉的点心，有人握着水杯，有人已经笑着朝门口走来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_03"
    },
    "ch1_03": {
      "speaker": "旁白",
      "content": "主持人简单宣布了入住规则：未来一个月，大家将一起生活、一起约会，并在每个夜晚写下匿名心动短信。现在，先让彼此记住名字。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_04"
    },
    "ch1_04": {
      "speaker": "{target1}",
      "content": "我叫{target1}。别的本事没有，照顾好大家的胃还是可以的。以后想吃什么，可以直接告诉我。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_05"
    },
    "ch1_05": {
      "speaker": "{target2}",
      "content": "我是{target2}。我话可能不多，但会记得你说过的小事。比如你喜欢的饮料、怕冷的温度，还有今天进门时先看向谁。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_06"
    },
    "ch1_06": {
      "speaker": "{target3}",
      "content": "轮到我啦。{target3}，最大的优点是不让场子冷掉，最大的缺点是太直球。以后要是觉得我吵，记得直接说。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_07"
    },
    "ch1_07": {
      "speaker": "{target4}",
      "content": "{target4}。我不太会说漂亮话，但答应的事一定会做到。接下来的日子，请多指教。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_08"
    },
    "ch1_08": {
      "speaker": "你",
      "content": "大家好，我是{playerName}。第一次参加这样的旅程，如果有什么做得不周到的地方，请你们多担待。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_09"
    },
    "ch1_09": {
      "speaker": "旁白",
      "content": "自我介绍结束，客厅里响起零星的掌声。主持人笑着退到一旁，把接下来的时间留给了你们。四道目光落在你身上，谁都没有先移开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_10"
    },
    "ch1_10": {
      "speaker": "旁白",
      "content": "行李还停在玄关，入住后的第一段空闲时间开始了。你先走向——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "接过{target1}手里的点心，先道一声谢",
          "favorChange": {
            "{target1}": 8,
            "{target2}": 2,
            "{target3}": 0,
            "{target4}": -2
          },
          "nextNode": "ch1_11"
        },
        {
          "text": "跟{target2}去厨房，把冰好的饮料分给大家",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 8,
            "{target3}": 2,
            "{target4}": 0
          },
          "nextNode": "ch1_12"
        },
        {
          "text": "请{target3}带你参观心动小屋",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 0,
            "{target3}": 8,
            "{target4}": 2
          },
          "nextNode": "ch1_13"
        }
      ],
      "nextNode": null
    },
    "ch1_11": {
      "speaker": "{target1}",
      "content": "先尝这个。烤的时候我还在想，会不会太甜。你来了正好，替我当第一个评委。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_14"
    },
    "ch1_12": {
      "speaker": "{target2}",
      "content": "杯子给你。柠檬水加了两片薄荷，应该不会太酸。先照顾好自己，再去照顾别人。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_14"
    },
    "ch1_13": {
      "speaker": "{target3}",
      "content": "走，从客厅到花园，再到你以后会赖着不走的阳台。十分钟，保证你比看平面图更熟。",
      "background": "assets/background/garden.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_14"
    },
    "ch1_14": {
      "speaker": "旁白",
      "content": "短暂的热闹之后，大家各自去安置行李。{target4}很自然地提起你最重的那个箱子，走在前面替你带路。",
      "background": "assets/background/entrance.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_15"
    },
    "ch1_15": {
      "speaker": "{target4}",
      "content": "你的房间在走廊尽头，窗户朝花园。我就住隔壁。晚上要是认床，敲两下墙，我听得见。",
      "background": "assets/background/entrance.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_16"
    },
    "ch1_16": {
      "speaker": "旁白",
      "content": "房间里还留着淡淡的木质香。你把衣服一件件挂进衣柜，窗外传来厨房的锅铲声和谁的笑声。第一顿饭，似乎已经有人替你张罗好了。",
      "background": "assets/background/entrance.png",
      "characters": [],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_17"
    },
    "ch1_17": {
      "speaker": "旁白",
      "content": "傍晚，开放式厨房亮起暖黄的灯。{target1}在灶前掌勺，{target2}摆着餐具，{target3}负责把每个人逗笑，{target4}则安静地把最后一道菜端上桌。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_18"
    },
    "ch1_18": {
      "speaker": "{target1}",
      "content": "都别站着看，围裙在门后。今天的晚餐原则只有一条：做饭的人不洗碗，洗碗的人不挑食。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_19"
    },
    "ch1_19": {
      "speaker": "{target2}",
      "content": "你的杯子放这边。我特意离你近一点……这样递东西的时候不用起身。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_dinner_group_01"
    },
    "ch1_20": {
      "speaker": "旁白",
      "content": "第一顿晚餐终于上桌。最后一道菜转到你面前，所有人都在等你先动筷。你先——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "把最后一块肉夹到{target2}碗里",
          "favorChange": {
            "{target1}": 2,
            "{target2}": 8,
            "{target3}": 0,
            "{target4}": -2
          },
          "nextNode": "ch1_21"
        },
        {
          "text": "先给{target3}盛一碗热汤",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 0,
            "{target3}": 8,
            "{target4}": 2
          },
          "nextNode": "ch1_22"
        },
        {
          "text": "把甜点轻轻推到{target4}面前",
          "favorChange": {
            "{target1}": 0,
            "{target2}": -2,
            "{target3}": 0,
            "{target4}": 8
          },
          "nextNode": "ch1_23"
        }
      ],
      "nextNode": null
    },
    "ch1_21": {
      "speaker": "{target2}",
      "content": "给我的？……谢谢。其实我也正想把你够不到的那盘菜换过来。看来我们想到一起了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_dinner_group_02"
    },
    "ch1_22": {
      "speaker": "{target3}",
      "content": "这一碗盛得很有诚意。行，我记住了。以后你碗里的汤，我包了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_dinner_group_02"
    },
    "ch1_23": {
      "speaker": "{target4}",
      "content": "甜点给我？那我得拿点东西换。明天早上，替你把花园里最好的位置留出来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_dinner_group_02"
    },
    "ch1_24": {
      "speaker": "旁白",
      "content": "晚餐在笑声里结束。碗筷收进水槽，灯光调暗，小屋第一次安静下来。你推开阳台的门，夜风里带着花园潮湿的草木香。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_25"
    },
    "ch1_25": {
      "speaker": "{target4}",
      "content": "睡不着？我也一样。第一天总会有点不真实——好像从今天起，所有没说出口的话都要重新学着说。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_26"
    },
    "ch1_26": {
      "speaker": "旁白",
      "content": "回到客厅时，落地灯还亮着。厨房里传来水声，阳台的门半开着，{target4}放在桌上的耳机也没有收。睡前最后一点时间，你想留给——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "去厨房帮{target1}收拾最后的碗筷",
          "favorChange": {
            "{target1}": 8,
            "{target2}": 2,
            "{target3}": 0,
            "{target4}": -2
          },
          "nextNode": "ch1_27"
        },
        {
          "text": "去阳台陪{target2}吹一会儿风",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 8,
            "{target3}": -2,
            "{target4}": 2
          },
          "nextNode": "ch1_28"
        },
        {
          "text": "留在客厅，和{target4}听完那首歌",
          "favorChange": {
            "{target1}": -2,
            "{target2}": 0,
            "{target3}": 2,
            "{target4}": 8
          },
          "nextNode": "ch1_29"
        }
      ],
      "nextNode": null
    },
    "ch1_27": {
      "speaker": "{target1}",
      "content": "怎么又回来了？碗我来洗就好。你负责把这块蛋糕吃掉——今天的第一顿饭，辛苦你陪我们吃到这么晚。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_30"
    },
    "ch1_28": {
      "speaker": "{target2}",
      "content": "我就知道你会来。今晚的月亮很亮，适合说第一句真话——{playerName}，今天见到你，我很高兴。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_30"
    },
    "ch1_29": {
      "speaker": "{target4}",
      "content": "这首歌还有三十秒。听完再走，好不好？就当……是我们今天的第一句晚安。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_30"
    },
    "ch1_30": {
      "speaker": "旁白",
      "content": "灯一盏盏熄灭。你回到房间，手机却在掌心轻轻震动——第一条匿名心动短信，到了。今晚，你会把心动发给谁？",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "prologue_09_favor"
    },
    "ch2_01": {
      "speaker": "旁白",
      "content": "第二天清晨，阳光从客厅的纱帘后漫进来。{playerName}下楼时，厨房已经传来轻响，空气里有烤面包和咖啡的味道。四扇房门陆续打开，小屋真正热闹的一天开始了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_02",
      "characterBranches": {}
    },
    "ch2_02": {
      "speaker": "旁白",
      "content": "早餐后，主持人把一块木质任务板挂到墙上：厨房、采购、收纳、花园，每一项后面都空着一个名字。规则很简单——今天的分工，由你们自己商量。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_03"
    },
    "ch2_03": {
      "speaker": "{target1}",
      "content": "我选厨房。不是逞强，我只是不想让任何人饿着肚子结束一天。{target1}拿起笔，在“厨房”后面写下名字，又回头看了{target4}一眼，“搬重东西的活，还是得你来。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_04"
    },
    "ch2_04": {
      "speaker": "{target2}",
      "content": "那我负责清单和收纳。东西放在哪里，我都会记下来。{target2}把标签贴得整整齐齐。{target3}立刻举手：“采购和气氛都归我！{target4}，花园交给你，顺便负责帅。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_05"
    },
    "ch2_05": {
      "speaker": "旁白",
      "content": "分工表只剩下最后一个空位。你拿起笔，决定今天先站在谁身边——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "和{target1}留在厨房备菜",
          "favorChange": {
            "{target1}": 8,
            "{target2}": 2,
            "{target4}": -2
          },
          "nextNode": "ch2_06"
        },
        {
          "text": "和{target2}清点物资、贴标签",
          "favorChange": {
            "{target2}": 8,
            "{target3}": 2
          },
          "nextNode": "ch2_07"
        },
        {
          "text": "跟{target3}去采购，叫上{target4}搬花",
          "favorChange": {
            "{target3}": 5,
            "{target4}": 5,
            "{target1}": -1
          },
          "nextNode": "ch2_08"
        }
      ],
      "nextNode": null
    },
    "ch2_06": {
      "speaker": "{target1}",
      "content": "围裙给你。你切菜，我掌勺，分工明确。“水放这儿，渴了再喝。”{target2}从旁边经过，没抬头，却把杯子放在了最顺手的位置。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_09"
    },
    "ch2_07": {
      "speaker": "{target2}",
      "content": "标签不是控制欲。我只是怕有人找不到东西，又不好意思问。{target2}把最后一格抽屉贴上名字，{target3}从门口探头：“那我这种乱放的人，是不是会被你记在小本子上？”{target2}头也不抬：“已经在记了。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_09"
    },
    "ch2_08": {
      "speaker": "{target3}",
      "content": "采购组出发！{target4}负责搬，我负责砍价，你负责——好看。{target4}没接话，只把最重的袋子换到离你远的那只手上。{target3}看见了，故意拖长声音：“哦——”",
      "background": "assets/background/entrance.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_09"
    },
    "ch2_09": {
      "speaker": "旁白",
      "content": "傍晚，厨房第一次同时站下四个人。{target1}在灶前掌勺，{target2}把洗好的菜递到手边，{target3}偷吃了一块还烫着的肉，{target4}蹲在角落，把松动的抽屉重新拧紧。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_10"
    },
    "ch2_10": {
      "speaker": "{target1}",
      "content": "你递来的盐，比我量过的任何一勺都准。以后厨房缺人，我就知道该叫谁了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "hidden_low_gate"
    },
    "ch2_11": {
      "speaker": "{target3}",
      "content": "饭都吃完了，别急着散！{target3}把一副牌拍在茶几上，“默契问答，输的人洗碗，赢的人随便提问。敢不敢？”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_12"
    },
    "ch2_12": {
      "speaker": "旁白",
      "content": "四个人围坐到地毯上。{target3}把牌洗得哗哗响，问你第一轮想和谁组队——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "和{target1}、{target4}一队",
          "favorChange": {
            "{target1}": 6,
            "{target4}": 5,
            "{target3}": -1
          },
          "nextNode": "ch2_13"
        },
        {
          "text": "和{target2}、{target3}一队",
          "favorChange": {
            "{target2}": 6,
            "{target3}": 5,
            "{target4}": -1
          },
          "nextNode": "ch2_14"
        },
        {
          "text": "提议不分组，四个人一起玩",
          "favorChange": {
            "{target1}": 3,
            "{target2}": 3,
            "{target3}": 3,
            "{target4}": 3
          },
          "nextNode": "ch2_15"
        }
      ],
      "nextNode": null
    },
    "ch2_13": {
      "speaker": "旁白",
      "content": "你、{target1}和{target4}意外地默契。{target1}负责回答，{target4}负责在你卡壳时递来一个极轻的提示。{target3}输了，抱着抱枕哀嚎：“你们这是作弊！”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_16"
    },
    "ch2_14": {
      "speaker": "{target2}",
      "content": "你刚才那题答错了。{target2}把牌扣在桌上，语气平淡，却在你还没反应过来时补了一句，“不过，我选的也是同一个答案。”{target3}立刻起哄，{target4}安静地笑。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_16"
    },
    "ch2_15": {
      "speaker": "旁白",
      "content": "不分组的结果就是全场混战：{target3}抢答，{target1}护牌，{target2}冷静记分，{target4}趁乱把每个人面前的杯子都添满。笑声几乎要把屋顶掀开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_16"
    },
    "ch2_16": {
      "speaker": "旁白",
      "content": "{target3}把牌一收，眼睛亮得像是早就等着这一刻。客厅的灯被调暗了一格，{target2}放下手里的杯子，{target4}也停下了收拾的动作。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_17",
      "groupEvent": "truth_night"
    },
    "ch2_17": {
      "speaker": "旁白",
      "content": "游戏散场后，夜风从阳台门缝里钻进来。{target4}最先走出去，{target2}抱着毯子跟在后面，{target1}端来几杯热饮，{target3}把音乐调得很轻。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_18"
    },
    "ch2_18": {
      "speaker": "旁白",
      "content": "阳台上只剩下星星和低声说话的人。你端着杯子，决定坐到——",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "坐到{target4}旁边，听他讲那颗最亮的星",
          "favorChange": {
            "{target4}": 8,
            "{target2}": 2,
            "{target3}": -2
          },
          "nextNode": "ch2_19"
        },
        {
          "text": "帮{target1}分热饮，问大家明天想吃什么",
          "favorChange": {
            "{target1}": 8,
            "{target3}": 2,
            "{target4}": -2
          },
          "nextNode": "ch2_20"
        },
        {
          "text": "和{target2}、{target3}挤在一条毯子里聊童年",
          "favorChange": {
            "{target2}": 5,
            "{target3}": 5,
            "{target1}": -2
          },
          "nextNode": "ch2_21"
        }
      ],
      "nextNode": null
    },
    "ch2_19": {
      "speaker": "{target4}",
      "content": "那颗最亮的，其实不是恒星。是卫星，过几分钟就会消失。{target4}顿了一下，“我以前不太喜欢安静。现在觉得，有人一起安静，也还行。”{target2}把毯子往你们这边挪了挪。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target2}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "hidden_high_gate"
    },
    "ch2_20": {
      "speaker": "{target1}",
      "content": "明天想吃什么？别说什么都行。我想听具体的。{target1}把热饮一杯杯递过去，轮到{target4}时，{target4}轻声说了句“谢谢”。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target1}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "hidden_high_gate"
    },
    "ch2_21": {
      "speaker": "{target2}",
      "content": "我小时候总一个人在家。后来习惯了，就不太会主动找人说话。{target2}话没说完，{target3}已经把毯子分了一半过去：“那你现在有我们了。虽然我有点吵。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "hidden_high_gate"
    },
    "ch2_22": {
      "speaker": "旁白",
      "content": "回客厅时已经过了零点。{target1}把明天要用的围裙挂好，{target2}关掉最后一盏灯，{target3}打着哈欠还不忘说明天继续，{target4}检查了一遍门锁，才最后一个上楼。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_23"
    },
    "ch2_23": {
      "speaker": "旁白",
      "content": "你回到房间，手机在床头轻轻震动。屏幕亮起一行匿名提示：第二条心动短信，将在今晚送出。你盯着那行字，忽然想起今晚阳台上每个人说话时的表情。",
      "background": "assets/background/entrance.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_24"
    },
    "ch2_24": {
      "speaker": "{target4}",
      "content": "还没睡？隔壁传来两下很轻的敲墙声。{target4}的声音隔着墙，闷闷的，“明天要是起晚了，我替你留早餐。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_25"
    },
    "ch2_25": {
      "speaker": "旁白",
      "content": "夜深了，片尾曲响起时，手机再次震动。第二条心动短信，到了。这一次，你想把今天的心动发给谁？",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_01",
      "dailyMessage": true,
      "messageDay": 2,
      "freeActivity": true
    },
    "ch3_01": {
      "speaker": "旁白",
      "content": "偏爱夜当天，公告板上多了一张烫金卡片：「偏爱夜，今晚九点，客厅见。」原本还在说笑的人，同时安静了一瞬。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_02"
    },
    "ch3_02": {
      "speaker": "旁白",
      "content": "主持人解释规则：每人一张偏爱票，公开投给一个人；被选中的人，将与投票者开启一场专属约会。没有反悔，也没有补票。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_03"
    },
    "ch3_03": {
      "speaker": "{target3}",
      "content": "公开投？那不是一点退路都没有。{target3}笑着说完，手指却无意识地卷住了衣角。{target4}看了{target3}一眼，没说话。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_04"
    },
    "ch3_04": {
      "speaker": "{target1}",
      "content": "那就把今晚当成普通的一天。{target1}把杯子放稳，“该做饭做饭，该布置布置。喜欢这件事，不用提前排练。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch3_05"
    },
    "ch3_05": {
      "speaker": "旁白",
      "content": "下午开始准备偏爱夜。客厅、花园、餐桌都空着，你决定先去帮——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "和{target1}准备甜点与餐食",
          "favorChange": {
            "{target1}": 8,
            "{target2}": 2,
            "{target4}": -2
          },
          "nextNode": "ch3_06"
        },
        {
          "text": "和{target2}调试音乐与灯串",
          "favorChange": {
            "{target2}": 8,
            "{target3}": 2
          },
          "nextNode": "ch3_07"
        },
        {
          "text": "和{target3}、{target4}去花园布置座位",
          "favorChange": {
            "{target3}": 5,
            "{target4}": 5,
            "{target1}": -1
          },
          "nextNode": "ch3_08"
        }
      ],
      "nextNode": null
    },
    "ch3_06": {
      "speaker": "{target1}",
      "content": "甜点做小一点。今晚没人有心思吃太多。{target1}把一枚刚成型的慕斯推到你面前，“先替我尝。要是不好吃，现在改还来得及。”{target2}路过，顺手把配方纸折好放进口袋。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch3_09"
    },
    "ch3_07": {
      "speaker": "{target2}",
      "content": "灯串不要全亮。留一处暗的，人才会靠近。{target2}站在梯子上调光，忽然低头看你，“你觉得……今晚会有人选我吗？”问完又立刻补了一句，“当我没问。”{target3}在楼下喊：“灯调好了没——我椅子都摆完两排了！”",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_09"
    },
    "ch3_08": {
      "speaker": "{target3}",
      "content": "左边再斜一点。对，就那里。{target3}指挥完，自己先笑场，“我是不是很像婚礼策划？”{target4}把最后一盆花放稳，淡淡接了一句：“像。”",
      "background": "assets/background/garden.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch3_09"
    },
    "ch3_09": {
      "speaker": "旁白",
      "content": "偏爱夜前两小时，小屋终于有了样子。{target1}在厨房试吃，{target2}逐条检查灯串，{target3}把椅子摆成一排又推翻重来，{target4}把花园到客厅的路灯一盏盏点亮。",
      "background": "assets/background/garden.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_10"
    },
    "ch3_10": {
      "speaker": "旁白",
      "content": "九点整，偏爱夜的灯全部亮起。主持人站在客厅中央，四个人分别站在四个方向。桌上放着一枚木质票签，上面写着你的名字。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_11"
    },
    "ch3_11": {
      "speaker": "{target1}",
      "content": "我今晚想选的人，是愿意留下来陪我收拾厨房的人。{target1}说完，目光没有躲，也没有催促，只是安静地等你听懂。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_12"
    },
    "ch3_12": {
      "speaker": "{target2}",
      "content": "我想选那个记得我不喝冰的人。不是今天记得，是一直记得。{target2}的声音很轻，客厅却安静得让每个字都落得很清楚。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_13"
    },
    "ch3_13": {
      "speaker": "{target3}",
      "content": "我想选能接住我所有玩笑、也能看穿我在逞强的人。{target3}难得没有笑，说完才低头揉了揉鼻子，“好了，我说完了，别看我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_14"
    },
    "ch3_14": {
      "speaker": "{target4}",
      "content": "我想选会注意到我把灯调暗的人。{target4}说完就沉默了，像是已经把能说的都说完。{target3}轻轻碰了碰{target4}的手臂。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_15"
    },
    "ch3_15": {
      "speaker": "旁白",
      "content": "投票开始前，还有最后一点时间。你放下票签，走向——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "去厨房帮{target1}端最后一道甜点",
          "favorChange": {
            "{target1}": 8,
            "{target2}": 2,
            "{target4}": -2
          },
          "nextNode": "ch3_16"
        },
        {
          "text": "留在客厅陪{target2}对流程",
          "favorChange": {
            "{target2}": 8,
            "{target3}": 2
          },
          "nextNode": "ch3_17"
        },
        {
          "text": "去花园帮{target4}调最后一盏灯",
          "favorChange": {
            "{target4}": 8,
            "{target3}": 2,
            "{target1}": -2
          },
          "nextNode": "ch3_18"
        }
      ],
      "nextNode": null
    },
    "ch3_16": {
      "speaker": "{target1}",
      "content": "最后一道。你端稳了。{target1}把盘子交到你手上，指尖在盘沿停了一瞬，“不管今晚你选谁，这顿甜点我都做得很认真。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch3_19"
    },
    "ch3_17": {
      "speaker": "{target2}",
      "content": "待会儿主持人会问三个问题。你不用背答案，照实说就好。{target2}把流程卡递给你，又轻声补了一句，“如果不知道看哪里……可以看我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_19"
    },
    "ch3_18": {
      "speaker": "{target4}",
      "content": "这盏灯，我一直没调好。{target4}把梯子让开半步，让你够到开关。灯亮起来时，{target4}低声说：“这样，你站在那里就会被看见。”",
      "background": "assets/background/garden.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_19"
    },
    "ch3_19": {
      "speaker": "旁白",
      "content": "主持人敲了敲杯子，所有人回到客厅。偏爱票被推到桌子中央，木签上的名字朝上，像一枚已经落地的答案。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_20"
    },
    "ch3_20": {
      "speaker": "旁白",
      "content": "你握住那枚票签。四个人的目光同时落在你手上，没有人先开口。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_21"
    },
    "ch3_21": {
      "speaker": "旁白",
      "content": "你想起今天下午：{target1}试吃时皱起的眉，{target2}站在梯子上问出口又收回的话，{target3}摆了两排又推翻的椅子，{target4}把最后一盏灯留给你的样子。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_22"
    },
    "ch3_22": {
      "speaker": "旁白",
      "content": "主持人问：“{playerName}，今晚的偏爱票，你投给谁？”客厅安静得能听见灯串轻轻的电流声。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_23"
    },
    "ch3_23": {
      "speaker": "旁白",
      "content": "你低下头，看见票签背面不知道什么时候多了一行小字——「选让你最想留下来的人。」字迹被灯光照得很淡。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch3_24"
    },
    "ch3_24": {
      "speaker": "旁白",
      "content": "今晚，你只能公开选择一个人。你的偏爱票，要投给谁？",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "isFavorNode": true,
      "favorLevel": 2,
      "options": [
        {
          "text": "把偏爱票投给{target1}",
          "targetIndex": 1,
          "nextNode": "jiang_ling_01"
        },
        {
          "text": "把偏爱票投给{target2}",
          "targetIndex": 2,
          "nextNode": "lin_wanhe_01"
        },
        {
          "text": "把偏爱票投给{target3}",
          "targetIndex": 3,
          "nextNode": "chu_zhao_01"
        },
        {
          "text": "把偏爱票投给{target4}",
          "targetIndex": 4,
          "nextNode": "bai_ling_01"
        }
      ],
      "nextNode": null
    },
    "ch3_25": {
      "speaker": "系统",
      "content": "配对成功。今晚的专属约会，在观景阳台等你。",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_01",
      "pairDateScene": "balcony",
      "dateReturnNode": "ch4_01",
      "exclusiveDateInvite": true
    },
    "ch4_01": {
      "speaker": "旁白",
      "content": "最后一天清晨，小屋比往常醒得更早。行李箱靠在墙边，客厅里却没有人急着收拾——好像只要不动，这个夏天就不会结束。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_02"
    },
    "ch4_02": {
      "speaker": "旁白",
      "content": "主持人宣布：今晚八点，花园最终告白。每个人都可以走向一个人，说一句藏了一整个夏天的话。被选择的人，只需要听。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_03"
    },
    "ch4_03": {
      "speaker": "{target1}",
      "content": "最后一顿早餐，我想做点大家第一天没吃过的。{target1}系上围裙，又从柜子里多拿了一只碗，“{playerName}，来帮我试味道。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_04"
    },
    "ch4_04": {
      "speaker": "{target2}",
      "content": "我把照片都洗出来了。{target2}把一叠照片摊在桌上，最上面那张是第一天所有人站在玄关的合影。{target3}伸手去翻，被轻轻拍开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_05"
    },
    "ch4_05": {
      "speaker": "{target3}",
      "content": "光看照片多没意思。写留言吧，一人一张，贴满这面墙。{target3}把彩色便签拍在桌上，自己先写了一张，却用手挡住不让人看。{target4}默默抽走一张，坐到窗边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_06"
    },
    "ch4_06": {
      "speaker": "{target4}",
      "content": "第一天你进门时，门口的灯是坏的。{target4}把工具收进盒子，抬手按亮玄关的灯，“现在是好的。以后也不会再坏。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_07"
    },
    "ch4_07": {
      "speaker": "旁白",
      "content": "下午，四个人围在留言墙前。照片、车票、写坏的便签、第一天剩下的半包糖，全被钉了上去。这一个月忽然有了形状。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_08"
    },
    "ch4_08": {
      "speaker": "旁白",
      "content": "轮到你写第一张便签。你拿起笔，想起——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "第一天{target1}递来的那块点心",
          "favorChange": {
            "{target1}": 7,
            "{target2}": 3,
            "{target4}": -2
          },
          "nextNode": "ch4_09"
        },
        {
          "text": "第一天{target2}那杯加薄荷的柠檬水",
          "favorChange": {
            "{target2}": 7,
            "{target4}": 3,
            "{target3}": -1
          },
          "nextNode": "ch4_10"
        },
        {
          "text": "第一天{target3}带你参观小屋，{target4}替你提行李",
          "favorChange": {
            "{target3}": 5,
            "{target4}": 5,
            "{target1}": -1
          },
          "nextNode": "ch4_11"
        }
      ],
      "nextNode": null
    },
    "ch4_09": {
      "speaker": "{target1}",
      "content": "你还记得那块点心？{target1}愣了一下，随即低头笑了，“我那天紧张得要命，怕烤过头。你一句好吃，我记到现在。”{target2}在旁边把便签贴正。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_12"
    },
    "ch4_10": {
      "speaker": "{target2}",
      "content": "薄荷是临时加的。我怕太酸，你不喜欢。{target2}看着便签上的字，沉默了一会儿，“原来你记得。”{target3}难得没有起哄，只把一杯水推到{target2}手边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_12"
    },
    "ch4_11": {
      "speaker": "{target3}",
      "content": "参观路线是我临时编的。其实花园那条路我前一天才走熟。{target3}笑着承认，{target4}在旁边补了一句：“行李不重。是我自己想提。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_12"
    },
    "ch4_12": {
      "speaker": "旁白",
      "content": "傍晚，四个人各自回房准备。走廊里传来吹风机的声音、衣柜开合的声音，还有谁在轻声练习要说的话。",
      "background": "assets/background/entrance.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_13"
    },
    "ch4_13": {
      "speaker": "{target1}",
      "content": "最后一道甜点，我留了最中间那块。{target1}把盘子推到你面前，“不是让你现在就选。是想让你记住，不管今晚怎么样，这里的东西一直是热的。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_14"
    },
    "ch4_14": {
      "speaker": "{target2}",
      "content": "这首歌我本来想等一个合适的人一起听。{target2}把一只耳机递给你，阳台的风把剩下的那只吹得轻轻晃，“现在觉得，合适的人可能不是等来的。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_15"
    },
    "ch4_15": {
      "speaker": "{target3}",
      "content": "最后一天了，我想认真一次。{target3}站在梯子上挂最后一串灯，低头看你，“待会儿我要是说不出口，你就当没看见。”",
      "background": "assets/background/garden.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_16"
    },
    "ch4_16": {
      "speaker": "{target4}",
      "content": "这个还给你。{target4}摊开手心，是第一天你落在玄关的房卡套。“我一直没找到合适的机会。现在觉得，再不说就来不及了。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_17"
    },
    "ch4_17": {
      "speaker": "旁白",
      "content": "留言墙还剩最后一张便签。你想写给——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "{target1}和{target4}：谢谢你们让小屋一直有热饭和亮着的灯",
          "favorChange": {
            "{target1}": 6,
            "{target4}": 5,
            "{target3}": -1
          },
          "nextNode": "ch4_18"
        },
        {
          "text": "{target2}和{target3}：谢谢你们记得小事，也接住沉默",
          "favorChange": {
            "{target2}": 6,
            "{target3}": 5,
            "{target4}": -1
          },
          "nextNode": "ch4_19"
        },
        {
          "text": "所有人：谢谢这个夏天，让我知道自己也会被认真对待",
          "favorChange": {
            "{target1}": 3,
            "{target2}": 3,
            "{target3}": 3,
            "{target4}": 3
          },
          "nextNode": "ch4_20"
        }
      ],
      "nextNode": null
    },
    "ch4_18": {
      "speaker": "{target1}",
      "content": "这张我收下了。{target1}把便签小心地揭下来，折好放进口袋。{target4}没说话，只把留言墙上的灯又调亮了一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_21"
    },
    "ch4_19": {
      "speaker": "{target2}",
      "content": "原来你都记得。{target2}把便签读了两遍，才贴回墙上。{target3}凑过来看，笑着笑着忽然安静，伸手把翘起的角按平。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target2}",
        "{target3}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_21"
    },
    "ch4_20": {
      "speaker": "旁白",
      "content": "你把最后一张便签贴在正中央。四个人都来看，谁都没有说话，却谁都没有先走开。留言墙被晚风吹得轻轻响。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch4_21"
    },
    "ch4_21": {
      "speaker": "旁白",
      "content": "八点，花园的灯依次亮起。白色椅子围成半圆，中间留出一条路。主持人站在尽头，手里没有卡片，只说了一句：“今晚，不用急。”",
      "background": "assets/background/garden.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_22"
    },
    "ch4_22": {
      "speaker": "旁白",
      "content": "{target1}把围裙叠好放在椅背上，{target2}摘下一边耳机，{target3}难得没有抢话，{target4}把最后一盏灯调到最亮。四个人都在等你。",
      "background": "assets/background/garden.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_23"
    },
    "ch4_23": {
      "speaker": "旁白",
      "content": "你迈出第一步。脚下的石板还留着白天的温度，灯光把每个人的影子拉得很长。这个夏天所有没说出口的话，忽然都有了方向。",
      "background": "assets/background/garden.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch4_24"
    },
    "ch4_24": {
      "speaker": "旁白",
      "content": "最终告白。灯光落在你身上，四个人都在等你的答案。你走向——",
      "background": "assets/background/garden.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "isFavorNode": true,
      "favorLevel": 3,
      "finalConfession": true,
      "options": [
        {
          "text": "走向{target1}，把最后的心动说出口",
          "targetIndex": 1,
          "nextNode": "ch4_25"
        },
        {
          "text": "走向{target2}，把最后的心动说出口",
          "targetIndex": 2,
          "nextNode": "ch4_25"
        },
        {
          "text": "走向{target3}，把最后的心动说出口",
          "targetIndex": 3,
          "nextNode": "ch4_25"
        },
        {
          "text": "走向{target4}，把最后的心动说出口",
          "targetIndex": 4,
          "nextNode": "ch4_25"
        }
      ],
      "nextNode": null
    },
    "ch4_25": {
      "speaker": "系统",
      "content": "你说出了那句藏了一整个夏天的话。灯还亮着，故事终于有了答案。",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "prologue_10_ending_route"
    },
    "jiangling_01": {
      "speaker": "旁白",
      "content": "第二天清晨，你下楼时，江玲已经把早餐摆好。她看见你，先把手边的牛奶往你那边推了推，动作自然得像做过很多次。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_02"
    },
    "jiangling_02": {
      "speaker": "江玲",
      "content": "早。昨晚睡得还好吗？今天不用赶时间，先吃点东西。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_03"
    },
    "jiangling_03": {
      "speaker": "旁白",
      "content": "你坐下来，她顺手替你把餐巾折好。语气不紧不慢，像一位习惯了照顾人的学姐。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_04"
    },
    "jiangling_04": {
      "speaker": "江玲",
      "content": "下午有空吗？我想试一款新甜点。你来的话，正好缺一个帮忙尝味道的人。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_05"
    },
    "jiangling_05": {
      "speaker": "旁白",
      "content": "下午，厨房里飘起黄油和柠檬的香气。江玲系着围裙，把裱花袋递到你手里。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_06"
    },
    "jiangling_06": {
      "speaker": "江玲",
      "content": "第一次做也没关系。你想先从哪一步开始？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "认真跟她学裱花，把第一朵奶油花留给她",
          "favorChange": {
            "jiangling": 10
          },
          "nextNode": "jiangling_07"
        },
        {
          "text": "偷偷把奶油抹到她手背，笑着躲开",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "jiangling_08"
        }
      ],
      "nextNode": null
    },
    "jiangling_07": {
      "speaker": "江玲",
      "content": "手很稳，第一朵像模像样。她低头看了看，又抬眼笑：「这朵留给我？那我可要好好收着。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_09"
    },
    "jiangling_08": {
      "speaker": "江玲",
      "content": "幼稚。她看着手背上的奶油，忍不住笑出声，「今天可以原谅你一次。下不为例。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_09"
    },
    "jiangling_09": {
      "speaker": "旁白",
      "content": "甜点出炉时，窗外已经擦黑。江玲把第一块装进小盒子，推到你面前：「带回去当夜宵。别饿着。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_10"
    },
    "jiangling_10": {
      "speaker": "江玲",
      "content": "晚上，大家围在客厅聊天。江玲把靠垫递给你，自己坐到离你最近的位置，顺手替所有人添了茶。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_11",
      "freeActivity": true
    },
    "jiangling_11": {
      "speaker": "江玲",
      "content": "她谈起自己读编导时跟组的日子，语气平静：「现场很乱，但我喜欢那种把一群人拧在一起的感觉。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_12"
    },
    "jiangling_12": {
      "speaker": "旁白",
      "content": "你听着，忽然意识到她总是先照顾别人，很少提自己需要什么。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_13"
    },
    "jiangling_13": {
      "speaker": "江玲",
      "content": "如果在小屋遇到不习惯的事，可以来找我。她顿了顿，笑意很轻，「学姐这个身份，偶尔也想被需要一下。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_14"
    },
    "jiangling_14": {
      "speaker": "旁白",
      "content": "第二天傍晚，江玲拿着几页分镜稿来找你：「帮我看看？我想拍一支关于小屋的短片，但总觉得少了点什么。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_15"
    },
    "jiangling_15": {
      "speaker": "江玲",
      "content": "她讲起镜头、节奏和人物关系，眼睛比平时更亮。「我想拍的不是风景，是人和人之间那些没说出口的东西。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_16"
    },
    "jiangling_16": {
      "speaker": "江玲",
      "content": "她说完，忽然看向你：「如果是你，会怎么拍？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真听她讲完，问她最想拍的故事",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "jiangling_17"
        },
        {
          "text": "半开玩笑地说，想成为她镜头里的人",
          "favorChange": {
            "jiangling": 6
          },
          "nextNode": "jiangling_18"
        }
      ],
      "nextNode": null
    },
    "jiangling_17": {
      "speaker": "江玲",
      "content": "江玲安静了几秒，随后笑了：「你是第一个认真问我这个问题的人。那我想拍一个……关于偏爱的故事。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_19"
    },
    "jiangling_18": {
      "speaker": "江玲",
      "content": "她愣了一下，耳尖慢慢红起来：「镜头里？你知道自己在说什么吗。」嘴上这么说，却没有移开视线。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_19"
    },
    "jiangling_19": {
      "speaker": "旁白",
      "content": "聊到很晚，她把分镜稿收好，肩膀轻轻靠过来。两个人都没有再说话，阳台外的灯一盏盏亮着。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_hidden_gate_45"
    },
    "jiangling_20": {
      "speaker": "江玲",
      "content": "回到客厅，她自然地在你身边坐下。别人来找你说话时，她不插嘴，只是安静地把杯子往你手边挪近一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_21",
      "freeActivity": true
    },
    "jiangling_21": {
      "speaker": "江玲",
      "content": "夜里，她把你叫到厨房帮忙收拾。「陪我洗完这些再走。」她递来围裙，语气像在撒娇，又像在确认什么。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_22",
      "groupEvent": "truth_night"
    },
    "jiangling_22": {
      "speaker": "旁白",
      "content": "周末傍晚，江玲提议去花园走走。「今天天很晴，说不定能看到第一颗星。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_23"
    },
    "jiangling_23": {
      "speaker": "江玲",
      "content": "花园里，她走得很慢。天色还没完全暗下来，风里已经有了夜的味道。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_24"
    },
    "jiangling_24": {
      "speaker": "江玲",
      "content": "她停下脚步，抬头看向渐渐暗下来的天空。夜风把她的头发吹乱了一点。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把外套披到她肩上，安静陪她看星星",
          "favorChange": {
            "jiangling": 6
          },
          "nextNode": "jiangling_25"
        },
        {
          "text": "牵住她的手，说想和她多待一会儿",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "jiangling_26"
        }
      ],
      "nextNode": null
    },
    "jiangling_25": {
      "speaker": "江玲",
      "content": "江玲把外套往肩上拢了拢，轻声说：「谢谢。你总是知道什么时候该安静。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_27"
    },
    "jiangling_26": {
      "speaker": "江玲",
      "content": "她的手在你掌心里僵了一瞬，随后慢慢放松。「那就再待一会儿。只一会儿。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_27"
    },
    "jiangling_27": {
      "speaker": "旁白",
      "content": "回去的路上，她谈起一个一直没敢开始的计划：做一档属于校园的恋综，让普通人也能被认真看见。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_28"
    },
    "jiangling_28": {
      "speaker": "江玲",
      "content": "如果有一天我真的做出那档节目，你会不会来？她问得很轻，像在试探一个很重要的答案。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真回答：我一定会去，也会一直看着你",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "jiangling_29"
        },
        {
          "text": "笑着说：到时候再说吧",
          "favorChange": {
            "jiangling": 2
          },
          "nextNode": "jiangling_29"
        }
      ],
      "nextNode": null
    },
    "jiangling_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。江玲开始不再掩饰自己的在意：早餐第一份留给你，聊天时总站在你身边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_30"
    },
    "jiangling_30": {
      "speaker": "江玲",
      "content": "第一块曲奇永远是你的。她把盒子推过来，语气很自然，「不是顺手。是我想第一个想到你。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_31",
      "freeActivity": true
    },
    "jiangling_31": {
      "speaker": "江玲",
      "content": "你最近和别人聊天的时候，我会忍不住看时间。她说完自己也笑了，「是不是有点不像我？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_32",
      "exclusiveDateInvite": true
    },
    "jiangling_32": {
      "speaker": "旁白",
      "content": "最后一天傍晚，她约你去花园散步。灯串还没亮，花园里只有风声和两个人的脚步。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_33"
    },
    "jiangling_33": {
      "speaker": "江玲",
      "content": "我不想只做照顾你的学姐。江玲看着你，声音很稳，眼睛却有点红，「可我也怕，说出来之后连朋友都做不成。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "sad",
      "options": null,
      "nextNode": "jiangling_34"
    },
    "jiangling_34": {
      "speaker": "旁白",
      "content": "你第一次看见她把脆弱放在这么近的地方。那个总是替所有人收拾情绪的人，此刻在等你的回答。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_35"
    },
    "jiangling_35": {
      "speaker": "江玲",
      "content": "她深吸一口气，重新笑起来：「今晚的最终告白，你会来吗？我想听你的答案。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_36"
    },
    "jiangling_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。天色刚暗，灯串亮起时，江玲站在最靠近你的位置，手里握着一张折得整整齐齐的纸。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_37"
    },
    "jiangling_37": {
      "speaker": "江玲",
      "content": "我想听的不是感谢。她看着你，声音轻却坚定，「是你真正的心意。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你想和她一起做一档校园综艺",
          "favorChange": {
            "jiangling": 20
          },
          "nextNode": "jiangling_38"
        },
        {
          "text": "只说一句谢谢，把心意停在朋友的位置",
          "favorChange": {
            "jiangling": -20
          },
          "nextNode": "jiangling_40"
        }
      ],
      "nextNode": null
    },
    "jiangling_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "jiangling_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "jiangling_39"
        },
        {
          "minFavor": 0,
          "nextNode": "jiangling_40"
        }
      ],
      "nextNode": "jiangling_40"
    },
    "jiangling_39": {
      "speaker": "旁白",
      "content": "江玲展开那张纸，上面画着一档校园综艺的企划草图。她笑着把纸递给你：「那说好了，你来做我的第一个嘉宾。」她停顿了一下，轻声补上一句：「也是我喜欢的人。从现在开始，也是男朋友。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "jiangling_he",
      "endingTitle": "曲奇香里的偏爱"
    },
    "jiangling_40": {
      "speaker": "旁白",
      "content": "江玲安静地听完，没有让沉默变得难堪。她把企划纸收回包里，笑着拍了拍你的肩：「我明白了。那就还做朋友吧，像刚来小屋时那样。」她转身前，仍然记得替你把花园的灯留着；从明天起，你们会回到普通嘉宾的位置，但不必躲开彼此。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "jiangling_be",
      "endingTitle": "放凉的曲奇"
    },
    "jiang_ling_01": {
      "speaker": "旁白",
      "content": "偏爱夜的灯暗下来之后，江玲在走廊尽头等你。她换下了正式的衣服，只穿一件浅色针织衫，手里还拿着今晚的流程卡。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_02",
      "characterBranches": {
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "zhang_biao_01",
        "wangpengxiang": "ch3_25",
        "lihonglin": "ch3_25",
        "liangzhijie": "ch3_25"
      }
    },
    "jiang_ling_02": {
      "speaker": "江玲",
      "content": "“票既然投给了我，接下来几天就听我安排。”她把流程卡折好，眼里有一点藏不住的笑，“先从我最拿手的事开始——去厨房，我教你做甜品。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_03"
    },
    "jiang_ling_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "jiang_ling_21"
        },
        {
          "minFavor": 41,
          "nextNode": "jiang_ling_11"
        },
        {
          "minFavor": 0,
          "nextNode": "jiang_ling_04"
        }
      ]
    },
    "jiang_ling_04": {
      "speaker": "旁白",
      "content": "厨房里，江玲把围裙递给你，自己站在操作台另一侧。她把材料一样样摆好，像在布置一个很小的拍摄现场。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_05"
    },
    "jiang_ling_05": {
      "speaker": "江玲",
      "content": "“先看我做一遍。黄油要软化到这个程度，别急。”她说话时总留半分余地，像怕你有压力，“第一次做不好也没关系，甜品本来就是为了让人开心。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_06"
    },
    "jiang_ling_06": {
      "speaker": "旁白",
      "content": "轮到你上手。江玲站在旁边，没有催你。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真学裱花，把第一朵奶油花留给她",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "jiang_ling_07"
        },
        {
          "text": "笨手笨脚地把糖粉撒了一桌，向她求助",
          "favorChange": {
            "jiangling": 3
          },
          "nextNode": "jiang_ling_07"
        }
      ],
      "nextNode": null
    },
    "jiang_ling_07": {
      "speaker": "江玲",
      "content": "“这朵给我？”她接过那朵歪歪扭扭的奶油花，认真看了两秒，“那我收下了。作为交换，下次我教你做更难一点的。”她没有靠得太近，只把盘子往你那边推了推。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_08"
    },
    "jiang_ling_08": {
      "speaker": "旁白",
      "content": "收拾完厨房，江玲带你去了阳台。夜风把甜品的香气吹淡，她把电脑放在栏杆上，屏幕里是一版还没剪完的片子。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_09"
    },
    "jiang_ling_09": {
      "speaker": "江玲",
      "content": "“我最近在筹备一档校园综艺，主题是「普通人的心动瞬间」。”她停顿了一下，“你是第一个听我说完整企划的人。别告诉别人，学姐也是会紧张的。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_10"
    },
    "jiang_ling_10": {
      "speaker": "旁白",
      "content": "第二天的花园散步，是江玲提议的。她走在你半步之前，遇到台阶会回头提醒你，像照顾一个刚进组的新人。她聊起课程、拍摄计划和最近看的电影，偶尔停下来等你把话说完。分别前，她只说了一句：“以后有想拍的东西，可以来找我。”",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_hidden_gate_45"
    },
    "jiang_ling_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，江玲找你的次数明显多了。她会在客厅给你留一个靠窗的位置，也会在讨论企划时下意识先看你的意见。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_12"
    },
    "jiang_ling_12": {
      "speaker": "江玲",
      "content": "“今天剪片又被退了一版。”她把电脑合上，罕见地露出一点疲惫，“明明已经很努力了，还是会怀疑自己是不是不适合做这个。”她看了你一眼，“你别笑我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "jiang_ling_13"
    },
    "jiang_ling_13": {
      "speaker": "旁白",
      "content": "为了让她缓一缓，你陪她进了厨房。这次她站在你身侧，教你挤奶油，手臂偶尔碰到一起，谁都没有先躲开。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_14"
    },
    "jiang_ling_14": {
      "speaker": "旁白",
      "content": "她低头调整你手里的裱花袋，呼吸落在你手背上。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "替她擦掉鼻尖沾到的奶油",
          "favorChange": {
            "jiangling": 6
          },
          "nextNode": "jiang_ling_15"
        },
        {
          "text": "从背后轻轻扶住她拿裱花袋的手",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "jiang_ling_15"
        }
      ],
      "nextNode": null
    },
    "jiang_ling_15": {
      "speaker": "江玲",
      "content": "“你最近……是不是有点太会了。”她没有退开，只偏过头笑了一下，耳尖慢慢红起来，“我提醒你，学姐也是有分寸的。至少现在还有。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_16"
    },
    "jiang_ling_16": {
      "speaker": "旁白",
      "content": "夜里，你们在阳台聊起她的工作。江玲把电脑推到你面前，屏幕里是那档校园综艺的第一版方案。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_17"
    },
    "jiang_ling_17": {
      "speaker": "江玲",
      "content": "“如果这档综艺真的做成了，我想让你来做第一个嘉宾。”她看着你，语气很轻，却没有开玩笑的意思，“不是客套。是我觉得，你在镜头里会很好看。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_18"
    },
    "jiang_ling_18": {
      "speaker": "旁白",
      "content": "花园散步时，她自然地挽住你的手臂，又在有人经过时松开。她聊起小时候想当导演的愿望，也聊起最近总是睡不好。你第一次觉得，她并不是永远从容的学姐。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_19"
    },
    "jiang_ling_19": {
      "speaker": "江玲",
      "content": "“我以前觉得，恋爱会让人分心。”她停下脚步，低头看着脚下的石板，“现在有点想试试，怎么把喜欢和想做的事都留住。”",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_20"
    },
    "jiang_ling_20": {
      "speaker": "旁白",
      "content": "回到小屋，她在你房门口站了一会儿，没有进去，也没有立刻走。江玲轻声说：“明天也一起吧。不是工作，是我想见你。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_hidden_gate_45"
    },
    "jiang_ling_21": {
      "speaker": "旁白",
      "content": "心动期的江玲不再掩饰。她会当众把第一份甜品放到你面前，也会在别人约你时，先一步替你回答：“这个人下午归我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_22"
    },
    "jiang_ling_22": {
      "speaker": "江玲",
      "content": "“下午的时间我预定了。”她把你的杯子放到自己手边，语气温柔却不容商量，“别人来找，就说你在我这儿。谁来找都一样。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_23"
    },
    "jiang_ling_23": {
      "speaker": "旁白",
      "content": "厨房里，她不再站到操作台另一侧，而是贴着你站。她手把手教你挤奶油，低头时发梢扫过你的手腕。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_24"
    },
    "jiang_ling_24": {
      "speaker": "旁白",
      "content": "她抬头看你，距离近得能看清彼此眼里的灯。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "搂住她的腰，说想一直这样",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "jiang_ling_25"
        },
        {
          "text": "低头亲一下她嘴角的奶油",
          "favorChange": {
            "jiangling": 10
          },
          "nextNode": "jiang_ling_25"
        }
      ],
      "nextNode": null
    },
    "jiang_ling_25": {
      "speaker": "江玲",
      "content": "“胆子这么大。”她轻声说，却没有退开，只把额头抵在你肩上，“不过，我没说不行。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_26"
    },
    "jiang_ling_26": {
      "speaker": "旁白",
      "content": "阳台的风里，江玲把校园综艺的完整企划讲给你听。从第一期到最后一期，她连片尾曲都想好了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_27"
    },
    "jiang_ling_27": {
      "speaker": "江玲",
      "content": "“我想拍的综艺，第一个镜头就是你。”她合上电脑，认真地看着你，“不是工作安排，是私心。以后每一期，我都想让你站在我镜头里。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_28"
    },
    "jiang_ling_28": {
      "speaker": "旁白",
      "content": "花园散步时，她一直牵着你的手，没有因为有人经过而松开。她说起未来想拍的小屋纪录片，也说起想把你的名字写进片尾。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_29"
    },
    "jiang_ling_29": {
      "speaker": "江玲",
      "content": "“以后有人问你有没有喜欢的人，你就说，编导系那个学姐。”她停下来，眼睛在灯下很亮，“我会告诉所有人，是我先偏爱的你。”",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_hidden_gate_45"
    },
    "jiang_ling_30": {
      "speaker": "旁白",
      "content": "最后一天，花园的灯串亮起。江玲站在最靠近你的位置，手里拿着一份装订好的企划书，封面写着「心动小屋纪录片」。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_31"
    },
    "jiang_ling_31": {
      "speaker": "江玲",
      "content": "“这是我最后一年能光明正大用学校设备拍东西了。”她把企划书递给你，声音轻却坚定，“我想拍一部关于心动小屋的纪录片，也想拍你。你愿意吗？”",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你想和她一起完成校园综艺，也想成为她镜头里的人",
          "favorChange": {
            "jiangling": 10
          },
          "nextNode": "jiang_ling_32"
        },
        {
          "text": "只说一句谢谢，把心意停在朋友的位置",
          "favorChange": {
            "jiangling": -20
          },
          "nextNode": "jiang_ling_35"
        }
      ],
      "nextNode": null
    },
    "jiang_ling_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "jiang_ling_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "jiang_ling_34"
        },
        {
          "minFavor": 0,
          "nextNode": "jiang_ling_35"
        }
      ]
    },
    "jiang_ling_33": {
      "speaker": "旁白",
      "content": "小屋纪录片的首映礼上，江玲把最后一个镜头留给了你们。片尾字幕亮起时，她走到台前，当着所有人的面牵住你的手：“这部片子是我拍的，但偏爱是你给我的。”她说想和你一起拍完校园综艺，也想把以后每一段故事都写进同一个片尾。灯光落下，她没有再退回学姐的位置。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "jiangling_perfect",
      "endingTitle": "把偏爱写进片尾曲"
    },
    "jiang_ling_34": {
      "speaker": "旁白",
      "content": "江玲展开那份校园综艺企划，把嘉宾那一栏推到你面前。她说：“那说好了，你来做我的第一个嘉宾。”你点头，她又轻声补了一句：“也是我喜欢的人。不是学姐对后辈的喜欢，是想和你一起走下去的那种。”花园的灯亮着，你们把未完成的企划写上了两个人的名字。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "jiangling_he",
      "endingTitle": "曲奇香里的偏爱"
    },
    "jiang_ling_35": {
      "speaker": "旁白",
      "content": "江玲安静地听完，没有让沉默变得难堪。她把企划书收回包里，重新露出学姐那样温和的笑：“我明白了。那就还做朋友吧，像刚来小屋时那样。”她转身前仍记得替你把花园的灯留着。从明天起，她还是那个会照顾人的编导系学姐，只是不会再站得离你这么近。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "jiangling_be",
      "endingTitle": "放凉的曲奇"
    },
    "jiang_ling_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "jiang_ling_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "jiang_ling_30"
        }
      ]
    },
    "jiang_ling_hidden_45_01": {
      "speaker": "旁白",
      "content": "这些天里，江玲一直带着一台旧相机。今晚在阳台，她把镜头对着你，却很久没有按下快门。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiang_ling_hidden_45_02",
      "hiddenStoryId": "jiangling_hidden_45"
    },
    "jiang_ling_hidden_45_02": {
      "speaker": "江玲",
      "content": "我拍过很多人，可每次镜头转到你，就会想很多。这样是不是不太专业？",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，镜头里的她也在发光",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "jiang_ling_hidden_45_03"
        },
        {
          "text": "认真给她提一个拍摄建议",
          "favorChange": {
            "jiangling": 4
          },
          "nextNode": "jiang_ling_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "jiang_ling_hidden_45_03": {
      "speaker": "旁白",
      "content": "她怔了怔，把相机放下，眼睛弯起来：“那这卷胶片，我想只拍你。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_hidden_45_05"
    },
    "jiang_ling_hidden_45_04": {
      "speaker": "旁白",
      "content": "她认真听完，点头记下，忽然又笑：“你知不知道，你越认真，我越没办法把镜头移开。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_hidden_45_05"
    },
    "jiang_ling_hidden_45_05": {
      "speaker": "旁白",
      "content": "她最终按下快门。取景框里不是风景，是你和她并肩的影子。江玲轻声说：“这张不洗出来，只留给我。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiang_ling_30"
    },
    "linwanhe_01": {
      "speaker": "旁白",
      "content": "第二天清晨，客厅里很安静。林晚禾坐在靠窗的位置看书，听见脚步声，只抬眼看了你一下，又低下头。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_02"
    },
    "linwanhe_02": {
      "speaker": "林晚禾",
      "content": "早。书架上还有空位，你可以自己拿。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_03"
    },
    "linwanhe_03": {
      "speaker": "旁白",
      "content": "她的语气礼貌而克制，像隔着一层薄薄的玻璃。你把行李放好，在她对面的沙发坐下。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_04"
    },
    "linwanhe_04": {
      "speaker": "林晚禾",
      "content": "这本我刚看完。如果你有兴趣，可以先借你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_05"
    },
    "linwanhe_05": {
      "speaker": "旁白",
      "content": "午后的客厅只剩下翻书声。林晚禾把书推到你面前，自己坐到窗边，阳光落在她的书页上。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_06"
    },
    "linwanhe_06": {
      "speaker": "林晚禾",
      "content": "不用急着说话。看书的时候，安静一点也很好。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真问她这本书最打动她的地方",
          "favorChange": {
            "linwanhe": 10
          },
          "nextNode": "linwanhe_07"
        },
        {
          "text": "安静坐在她旁边，和她一起看书",
          "favorChange": {
            "linwanhe": 5
          },
          "nextNode": "linwanhe_08"
        }
      ],
      "nextNode": null
    },
    "linwanhe_07": {
      "speaker": "林晚禾",
      "content": "她想了想，声音很轻：「大概是那句——有些人走近，是为了让你听见自己。」她说完，看了你一眼。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_09"
    },
    "linwanhe_08": {
      "speaker": "林晚禾",
      "content": "她没有再说话，只把书往你那边挪了挪。两个人隔着一小段距离，安静地读完同一页。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_09"
    },
    "linwanhe_09": {
      "speaker": "旁白",
      "content": "傍晚，她合上书，把一枚书签夹在你看到的那页：「下次接着看。别折角。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_10"
    },
    "linwanhe_10": {
      "speaker": "林晚禾",
      "content": "晚上，大家在客厅聊天。她话不多，却总能在别人说完之后，递上一句恰到好处的回应。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_11",
      "freeActivity": true
    },
    "linwanhe_11": {
      "speaker": "旁白",
      "content": "你走到阳台时，林晚禾正举着相机拍日落。听见动静，她下意识把镜头偏向别处。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_12"
    },
    "linwanhe_12": {
      "speaker": "旁白",
      "content": "你没有拆穿她。过了一会儿，她才轻声说：「光很好。只是……不太想让人看见我在拍什么。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_13"
    },
    "linwanhe_13": {
      "speaker": "林晚禾",
      "content": "她低头看着相机屏幕，念了一句：「黄昏是一封没有署名的信。」然后把相机收进包里。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_14"
    },
    "linwanhe_14": {
      "speaker": "旁白",
      "content": "第二天傍晚，林晚禾主动来找你：「我想拍一组日落的照片。你……愿不愿意帮我一下？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_15"
    },
    "linwanhe_15": {
      "speaker": "林晚禾",
      "content": "她讲起构图和光线，话比平时多了一些。「我不太会拍人。总觉得镜头太近，会冒犯别人。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_16"
    },
    "linwanhe_16": {
      "speaker": "林晚禾",
      "content": "她把相机递给你看：「你觉得，我该把镜头再靠近一点吗？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真翻看她的照片，问她最满意哪一张",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "linwanhe_17"
        },
        {
          "text": "站到光里，说愿意当她的模特",
          "favorChange": {
            "linwanhe": 6
          },
          "nextNode": "linwanhe_18"
        }
      ],
      "nextNode": null
    },
    "linwanhe_17": {
      "speaker": "林晚禾",
      "content": "她翻到一张很普通的晚霞，停了很久：「这张。因为那天，你正好从画面外面经过。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_19"
    },
    "linwanhe_18": {
      "speaker": "林晚禾",
      "content": "她愣了一下，还是举起相机。按下快门后，她很小声地说：「别动。这样……很好看。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_19"
    },
    "linwanhe_19": {
      "speaker": "旁白",
      "content": "太阳沉下去，她把相机收好，和你并肩靠在栏杆上。两人的肩膀之间，只隔着一点晚风。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_hidden_gate_45"
    },
    "linwanhe_20": {
      "speaker": "林晚禾",
      "content": "回到客厅，她把一本新书放在你常坐的位置上。书里夹着一张便签：「这本适合你。不用急着还。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_21",
      "freeActivity": true
    },
    "linwanhe_21": {
      "speaker": "旁白",
      "content": "你发现她开始记得你的习惯：你喜欢的座位、你翻书的速度，还有你每次看到结尾时会不会停一下。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_22",
      "groupEvent": "truth_night"
    },
    "linwanhe_22": {
      "speaker": "旁白",
      "content": "周末，林晚禾约你去花园。她带了一本旧诗集，说想找个安静的地方读完最后一章。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_23"
    },
    "linwanhe_23": {
      "speaker": "林晚禾",
      "content": "她读了一段，忽然停下来：「文字最好的地方，是它能替人说出那些当面说不出口的话。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_24"
    },
    "linwanhe_24": {
      "speaker": "林晚禾",
      "content": "她把书递给你：「如果是你，会想用哪句话，形容现在？」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "请她读一首她最喜欢的诗",
          "favorChange": {
            "linwanhe": 6
          },
          "nextNode": "linwanhe_25"
        },
        {
          "text": "把自己最喜欢的一句诗读给她听",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "linwanhe_26"
        }
      ],
      "nextNode": null
    },
    "linwanhe_25": {
      "speaker": "林晚禾",
      "content": "她低头翻了几页，声音很轻地读起来。读到一半，她停了一下，像是突然意识到你离得很近。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_27"
    },
    "linwanhe_26": {
      "speaker": "林晚禾",
      "content": "她认真听完，沉默了几秒，才说：「原来你会记得这样的句子。」她把那句诗折进书页里。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_27"
    },
    "linwanhe_27": {
      "speaker": "旁白",
      "content": "离开花园前，她说起一个很小的愿望：有一天，想把自己写的东西整理成一本手写诗集。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_28"
    },
    "linwanhe_28": {
      "speaker": "林晚禾",
      "content": "她看着你，问得很慢：「如果我真的写完……你会愿意做第一个读者吗？」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真回答：我会是第一个，也会是最后一个",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "linwanhe_29"
        },
        {
          "text": "笑着说：到时候记得给我留一本",
          "favorChange": {
            "linwanhe": 2
          },
          "nextNode": "linwanhe_29"
        }
      ],
      "nextNode": null
    },
    "linwanhe_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。林晚禾开始主动找你：在客厅留一盏灯，在书里夹一张写给你的便签。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_30"
    },
    "linwanhe_30": {
      "speaker": "林晚禾",
      "content": "她把手写的几页纸推到你面前：「还只是草稿。你别笑我。」纸上是关于黄昏、书页和一个人的短诗。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_31",
      "freeActivity": true
    },
    "linwanhe_31": {
      "speaker": "林晚禾",
      "content": "她站在你身边看日落，忽然说：「我以前觉得一个人看也很好。现在……好像有点不习惯了。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_32",
      "exclusiveDateInvite": true
    },
    "linwanhe_32": {
      "speaker": "旁白",
      "content": "最后一天的傍晚，她约你去花园。诗集已经装订好，封面上没有名字，只有一枚小小的月亮。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_33"
    },
    "linwanhe_33": {
      "speaker": "林晚禾",
      "content": "她抱着那本诗集，声音比平时更轻：「我写了很多关于你的句子。可真正想说的，好像只有一句。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_34"
    },
    "linwanhe_34": {
      "speaker": "旁白",
      "content": "她没有立刻说下去。你看见她握书的手指收紧了一点，像是在给自己勇气。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_35"
    },
    "linwanhe_35": {
      "speaker": "林晚禾",
      "content": "她抬起头，看着你：「今晚的最终告白，你会来吗？我想把最后一页，读给你听。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_36"
    },
    "linwanhe_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。灯串亮起时，林晚禾站在灯光边缘，手里抱着那本手写诗集。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_37"
    },
    "linwanhe_37": {
      "speaker": "林晚禾",
      "content": "她翻开最后一页，却没有读。她看着你：「我想听你先说。你愿意……和我一起把这座城市的书店逛完吗？」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你愿意，也想成为她诗集里的那个人",
          "favorChange": {
            "linwanhe": 20
          },
          "nextNode": "linwanhe_38"
        },
        {
          "text": "谢谢她这段时间的照顾，把心意停在朋友的位置",
          "favorChange": {
            "linwanhe": -20
          },
          "nextNode": "linwanhe_40"
        }
      ],
      "nextNode": null
    },
    "linwanhe_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "linwanhe_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "linwanhe_39"
        },
        {
          "minFavor": 0,
          "nextNode": "linwanhe_40"
        }
      ],
      "nextNode": "linwanhe_40"
    },
    "linwanhe_39": {
      "speaker": "旁白",
      "content": "林晚禾听完，眼睛慢慢亮起来。她把那本手写诗集放进你手里，翻到最后一页——上面写着：「如果你愿意，往后的每一页都一起写。」她轻声说：「那说好了。先从城西那家旧书店开始。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "linwanhe_he",
      "endingTitle": "深夜电台的回音"
    },
    "linwanhe_40": {
      "speaker": "旁白",
      "content": "林晚禾安静地听完，把诗集合上，礼貌地笑了一下：「谢谢你认真回答。我明白了。」她后退半步，重新回到那个恰到好处的距离；后来你们仍是朋友，在活动上遇见，也会自然地问一句最近在读什么书。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "linwanhe_be",
      "endingTitle": "未寄出的歌单"
    },
    "lin_wanhe_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，林晚禾在客厅等你。她坐在靠窗的位置，膝上摊着一本书，听见脚步声才抬起头。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "ch3_25",
        "wangpengxiang": "wang_pengxiang_01",
        "lihonglin": "ch3_25",
        "liangzhijie": "ch3_25"
      }
    },
    "lin_wanhe_02": {
      "speaker": "林晚禾",
      "content": "“你选了我。”她合上书，语气平静，却比平时多看了你一会儿，“我不太会安排约会。先去客厅看书吧，我有一本想给你看的书。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_03"
    },
    "lin_wanhe_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "lin_wanhe_21"
        },
        {
          "minFavor": 41,
          "nextNode": "lin_wanhe_11"
        },
        {
          "minFavor": 0,
          "nextNode": "lin_wanhe_04"
        }
      ]
    },
    "lin_wanhe_04": {
      "speaker": "旁白",
      "content": "客厅里很安静。林晚禾把书推到你面前，自己坐到单人沙发的另一侧，中间隔着一整张茶几。她读中文系，连书页都保护得很好，翻页时只用指腹轻轻带过。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_05"
    },
    "lin_wanhe_05": {
      "speaker": "林晚禾",
      "content": "“这本书……你先看。看完告诉我。”她说完就低下头，像是不习惯解释太多。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_06"
    },
    "lin_wanhe_06": {
      "speaker": "旁白",
      "content": "你翻开书，发现她在某一页折了一个很小的角。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真读完那一页，写下自己的读后感",
          "favorChange": {
            "linwanhe": 5
          },
          "nextNode": "lin_wanhe_07"
        },
        {
          "text": "读到一半，问她那句话是什么意思",
          "favorChange": {
            "linwanhe": 3
          },
          "nextNode": "lin_wanhe_07"
        }
      ],
      "nextNode": null
    },
    "lin_wanhe_07": {
      "speaker": "林晚禾",
      "content": "“你看得很细。”她接过书，指尖在那行字上停了一下，“这一句……我也还没想明白。”她没有再多说，只把书签夹回原处。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_08"
    },
    "lin_wanhe_08": {
      "speaker": "旁白",
      "content": "第二天傍晚，她带你去阳台拍日落。她站在栏杆边，举着相机，很久才按一次快门。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_09"
    },
    "lin_wanhe_09": {
      "speaker": "林晚禾",
      "content": "“日落只有几分钟。”她把相机递给你，“你要不要拍一张？拍坏了也没关系。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_10"
    },
    "lin_wanhe_10": {
      "speaker": "旁白",
      "content": "花园散步时，她走得很慢。你聊起最近读的书，她偶尔点头，偶尔补一句很短的评论。分别前，她说：“今天谢谢你。下次……也可以一起看。”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_hidden_gate_45"
    },
    "lin_wanhe_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，林晚禾开始给你留位置。客厅靠窗的那张椅子，总放着一本翻到一半的书。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_12"
    },
    "lin_wanhe_12": {
      "speaker": "林晚禾",
      "content": "“这段我读了很多遍。”她把书推过来，指尖点着其中一行，“想听听你的想法。不是客套。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_13"
    },
    "lin_wanhe_13": {
      "speaker": "旁白",
      "content": "你们并排坐在沙发上看书。她的肩膀偶尔碰到你，没有立刻移开。窗外的光落在书页上，她翻页的动作比平时慢。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_14"
    },
    "lin_wanhe_14": {
      "speaker": "旁白",
      "content": "她把书签递给你，让你替她夹在刚读到的那一页。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把自己常用的书签换给她",
          "favorChange": {
            "linwanhe": 6
          },
          "nextNode": "lin_wanhe_15"
        },
        {
          "text": "在书签背面写一句只给她看的话",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "lin_wanhe_15"
        }
      ],
      "nextNode": null
    },
    "lin_wanhe_15": {
      "speaker": "林晚禾",
      "content": "“你写得太直白了。”她低头看着书签，耳尖有点红，“不过……我没说不能写。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_16"
    },
    "lin_wanhe_16": {
      "speaker": "旁白",
      "content": "傍晚，她带你去阳台拍日落。这次她把相机架在你旁边，让你看取景框里的光。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_17"
    },
    "lin_wanhe_17": {
      "speaker": "林晚禾",
      "content": "“我拍过很多次日落。”她按下快门，没有抬头，“今天这张，想留给你。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_18"
    },
    "lin_wanhe_18": {
      "speaker": "旁白",
      "content": "花园散步时，她念了一句诗。念完才像想起什么，偏过头看你：“是不是太突然了？”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_19"
    },
    "lin_wanhe_19": {
      "speaker": "林晚禾",
      "content": "“这首诗……我最近才写完。”她把手机屏幕按灭，“你觉得，像不像在写一个人？”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_20"
    },
    "lin_wanhe_20": {
      "speaker": "旁白",
      "content": "回到小屋，她在你房门口停下。林晚禾把书抱在胸前，声音很轻：“明天……还一起看书吗？”",
      "background": "assets/background/entrance.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_hidden_gate_45"
    },
    "lin_wanhe_21": {
      "speaker": "旁白",
      "content": "心动期的林晚禾不再只是等你开口。她会提前把书翻到你喜欢的那一页，也会在别人靠近时，安静地坐到你身边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_22"
    },
    "lin_wanhe_22": {
      "speaker": "林晚禾",
      "content": "“这本书，我只借给你。”她把书放进你手里，语气淡淡的，“别人问，就说还没看完。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_23"
    },
    "lin_wanhe_23": {
      "speaker": "旁白",
      "content": "客厅里，她靠着你的肩看书。看到喜欢的句子，就用指尖轻轻碰一下你的手背，让你一起看。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_24"
    },
    "lin_wanhe_24": {
      "speaker": "旁白",
      "content": "她翻到一页空白，把笔递给你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把她揽进怀里，说想听她读完这一页",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "lin_wanhe_25"
        },
        {
          "text": "在空白处写下一句回应她的诗",
          "favorChange": {
            "linwanhe": 10
          },
          "nextNode": "lin_wanhe_25"
        }
      ],
      "nextNode": null
    },
    "lin_wanhe_25": {
      "speaker": "林晚禾",
      "content": "“你写的这句，我收下了。”她把书合上，靠在你肩上，“以后这一页，不许给别人看。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_26"
    },
    "lin_wanhe_26": {
      "speaker": "旁白",
      "content": "阳台的日落里，她让你站在光里，自己退到镜头后面。她看了很久，才按下快门。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_27"
    },
    "lin_wanhe_27": {
      "speaker": "林晚禾",
      "content": "“我镜头里的大部分风景，最后都会删掉。”她放下相机，看着你，“只有你，我舍不得。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_28"
    },
    "lin_wanhe_28": {
      "speaker": "旁白",
      "content": "花园散步时，她主动牵住你的手。她念了一首很短的诗，最后一句是你的名字。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_29"
    },
    "lin_wanhe_29": {
      "speaker": "林晚禾",
      "content": "“如果我把你写进诗里，你会不会介意？”她没有等你回答，又轻声补了一句，“不会的话……我就写一辈子。”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_hidden_gate_45"
    },
    "lin_wanhe_30": {
      "speaker": "旁白",
      "content": "最后一天，花园的石桌上放着一本手写诗集，旁边是一叠刚洗出来的照片。林晚禾站在桌边，等你看完。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_31"
    },
    "lin_wanhe_31": {
      "speaker": "林晚禾",
      "content": "“这本诗集……最后一页空着。”她把书翻到那一页，抬眼看你，“我想听你先说。你愿意……和我一起把这座城市的书店逛完吗？”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你愿意，也想成为她诗集里的那个人",
          "favorChange": {
            "linwanhe": 10
          },
          "nextNode": "lin_wanhe_32"
        },
        {
          "text": "谢谢她这段时间的照顾，把心意停在朋友的位置",
          "favorChange": {
            "linwanhe": -20
          },
          "nextNode": "lin_wanhe_35"
        }
      ],
      "nextNode": null
    },
    "lin_wanhe_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "lin_wanhe_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "lin_wanhe_34"
        },
        {
          "minFavor": 0,
          "nextNode": "lin_wanhe_35"
        }
      ]
    },
    "lin_wanhe_33": {
      "speaker": "旁白",
      "content": "小屋写真集摊开在石桌上，每一页都是你们一起走过的角落。林晚禾翻到最后一页，那里写着一首只属于你们的告白诗。她站在所有人面前，第一次没有低头：“这本写真集和这首诗，我想和你一起署名。”闪光灯亮起时，她牵住你的手，没有再退回镜头后面。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "linwanhe_perfect",
      "endingTitle": "深夜电台永不落幕"
    },
    "lin_wanhe_34": {
      "speaker": "旁白",
      "content": "林晚禾把那本手写诗集放进你手里。最后一页写着：“如果你愿意，往后的每一页都一起写。”她轻声说：“那说好了。先从城西那家旧书店开始。”你点头，她又补了一句：“不是朋友的那种一起。”花园的灯亮着，你们把城市书店列成了第一份共同清单。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "linwanhe_he",
      "endingTitle": "深夜电台的回音"
    },
    "lin_wanhe_35": {
      "speaker": "旁白",
      "content": "林晚禾安静地听完，把诗集合上，礼貌地笑了一下：“谢谢你认真回答。我明白了。”她后退半步，重新回到那个恰到好处的距离。后来你们仍会在活动上遇见，她会点头，会问一句最近在读什么书，却不会再为你留靠窗的位置。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "linwanhe_be",
      "endingTitle": "未寄出的歌单"
    },
    "lin_wanhe_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "lin_wanhe_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "lin_wanhe_30"
        }
      ]
    },
    "lin_wanhe_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的石桌上放着一本薄薄的诗集，林晚禾翻到最后一页，那里只有一行空白。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_hidden_45_02",
      "hiddenStoryId": "linwanhe_hidden_45"
    },
    "lin_wanhe_hidden_45_02": {
      "speaker": "林晚禾",
      "content": "“这首诗写了很久，最后一句一直空着。我想过很多词，都觉得不对。”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把最后一句写成她的名字",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "lin_wanhe_hidden_45_03"
        },
        {
          "text": "说想把空白留给以后",
          "favorChange": {
            "linwanhe": 4
          },
          "nextNode": "lin_wanhe_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "lin_wanhe_hidden_45_03": {
      "speaker": "旁白",
      "content": "她看着那行字，很久没有说话。最后把书合上，声音很轻：“那这首诗，以后只给你看。”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_hidden_45_05"
    },
    "lin_wanhe_hidden_45_04": {
      "speaker": "旁白",
      "content": "林晚禾点点头，把书收进包里：“也好。等我们有了更好的句子，再一起写。”",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lin_wanhe_hidden_45_05"
    },
    "lin_wanhe_hidden_45_05": {
      "speaker": "旁白",
      "content": "夜风穿过花园，她走在你旁边，脚步比平时慢。那页空白没有被填上，却好像已经有了答案。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lin_wanhe_30"
    },
    "chuzhao_01": {
      "speaker": "旁白",
      "content": "第二天清晨，花园里传来规律的脚步声。楚昭穿着运动外套，正沿着小路慢跑，看见你便停下来挥手。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_02"
    },
    "chuzhao_02": {
      "speaker": "楚昭",
      "content": "醒了？来都来了，陪我跑两圈。放心，我会让着你一点。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_03"
    },
    "chuzhao_03": {
      "speaker": "旁白",
      "content": "你跟着她跑了一圈，呼吸很快乱了。她放慢速度，回头笑你：「体力不行啊，兄弟。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_04"
    },
    "chuzhao_04": {
      "speaker": "楚昭",
      "content": "以后每天早上跟我练。保证你一个月后，能从花园这头跑到那头不喘。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_05"
    },
    "chuzhao_05": {
      "speaker": "旁白",
      "content": "清晨的花园还带着露水。楚昭把外套系在腰间，示范热身动作，动作利落得像在训练场。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_06"
    },
    "chuzhao_06": {
      "speaker": "楚昭",
      "content": "别光看。来，选一个：跟我比一圈，还是先学怎么拉伸？",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "跟她比一圈，输了也认",
          "favorChange": {
            "chuzhao": 10
          },
          "nextNode": "chuzhao_07"
        },
        {
          "text": "让她教你拉伸动作",
          "favorChange": {
            "chuzhao": 5
          },
          "nextNode": "chuzhao_08"
        }
      ],
      "nextNode": null
    },
    "chuzhao_07": {
      "speaker": "楚昭",
      "content": "不错，敢接。她跑到终点才回头，冲你扬了扬下巴：「输了请我喝豆浆。明天再来。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_09"
    },
    "chuzhao_08": {
      "speaker": "楚昭",
      "content": "她伸手按住你的肩，帮你调整姿势：「放松点，别绷那么紧。对，就这样。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_09"
    },
    "chuzhao_09": {
      "speaker": "旁白",
      "content": "晨练结束，她把水递给你，自己拧开另一瓶：「明天同一时间。别让我等。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_10"
    },
    "chuzhao_10": {
      "speaker": "楚昭",
      "content": "早餐时，她大大咧咧地坐在你旁边，把鸡蛋分给你一半：「运动完要补蛋白，别学他们只喝咖啡。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_11",
      "freeActivity": true
    },
    "chuzhao_11": {
      "speaker": "楚昭",
      "content": "傍晚，她靠在阳台栏杆上说起训练：「我最不怕的就是输。输了再练，总能赢回来。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_12"
    },
    "chuzhao_12": {
      "speaker": "旁白",
      "content": "她说得轻松，你却注意到她脚踝上贴着肌贴。她发现你在看，立刻把裤脚放下来。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_13"
    },
    "chuzhao_13": {
      "speaker": "楚昭",
      "content": "看什么看。小伤，早好了。她顿了顿，又补一句：「你要是担心，就每天来陪我练。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_14"
    },
    "chuzhao_14": {
      "speaker": "旁白",
      "content": "第二天傍晚，楚昭抱着食材进厨房：「今天教你做健身餐。别嫌难吃，我做的比外面卖的好。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_15"
    },
    "chuzhao_15": {
      "speaker": "楚昭",
      "content": "鸡胸肉要逆纹切，西兰花别煮太久。她凑近给你示范，肩膀几乎贴着你，自己却没察觉。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_16"
    },
    "chuzhao_16": {
      "speaker": "楚昭",
      "content": "看明白没？她忽然退开一点，耳根有点红：「别、别靠这么近。你学会了自己做。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真跟她学，把第一份健身餐留给她",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "chuzhao_17"
        },
        {
          "text": "故意抢她手里的勺子，说她教得太慢",
          "favorChange": {
            "chuzhao": 6
          },
          "nextNode": "chuzhao_18"
        }
      ],
      "nextNode": null
    },
    "chuzhao_17": {
      "speaker": "楚昭",
      "content": "她看着那份卖相一般的健身餐，还是大口吃了：「还行。第一次做成这样，算你有天赋。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_19"
    },
    "chuzhao_18": {
      "speaker": "楚昭",
      "content": "她伸手来抢勺子，指尖碰到你的手，动作一下停住：「……幼稚。快点，锅要糊了。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_19"
    },
    "chuzhao_19": {
      "speaker": "旁白",
      "content": "饭做好后，她装了一份塞进你手里：「明天训练前吃。别问为什么，做了就吃。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_hidden_gate_45"
    },
    "chuzhao_20": {
      "speaker": "楚昭",
      "content": "晚上大家在客厅看电影。她自然地把腿收起来给你让位置；别人挨着你坐时，她又不动声色地挤回来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_21",
      "freeActivity": true
    },
    "chuzhao_21": {
      "speaker": "旁白",
      "content": "第二天清晨，你还没走到花园，就看见她拎着两瓶水站在那里。看见你，她装作刚到：「正好，我也才来。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_22",
      "groupEvent": "truth_night"
    },
    "chuzhao_22": {
      "speaker": "旁白",
      "content": "夜里，她敲了敲你的门：「睡不着。陪我去阳台坐会儿。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_23"
    },
    "chuzhao_23": {
      "speaker": "楚昭",
      "content": "她讲起以前的一场比赛：赛前受伤，所有人都劝她退赛，她还是上了场。「我不喜欢‘差不多就行’。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_24"
    },
    "chuzhao_24": {
      "speaker": "楚昭",
      "content": "她说到最后，声音低下来：「其实那天挺疼的。只是我不想让任何人看出来。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": [
        {
          "text": "安静听她说完，告诉她不用一直逞强",
          "favorChange": {
            "chuzhao": 6
          },
          "nextNode": "chuzhao_25"
        },
        {
          "text": "握住她的手，说她一个人扛到现在已经很厉害",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "chuzhao_26"
        }
      ],
      "nextNode": null
    },
    "chuzhao_25": {
      "speaker": "楚昭",
      "content": "她愣了一下，随即别开脸：「你今天怎么这么会说话。」手却没有从栏杆上移开。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_27"
    },
    "chuzhao_26": {
      "speaker": "楚昭",
      "content": "她的手在你掌心里紧了紧，声音闷闷的：「就一会儿。别告诉别人。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_27"
    },
    "chuzhao_27": {
      "speaker": "旁白",
      "content": "夜风把她的头发吹乱。她忽然说：「跟你待着挺舒服的。不是兄弟那种舒服。」说完自己也愣住了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_28"
    },
    "chuzhao_28": {
      "speaker": "楚昭",
      "content": "她咳了一声，装作若无其事：「咳，别多想。我是说……以后晨练，你都得来。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真答应：你每场比赛我都会去",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "chuzhao_29"
        },
        {
          "text": "笑着说：看你表现",
          "favorChange": {
            "chuzhao": 2
          },
          "nextNode": "chuzhao_29"
        }
      ],
      "nextNode": null
    },
    "chuzhao_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。楚昭开始明目张胆地占用你的时间：吃饭坐你旁边，训练只叫你，连拿水都要你陪。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_30"
    },
    "chuzhao_30": {
      "speaker": "楚昭",
      "content": "晨练结束，她把毛巾搭在你肩上：「以后不管在哪，晨练我都等你。你要是敢偷懒，我就去找你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_31",
      "freeActivity": true
    },
    "chuzhao_31": {
      "speaker": "楚昭",
      "content": "她把刚做好的蛋白饮推给你：「只许喝我做的。外面的别碰。」说完又觉得太直白，补了一句，「……配方不适合你。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_32",
      "exclusiveDateInvite": true
    },
    "chuzhao_32": {
      "speaker": "楚昭",
      "content": "她看着远处的灯，忽然问：「最终告白那天，你会选谁？」没等你回答，她又说，「算了，当我没问。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_33"
    },
    "chuzhao_33": {
      "speaker": "楚昭",
      "content": "她低下头，声音有点闷：「我平时什么都不怕。可现在，居然有点怕听到答案。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "chuzhao_34"
    },
    "chuzhao_34": {
      "speaker": "旁白",
      "content": "你第一次看见她把胜负心收起来。那个在赛场上从不退缩的人，此刻只是安静地等你。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_35"
    },
    "chuzhao_35": {
      "speaker": "楚昭",
      "content": "她抬起头，重新笑起来：「最终告白，我会去。你也要来。别让我一个人站在那儿。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_36"
    },
    "chuzhao_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。楚昭站在灯串下，没穿运动服，难得认真地整理过头发。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_37"
    },
    "chuzhao_37": {
      "speaker": "楚昭",
      "content": "她看着你，直截了当：「我不喜欢绕弯子。你对我，到底是什么感觉？」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你喜欢她，想和她一起运动打卡",
          "favorChange": {
            "chuzhao": 20
          },
          "nextNode": "chuzhao_38"
        },
        {
          "text": "说谢谢她一直带着你训练，还是做朋友吧",
          "favorChange": {
            "chuzhao": -20
          },
          "nextNode": "chuzhao_40"
        }
      ],
      "nextNode": null
    },
    "chuzhao_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "chuzhao_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "chuzhao_39"
        },
        {
          "minFavor": 0,
          "nextNode": "chuzhao_40"
        }
      ],
      "nextNode": "chuzhao_40"
    },
    "chuzhao_39": {
      "speaker": "旁白",
      "content": "楚昭听完，先愣了一秒，随后笑得眼睛都弯了：「行，那就说定了。」她伸手和你击掌，又顺势十指扣紧，「以后每天晨练，我负责叫你。你敢赖床，我就上门。」她顿了顿，压低声音，「还有，男朋友这个身份，也得打卡。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "chuzhao_he",
      "endingTitle": "奔向你的晴天"
    },
    "chuzhao_40": {
      "speaker": "旁白",
      "content": "楚昭安静了一秒，然后爽朗地笑出声：「行啊，没关系。做朋友也挺好，我又不缺兄弟。」她抬手拍了拍你的肩，力度和平时一样，「明天晨练照旧，别因为这事就不来。」她转身走了两步，又回头补一句：「真的，不尴尬。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "chuzhao_be",
      "endingTitle": "错过的出发"
    },
    "chu_zhao_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，楚昭在玄关等你。她换回运动外套，手里转着一根发带，见你出来就朝你抬了抬下巴。",
      "background": "assets/background/entrance.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "ch3_25",
        "wangpengxiang": "ch3_25",
        "lihonglin": "li_honglin_01",
        "liangzhijie": "ch3_25"
      }
    },
    "chu_zhao_02": {
      "speaker": "楚昭",
      "content": "“行啊，你选了我。”她把发带往手腕上一套，笑得干脆，“那我也不跟你客气了。明天早上六点半，花园见。我带你晨练。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_03"
    },
    "chu_zhao_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "chu_zhao_21"
        },
        {
          "minFavor": 41,
          "nextNode": "chu_zhao_11"
        },
        {
          "minFavor": 0,
          "nextNode": "chu_zhao_04"
        }
      ]
    },
    "chu_zhao_04": {
      "speaker": "旁白",
      "content": "第二天清晨，花园里还带着露水。楚昭已经做完一组拉伸，见你来了，抬脚把旁边的垫子踢到你面前。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_05"
    },
    "chu_zhao_05": {
      "speaker": "楚昭",
      "content": "“先拉伸，别一上来就跑。跟着我，动作一样就行。”她示范得很利落，完全没有把你当外人。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_06"
    },
    "chu_zhao_06": {
      "speaker": "旁白",
      "content": "做到最后一个压腿动作时，你有点跟不上她的幅度。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "咬牙跟上，跟她比谁压得更低",
          "favorChange": {
            "chuzhao": 5
          },
          "nextNode": "chu_zhao_07"
        },
        {
          "text": "老实说腿疼，让她手下留情",
          "favorChange": {
            "chuzhao": 3
          },
          "nextNode": "chu_zhao_07"
        }
      ],
      "nextNode": null
    },
    "chu_zhao_07": {
      "speaker": "楚昭",
      "content": "“行啊，还挺能撑。”她伸手把你往上拉了拉，“第一次别逞强。明天还来不来？来的话我轻点。”说完自己先笑了。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_08"
    },
    "chu_zhao_08": {
      "speaker": "旁白",
      "content": "中午，她把你拉进厨房。冰箱里全是鸡胸肉、鸡蛋和西兰花，楚昭系上围裙，像要进训练场。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_09"
    },
    "chu_zhao_09": {
      "speaker": "楚昭",
      "content": "“健身餐，不难吃，就是没那么多花样。你负责洗菜，我负责煎。别偷吃啊。”她把围裙带子一系，动作很利索。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_10"
    },
    "chu_zhao_10": {
      "speaker": "旁白",
      "content": "夜里，你们在阳台吹风。楚昭靠在栏杆上，讲起最近的一场比赛，语气像在说别人的故事。讲到一半，她忽然问你：“你平时会看比赛吗？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_hidden_gate_45"
    },
    "chu_zhao_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，楚昭找你的理由变得五花八门。晨练、买水、修跑步机，每一件都说是顺便。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_12"
    },
    "chu_zhao_12": {
      "speaker": "楚昭",
      "content": "“我才不是特意等你。”她把一瓶水塞进你手里，眼神飘到一边，“就是多买了一瓶。你不喝就扔了。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_13"
    },
    "chu_zhao_13": {
      "speaker": "旁白",
      "content": "花园晨练时，她的动作慢了下来，会停下来替你纠正姿势。她的手扶在你腰侧，停了两秒才像想起什么似的收回去。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_14"
    },
    "chu_zhao_14": {
      "speaker": "旁白",
      "content": "她蹲下来替你压腿，抬头问你疼不疼。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说不疼，反过来逗她脸红了",
          "favorChange": {
            "chuzhao": 6
          },
          "nextNode": "chu_zhao_15"
        },
        {
          "text": "老实点头，让她轻一点",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "chu_zhao_15"
        }
      ],
      "nextNode": null
    },
    "chu_zhao_15": {
      "speaker": "楚昭",
      "content": "“你少来。”她嘴上这么说，手上却明显轻了，“我可不是对谁都这么有耐心。”说完耳尖有点红。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_16"
    },
    "chu_zhao_16": {
      "speaker": "旁白",
      "content": "厨房里，她教你煎鸡胸肉。油溅起来时，她第一反应是把你往身后拉。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_17"
    },
    "chu_zhao_17": {
      "speaker": "楚昭",
      "content": "“站我后面。油又不长眼。”她挡在你前面，过了一会儿才小声补一句，“……不是怕你毁了我的锅。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_18"
    },
    "chu_zhao_18": {
      "speaker": "旁白",
      "content": "阳台夜聊时，她讲起以前比赛受伤的事。说到最后，她低头转着手腕上的发带，没有看你。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_19"
    },
    "chu_zhao_19": {
      "speaker": "楚昭",
      "content": "“那段时间我以为自己再也跑不快了。”她抬眼看你，“现在想想，好像也没那么可怕。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_20"
    },
    "chu_zhao_20": {
      "speaker": "旁白",
      "content": "回房前，她叫住你，又别开脸：“明天晨练……你要是有空就来。没空就算了。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_hidden_gate_45"
    },
    "chu_zhao_21": {
      "speaker": "旁白",
      "content": "心动期的楚昭不再找借口。她会在众人面前把水递给你，也会直接说：“下午归我，谁约都不好使。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_22"
    },
    "chu_zhao_22": {
      "speaker": "楚昭",
      "content": "“你今天归我。”她扣住你的手腕，语气理所当然，“训练完陪我吃饭。别人找你，让他排队。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_23"
    },
    "chu_zhao_23": {
      "speaker": "旁白",
      "content": "花园晨练时，她不再只是纠正动作。她会从背后环住你的腰，贴得很近，声音落在耳边：“这次，压到底。”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_24"
    },
    "chu_zhao_24": {
      "speaker": "旁白",
      "content": "她靠得太近，你甚至能听见她的呼吸。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "反手搂住她，说想多练一会儿",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "chu_zhao_25"
        },
        {
          "text": "偏头亲一下她的侧脸",
          "favorChange": {
            "chuzhao": 10
          },
          "nextNode": "chu_zhao_25"
        }
      ],
      "nextNode": null
    },
    "chu_zhao_25": {
      "speaker": "楚昭",
      "content": "“胆子不小啊。”她愣了一下，随即笑得张扬，“行，那今天多练一组。输了的人，负责一辈子。”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_26"
    },
    "chu_zhao_26": {
      "speaker": "旁白",
      "content": "厨房里，她一边煎肉一边从背后抱住你，下巴搁在你肩上，完全不顾锅里的油还在响。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_27"
    },
    "chu_zhao_27": {
      "speaker": "楚昭",
      "content": "“以后我的健身餐都你做。”她顿了顿，又补一句，“不是商量。是通知。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_28"
    },
    "chu_zhao_28": {
      "speaker": "旁白",
      "content": "阳台夜聊时，她讲起下一场比赛，说想让你去现场。她说着说着，忽然把你的手拉过去，扣在自己掌心里。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_29"
    },
    "chu_zhao_29": {
      "speaker": "楚昭",
      "content": "“我比赛的时候，你只能看我。”她看着你，眼神很亮，“赢了第一个找你，输了也第一个找你。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_hidden_gate_45"
    },
    "chu_zhao_30": {
      "speaker": "旁白",
      "content": "最后一天，花园被布置成小型赛场。楚昭站在终点线旁，手里拿着一块奖牌和一条写着你名字的毛巾。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_31"
    },
    "chu_zhao_31": {
      "speaker": "楚昭",
      "content": "“我不喜欢绕弯子。”她走到你面前，直截了当，“你对我，到底是什么感觉？”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你喜欢她，想和她一起运动打卡",
          "favorChange": {
            "chuzhao": 10
          },
          "nextNode": "chu_zhao_32"
        },
        {
          "text": "说谢谢她一直带着你训练，还是做朋友吧",
          "favorChange": {
            "chuzhao": -20
          },
          "nextNode": "chu_zhao_35"
        }
      ],
      "nextNode": null
    },
    "chu_zhao_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "chu_zhao_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "chu_zhao_34"
        },
        {
          "minFavor": 0,
          "nextNode": "chu_zhao_35"
        }
      ]
    },
    "chu_zhao_33": {
      "speaker": "旁白",
      "content": "楚昭在最后一场比赛里拿了第一。冲过终点后，她没有先看成绩，而是径直跑向看台，把刚摘下来的奖牌挂到你脖子上。她在所有人的起哄声里大声说：“这块奖牌送你。以后每一场，我都想让你在终点等我。”说完她又补了一句，“还有，我喜欢你。不是兄弟那种。”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "chuzhao_perfect",
      "endingTitle": "晴天终点是你"
    },
    "chu_zhao_34": {
      "speaker": "旁白",
      "content": "楚昭听完，先愣了一秒，随后笑得眼睛都弯了：“行，那就说定了。”她伸手和你击掌，又顺势十指扣紧，“以后每天晨练，我负责叫你。你敢赖床，我就上门。”她顿了顿，压低声音，“还有，男朋友这个身份，也得打卡。”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "chuzhao_he",
      "endingTitle": "奔向你的晴天"
    },
    "chu_zhao_35": {
      "speaker": "旁白",
      "content": "楚昭安静了一秒，然后爽朗地笑出声：“行啊，没关系。做朋友也挺好，我又不缺兄弟。”她抬手拍了拍你的肩，力度和平时一样，“明天晨练照旧，别因为这事就不来。”她转身走了两步，又回头补一句：“真的，不尴尬。”",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "chuzhao_be",
      "endingTitle": "错过的出发"
    },
    "chu_zhao_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "chu_zhao_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "chu_zhao_30"
        }
      ]
    },
    "chu_zhao_hidden_45_01": {
      "speaker": "旁白",
      "content": "阳台的灯只开了一盏。楚昭靠在栏杆上，手里攥着一条没送出去的发带，远处的城市亮成一片。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chu_zhao_hidden_45_02",
      "hiddenStoryId": "chuzhao_hidden_45"
    },
    "chu_zhao_hidden_45_02": {
      "speaker": "楚昭",
      "content": "“我一直觉得，只要跑得够快，就不会怕失去。可最近好像不灵了。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "握住她的手，说会一直在",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "chu_zhao_hidden_45_03"
        },
        {
          "text": "告诉她，输赢不会影响她的光",
          "favorChange": {
            "chuzhao": 4
          },
          "nextNode": "chu_zhao_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "chu_zhao_hidden_45_03": {
      "speaker": "旁白",
      "content": "她的手先僵了一下，随后用力回握。楚昭低着头笑：“你最好记住这句话。我跑得很快的，追不上可别怪我。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_hidden_45_05"
    },
    "chu_zhao_hidden_45_04": {
      "speaker": "旁白",
      "content": "她抬头看你，眼眶有点红，却还是笑：“你这话，比我拿过的所有奖都管用。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_hidden_45_05"
    },
    "chu_zhao_hidden_45_05": {
      "speaker": "旁白",
      "content": "风把她的头发吹到脸上，她没去拨，只把那条发带系到你手腕上：“先替我保管。等我下一次赢。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chu_zhao_30"
    },
    "bailing_01": {
      "speaker": "旁白",
      "content": "第二天清晨，厨房里传来断断续续的哼唱。白伶系着围裙，正往小蛋糕上挤奶油，听见脚步声立刻回头。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_02"
    },
    "bailing_02": {
      "speaker": "白伶",
      "content": "学长！来得正好，帮我尝一下奶油甜不甜？我试了三次，舌头都快麻了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_03"
    },
    "bailing_03": {
      "speaker": "旁白",
      "content": "她说话像连珠炮，鼻尖还沾着一点面粉。你提醒她，她随手一抹，反而抹得更花。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_04"
    },
    "bailing_04": {
      "speaker": "白伶",
      "content": "别笑！我这是沉浸式烘焙。等会儿一起做小蛋糕，你负责装饰，我负责好看。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_05"
    },
    "bailing_05": {
      "speaker": "旁白",
      "content": "午后的厨房摆满模具和糖珠。白伶把围裙递给你，自己先系好，兴致勃勃地宣布开始。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_06"
    },
    "bailing_06": {
      "speaker": "白伶",
      "content": "第一步，先选一个你最喜欢的形状。第二步……算了，第二步听我的。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "认真跟她学挤奶油，把第一朵小花送给她",
          "favorChange": {
            "bailing": 10
          },
          "nextNode": "bailing_07"
        },
        {
          "text": "偷偷把糖珠摆成她的名字，等她发现",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "bailing_08"
        }
      ],
      "nextNode": null
    },
    "bailing_07": {
      "speaker": "白伶",
      "content": "哇，这个给我？她捧着小蛋糕看了半天，笑得眼睛弯起来：「那我也把我做的第一个给你，交换！」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_09"
    },
    "bailing_08": {
      "speaker": "白伶",
      "content": "她低头看见糖珠拼出的名字，愣了两秒，随即笑得很大声：「学长，你幼不幼稚！」耳根却红了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_09"
    },
    "bailing_09": {
      "speaker": "旁白",
      "content": "蛋糕出炉后，她装了满满一盒塞给你，又开始讲今天广播站发生的趣事，语气轻快得像停不下来。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_10"
    },
    "bailing_10": {
      "speaker": "白伶",
      "content": "晚上，她坐在客厅中央给大家讲笑话，模仿主持人的语气，逗得所有人笑成一团。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_11",
      "freeActivity": true
    },
    "bailing_11": {
      "speaker": "旁白",
      "content": "散场后，你看见她一个人在花园练声。发现你来了，她立刻招手：「学长，帮我听听，这句是不是还不够有感情？」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_12"
    },
    "bailing_12": {
      "speaker": "旁白",
      "content": "她对每个人都热情，可你注意到，她念完总会先看你的反应。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_13"
    },
    "bailing_13": {
      "speaker": "白伶",
      "content": "怎么样？她凑近一点，眼睛亮亮的，「你夸我一句，我今晚能开心到睡不着。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_14"
    },
    "bailing_14": {
      "speaker": "旁白",
      "content": "周末下午，白伶抱着零食来找你：「学长，陪我看综艺吧！我想学学别人怎么主持。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_15"
    },
    "bailing_15": {
      "speaker": "白伶",
      "content": "她一边看一边解说，笑得靠在你肩上，忽然意识到距离太近，又飞快坐直。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_16"
    },
    "bailing_16": {
      "speaker": "白伶",
      "content": "她假装若无其事地指着屏幕：「这个环节，你会怎么主持？」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真看她模仿，夸她比节目里主持得好",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "bailing_17"
        },
        {
          "text": "让她现场给你主持一段专属节目",
          "favorChange": {
            "bailing": 6
          },
          "nextNode": "bailing_18"
        }
      ],
      "nextNode": null
    },
    "bailing_17": {
      "speaker": "白伶",
      "content": "真的吗？她捂住脸，声音从指缝里漏出来：「你别乱夸，我会当真的。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_19"
    },
    "bailing_18": {
      "speaker": "白伶",
      "content": "她清了清嗓子，真的对着你认真开场：「欢迎收听，只属于你的频道。」说到一半自己先笑场。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_19"
    },
    "bailing_19": {
      "speaker": "旁白",
      "content": "节目放到一半，她悄悄把毯子分你一半。两个人的肩膀靠在一起，她没有再躲开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_hidden_gate_45"
    },
    "bailing_20": {
      "speaker": "白伶",
      "content": "后来她开始每天跟你分享小事：早餐吃了什么、练声被老师夸了、路上看到一只很胖的猫。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_21",
      "freeActivity": true
    },
    "bailing_21": {
      "speaker": "旁白",
      "content": "傍晚，她拉着你去花园：「学长，推我荡秋千！我小时候能荡到最高。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_22",
      "groupEvent": "truth_night"
    },
    "bailing_22": {
      "speaker": "白伶",
      "content": "她坐在秋千上，笑声传得很远。「再高一点！你别松手啊，我有点怕。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_23"
    },
    "bailing_23": {
      "speaker": "白伶",
      "content": "荡到最高处，她忽然安静下来：「我其实很怕被忽略。大家笑的时候，如果没人看我，我会想是不是我说得不好。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_24"
    },
    "bailing_24": {
      "speaker": "白伶",
      "content": "她低头看着脚尖：「你会不会也觉得，我太吵了？」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": [
        {
          "text": "轻轻推着秋千，告诉她她一点都不吵",
          "favorChange": {
            "bailing": 6
          },
          "nextNode": "bailing_25"
        },
        {
          "text": "坐到她旁边，说她的声音让人很开心",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "bailing_26"
        }
      ],
      "nextNode": null
    },
    "bailing_25": {
      "speaker": "白伶",
      "content": "她侧过头看你，眼圈有一点红，又笑起来：「那你以后要多听我说话。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_27"
    },
    "bailing_26": {
      "speaker": "白伶",
      "content": "她安静了几秒，小声说：「学长，你这样说，我会当真的。」秋千慢慢停下来。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_27"
    },
    "bailing_27": {
      "speaker": "旁白",
      "content": "离开花园前，她问：「你喜欢听我说话吗？不是节目里那种，是我平时这样。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_28"
    },
    "bailing_28": {
      "speaker": "白伶",
      "content": "得到回答后，她眼睛亮起来：「那以后我每天给你录早安语音，好不好？只录给你一个人。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真答应：我每天都会听",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "bailing_29"
        },
        {
          "text": "笑着说：先试录三天",
          "favorChange": {
            "bailing": 2
          },
          "nextNode": "bailing_29"
        }
      ],
      "nextNode": null
    },
    "bailing_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。白伶开始明目张胆地黏着你：坐你旁边、叫你听她练声、连零食都要分你一半。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_30"
    },
    "bailing_30": {
      "speaker": "白伶",
      "content": "她捧着一个单独装盒的小蛋糕：「这个是只给你的。别人都没有。」她说完，眼睛一直看着你。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_31",
      "freeActivity": true
    },
    "bailing_31": {
      "speaker": "白伶",
      "content": "她坐在秋千上，忽然说：「学长，你以后会不会听我主持的节目？就算我不出名，你也会听吗？」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_32",
      "exclusiveDateInvite": true
    },
    "bailing_32": {
      "speaker": "白伶",
      "content": "她靠在你肩上，轻声说：「我好像越来越贪心了。以前想让所有人喜欢我，现在只想让你一个人看着我。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_33"
    },
    "bailing_33": {
      "speaker": "白伶",
      "content": "说完她自己也吓一跳，立刻坐直：「我、我是不是说太多了？」她低下头，情绪一下子低下去。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "bailing_34"
    },
    "bailing_34": {
      "speaker": "旁白",
      "content": "你看见她努力想笑，却没有笑出来。那个总是把气氛点亮的人，此刻在等你的回应。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_35"
    },
    "bailing_35": {
      "speaker": "白伶",
      "content": "最终告白前，她来找你：「学长，我会去的。你要是也来……我会很开心。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_36"
    },
    "bailing_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。白伶站在灯串下，眼睛红红的，手里攥着一张写满字的卡片。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_37"
    },
    "bailing_37": {
      "speaker": "白伶",
      "content": "她深吸一口气，声音有点抖：「我不想再猜了。学长，你喜欢我吗？」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "sad",
      "options": [
        {
          "text": "告诉她，你喜欢她，想每天听她的早安语音",
          "favorChange": {
            "bailing": 20
          },
          "nextNode": "bailing_38"
        },
        {
          "text": "说一直把她当很重要的朋友，还是别越过这条线",
          "favorChange": {
            "bailing": -20
          },
          "nextNode": "bailing_40"
        }
      ],
      "nextNode": null
    },
    "bailing_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "bailing_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "bailing_39"
        },
        {
          "minFavor": 0,
          "nextNode": "bailing_40"
        }
      ],
      "nextNode": "bailing_40"
    },
    "bailing_39": {
      "speaker": "旁白",
      "content": "白伶听完，眼泪一下掉下来，又笑着扑上来抱住你：「我就知道！我就知道！」她把卡片塞给你，上面写着每天早上要对你说的第一句话，「那说好了，以后每天早安语音，我第一个发给你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "bailing_he",
      "endingTitle": "写给偏爱的副歌"
    },
    "bailing_40": {
      "speaker": "旁白",
      "content": "白伶愣了几秒，随即用力笑起来：「没事没事，我开玩笑的！」她把手里的卡片藏到身后，转身走了两步，又回头朝你挥手，「学长，明天见！」后来她还是会笑，只是不再每天来找你了。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "bailing_be",
      "endingTitle": "散场的安可"
    },
    "bai_ling_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，白伶在客厅等你。她抱着一个系着缎带的小蛋糕盒，见到你就踮起脚招手，声音比平时还亮。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "zhangbiao": "ch3_25",
        "wangpengxiang": "ch3_25",
        "lihonglin": "ch3_25",
        "liangzhijie": "liang_zhijie_01"
      }
    },
    "bai_ling_02": {
      "speaker": "白伶",
      "content": "“学长！你选了我！”她差点把蛋糕盒晃掉，赶紧稳住，又忍不住笑，“那、那接下来几天就归我啦。先去厨房，我给你做小蛋糕！”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_03"
    },
    "bai_ling_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "bai_ling_21"
        },
        {
          "minFavor": 41,
          "nextNode": "bai_ling_11"
        },
        {
          "minFavor": 0,
          "nextNode": "bai_ling_04"
        }
      ]
    },
    "bai_ling_04": {
      "speaker": "旁白",
      "content": "厨房里，白伶把围裙系得歪歪扭扭，材料却摆得很齐全。她一边哼歌，一边把奶油挤成各种奇怪的形状。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_05"
    },
    "bai_ling_05": {
      "speaker": "白伶",
      "content": "“奶油我试了三次，你帮我尝尝！就一小口，不会胖的。”她举着勺子凑过来，眼睛亮得像在等老师打分。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_06"
    },
    "bai_ling_06": {
      "speaker": "旁白",
      "content": "她举着沾了奶油的勺子凑到你嘴边。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真尝一口，说甜度刚好",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "bai_ling_07"
        },
        {
          "text": "故意皱眉说太甜，看她着急",
          "favorChange": {
            "bailing": 3
          },
          "nextNode": "bai_ling_07"
        }
      ],
      "nextNode": null
    },
    "bai_ling_07": {
      "speaker": "白伶",
      "content": "“真的吗？”她紧张地凑近看你的表情，反应过来后轻轻拍你一下，“学长你骗我！”说完自己又笑了，把第一块小蛋糕推到你面前。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_08"
    },
    "bai_ling_08": {
      "speaker": "旁白",
      "content": "晚上，她抱着抱枕把你拉到客厅看恋综。节目刚开始，她的话就没停过，连嘉宾的一个眼神都能分析半天。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_09"
    },
    "bai_ling_09": {
      "speaker": "白伶",
      "content": "“你看这个人，明明喜欢还嘴硬！”她指着屏幕，又偷偷看你一眼，“我、我才不会这样。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_10"
    },
    "bai_ling_10": {
      "speaker": "旁白",
      "content": "下午，她把你拉到花园荡秋千。她坐在秋千上让你推，笑声一阵一阵。临走前，她仰头问：“明天还来陪我玩吗？”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_hidden_gate_45"
    },
    "bai_ling_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，白伶出现在你身边的频率明显变高。她会抱着零食路过，也会在客厅“刚好”坐到你旁边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_12"
    },
    "bai_ling_12": {
      "speaker": "白伶",
      "content": "“今天食堂的糖醋排骨超好吃，我特意给你留了一块！”她献宝一样打开饭盒，又有点不好意思，“你不许嫌少。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_13"
    },
    "bai_ling_13": {
      "speaker": "旁白",
      "content": "厨房里，她又拉着你做小蛋糕。这次她站得离你很近，递材料时指尖会碰到你的手，碰到了也不躲。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_14"
    },
    "bai_ling_14": {
      "speaker": "旁白",
      "content": "她低头挤奶油，鼻尖沾了一点白色，自己却不知道。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "伸手替她擦掉鼻尖的奶油",
          "favorChange": {
            "bailing": 6
          },
          "nextNode": "bai_ling_15"
        },
        {
          "text": "把镜子递给她，看她手忙脚乱",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "bai_ling_15"
        }
      ],
      "nextNode": null
    },
    "bai_ling_15": {
      "speaker": "白伶",
      "content": "“学长你早说啊！”她捂着脸躲了一下，又从指缝里看你，声音小下来，“不过……你帮我擦的时候，还挺温柔的。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_16"
    },
    "bai_ling_16": {
      "speaker": "旁白",
      "content": "客厅看恋综时，她不再只抱着自己的抱枕。看到一半，她悄悄把毯子分你一半，肩膀靠过来，没有再挪开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_17"
    },
    "bai_ling_17": {
      "speaker": "白伶",
      "content": "“节目里的告白都好夸张。”她小声说，眼睛却没看屏幕，“如果是真的喜欢，哪怕只说一句，也会很开心吧。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_18"
    },
    "bai_ling_18": {
      "speaker": "旁白",
      "content": "花园的秋千上，她让你推得高一点，又在你靠近时突然抓紧绳子。风把她的头发吹乱，她笑着回头看你。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_19"
    },
    "bai_ling_19": {
      "speaker": "白伶",
      "content": "“学长。”她忽然不笑了，认真地看着你，“如果以后每天都能这样，就好了。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_20"
    },
    "bai_ling_20": {
      "speaker": "旁白",
      "content": "回房前，她抱着秋千绳磨蹭了半天，才小声问：“明天……也来找我好不好？不来的话，我会有点难过。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_hidden_gate_45"
    },
    "bai_ling_21": {
      "speaker": "旁白",
      "content": "心动期的白伶变得很黏人。她会提前在楼梯口等你，见到你就自然地挽住手臂，像这是每天最理所当然的事。",
      "background": "assets/background/entrance.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_22"
    },
    "bai_ling_22": {
      "speaker": "白伶",
      "content": "“学长，你今天有没有想我？”她仰头看你，眼睛亮亮的，又自己先回答，“我反正想了。很多次。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_23"
    },
    "bai_ling_23": {
      "speaker": "旁白",
      "content": "厨房里，她几乎贴着你做小蛋糕。她把奶油抹在你手背上，又低头舔掉，笑得像偷到糖的小孩。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_24"
    },
    "bai_ling_24": {
      "speaker": "旁白",
      "content": "她用手指沾了奶油，点在你鼻尖上，笑得停不下来。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "低头把她指尖的奶油吃掉",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "bai_ling_25"
        },
        {
          "text": "把她搂进怀里，说想每天都这样",
          "favorChange": {
            "bailing": 10
          },
          "nextNode": "bai_ling_25"
        }
      ],
      "nextNode": null
    },
    "bai_ling_25": {
      "speaker": "白伶",
      "content": "“学、学长……”她整个人都红了，声音变小，“你这样，我会当真的。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_26"
    },
    "bai_ling_26": {
      "speaker": "旁白",
      "content": "客厅里，她窝在你旁边看恋综，看到一半干脆抱住你的手臂，把下巴搁在你肩上，完全没有要看屏幕的意思。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_27"
    },
    "bai_ling_27": {
      "speaker": "白伶",
      "content": "“节目里的恋爱都好假。”她抬头看你，眼睛一眨不眨，“我只想看真的。你和我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_28"
    },
    "bai_ling_28": {
      "speaker": "旁白",
      "content": "花园的秋千上，她不再让你推，而是拉着你一起坐。她把头靠在你肩上，说以后这个秋千只给你推。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_29"
    },
    "bai_ling_29": {
      "speaker": "白伶",
      "content": "“我喜欢你。”她看着你，没有躲，也没有笑闹，“不是学妹对学长的喜欢，是想每天醒来第一个和你说话的那种。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_hidden_gate_45"
    },
    "bai_ling_30": {
      "speaker": "旁白",
      "content": "最后一天，白伶把你带到布置好的小播音间。桌上放着耳机、话筒和一张写满字的稿纸，她站在设备后面，紧张得手指都在抖。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_31"
    },
    "bai_ling_31": {
      "speaker": "白伶",
      "content": "“我不想再猜了。”她深吸一口气，声音有点抖，“学长，你喜欢我吗？”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，你喜欢她，想每天听她的早安语音",
          "favorChange": {
            "bailing": 10
          },
          "nextNode": "bai_ling_32"
        },
        {
          "text": "说一直把她当很重要的朋友，还是别越过这条线",
          "favorChange": {
            "bailing": -20
          },
          "nextNode": "bai_ling_35"
        }
      ],
      "nextNode": null
    },
    "bai_ling_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "bai_ling_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "bai_ling_34"
        },
        {
          "minFavor": 0,
          "nextNode": "bai_ling_35"
        }
      ]
    },
    "bai_ling_33": {
      "speaker": "旁白",
      "content": "小屋的播音间只亮着一盏灯。白伶把耳机分给你一只，按下录音键：“这段音频，只给一个人听。”她念了一封写给你的告白信，最后说：“以后我的每一次播音，都想先告诉你。”录音结束，她没有关设备，而是凑近麦克风，小声补了一句：“我喜欢你，全世界都可以听见。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "bailing_perfect",
      "endingTitle": "偏爱是唯一安可"
    },
    "bai_ling_34": {
      "speaker": "旁白",
      "content": "白伶听完，眼泪一下掉下来，又笑着扑上来抱住你：“我就知道！我就知道！”她把卡片塞给你，上面写着每天早上要对你说的第一句话，“那说好了，以后每天早安语音，我第一个发给你。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "bailing_he",
      "endingTitle": "写给偏爱的副歌"
    },
    "bai_ling_35": {
      "speaker": "旁白",
      "content": "白伶愣了几秒，随即用力笑起来：“没事没事，我开玩笑的！”她把手里的卡片藏到身后，转身走了两步，又回头朝你挥手，“学长，明天见！”后来她还是会笑，只是不再每天来找你了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "bailing_be",
      "endingTitle": "散场的安可"
    },
    "bai_ling_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "bai_ling_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "bai_ling_30"
        }
      ]
    },
    "bai_ling_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的秋千旁，白伶抱着一台小录音机，耳机线绕在手指上。她看见你，第一反应是把录音机藏到身后。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bai_ling_hidden_45_02",
      "hiddenStoryId": "bailing_hidden_45"
    },
    "bai_ling_hidden_45_02": {
      "speaker": "白伶",
      "content": "“没什么！就是随便录着玩……”她越说越小声，“好吧，是录给你的。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想现在听",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "bai_ling_hidden_45_03"
        },
        {
          "text": "说等她想好再听",
          "favorChange": {
            "bailing": 4
          },
          "nextNode": "bai_ling_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "bai_ling_hidden_45_03": {
      "speaker": "旁白",
      "content": "她犹豫了一下，把一只耳机塞进你耳朵。录音里是她念的一段很短的话，最后一句是：“今天也很喜欢你。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_hidden_45_05"
    },
    "bai_ling_hidden_45_04": {
      "speaker": "旁白",
      "content": "白伶松了口气，又把录音机抱回怀里：“那你要等。我录东西很慢的，但答应你的不会赖。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_hidden_45_05"
    },
    "bai_ling_hidden_45_05": {
      "speaker": "旁白",
      "content": "秋千轻轻晃着，她把耳机线绕回你手腕上：“先替我保管。等我录好下一段。”",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bai_ling_30"
    },
    "zhangbiao_01": {
      "speaker": "旁白",
      "content": "第二天清晨，客厅里传来轻微的敲击声。张标蹲在沙发边，正拿工具修一把有些晃的椅子，袖口挽得很利落。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_02"
    },
    "zhangbiao_02": {
      "speaker": "张标",
      "content": "醒了？椅子有点晃，我顺手修一下。你先坐这边，这把是稳的。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_03"
    },
    "zhangbiao_03": {
      "speaker": "旁白",
      "content": "他把修好的椅子推到你面前，自己坐上去试了试力道，确认不会晃，才把位置让给你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_04"
    },
    "zhangbiao_04": {
      "speaker": "张标",
      "content": "小屋里有东西坏了都可以找我。别自己逞强，工具不是闹着玩的。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_05"
    },
    "zhangbiao_05": {
      "speaker": "旁白",
      "content": "下午，快递送来一组要自己组装的置物架。张标把木板和零件摊开，先看了一遍说明书，才回头叫你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_06"
    },
    "zhangbiao_06": {
      "speaker": "张标",
      "content": "你扶住这块板，我来拧螺丝。慢一点，别夹到手。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真给他递工具，跟他学怎么组装",
          "favorChange": {
            "zhangbiao": 10
          },
          "nextNode": "zhangbiao_07"
        },
        {
          "text": "趁他不注意，在他手背上贴一张创可贴",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "zhangbiao_08"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_07": {
      "speaker": "张标",
      "content": "很稳。他看了一眼你递工具的手，语气里带点笑意：「以后家里有什么要装的，可以找我。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_09"
    },
    "zhangbiao_08": {
      "speaker": "张标",
      "content": "他低头看了看手背上的创可贴，动作停了一下：「……谢谢。先忙完，别分心。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_09"
    },
    "zhangbiao_09": {
      "speaker": "旁白",
      "content": "置物架装好后，他用手压了压每一层，确认稳固，又把剩下的小工具收进盒子里：「留着吧，以后用得上。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_10"
    },
    "zhangbiao_10": {
      "speaker": "张标",
      "content": "晚饭时，他先把每个人的碗筷摆好，最后才坐下来。你碗里的菜，总比别人的满一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_11",
      "freeActivity": true
    },
    "zhangbiao_11": {
      "speaker": "张标",
      "content": "阳台上，他谈起实习跟过的项目，语气很稳：「图纸落到地上，才知道哪里不现实。做建筑，不能只图好看。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_12"
    },
    "zhangbiao_12": {
      "speaker": "旁白",
      "content": "你忽然发现，小屋里的重活、难事、没人愿意做的收尾，最后总会落到他手上。可他很少提自己累不累。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_13"
    },
    "zhangbiao_13": {
      "speaker": "张标",
      "content": "我习惯了。他停了一下，语气放缓，「不过……偶尔有人问一句，也挺好。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_14"
    },
    "zhangbiao_14": {
      "speaker": "旁白",
      "content": "第二天傍晚，张标系上围裙，把家常菜的食材摆好：「今天教你做一道我家常做的菜。学会了，至少饿不着自己。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_15"
    },
    "zhangbiao_15": {
      "speaker": "张标",
      "content": "刀拿稳，指节收进去。他站在你身后，握住你的手腕调整角度，动作很自然，没有多余的停顿。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_16"
    },
    "zhangbiao_16": {
      "speaker": "张标",
      "content": "你切得慢没关系，我等你。火候我来看着。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真跟他学，把第一盘菜端给他尝",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "zhangbiao_17"
        },
        {
          "text": "趁他不注意，把两人的围裙带子系在一起",
          "favorChange": {
            "zhangbiao": 6
          },
          "nextNode": "zhangbiao_18"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_17": {
      "speaker": "张标",
      "content": "味道不错。他尝了一口，点头：「以后我不在，你也能照顾好自己。」说完又觉得这话不太对，轻咳了一声。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_19"
    },
    "zhangbiao_18": {
      "speaker": "张标",
      "content": "他低头看见系在一起的围裙带，无奈地笑：「幼稚。先解开，菜要糊了。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_19"
    },
    "zhangbiao_19": {
      "speaker": "旁白",
      "content": "饭做好后，他装了一份放进冰箱：「晚上饿了热一下。别嫌麻烦，胃比面子重要。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_hidden_gate_45"
    },
    "zhangbiao_20": {
      "speaker": "张标",
      "content": "客厅里，他见你缩了缩肩，没多问，起身把毯子拿过来放在你腿上，又回去继续收拾。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_21",
      "freeActivity": true
    },
    "zhangbiao_21": {
      "speaker": "旁白",
      "content": "夜里，你路过阳台，看见他还在改建筑模型。你给他倒了杯热茶，他抬头时明显愣了一下。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_22",
      "groupEvent": "truth_night"
    },
    "zhangbiao_22": {
      "speaker": "张标",
      "content": "第二天晚上，他把模型收好，主动叫你：「来阳台坐会儿？我想听听你对以后的打算。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_23"
    },
    "zhangbiao_23": {
      "speaker": "张标",
      "content": "他讲起自己想做的方向：不是地标，是让人愿意停下来的社区空间。「建筑最后装的，还是人的日子。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_24"
    },
    "zhangbiao_24": {
      "speaker": "张标",
      "content": "你有没有想过，以后想在哪个城市生活？",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真问他对未来的规划",
          "favorChange": {
            "zhangbiao": 6
          },
          "nextNode": "zhangbiao_25"
        },
        {
          "text": "说希望以后住的地方离他近一点",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "zhangbiao_26"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_25": {
      "speaker": "张标",
      "content": "他想了一会儿，说想留在有家人的城市，做能真正落地的项目。语气很稳，像已经把这条路走过很多遍。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_27"
    },
    "zhangbiao_26": {
      "speaker": "张标",
      "content": "他愣了一下，随后低头笑：「那你选地方的时候，可以把我算进去。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_27"
    },
    "zhangbiao_27": {
      "speaker": "旁白",
      "content": "他从包里拿出一张草图，上面画着一个小小的社区院落，有长椅、树和能晒到太阳的窗。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_28"
    },
    "zhangbiao_28": {
      "speaker": "张标",
      "content": "如果以后我设计一个家，你愿意帮我看看吗？不用现在回答。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真答应：我很想看看你设计的家",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "zhangbiao_29"
        },
        {
          "text": "笑着说：那得看图纸画得怎么样",
          "favorChange": {
            "zhangbiao": 2
          },
          "nextNode": "zhangbiao_29"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。张标开始明目张胆地照顾你：早餐留一份，出门提醒添衣，连你随口说过的小毛病都记得。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_30"
    },
    "zhangbiao_30": {
      "speaker": "张标",
      "content": "以后早餐我负责。他顿了顿，又补一句，「你只管按时吃。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_31",
      "freeActivity": true
    },
    "zhangbiao_31": {
      "speaker": "张标",
      "content": "你最近和别人走得太近，我会不太舒服。他说得很平静，没有回避你的眼睛。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_32",
      "exclusiveDateInvite": true
    },
    "zhangbiao_32": {
      "speaker": "张标",
      "content": "我不是一时兴起。我这个年纪，喜欢一个人会先想以后。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_33"
    },
    "zhangbiao_33": {
      "speaker": "张标",
      "content": "但如果你还没想好，我不会逼你。他停了停，「只是不想让你在不知情的时候，做选择。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_34"
    },
    "zhangbiao_34": {
      "speaker": "旁白",
      "content": "你看见他握着草图的手收紧了一点。那个总是把一切安排妥当的人，原来也会紧张。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_35"
    },
    "zhangbiao_35": {
      "speaker": "张标",
      "content": "最终告白，我会去。你不用有压力，我只是想把话说明白。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_36"
    },
    "zhangbiao_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。张标站在灯串下，没有拿花，手里只有一张折得很整齐的纸。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_37"
    },
    "zhangbiao_37": {
      "speaker": "张标",
      "content": "我喜欢你。不是照顾，是想和你一起过日子那种喜欢。你愿意吗？",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，也想和他一起规划未来",
          "favorChange": {
            "zhangbiao": 20
          },
          "nextNode": "zhangbiao_38"
        },
        {
          "text": "说谢谢他一直以来的照顾，还是做朋友吧",
          "favorChange": {
            "zhangbiao": -20
          },
          "nextNode": "zhangbiao_40"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "zhangbiao_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "zhangbiao_39"
        },
        {
          "minFavor": 0,
          "nextNode": "zhangbiao_40"
        }
      ],
      "nextNode": "zhangbiao_40"
    },
    "zhangbiao_39": {
      "speaker": "旁白",
      "content": "张标听完，沉默了两秒，然后很轻地笑了。他把一直随身带着的钥匙扣放到你手心：「那以后，家里的饭我来做，坏了的东西我来修。你只要在就行。」他顿了顿，认真补上一句，「我会一直照顾你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "zhangbiao_he",
      "endingTitle": "一日三餐的偏爱"
    },
    "zhangbiao_40": {
      "speaker": "旁白",
      "content": "张标安静地听完，没有追问，也没有让气氛变难堪。他点点头：「我明白了。那就还做朋友。以后有需要帮忙的，还是可以找我。」他把没送出去的钥匙扣收回口袋，替你拉开椅子，动作依旧周到，只是退回了该有的距离。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "zhangbiao_be",
      "endingTitle": "冷掉的晚餐"
    },
    "zhang_biao_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，张标在客厅等你。他袖子挽到手肘，手里还拿着卷尺，像是刚从什么修缮现场过来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "wangpengxiang": "ch3_25",
        "lihonglin": "ch3_25",
        "liangzhijie": "ch3_25"
      }
    },
    "zhang_biao_02": {
      "speaker": "张标",
      "content": "“你选了我，我挺高兴。”他把工具收好，语气稳稳的，“接下来几天，有什么想做的、想吃的，直接说。我不太会猜，但会做。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_03"
    },
    "zhang_biao_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "zhang_biao_21"
        },
        {
          "minFavor": 41,
          "nextNode": "zhang_biao_11"
        },
        {
          "minFavor": 0,
          "nextNode": "zhang_biao_04"
        }
      ]
    },
    "zhang_biao_04": {
      "speaker": "旁白",
      "content": "第二天，客厅里摊着一堆家具零件。张标蹲在地上看图纸，见你来了，把一块木板递到你手边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_05"
    },
    "zhang_biao_05": {
      "speaker": "张标",
      "content": "“扶稳这一边。对，就这样。”他做事很有条理，每一步都先确认你安全，“累了就说，不用硬撑。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_06"
    },
    "zhang_biao_06": {
      "speaker": "旁白",
      "content": "他低头拧螺丝，额角有一点汗。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "递给他一张纸巾，替他擦汗",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "zhang_biao_07"
        },
        {
          "text": "认真帮他扶着木板，一句话不催",
          "favorChange": {
            "zhangbiao": 3
          },
          "nextNode": "zhang_biao_07"
        }
      ],
      "nextNode": null
    },
    "zhang_biao_07": {
      "speaker": "张标",
      "content": "“谢谢。”他接过纸巾，顿了顿，“你挺细心的。以后谁跟你在一起，应该很省心。”说完又觉得这话不太合适，轻咳了一声。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_08"
    },
    "zhang_biao_08": {
      "speaker": "旁白",
      "content": "中午，他带你进厨房做家常菜。他切菜的动作很稳，先示范了一遍，才把刀递给你。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_09"
    },
    "zhang_biao_09": {
      "speaker": "张标",
      "content": "“切菜别急，刀口朝外。”他站在旁边看着，等你切完才伸手把菜拨进锅里，“做得不错。比我第一次强。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_10"
    },
    "zhang_biao_10": {
      "speaker": "旁白",
      "content": "傍晚，你们在阳台吹风。他聊起建筑系的课程和以后想做的事，也问起你的打算。说到最后，他认真问：“有想去的城市吗？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_hidden_gate_45"
    },
    "zhang_biao_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，张标开始留意很多小事。你随口说过的话，他都会在第二天变成某个具体的安排。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_12"
    },
    "zhang_biao_12": {
      "speaker": "张标",
      "content": "“你昨天说椅子有点晃，我顺手紧了。”他把工具收好，没邀功，“还有，早上别空腹喝咖啡。对胃不好。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_13"
    },
    "zhang_biao_13": {
      "speaker": "旁白",
      "content": "客厅组装家具时，他不再只让你扶木板，而是把工具递到你手里，站在旁边一步步教你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_14"
    },
    "zhang_biao_14": {
      "speaker": "旁白",
      "content": "你拧螺丝时，他俯身握住你的手，帮你找角度。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "没躲，让他带着你拧完",
          "favorChange": {
            "zhangbiao": 6
          },
          "nextNode": "zhang_biao_15"
        },
        {
          "text": "抬头看他，说其实自己会",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "zhang_biao_15"
        }
      ],
      "nextNode": null
    },
    "zhang_biao_15": {
      "speaker": "张标",
      "content": "“会也得有人在旁边看着。”他没松手，过了一会儿才像想起什么，慢慢放开，“……安全第一。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_16"
    },
    "zhang_biao_16": {
      "speaker": "旁白",
      "content": "厨房里，他做了你上次随口提过的那道菜。调味很稳，连你不吃的东西都提前挑了出来。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_17"
    },
    "zhang_biao_17": {
      "speaker": "张标",
      "content": "“上次你说想吃这个。”他把菜端上桌，语气平常，“我记性还行。你说过的事，我尽量记。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_18"
    },
    "zhang_biao_18": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起自己正在做的项目，也讲起毕业后可能去的城市。说到一半，他停下来听你的想法。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_19"
    },
    "zhang_biao_19": {
      "speaker": "张标",
      "content": "“我最近在考虑毕业后去哪里。”他看着远处，“以前觉得一个人去哪都行。现在会想，要不要留在一个有你的城市。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_20"
    },
    "zhang_biao_20": {
      "speaker": "旁白",
      "content": "回房前，他把一个修好的小物件放到你手里：“有事就找我，不用客气。”说完又补了一句，“没事也可以。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_hidden_gate_45"
    },
    "zhang_biao_21": {
      "speaker": "旁白",
      "content": "心动期的张标不再只是默默做事。他会当着所有人的面把第一碗汤放到你面前，也会直接说：“她/他的事，我来。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_22"
    },
    "zhang_biao_22": {
      "speaker": "张标",
      "content": "“晚上想吃什么？”他拿着手机认真记，“你定。我负责做。以后也这样。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_23"
    },
    "zhang_biao_23": {
      "speaker": "旁白",
      "content": "客厅里，你们一起组装最后一件家具。他不再把你当需要照顾的客人，而是自然地说起“以后家里”。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_24"
    },
    "zhang_biao_24": {
      "speaker": "旁白",
      "content": "他蹲在地上装柜门，你坐在旁边看他。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "从背后抱住他，说以后家里也要这样",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "zhang_biao_25"
        },
        {
          "text": "伸手替他整理被汗水浸湿的衣领",
          "favorChange": {
            "zhangbiao": 10
          },
          "nextNode": "zhang_biao_25"
        }
      ],
      "nextNode": null
    },
    "zhang_biao_25": {
      "speaker": "张标",
      "content": "“别闹。”他嘴上这么说，耳朵却红了，“手上还有灰。”过了一会儿，他低声补了一句，“不过，可以多抱一会儿。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_26"
    },
    "zhang_biao_26": {
      "speaker": "旁白",
      "content": "厨房里，他做饭，你在旁边打下手。他会自然地把尝味道的勺子递到你嘴边，也会记得把最烫的锅挪远。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_27"
    },
    "zhang_biao_27": {
      "speaker": "张标",
      "content": "“我不太会说好听的。”他把刚盛好的汤放到你面前，“但我能把日子过好。你要是愿意，以后每天都有一碗热的。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_28"
    },
    "zhang_biao_28": {
      "speaker": "旁白",
      "content": "阳台上，他把一个做了一半的小屋模型放到桌上。屋顶、厨房、餐桌都按你们聊过的样子留着位置。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_29"
    },
    "zhang_biao_29": {
      "speaker": "张标",
      "content": "“这个模型还差一点。”他指着其中一个房间，“这间我留了空。你要是有想法，我们一起改。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_hidden_gate_45"
    },
    "zhang_biao_30": {
      "speaker": "旁白",
      "content": "最后一天，客厅的桌上放着做完的小屋模型。张标站在桌边，手边是一把系着红绳的钥匙。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_31"
    },
    "zhang_biao_31": {
      "speaker": "张标",
      "content": "“我喜欢你。不是照顾，是想和你一起过日子那种喜欢。你愿意吗？”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，也想和他一起规划未来",
          "favorChange": {
            "zhangbiao": 10
          },
          "nextNode": "zhang_biao_32"
        },
        {
          "text": "说谢谢他一直以来的照顾，还是做朋友吧",
          "favorChange": {
            "zhangbiao": -20
          },
          "nextNode": "zhang_biao_35"
        }
      ],
      "nextNode": null
    },
    "zhang_biao_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "zhang_biao_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "zhang_biao_34"
        },
        {
          "minFavor": 0,
          "nextNode": "zhang_biao_35"
        }
      ]
    },
    "zhang_biao_33": {
      "speaker": "旁白",
      "content": "张标把亲手做的小屋模型推到你面前。屋顶可以打开，里面每一间都按你们聊过的样子布置：大厨房、长餐桌、朝南的房间。他认真地说：“以后想和你住进真的房子里。三餐、四季、逢年过节，都一起。”模型旁边，那把系着红绳的钥匙被他轻轻放进你手心。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "zhangbiao_perfect",
      "endingTitle": "三餐四季都有你"
    },
    "zhang_biao_34": {
      "speaker": "旁白",
      "content": "张标听完，沉默了两秒，然后很轻地笑了。他把一直随身带着的钥匙扣放到你手心：“那以后，家里的饭我来做，坏了的东西我来修。你只要在就行。”他顿了顿，认真补上一句，“我会一直照顾你。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "zhangbiao_he",
      "endingTitle": "一日三餐的偏爱"
    },
    "zhang_biao_35": {
      "speaker": "旁白",
      "content": "张标安静地听完，没有追问，也没有让气氛变难堪。他点点头：“我明白了。那就还做朋友。以后有需要帮忙的，还是可以找我。”他把没送出去的东西收回口袋，替你拉开椅子，动作依旧周到，只是退回了该有的距离。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "zhangbiao_be",
      "endingTitle": "冷掉的晚餐"
    },
    "zhang_biao_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "zhang_biao_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "zhang_biao_30"
        }
      ]
    },
    "zhang_biao_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的灯下，张标摊开一张房屋平面图，手指在厨房和餐桌之间来回比划。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhang_biao_hidden_45_02",
      "hiddenStoryId": "zhangbiao_hidden_45"
    },
    "zhang_biao_hidden_45_02": {
      "speaker": "张标",
      "content": "“我想建一个房子，厨房要大一点，餐桌要能坐很多人。只是还没想好，留给你的是哪一间。”",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想看看有你的那个版本",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "zhang_biao_hidden_45_03"
        },
        {
          "text": "认真听他讲每个房间的用途",
          "favorChange": {
            "zhangbiao": 4
          },
          "nextNode": "zhang_biao_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "zhang_biao_hidden_45_03": {
      "speaker": "旁白",
      "content": "张标的手指停住，抬头看你。他把图纸往你那边推了推：“那这间朝南的，留给你。采光好，早上不会被油烟吵醒。”",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_hidden_45_05"
    },
    "zhang_biao_hidden_45_04": {
      "speaker": "旁白",
      "content": "他讲得很慢，从厨房讲到阳台，最后停在一间空着的房间：“这间我还没想好。等你想好了，告诉我。”",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_hidden_45_05"
    },
    "zhang_biao_hidden_45_05": {
      "speaker": "旁白",
      "content": "图纸被夜风吹得轻轻起伏。张标把它收好，认真地说：“等房子真的建起来，第一个请你来吃饭。”",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhang_biao_30"
    },
    "wangpengxiang_01": {
      "speaker": "旁白",
      "content": "第二天清晨，花园里传来篮球落地的声音。王鹏翔穿着球衣，正一个人练投篮，看见你便抬手把球抛了过来。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_02"
    },
    "wangpengxiang_02": {
      "speaker": "王鹏翔",
      "content": "来得正好！少一个人，陪我投几个？放心，我会让着你。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_03"
    },
    "wangpengxiang_03": {
      "speaker": "旁白",
      "content": "他教得认真，讲完投篮姿势又亲自示范，球空心入网，他回头冲你挑眉，像在等一句夸奖。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_04"
    },
    "wangpengxiang_04": {
      "speaker": "王鹏翔",
      "content": "你手感不错啊。以后每天早上来练，我保证你三分能进。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_05"
    },
    "wangpengxiang_05": {
      "speaker": "旁白",
      "content": "午后，花园被临时画成半个球场。王鹏翔把外套一脱，运着球绕到你面前，整个人都在发光。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_06"
    },
    "wangpengxiang_06": {
      "speaker": "王鹏翔",
      "content": "敢不敢跟我比一球？输了请水，不许赖账。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "认真跟他比一场，输了也认",
          "favorChange": {
            "wangpengxiang": 10
          },
          "nextNode": "wangpengxiang_07"
        },
        {
          "text": "让他手把手教你投篮姿势",
          "favorChange": {
            "wangpengxiang": 5
          },
          "nextNode": "wangpengxiang_08"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_07": {
      "speaker": "王鹏翔",
      "content": "可以啊，差点就进了！他笑着把水递给你：「明天继续，我等你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_09"
    },
    "wangpengxiang_08": {
      "speaker": "王鹏翔",
      "content": "他站到你身后调整你的手腕，忽然意识到距离太近，咳了一声：「就、就这样投。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_09"
    },
    "wangpengxiang_09": {
      "speaker": "旁白",
      "content": "太阳落下去，他把球夹在臂弯里，额前的头发被汗打湿：「明天同一时间。别睡过头。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_10"
    },
    "wangpengxiang_10": {
      "speaker": "王鹏翔",
      "content": "晚上，他坐在客厅中央讲今天训练的笑话，模仿队友罚球不中的样子，逗得所有人笑成一团。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_11",
      "freeActivity": true
    },
    "wangpengxiang_11": {
      "speaker": "王鹏翔",
      "content": "阳台上，他谈起校队：「我们教练说，打球最怕的不是输，是不敢再投最后一球。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_12"
    },
    "wangpengxiang_12": {
      "speaker": "旁白",
      "content": "你注意到他膝盖上贴着冰袋。有人问起，他立刻把裤脚放下来，笑着说没事。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_13"
    },
    "wangpengxiang_13": {
      "speaker": "王鹏翔",
      "content": "小伤。他笑，又压低声音，「别告诉别人啊，尤其别告诉教练。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_14"
    },
    "wangpengxiang_14": {
      "speaker": "旁白",
      "content": "第二天下午，王鹏翔抱着一袋食材进厨房：「明天训练，我想自己带便当。你帮我看看，这些够不够？」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_15"
    },
    "wangpengxiang_15": {
      "speaker": "王鹏翔",
      "content": "我只会煮面。这个饭团……应该能吃吧？他捏了一个形状奇怪的饭团，自己先笑出声。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_16"
    },
    "wangpengxiang_16": {
      "speaker": "王鹏翔",
      "content": "你帮我捏一下？我手太大，一捏就散。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真教他捏饭团，把第一个放进他的便当",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "wangpengxiang_17"
        },
        {
          "text": "故意捏一个很小的饭团，说这是他的份",
          "favorChange": {
            "wangpengxiang": 6
          },
          "nextNode": "wangpengxiang_18"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_17": {
      "speaker": "王鹏翔",
      "content": "他认真学着，捏得歪歪扭扭，还是小心放进盒子：「这个我自己吃，你做的我留着比赛前吃。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_19"
    },
    "wangpengxiang_18": {
      "speaker": "王鹏翔",
      "content": "他看着那个小饭团笑：「这么小，够谁吃啊。」嘴上抱怨，还是先塞进嘴里。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_19"
    },
    "wangpengxiang_19": {
      "speaker": "旁白",
      "content": "便当装好后，他偷偷往你的那份里多放了两块肉：「你太瘦了，多吃点。别跟我客气。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_hidden_gate_45"
    },
    "wangpengxiang_20": {
      "speaker": "旁白",
      "content": "客厅里，他总是不自觉地凑到你旁边。别人一打趣，他耳根立刻红了，嘴上还要装作没事。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_21",
      "freeActivity": true
    },
    "wangpengxiang_21": {
      "speaker": "王鹏翔",
      "content": "夜里，他拿着两瓶饮料在阳台等你，看见你来，先假装看风景：「哦，你也来透气啊。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_22",
      "groupEvent": "truth_night"
    },
    "wangpengxiang_22": {
      "speaker": "王鹏翔",
      "content": "他讲起一场关键比赛：最后三秒，他投丢了绝杀，球队输了一分。「那球我练了无数次，偏偏那天没进。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_23"
    },
    "wangpengxiang_23": {
      "speaker": "王鹏翔",
      "content": "那天我在球场坐到很晚。输球不可怕，可怕的是我连累队友。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "sad",
      "options": null,
      "nextNode": "wangpengxiang_24"
    },
    "wangpengxiang_24": {
      "speaker": "王鹏翔",
      "content": "你说，我是不是不适合当队长？",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "sad",
      "options": [
        {
          "text": "认真告诉他，一场球不能定义他",
          "favorChange": {
            "wangpengxiang": 6
          },
          "nextNode": "wangpengxiang_25"
        },
        {
          "text": "拍拍他的肩，说下次陪他一起赢回来",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "wangpengxiang_26"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_25": {
      "speaker": "王鹏翔",
      "content": "他愣了一下，随后笑：「你说话怎么比我教练还管用。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_27"
    },
    "wangpengxiang_26": {
      "speaker": "王鹏翔",
      "content": "他眼睛亮起来：「说好了啊。下次比赛，你来，我肯定赢。」耳根却红了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_27"
    },
    "wangpengxiang_27": {
      "speaker": "旁白",
      "content": "他忽然安静下来，手指在饮料瓶上敲了两下，像是在给自己打气。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_28"
    },
    "wangpengxiang_28": {
      "speaker": "王鹏翔",
      "content": "那个……下周比赛，你会来吗？不用勉强，我就是问问。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真答应：我一定去，坐在第一排",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "wangpengxiang_29"
        },
        {
          "text": "笑着说：看你表现",
          "favorChange": {
            "wangpengxiang": 2
          },
          "nextNode": "wangpengxiang_29"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。王鹏翔开始明目张胆地偏心：水只给你拧开，座位只给你留，连队友都看出来他不对劲。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_30"
    },
    "wangpengxiang_30": {
      "speaker": "王鹏翔",
      "content": "以后我每场比赛，都想第一眼看到你。他说得很直，耳朵却红了。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_31",
      "freeActivity": true
    },
    "wangpengxiang_31": {
      "speaker": "王鹏翔",
      "content": "便当我只吃你做的。别人问就说我挑食。他说完自己先笑，又把便当盒往你面前推了推。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_32",
      "exclusiveDateInvite": true
    },
    "wangpengxiang_32": {
      "speaker": "王鹏翔",
      "content": "全世界都知道我喜欢你，就你还在装不知道。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_33"
    },
    "wangpengxiang_33": {
      "speaker": "王鹏翔",
      "content": "他忽然收起笑，认真看你：「我不是开玩笑。你要是拒绝，我可能得缓很久。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "wangpengxiang_34"
    },
    "wangpengxiang_34": {
      "speaker": "旁白",
      "content": "你看见他握着栏杆的手紧了紧。那个在球场上从不怯场的人，此刻紧张得连呼吸都放轻了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_35"
    },
    "wangpengxiang_35": {
      "speaker": "王鹏翔",
      "content": "最终告白，我会去。你要是不来，我就一直等。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_36"
    },
    "wangpengxiang_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。王鹏翔穿着校队外套，手里攥着一张折得皱巴巴的球票。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_37"
    },
    "wangpengxiang_37": {
      "speaker": "王鹏翔",
      "content": "我喜欢你。不是队友那种，是想让你每场比赛都来看我的那种。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你喜欢他，以后每场都去",
          "favorChange": {
            "wangpengxiang": 20
          },
          "nextNode": "wangpengxiang_38"
        },
        {
          "text": "说谢谢他这段时间的照顾，还是做朋友吧",
          "favorChange": {
            "wangpengxiang": -20
          },
          "nextNode": "wangpengxiang_40"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "wangpengxiang_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "wangpengxiang_39"
        },
        {
          "minFavor": 0,
          "nextNode": "wangpengxiang_40"
        }
      ],
      "nextNode": "wangpengxiang_40"
    },
    "wangpengxiang_39": {
      "speaker": "旁白",
      "content": "王鹏翔听完，先是愣住，然后猛地笑出声，眼眶却红了。他把那张折得皱巴巴的球票塞进你手里：「那说好了，以后每场比赛，看台第一排都得有你。」他深吸一口气，认真补上，「女朋友。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "wangpengxiang_he",
      "endingTitle": "每场比赛都有你"
    },
    "wangpengxiang_40": {
      "speaker": "旁白",
      "content": "王鹏翔挠了挠头，笑得和平时一样大声：「没事没事，我就问问！做朋友也挺好啊。」他抱着球转身走了，走到球场边才停下来，在空荡荡的看台前站了很久。第二天见面，他还是那个最会活跃气氛的人，只是不再把最后一瓶水留给你。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "wangpengxiang_be",
      "endingTitle": "散场后的球场"
    },
    "wang_pengxiang_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，王鹏翔在花园等你。他穿着球衣，手指上转着篮球，见到你就远远抬手挥了挥。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "ch3_25",
        "lihonglin": "ch3_25",
        "liangzhijie": "ch3_25"
      }
    },
    "wang_pengxiang_02": {
      "speaker": "王鹏翔",
      "content": "“你选了我！”他差点把球拍飞，笑得露出虎牙，“那明天早上花园见，我教你打球。放心，我教人可有耐心了。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_03"
    },
    "wang_pengxiang_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "wang_pengxiang_21"
        },
        {
          "minFavor": 41,
          "nextNode": "wang_pengxiang_11"
        },
        {
          "minFavor": 0,
          "nextNode": "wang_pengxiang_04"
        }
      ]
    },
    "wang_pengxiang_04": {
      "speaker": "旁白",
      "content": "第二天清晨，花园里响起篮球落地的声音。王鹏翔已经热身完，见你来了，把球抛到你手里。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_05"
    },
    "wang_pengxiang_05": {
      "speaker": "王鹏翔",
      "content": "“别怕，投不进也没事。先看我示范——”他随手一投，球空心入网，“看到没？就这样。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_06"
    },
    "wang_pengxiang_06": {
      "speaker": "旁白",
      "content": "他把球递给你，退后两步给你让出位置。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "学他的姿势认真投一次",
          "favorChange": {
            "wangpengxiang": 5
          },
          "nextNode": "wang_pengxiang_07"
        },
        {
          "text": "故意把球砸到他怀里，笑他臭屁",
          "favorChange": {
            "wangpengxiang": 3
          },
          "nextNode": "wang_pengxiang_07"
        }
      ],
      "nextNode": null
    },
    "wang_pengxiang_07": {
      "speaker": "王鹏翔",
      "content": "“可以啊！”他接住球，笑得很大声，“第一次能投成这样，天赋不错。以后我罩你。”他完全没有距离感，像对待认识很久的队友。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_08"
    },
    "wang_pengxiang_08": {
      "speaker": "旁白",
      "content": "中午，他把你拉进厨房做运动便当。饭盒里肉和饭堆得很满，他还在认真研究营养搭配。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_09"
    },
    "wang_pengxiang_09": {
      "speaker": "王鹏翔",
      "content": "“运动员便当，肉要多，饭要够。”他往你的盒子里又夹了一块鸡腿，“你太瘦了，多吃点。别跟我客气。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_10"
    },
    "wang_pengxiang_10": {
      "speaker": "旁白",
      "content": "夜里，你们在阳台吹风。他讲起最近的比赛和以后想打的联赛，眼睛一直发亮。说到最后，他问：“下次比赛，你来看吗？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_gate_45"
    },
    "wang_pengxiang_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，王鹏翔找你的次数明显变多。训练结束会绕到客厅，买水也“刚好”多买一瓶。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_12"
    },
    "wang_pengxiang_12": {
      "speaker": "王鹏翔",
      "content": "“我不是特意来找你的啊。”他把水塞给你，眼神飘忽，“就是刚好路过。顺便，你晚上有空吗？”",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_13"
    },
    "wang_pengxiang_13": {
      "speaker": "旁白",
      "content": "花园打球时，他开始手把手教你投篮。站在你身后纠正姿势时，声音比平时小了很多。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_14"
    },
    "wang_pengxiang_14": {
      "speaker": "旁白",
      "content": "他从背后扶着你的手臂，教你瞄准篮筐。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "保持姿势，让他教完这一球",
          "favorChange": {
            "wangpengxiang": 6
          },
          "nextNode": "wang_pengxiang_15"
        },
        {
          "text": "回头看他，问他为什么脸红了",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "wang_pengxiang_15"
        }
      ],
      "nextNode": null
    },
    "wang_pengxiang_15": {
      "speaker": "王鹏翔",
      "content": "“谁、谁脸红了！”他松开手，退后一步，又忍不住笑，“是太阳晒的。你别乱说。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_16"
    },
    "wang_pengxiang_16": {
      "speaker": "旁白",
      "content": "厨房里，他做运动便当时明显比第一次认真。连蔬菜都摆得整整齐齐，还偷偷查了手机上的食谱。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_17"
    },
    "wang_pengxiang_17": {
      "speaker": "王鹏翔",
      "content": "“这个爱心形状的鸡蛋，是、是模具压的。”他挠挠头，“不是特意给你做的啊。就是刚好只有一个。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_18"
    },
    "wang_pengxiang_18": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起一场输掉的比赛。说到最后，他低头转着篮球，没有平时那么大声。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_19"
    },
    "wang_pengxiang_19": {
      "speaker": "王鹏翔",
      "content": "“那场输了之后，我在球场坐到很晚。”他抬眼看你，“不过现在想想，好像也没那么难受了。因为有人会问我有没有事。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_20"
    },
    "wang_pengxiang_20": {
      "speaker": "旁白",
      "content": "回房前，他抱着球在门口磨蹭：“明天训练，你来吗？不来我也能练。就是……会有点没劲。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_gate_45"
    },
    "wang_pengxiang_21": {
      "speaker": "旁白",
      "content": "心动期的王鹏翔不再遮掩。他会当着全队的面把第一排的位置留给你，也会直接说：“这个人是我请来的。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_22"
    },
    "wang_pengxiang_22": {
      "speaker": "王鹏翔",
      "content": "“看台第一排，我留了位置。”他把球衣外套披到你肩上，“这个人坐这儿，谁也别抢。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_23"
    },
    "wang_pengxiang_23": {
      "speaker": "旁白",
      "content": "花园球场上，他运球到你面前，故意放慢速度，让你有机会伸手。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_24"
    },
    "wang_pengxiang_24": {
      "speaker": "旁白",
      "content": "他笑着让你防他，整个人却离你很近。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "伸手去抢球，整个人撞进他怀里",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "wang_pengxiang_25"
        },
        {
          "text": "站在原地不动，看他怎么收场",
          "favorChange": {
            "wangpengxiang": 10
          },
          "nextNode": "wang_pengxiang_25"
        }
      ],
      "nextNode": null
    },
    "wang_pengxiang_25": {
      "speaker": "王鹏翔",
      "content": "“你这防守，犯规了啊。”他接住你，笑得停不下来，“不过裁判是我，算你赢。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_26"
    },
    "wang_pengxiang_26": {
      "speaker": "旁白",
      "content": "厨房里，他一边做便当一边从背后看你，时不时把切好的水果递到你嘴边。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_27"
    },
    "wang_pengxiang_27": {
      "speaker": "王鹏翔",
      "content": "“以后我的比赛便当都你做。”他说完自己先红了耳朵，“不是，我的意思是……我也可以给你做。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_28"
    },
    "wang_pengxiang_28": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起下一场比赛，说想让你坐第一排。他说着说着，忽然把你的手拉过去，扣在自己掌心里。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_29"
    },
    "wang_pengxiang_29": {
      "speaker": "王鹏翔",
      "content": "“我喜欢你。”他看着你，声音很稳，“不是队友那种。是想让你每场比赛都来看我的那种。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_gate_45"
    },
    "wang_pengxiang_30": {
      "speaker": "旁白",
      "content": "最后一天，花园被布置成小小的球场。王鹏翔站在罚球线旁，手里抱着球，明显比平时紧张。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_31"
    },
    "wang_pengxiang_31": {
      "speaker": "王鹏翔",
      "content": "“我平时挺能说的，今天怎么这么紧张。”他深吸一口气，“我喜欢你。你愿意……以后每场都来看我吗？”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你喜欢他，以后每场都去",
          "favorChange": {
            "wangpengxiang": 10
          },
          "nextNode": "wang_pengxiang_32"
        },
        {
          "text": "说谢谢他这段时间的照顾，还是做朋友吧",
          "favorChange": {
            "wangpengxiang": -20
          },
          "nextNode": "wang_pengxiang_35"
        }
      ],
      "nextNode": null
    },
    "wang_pengxiang_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "wang_pengxiang_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "wang_pengxiang_34"
        },
        {
          "minFavor": 0,
          "nextNode": "wang_pengxiang_35"
        }
      ]
    },
    "wang_pengxiang_33": {
      "speaker": "旁白",
      "content": "最后一场比赛结束，王鹏翔穿过人群，把冠军奖杯塞进你怀里，又把一件印着你名字的球衣披到你肩上。他喘着气笑：“他们都说我是今天的关键先生，可我知道，是因为看台上有人一直在。”他郑重地牵起你的手：“下一场、下下场，还有以后每一场，你愿意一直坐我的看台吗？”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "wangpengxiang_perfect",
      "endingTitle": "冠军看台与你"
    },
    "wang_pengxiang_34": {
      "speaker": "旁白",
      "content": "王鹏翔听完，先是愣住，然后猛地笑出声，眼眶却红了。他把那张折得皱巴巴的球票塞进你手里：“那说好了，以后每场比赛，看台第一排都得有你。”他深吸一口气，认真补上，“女朋友。”",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "wangpengxiang_he",
      "endingTitle": "每场比赛都有你"
    },
    "wang_pengxiang_35": {
      "speaker": "旁白",
      "content": "王鹏翔挠了挠头，笑得和平时一样大声：“没事没事，我就问问！做朋友也挺好啊。”他抱着球转身走了，走到球场边才停下来，在空荡荡的看台前站了很久。第二天见面，他还是那个最会活跃气氛的人，只是不再把最后一瓶水留给你。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "wangpengxiang_be",
      "endingTitle": "散场后的球场"
    },
    "wang_pengxiang_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "wang_pengxiang_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "wang_pengxiang_30"
        }
      ]
    },
    "wang_pengxiang_hidden_45_01": {
      "speaker": "旁白",
      "content": "阳台的栏杆上放着两张旧球票。王鹏翔拿起其中一张，票根已经有些发软。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_45_02",
      "hiddenStoryId": "wangpengxiang_hidden_45"
    },
    "wang_pengxiang_hidden_45_02": {
      "speaker": "王鹏翔",
      "content": "“这是你第一次来看我比赛的那场。我一直留着。是不是有点傻？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说以后每场都去",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "wang_pengxiang_hidden_45_03"
        },
        {
          "text": "笑着把票收好，说这是好运",
          "favorChange": {
            "wangpengxiang": 4
          },
          "nextNode": "wang_pengxiang_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "wang_pengxiang_hidden_45_03": {
      "speaker": "旁白",
      "content": "他眼睛一下亮起来，又努力装得镇定：“那我可记住了。第一排，别迟到。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_45_05"
    },
    "wang_pengxiang_hidden_45_04": {
      "speaker": "旁白",
      "content": "王鹏翔看着你把票放进手机壳后面，笑得露出虎牙：“行，那这就是我的幸运符。下一场一定要赢。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_hidden_45_05"
    },
    "wang_pengxiang_hidden_45_05": {
      "speaker": "旁白",
      "content": "他把另一张票塞进你手里：“这张是下一场的。位置我挑过了，离球场最近。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wang_pengxiang_30"
    },
    "lihonglin_01": {
      "speaker": "旁白",
      "content": "第二天傍晚，客厅里只亮着一盏落地灯。李泓霖坐在角落，笔记本电脑的蓝光映在镜片上，电视里放着静音的纪录片。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_02"
    },
    "lihonglin_02": {
      "speaker": "李泓霖",
      "content": "你坐。纪录片，讲人工智能的。不想看可以换。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_03"
    },
    "lihonglin_03": {
      "speaker": "旁白",
      "content": "你在他旁边坐下。他沉默地把音量调大了一点，又把茶几上的遥控器往你那边推了推。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_04"
    },
    "lihonglin_04": {
      "speaker": "李泓霖",
      "content": "这一集讲模型怎么学习。其实和人差不多，反复试错，然后记住。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_05"
    },
    "lihonglin_05": {
      "speaker": "旁白",
      "content": "纪录片放到一半，他难得主动解释了几句。说到感兴趣的段落，他语速会快一点，像在拆解一个精巧的结构。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_06"
    },
    "lihonglin_06": {
      "speaker": "李泓霖",
      "content": "这段有点意思。你觉得，机器能理解人的感情吗？",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真跟他讨论，问他怎么看待感情",
          "favorChange": {
            "lihonglin": 10
          },
          "nextNode": "lihonglin_07"
        },
        {
          "text": "说比起机器，更想听他讲自己的看法",
          "favorChange": {
            "lihonglin": 5
          },
          "nextNode": "lihonglin_08"
        }
      ],
      "nextNode": null
    },
    "lihonglin_07": {
      "speaker": "李泓霖",
      "content": "他沉默了一会儿，说：「理解不了。但可以记住。记住一个人喜欢什么，不喜欢什么。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_09"
    },
    "lihonglin_08": {
      "speaker": "李泓霖",
      "content": "他推了推眼镜，视线停在屏幕上：「我的看法不重要。」嘴上这么说，还是把纪录片倒回刚才那段。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_09"
    },
    "lihonglin_09": {
      "speaker": "旁白",
      "content": "纪录片结束后，他把片单发给你：「这几部也不错。顺序按你的接受度排过了。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_10"
    },
    "lihonglin_10": {
      "speaker": "旁白",
      "content": "客厅人多的时候，他依旧坐在边缘。可投影仪突然断连时，是他第一个起身，几分钟就修好了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_11",
      "freeActivity": true
    },
    "lihonglin_11": {
      "speaker": "旁白",
      "content": "夜里，你在阳台找到他。他一个人对着屏幕敲代码，听见脚步声，第一反应是合上电脑。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_12"
    },
    "lihonglin_12": {
      "speaker": "李泓霖",
      "content": "没什么。一个小工具。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_13"
    },
    "lihonglin_13": {
      "speaker": "旁白",
      "content": "第二天，你手机里多了一个修好的插件，便签上只写着「已处理」。字迹很熟，你大概知道是谁。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_14"
    },
    "lihonglin_14": {
      "speaker": "旁白",
      "content": "下午，厨房里摆着电子秤、温度计和手冲壶。李泓霖站在台面后，像在做实验，而不是冲咖啡。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_15"
    },
    "lihonglin_15": {
      "speaker": "李泓霖",
      "content": "水温 92 度，粉水比 1:15。你要试吗？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_16"
    },
    "lihonglin_16": {
      "speaker": "李泓霖",
      "content": "你平时喝偏酸还是偏苦？我可以调。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真告诉他自己的口味，让他帮忙调一杯",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "lihonglin_17"
        },
        {
          "text": "反问他喜欢什么口味，想喝他那杯",
          "favorChange": {
            "lihonglin": 6
          },
          "nextNode": "lihonglin_18"
        }
      ],
      "nextNode": null
    },
    "lihonglin_17": {
      "speaker": "李泓霖",
      "content": "他调整参数，动作很稳。把杯子推给你：「按你的口味。下次不用再说，我记得。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_19"
    },
    "lihonglin_18": {
      "speaker": "李泓霖",
      "content": "他愣了一下，把自己的杯子往你那边推：「我这杯偏苦。你可能不喜欢。」还是没收回。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_19"
    },
    "lihonglin_19": {
      "speaker": "旁白",
      "content": "他低头在手机备忘录里记了几行参数，又删掉，最后只留下一句：「下次少一点苦。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_hidden_gate_45"
    },
    "lihonglin_20": {
      "speaker": "旁白",
      "content": "之后几天，你的喝水提醒、日程冲突、断连的设备，总会在你发现之前被悄悄处理好。他从不邀功。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_21",
      "freeActivity": true
    },
    "lihonglin_21": {
      "speaker": "旁白",
      "content": "阳台上，你撞见他正在调试一个页面。屏幕上只有一个输入框，和一行还没写完的提示语。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_22",
      "groupEvent": "truth_night"
    },
    "lihonglin_22": {
      "speaker": "李泓霖",
      "content": "我想做一个东西。输入心情，推荐一部纪录片。你觉得有用吗？",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_23"
    },
    "lihonglin_23": {
      "speaker": "李泓霖",
      "content": "他讲起代码时语速快了一点，眼睛里有光：「逻辑不会骗人。写对了，它就会按你想的运行。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_24"
    },
    "lihonglin_24": {
      "speaker": "李泓霖",
      "content": "但如果输入的是人的心情……变量太多了。你觉得该怎么做？",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真给他提建议，说可以先从倾听开始",
          "favorChange": {
            "lihonglin": 6
          },
          "nextNode": "lihonglin_25"
        },
        {
          "text": "说不用全都量化，有时候陪着就够了",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "lihonglin_26"
        }
      ],
      "nextNode": null
    },
    "lihonglin_25": {
      "speaker": "李泓霖",
      "content": "他认真记下，点头：「倾听。可以作为第一个参数。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_27"
    },
    "lihonglin_26": {
      "speaker": "李泓霖",
      "content": "他看了你一会儿，低声说：「陪着。这个参数……不好写。但我可以学。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_27"
    },
    "lihonglin_27": {
      "speaker": "旁白",
      "content": "他给你看原型。输入「有点累」，页面推荐的第一部，是你们一起看过的那部纪录片。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_28"
    },
    "lihonglin_28": {
      "speaker": "李泓霖",
      "content": "他推了推眼镜：「还差一个测试用户。你愿意吗？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真答应：我愿意，一直帮你测试",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "lihonglin_29"
        },
        {
          "text": "笑着说：有 bug 可要负责",
          "favorChange": {
            "lihonglin": 2
          },
          "nextNode": "lihonglin_29"
        }
      ],
      "nextNode": null
    },
    "lihonglin_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。李泓霖开始默默靠近你：你坐下，他会把插线板和充电线推过来；你熬夜，他会留下一杯温咖啡。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_30"
    },
    "lihonglin_30": {
      "speaker": "李泓霖",
      "content": "你的咖啡，参数改过了。今天会甜一点。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_31",
      "freeActivity": true
    },
    "lihonglin_31": {
      "speaker": "李泓霖",
      "content": "你和其他人说话的时候，我会走神。写代码也是。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_32",
      "exclusiveDateInvite": true
    },
    "lihonglin_32": {
      "speaker": "旁白",
      "content": "他把电脑转过来，屏幕上是一个只写了几行的小程序。运行按钮旁边，标着你的名字。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_33"
    },
    "lihonglin_33": {
      "speaker": "李泓霖",
      "content": "他别开脸，声音很低：「如果运行结果不是你想要的……也没关系。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "lihonglin_34"
    },
    "lihonglin_34": {
      "speaker": "旁白",
      "content": "你看见他的手停在键盘上方，迟迟没有按下去。那个总能写出确定结果的人，此刻没有把握。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_35"
    },
    "lihonglin_35": {
      "speaker": "李泓霖",
      "content": "最终告白，我会去。你不用勉强来。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_36"
    },
    "lihonglin_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。李泓霖抱着笔记本电脑站在灯串下，和周围格格不入，却比任何时候都认真。",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_37"
    },
    "lihonglin_37": {
      "speaker": "李泓霖",
      "content": "他打开一个页面，屏幕上只有一行字：「我喜欢你。」他低声说：「这不是玩笑。是编译通过的。」",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，想成为他程序里的唯一",
          "favorChange": {
            "lihonglin": 20
          },
          "nextNode": "lihonglin_38"
        },
        {
          "text": "说谢谢他这段时间的帮忙，还是做朋友吧",
          "favorChange": {
            "lihonglin": -20
          },
          "nextNode": "lihonglin_40"
        }
      ],
      "nextNode": null
    },
    "lihonglin_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "lihonglin_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "lihonglin_39"
        },
        {
          "minFavor": 0,
          "nextNode": "lihonglin_40"
        }
      ],
      "nextNode": "lihonglin_40"
    },
    "lihonglin_39": {
      "speaker": "旁白",
      "content": "李泓霖把电脑转过来，屏幕上是一个简单的小程序。输入你的名字，页面跳出一行字：「你好，{playerName}。我喜欢你。」他别开脸，声音很低：「运行了很多次，只有这个结果。」",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "lihonglin_he",
      "endingTitle": "只对你运行的代码"
    },
    "lihonglin_40": {
      "speaker": "旁白",
      "content": "李泓霖沉默了几秒，只说了句「知道了」。他合上电脑，退回自己的世界。后来他还是会修好小屋的网、把咖啡参数写在便签上，只是不再主动走到你面前。",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "lihonglin_be",
      "endingTitle": "未响应的请求"
    },
    "li_honglin_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，李泓霖在客厅角落等你。他面前的笔记本电脑还亮着，电视里放着静音的科技纪录片。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "ch3_25",
        "wangpengxiang": "ch3_25",
        "liangzhijie": "ch3_25"
      }
    },
    "li_honglin_02": {
      "speaker": "李泓霖",
      "content": "“你选了我。”他合上电脑，沉默了一下，“我不太会安排约会。先看纪录片吧，我有一部想给你看的。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_03"
    },
    "li_honglin_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "li_honglin_21"
        },
        {
          "minFavor": 41,
          "nextNode": "li_honglin_11"
        },
        {
          "minFavor": 0,
          "nextNode": "li_honglin_04"
        }
      ]
    },
    "li_honglin_04": {
      "speaker": "旁白",
      "content": "客厅里只亮着一盏落地灯。李泓霖把纪录片投到电视上，自己坐到沙发另一端，中间隔着很宽的距离。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_05"
    },
    "li_honglin_05": {
      "speaker": "李泓霖",
      "content": "“这一段讲的是……”他话说到一半又停下，“算了，你先看。不懂可以问我。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_06"
    },
    "li_honglin_06": {
      "speaker": "旁白",
      "content": "纪录片放到一半，他暂停画面，像是在等你提问。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真问他刚才那段原理",
          "favorChange": {
            "lihonglin": 5
          },
          "nextNode": "li_honglin_07"
        },
        {
          "text": "说其实没看懂，让他从头讲",
          "favorChange": {
            "lihonglin": 3
          },
          "nextNode": "li_honglin_07"
        }
      ],
      "nextNode": null
    },
    "li_honglin_07": {
      "speaker": "李泓霖",
      "content": "“嗯。”他重新播放，讲得很慢，偶尔停下来确认你有没有听懂，“你比我想的有耐心。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_08"
    },
    "li_honglin_08": {
      "speaker": "旁白",
      "content": "第二天下午，他把你带进厨房研究咖啡。豆子称得分毫不差，水温也严格控制在九十二度。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_09"
    },
    "li_honglin_09": {
      "speaker": "李泓霖",
      "content": "“水温九十二度。闷蒸三十秒。”他把杯子推给你，“先尝。苦的话，下次我调。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_10"
    },
    "li_honglin_10": {
      "speaker": "旁白",
      "content": "夜里，他在阳台讲起自己正在写的项目，语速比平时快一点。说到最后，他问：“你觉得……这个功能有必要吗？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_hidden_gate_45"
    },
    "li_honglin_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，李泓霖开始默默处理你的各种小问题。电脑卡顿、耳机断连、文件丢失，往往你还没开口，他就已经修好了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_12"
    },
    "li_honglin_12": {
      "speaker": "李泓霖",
      "content": "“你的电脑风扇声音不对。”他把工具收好，“清理过了。以后每月一次。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_13"
    },
    "li_honglin_13": {
      "speaker": "旁白",
      "content": "厨房里，他记得你上次说过的口味，把咖啡参数重新调了一遍。杯壁上贴着一张写满比例的便签。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_14"
    },
    "li_honglin_14": {
      "speaker": "旁白",
      "content": "他把新调好的咖啡推过来，杯壁上贴着一张写着参数的便签。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真喝一口，说比上次更好",
          "favorChange": {
            "lihonglin": 6
          },
          "nextNode": "li_honglin_15"
        },
        {
          "text": "把便签收好，说想学着他的方法调",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "li_honglin_15"
        }
      ],
      "nextNode": null
    },
    "li_honglin_15": {
      "speaker": "李泓霖",
      "content": "“记住了。”他低头在备忘录里加了一行，“下次……可以一起调。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_16"
    },
    "li_honglin_16": {
      "speaker": "旁白",
      "content": "客厅看科技纪录片时，他不再坐到沙发另一端。两个人的肩膀偶尔碰到，他会停一下，然后继续讲解。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_17"
    },
    "li_honglin_17": {
      "speaker": "李泓霖",
      "content": "“这个算法……和你上次问的问题有关。”他把电脑转向你，“我写了个小例子。你看看。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_18"
    },
    "li_honglin_18": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起一个卡了很久的项目。说到最后，他难得露出一点疲惫，说有些问题不是靠代码就能解决。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_19"
    },
    "li_honglin_19": {
      "speaker": "李泓霖",
      "content": "“有时候我觉得，和人打交道比写代码难。”他看着远处，“但和你说话……还好。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_20"
    },
    "li_honglin_20": {
      "speaker": "旁白",
      "content": "回房前，他把一个修好的小设备放到你手里：“有问题就发消息。我一般都在。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_hidden_gate_45"
    },
    "li_honglin_21": {
      "speaker": "旁白",
      "content": "心动期的李泓霖开始用自己的方式靠近你。他会提前占好客厅的位置，也会在你电脑上留一个只有你看得懂的小图标。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_22"
    },
    "li_honglin_22": {
      "speaker": "李泓霖",
      "content": "“这个给你。”他递来一个小程序，打开是你名字的像素动画，“随便写的。不喜欢可以删。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_23"
    },
    "li_honglin_23": {
      "speaker": "旁白",
      "content": "客厅看纪录片时，他让你靠在他肩上。讲到复杂的地方，他会自然地把声音放轻。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_24"
    },
    "li_honglin_24": {
      "speaker": "旁白",
      "content": "他讲着讲着，发现你靠在他肩上睡着了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "假装没醒，继续靠着他",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "li_honglin_25"
        },
        {
          "text": "睁开眼，问他刚才讲了什么",
          "favorChange": {
            "lihonglin": 10
          },
          "nextNode": "li_honglin_25"
        }
      ],
      "nextNode": null
    },
    "li_honglin_25": {
      "speaker": "李泓霖",
      "content": "“你睡着了。”他停顿一下，“不过……我没关纪录片。怕你醒。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_26"
    },
    "li_honglin_26": {
      "speaker": "旁白",
      "content": "厨房里，他试着在咖啡上拉出你名字的首字母。前两杯都失败了，第三杯才勉强成形。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_27"
    },
    "li_honglin_27": {
      "speaker": "李泓霖",
      "content": "“拉花失败了。”他把杯子推给你，“但味道是对的。以后……可以每天给你调。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_28"
    },
    "li_honglin_28": {
      "speaker": "旁白",
      "content": "阳台上，他打开一个网页。页面里是心动小屋的像素地图，点开每个角落，都藏着一段你们的日常。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_29"
    },
    "li_honglin_29": {
      "speaker": "李泓霖",
      "content": "“这个网页……我只给你看过。”他低声说，“里面有些东西，是写给你的。你慢慢找。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_hidden_gate_45"
    },
    "li_honglin_30": {
      "speaker": "旁白",
      "content": "最后一天，客厅的桌上只放着一台电脑。李泓霖站在屏幕前，手指在触控板上停了很久。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_31"
    },
    "li_honglin_31": {
      "speaker": "李泓霖",
      "content": "“我做了个东西。”他打开页面，屏幕上只有一行字：“我喜欢你。”他低声说，“这不是玩笑。是编译通过的。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，想成为他程序里的唯一",
          "favorChange": {
            "lihonglin": 10
          },
          "nextNode": "li_honglin_32"
        },
        {
          "text": "说谢谢他这段时间的帮忙，还是做朋友吧",
          "favorChange": {
            "lihonglin": -20
          },
          "nextNode": "li_honglin_35"
        }
      ],
      "nextNode": null
    },
    "li_honglin_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "li_honglin_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "li_honglin_34"
        },
        {
          "minFavor": 0,
          "nextNode": "li_honglin_35"
        }
      ]
    },
    "li_honglin_33": {
      "speaker": "旁白",
      "content": "李泓霖把电脑转向你，屏幕上是运行了一整个夏天的程序。输入你的名字，画面里便亮起小屋的灯、厨房的热气、花园的晚风，还有每一天的晚安。他把代码最后一行留给你亲手按下运行键：“这个项目没有备份，也没有别人。我的未来只对你开源。”说完，他轻轻握住了你的手。屏幕上跳出一行小字：“编译成功，余生请多指教。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "lihonglin_perfect",
      "endingTitle": "只为你开源的未来"
    },
    "li_honglin_34": {
      "speaker": "旁白",
      "content": "李泓霖把电脑转过来，屏幕上是一个简单的小程序。输入你的名字，页面跳出一行字：“你好，{playerName}。我喜欢你。”他别开脸，声音很低：“运行了很多次，只有这个结果。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "lihonglin_he",
      "endingTitle": "只对你运行的代码"
    },
    "li_honglin_35": {
      "speaker": "旁白",
      "content": "李泓霖沉默了几秒，只说了句“知道了”。他合上电脑，退回自己的世界。后来他还是会修好小屋的网、把咖啡参数写在便签上，只是不再主动走到你面前。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "lihonglin_be",
      "endingTitle": "未响应的请求"
    },
    "li_honglin_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "li_honglin_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "li_honglin_30"
        }
      ]
    },
    "li_honglin_hidden_45_01": {
      "speaker": "旁白",
      "content": "厨房里，李泓霖把一杯颜色很淡的饮料推到你面前。杯壁上贴着一张小小的标签，写着你的名字。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "li_honglin_hidden_45_02",
      "hiddenStoryId": "lihonglin_hidden_45"
    },
    "li_honglin_hidden_45_02": {
      "speaker": "李泓霖",
      "content": "“我按你之前说过的口味调了三次。这次应该……不会太甜。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想每天喝到他调的这杯",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "li_honglin_hidden_45_03"
        },
        {
          "text": "认真问他自己的口味",
          "favorChange": {
            "lihonglin": 4
          },
          "nextNode": "li_honglin_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "li_honglin_hidden_45_03": {
      "speaker": "旁白",
      "content": "他握着杯子的手停了一下，随后低声说：“每天的话，我得把配方再优化一下。”耳朵却红了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_hidden_45_05"
    },
    "li_honglin_hidden_45_04": {
      "speaker": "旁白",
      "content": "李泓霖想了想，说他其实喜欢很苦的咖啡。你把自己的杯子推过去让他尝，他喝了一口，笑了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_hidden_45_05"
    },
    "li_honglin_hidden_45_05": {
      "speaker": "旁白",
      "content": "那杯饮料最后被你们分着喝完。他把标签撕下来，夹进笔记本：“配方存档。以后随时可以复现。”",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "li_honglin_30"
    },
    "liangzhijie_01": {
      "speaker": "旁白",
      "content": "第二天傍晚，客厅里响起很轻的吉他声。梁智杰坐在窗边调弦，听见脚步声，抬头朝你温和地笑了一下。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_02"
    },
    "liangzhijie_02": {
      "speaker": "梁智杰",
      "content": "你来了。想听什么？太吵的不会，太伤感的可以少一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_03"
    },
    "liangzhijie_03": {
      "speaker": "旁白",
      "content": "他拨了一段很轻的旋律，客厅里慢慢安静下来。有人点歌，他也不拒绝，始终温和地笑着。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_04"
    },
    "liangzhijie_04": {
      "speaker": "梁智杰",
      "content": "吉他放在这里，谁想试都可以。你也可以。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_05"
    },
    "liangzhijie_05": {
      "speaker": "旁白",
      "content": "他把吉他递给你，自己坐近了一点，手指虚虚点着琴弦，示范最基础的和弦。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_06"
    },
    "liangzhijie_06": {
      "speaker": "梁智杰",
      "content": "先按这里，再拨这根弦。别急，音乐不是考试。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "认真跟他学和弦，试着弹一小段",
          "favorChange": {
            "liangzhijie": 10
          },
          "nextNode": "liangzhijie_07"
        },
        {
          "text": "让他弹，你跟着轻轻哼旋律",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "liangzhijie_08"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_07": {
      "speaker": "梁智杰",
      "content": "他听你弹完，眼睛弯起来：「很好听。你比你以为的更有天赋。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_09"
    },
    "liangzhijie_08": {
      "speaker": "梁智杰",
      "content": "他放慢节奏配合你的哼唱，末了轻声说：「这个版本，我只跟你合过。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_09"
    },
    "liangzhijie_09": {
      "speaker": "旁白",
      "content": "夜渐深，他把吉他收好，从口袋里拿出一个小本子写了几笔。你靠近时，他却把本子合上了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_10"
    },
    "liangzhijie_10": {
      "speaker": "梁智杰",
      "content": "客厅人多时，他总愿意弹几首暖场的歌。谁情绪低，他就换一首轻一点的，像在替所有人调音。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_11",
      "freeActivity": true
    },
    "liangzhijie_11": {
      "speaker": "旁白",
      "content": "夜里，你在阳台找到他。他抱着吉他，低声哼着一段还没填词的旋律。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_12"
    },
    "liangzhijie_12": {
      "speaker": "梁智杰",
      "content": "只是一段还没写完的旋律。最近总在同一个地方停住。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_13"
    },
    "liangzhijie_13": {
      "speaker": "梁智杰",
      "content": "他看向你，又很快移开视线：「可能……还缺一个让我写完的理由。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_14"
    },
    "liangzhijie_14": {
      "speaker": "旁白",
      "content": "第二天傍晚，梁智杰拿着两副耳机来找你：「去花园走走吧。散步的时候听歌，会听见平时忽略的声音。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_15"
    },
    "liangzhijie_15": {
      "speaker": "梁智杰",
      "content": "他把一边耳机递给你，自己戴上另一边：「这首，我最近很喜欢。你觉得怎么样？」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_16"
    },
    "liangzhijie_16": {
      "speaker": "梁智杰",
      "content": "他走得很慢，配合你的步子。耳机里的旋律很轻，近得能听见彼此的呼吸。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真听完，告诉他哪一段最打动你",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "liangzhijie_17"
        },
        {
          "text": "摘下耳机，说更想听他现场弹",
          "favorChange": {
            "liangzhijie": 6
          },
          "nextNode": "liangzhijie_18"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_17": {
      "speaker": "梁智杰",
      "content": "他安静地听你说完，笑了：「你听见的，和我想写的一样。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_19"
    },
    "liangzhijie_18": {
      "speaker": "梁智杰",
      "content": "他愣了一下，随后轻声笑：「好。回去就弹给你听，只弹给你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_19"
    },
    "liangzhijie_19": {
      "speaker": "旁白",
      "content": "走到花园尽头，他把耳机收好，说回去整理一份歌单给你：「按你今天走路的速度排的。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_hidden_gate_45"
    },
    "liangzhijie_20": {
      "speaker": "梁智杰",
      "content": "之后几天，你总能在桌上发现一张便签：一首歌名，一句适合当天心情的歌词。字迹温和，落款只有一个音符。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_21",
      "freeActivity": true
    },
    "liangzhijie_21": {
      "speaker": "旁白",
      "content": "阳台上，他弹了一段新旋律。很短，却反复在一个温柔的音上停留。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_22",
      "groupEvent": "truth_night"
    },
    "liangzhijie_22": {
      "speaker": "梁智杰",
      "content": "我想写一首完整的歌。关于小屋，关于……最近让我很在意的人。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_23"
    },
    "liangzhijie_23": {
      "speaker": "梁智杰",
      "content": "他讲起音乐梦想：想办一场很小的演出，来的人不用多，听懂就好。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_24"
    },
    "liangzhijie_24": {
      "speaker": "梁智杰",
      "content": "可他又怕自己的歌太安静，没人愿意听完。你觉得呢？",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真告诉他，安静的歌也会被听见",
          "favorChange": {
            "liangzhijie": 6
          },
          "nextNode": "liangzhijie_25"
        },
        {
          "text": "说至少你会听完，而且会一直听",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "liangzhijie_26"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_25": {
      "speaker": "梁智杰",
      "content": "他低头笑了笑：「你这么说，我就想再写下去了。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_27"
    },
    "liangzhijie_26": {
      "speaker": "梁智杰",
      "content": "他看了你很久，轻声说：「那我可能……会写得更贪心一点。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_27"
    },
    "liangzhijie_27": {
      "speaker": "旁白",
      "content": "他重新弹起那段旋律，这次加了词。有一句唱到一半，他看了你一眼，声音轻了下去。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_28"
    },
    "liangzhijie_28": {
      "speaker": "梁智杰",
      "content": "他停下和弦：「还差最后一句。你愿意帮我听一下吗？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真答应：我愿意，做你的第一个听众",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "liangzhijie_29"
        },
        {
          "text": "笑着说：那要看你写得好不好",
          "favorChange": {
            "liangzhijie": 2
          },
          "nextNode": "liangzhijie_29"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_29": {
      "speaker": "旁白",
      "content": "小屋进入最后几天。梁智杰开始把温柔落在很具体的地方：你坐下，他就弹轻一点；你皱眉，他就换一首。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_30"
    },
    "liangzhijie_30": {
      "speaker": "梁智杰",
      "content": "这首歌的副歌，我改了很多次。每次想到你，旋律就不一样。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_31",
      "freeActivity": true
    },
    "liangzhijie_31": {
      "speaker": "梁智杰",
      "content": "你最近和别人说话的时候，我会走神。连和弦都按错。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_32",
      "exclusiveDateInvite": true
    },
    "liangzhijie_32": {
      "speaker": "梁智杰",
      "content": "他抱着吉他，认真看你：「我不想只把喜欢写进歌里。也想亲口告诉你。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_33"
    },
    "liangzhijie_33": {
      "speaker": "梁智杰",
      "content": "但他又怕，说出来之后连唱歌的机会都没有了。他低头笑了一下，笑意里有点不安。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "sad",
      "options": null,
      "nextNode": "liangzhijie_34"
    },
    "liangzhijie_34": {
      "speaker": "旁白",
      "content": "你看见他握着拨片的手指收紧了一点。那个总能用音乐安抚别人的人，此刻在等你的回应。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_35"
    },
    "liangzhijie_35": {
      "speaker": "梁智杰",
      "content": "最终告白，我会去。我会带一首新歌。你愿意听吗？",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_36"
    },
    "liangzhijie_36": {
      "speaker": "旁白",
      "content": "最终告白在花园举行。梁智杰抱着吉他坐在灯串下，像一场只为你准备的小型演出。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_37"
    },
    "liangzhijie_37": {
      "speaker": "梁智杰",
      "content": "他拨下第一个和弦：「这首歌没有名字。因为我想把命名权交给你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，也想成为这首歌的名字",
          "favorChange": {
            "liangzhijie": 20
          },
          "nextNode": "liangzhijie_38"
        },
        {
          "text": "说谢谢他的温柔，还是做朋友吧",
          "favorChange": {
            "liangzhijie": -20
          },
          "nextNode": "liangzhijie_40"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_38": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/garden.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "liangzhijie_perfect_ending",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "liangzhijie_39"
        },
        {
          "minFavor": 0,
          "nextNode": "liangzhijie_40"
        }
      ],
      "nextNode": "liangzhijie_40"
    },
    "liangzhijie_39": {
      "speaker": "旁白",
      "content": "梁智杰唱完最后一句，手指还停在弦上。他看着你，声音很轻：「以后这首歌，只唱给你一个人听。」他顿了顿，又笑着补上一句：「还有，{playerName}，我喜欢你。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "liangzhijie_he",
      "endingTitle": "只唱给你的歌"
    },
    "liangzhijie_40": {
      "speaker": "旁白",
      "content": "梁智杰听完，安静了一会儿，随后温柔地笑了：「好。我明白了。」他把吉他抱好，说会把这份心意写成一首歌，不署名，也不打扰。后来你偶尔听见那段旋律，温暖，却始终没有唱到结尾。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "liangzhijie_be",
      "endingTitle": "写进歌里的祝福"
    },
    "liang_zhijie_01": {
      "speaker": "旁白",
      "content": "偏爱夜结束后，梁智杰在客厅等你。他坐在窗边，膝上放着吉他，见你来了，先温和地笑了一下。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_02",
      "characterBranches": {
        "jiangling": "ch3_25",
        "linwanhe": "ch3_25",
        "chuzhao": "ch3_25",
        "bailing": "ch3_25",
        "zhangbiao": "ch3_25",
        "wangpengxiang": "ch3_25",
        "lihonglin": "ch3_25"
      }
    },
    "liang_zhijie_02": {
      "speaker": "梁智杰",
      "content": "“你选了我。”他把吉他放好，声音温和，“我不太会安排热闹的约会。先听我弹一首歌吧。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_03"
    },
    "liang_zhijie_03": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_04",
      "favorThresholdBranches": [
        {
          "minFavor": 71,
          "nextNode": "liang_zhijie_21"
        },
        {
          "minFavor": 41,
          "nextNode": "liang_zhijie_11"
        },
        {
          "minFavor": 0,
          "nextNode": "liang_zhijie_04"
        }
      ]
    },
    "liang_zhijie_04": {
      "speaker": "旁白",
      "content": "客厅里只开了一盏暖灯。梁智杰坐在窗边弹吉他，旋律很轻，像怕打扰到谁。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_05"
    },
    "liang_zhijie_05": {
      "speaker": "梁智杰",
      "content": "“这首歌很安静。你可以坐远一点，也可以闭上眼睛听。”他笑得很轻，给人留足空间。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_06"
    },
    "liang_zhijie_06": {
      "speaker": "旁白",
      "content": "一曲结束，他的手还停在弦上。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真鼓掌，问他这首歌的名字",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "liang_zhijie_07"
        },
        {
          "text": "安静坐着，等他自己开口",
          "favorChange": {
            "liangzhijie": 3
          },
          "nextNode": "liang_zhijie_07"
        }
      ],
      "nextNode": null
    },
    "liang_zhijie_07": {
      "speaker": "梁智杰",
      "content": "“还没有名字。”他低头笑了笑，“有些旋律，要等遇到合适的人，才想好名字。”他没有再多说，只把吉他轻轻放回琴盒。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_08"
    },
    "liang_zhijie_08": {
      "speaker": "旁白",
      "content": "第二天傍晚，他约你去花园散步。他带着一只耳机，走得很慢，偶尔停下来听风穿过树叶的声音。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_09"
    },
    "liang_zhijie_09": {
      "speaker": "梁智杰",
      "content": "“这段前奏很适合傍晚。”他把一只耳机递给你，“你听。听完告诉我，想起了什么。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_10"
    },
    "liang_zhijie_10": {
      "speaker": "旁白",
      "content": "夜里，他在阳台讲起自己的音乐梦想，也讲起那些写了一半的歌。说到最后，他问：“你有没有想一直做下去的事？”",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_hidden_gate_45"
    },
    "liang_zhijie_11": {
      "speaker": "旁白",
      "content": "从偏爱夜之后，梁智杰开始为你写一些很短的小段旋律。它们没有名字，只在你在场时被轻轻弹起。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_12"
    },
    "liang_zhijie_12": {
      "speaker": "梁智杰",
      "content": "“昨天你说喜欢下雨的声音。”他弹了一小段，“我试着写进前奏里。你听听像不像。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_13"
    },
    "liang_zhijie_13": {
      "speaker": "旁白",
      "content": "客厅里，他把吉他递给你，教你按第一个和弦。两个人的距离比平时近，他没有刻意退开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_14"
    },
    "liang_zhijie_14": {
      "speaker": "旁白",
      "content": "他把手指按在弦上，示意你跟着学。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "认真学，手指按得有点疼也不说",
          "favorChange": {
            "liangzhijie": 6
          },
          "nextNode": "liang_zhijie_15"
        },
        {
          "text": "让他握着你的手，带你按和弦",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "liang_zhijie_15"
        }
      ],
      "nextNode": null
    },
    "liang_zhijie_15": {
      "speaker": "梁智杰",
      "content": "“疼就说。”他低头看了看你的手指，声音更轻，“学琴不用逞强。以后我教你慢一点。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_16"
    },
    "liang_zhijie_16": {
      "speaker": "旁白",
      "content": "花园散步时，他做了一份歌单，按你今天走路的速度排好。他把一只耳机递给你，自己留另一只。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_17"
    },
    "liang_zhijie_17": {
      "speaker": "梁智杰",
      "content": "“这份歌单是按你今天走路的速度排的。”他轻声说，“下次散步，可以一起听。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_18"
    },
    "liang_zhijie_18": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起一首卡了很久的歌。那首歌写了很久，副歌总差一点。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_19"
    },
    "liang_zhijie_19": {
      "speaker": "梁智杰",
      "content": "“这段旋律我写了很久，总觉得差一点。”他看着你，“今天好像知道差什么了。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_20"
    },
    "liang_zhijie_20": {
      "speaker": "旁白",
      "content": "回房前，他把一本写满歌词的笔记本递给你：“不急，你可以慢慢看。”",
      "background": "assets/background/entrance.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_hidden_gate_45"
    },
    "liang_zhijie_21": {
      "speaker": "旁白",
      "content": "心动期的梁智杰不再只是远远地温和。他会抱着吉他在客厅等你，也会在别人靠近时，自然地把椅子挪到你身边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_22"
    },
    "liang_zhijie_22": {
      "speaker": "梁智杰",
      "content": "“今天这首，只弹给你听。”他调好弦，抬眼看你，“别人来，我就说吉他坏了。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_23"
    },
    "liang_zhijie_23": {
      "speaker": "旁白",
      "content": "他弹唱时一直看着你，声音很轻，像把每一句都单独送到你耳边。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_24"
    },
    "liang_zhijie_24": {
      "speaker": "旁白",
      "content": "唱到副歌时，他忽然停下来，看着你。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "轻声接上下一句歌词",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "liang_zhijie_25"
        },
        {
          "text": "伸手碰了碰他的吉他弦",
          "favorChange": {
            "liangzhijie": 10
          },
          "nextNode": "liang_zhijie_25"
        }
      ],
      "nextNode": null
    },
    "liang_zhijie_25": {
      "speaker": "梁智杰",
      "content": "“你记得。”他愣了一下，随即笑起来，眼睛很亮，“那以后副歌都留给你。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_26"
    },
    "liang_zhijie_26": {
      "speaker": "旁白",
      "content": "花园散步时，他把耳机线绕在你手腕上，走得很慢。两个人的手偶尔碰到，他没有躲。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_27"
    },
    "liang_zhijie_27": {
      "speaker": "梁智杰",
      "content": "“这段旋律是照着你写的。”他把耳机递给你，“温柔一点，慢一点，像你走路的样子。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_28"
    },
    "liang_zhijie_28": {
      "speaker": "旁白",
      "content": "阳台夜聊时，他讲起未来想办一场很小的音乐会，也讲起想写一首以你命名的歌。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_29"
    },
    "liang_zhijie_29": {
      "speaker": "梁智杰",
      "content": "“如果有一天我写出一首很满意的歌，我想第一个唱给你听。”他看着你，“不是学长对学妹，是我想把最喜欢的东西都给你。”",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_hidden_gate_45"
    },
    "liang_zhijie_30": {
      "speaker": "旁白",
      "content": "最后一天，客厅的灯被调得很暗。梁智杰抱着吉他坐在窗边，面前的谱架上放着一首刚写完的歌。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_31"
    },
    "liang_zhijie_31": {
      "speaker": "梁智杰",
      "content": "他拨下第一个和弦：“这首歌没有名字。因为我想把命名权交给你。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你愿意，也想成为这首歌的名字",
          "favorChange": {
            "liangzhijie": 10
          },
          "nextNode": "liang_zhijie_32"
        },
        {
          "text": "说谢谢他的温柔，还是做朋友吧",
          "favorChange": {
            "liangzhijie": -20
          },
          "nextNode": "liang_zhijie_35"
        }
      ],
      "nextNode": null
    },
    "liang_zhijie_32": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_35",
      "favorThresholdBranches": [
        {
          "minFavor": 90,
          "nextNode": "liang_zhijie_33",
          "requiresAllHiddenStories": true
        },
        {
          "minFavor": 30,
          "nextNode": "liang_zhijie_34"
        },
        {
          "minFavor": 0,
          "nextNode": "liang_zhijie_35"
        }
      ]
    },
    "liang_zhijie_33": {
      "speaker": "旁白",
      "content": "告别篝火燃到最亮时，梁智杰抱着吉他坐到你对面的木椅上。他把整个夏天写进一首歌，最后一句没有唱出来，只是看着你轻声说：“这首歌叫《偏爱轨迹》。谱子只写了一份，送给你。”火光里，他把手伸向你，像把往后的每一段旋律都交到你掌心。你握住他的手，篝火噼啪一声，像替你们把剩下的歌唱完。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "liangzhijie_perfect",
      "endingTitle": "写给你的最后一首"
    },
    "liang_zhijie_34": {
      "speaker": "旁白",
      "content": "梁智杰唱完最后一句，手指还停在弦上。他看着你，声音很轻：“以后这首歌，只唱给你一个人听。”他顿了顿，又笑着补上一句：“还有，{playerName}，我喜欢你。”",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "liangzhijie_he",
      "endingTitle": "只唱给你的歌"
    },
    "liang_zhijie_35": {
      "speaker": "旁白",
      "content": "梁智杰听完，安静了一会儿，随后温柔地笑了：“好。我明白了。”他把吉他抱好，说会把这份心意写成一首歌，不署名，也不打扰。后来你偶尔听见那段旋律，温暖，却始终没有唱到结尾。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "liangzhijie_be",
      "endingTitle": "写进歌里的祝福"
    },
    "liang_zhijie_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_30",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "liang_zhijie_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "liang_zhijie_30"
        }
      ]
    },
    "liang_zhijie_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的篝火还没点起来。梁智杰坐在台阶上，吉他盒开着，里面放着一张只写了一半的歌词。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liang_zhijie_hidden_45_02",
      "hiddenStoryId": "liangzhijie_hidden_45"
    },
    "liang_zhijie_hidden_45_02": {
      "speaker": "梁智杰",
      "content": "“这首歌写的是一个人。但我怕写完以后，那个人会听见。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想成为歌里的那个人",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "liang_zhijie_hidden_45_03"
        },
        {
          "text": "鼓励他先写完，再决定要不要唱",
          "favorChange": {
            "liangzhijie": 4
          },
          "nextNode": "liang_zhijie_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "liang_zhijie_hidden_45_03": {
      "speaker": "旁白",
      "content": "他看了你很久，最后低头笑了：“那你可能已经听见了。因为副歌第一句，就是你的名字。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_hidden_45_05"
    },
    "liang_zhijie_hidden_45_04": {
      "speaker": "旁白",
      "content": "梁智杰点点头，把歌词收好：“你说得对。先写完，才对得起这段旋律。”",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_hidden_45_05"
    },
    "liang_zhijie_hidden_45_05": {
      "speaker": "旁白",
      "content": "他抱起吉他，弹了那段已经写好的副歌。篝火还没亮，花园里却像先暖了起来。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liang_zhijie_30"
    },
    "prologue_01": {
      "speaker": "旁白",
      "content": "拖着行李箱，你踏入了星榆心动小屋，为期一个月的恋综之旅正式开始。",
      "background": "assets/background/entrance.png",
      "options": null,
      "nextNode": "prologue_02"
    },
    "prologue_02": {
      "speaker": "你",
      "content": "大家好，我是{playerName}。接下来的一个月，请多关照。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "prologue_03"
    },
    "prologue_03": {
      "speaker": "{target1}",
      "content": "欢迎入住，路上辛苦了。我刚烤好一盘曲奇，等会儿一起尝尝？",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_04"
    },
    "prologue_04": {
      "speaker": "{target2}",
      "content": "我猜你会先来厨房。柠檬水刚冰好，第一杯给你。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_04_choice"
    },
    "prologue_04_choice": {
      "speaker": "旁白",
      "content": "厨房里，{target1}端着刚出炉的曲奇，{target2}把冰好的柠檬水递到你手边。你先接过——",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "options": [
        {
          "text": "接过{target1}递来的曲奇",
          "favorChange": {
            "{target1}": 10,
            "{target2}": 0,
            "{target3}": 0,
            "{target4}": 0
          },
          "nextNode": "prologue_04_a"
        },
        {
          "text": "接过{target2}倒的柠檬水",
          "favorChange": {
            "{target1}": 2,
            "{target2}": 5,
            "{target3}": 0,
            "{target4}": 0
          },
          "nextNode": "prologue_04_b"
        }
      ],
      "nextNode": null
    },
    "prologue_04_a": {
      "speaker": "{target1}",
      "content": "就知道你会先选曲奇。刚出炉的，小心烫。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_05"
    },
    "prologue_04_b": {
      "speaker": "{target2}",
      "content": "柠檬水里加了薄荷。慢一点喝，我特意留给你的。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}",
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_05"
    },
    "prologue_05": {
      "speaker": "{target3}",
      "content": "别光站在门口啦，花园这边视野最好。来，我带你认认大家。",
      "background": "assets/background/garden.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_06"
    },
    "prologue_06": {
      "speaker": "{target4}",
      "content": "阳台的风正好。我本来想第一个到，结果还是被你抢先了。看来这次，我得认真一点了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_06_choice"
    },
    "prologue_06_choice": {
      "speaker": "旁白",
      "content": "回到客厅，{target3}抱着桌游在地毯上坐下，{target4}把最后一块拼图推到你面前。今晚的空白时间，你想和谁一起度过？",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "options": [
        {
          "text": "和{target3}一起玩桌游",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 0,
            "{target3}": 8,
            "{target4}": -3
          },
          "nextNode": "prologue_06_a"
        },
        {
          "text": "陪{target4}拼完拼图",
          "favorChange": {
            "{target1}": 0,
            "{target2}": 0,
            "{target3}": -3,
            "{target4}": 8
          },
          "nextNode": "prologue_06_b"
        }
      ],
      "nextNode": null
    },
    "prologue_06_a": {
      "speaker": "{target3}",
      "content": "我就知道你一定会选这个。输的人负责明天的早餐，成交？",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_07"
    },
    "prologue_06_b": {
      "speaker": "{target4}",
      "content": "最后一块留给你。拼完这张图，就算我们之间的小秘密了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_07"
    },
    "prologue_07": {
      "speaker": "旁白",
      "content": "傍晚，大家陆续回到客厅。主持人宣布，今晚将写下入住后的第一封「心动初印象」。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "prologue_08"
    },
    "prologue_08": {
      "speaker": "旁白",
      "content": "灯光暗下来，属于{playerName}的心动故事，才刚刚开始。第一封心动短信，你会发给谁呢？",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "prologue_09_favor"
    },
    "prologue_09_favor": {
      "speaker": "旁白",
      "content": "夜深了，心动小屋只剩下走廊的一盏灯。今晚的心动短信将以匿名方式送出，你握着手机，把第一条短信发给了——",
      "background": "assets/background/living_room.png",
      "isFavorNode": true,
      "favorLevel": 1,
      "options": [
        {
          "text": "把心动短信发给{target1}",
          "targetIndex": 1,
          "nextNode": "prologue_09_route"
        },
        {
          "text": "把心动短信发给{target2}",
          "targetIndex": 2,
          "nextNode": "prologue_09_route"
        },
        {
          "text": "把心动短信发给{target3}",
          "targetIndex": 3,
          "nextNode": "prologue_09_route"
        },
        {
          "text": "把心动短信发给{target4}",
          "targetIndex": 4,
          "nextNode": "prologue_09_route"
        }
      ],
      "nextNode": null
    },
    "prologue_09_route": {
      "speaker": "系统",
      "content": "心动短信已经送出，夜色替你保守秘密。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "prologue_09_end",
      "favorBranches": {
        "1": "prologue_09_exclusive_1",
        "2": "prologue_09_exclusive_2",
        "3": "prologue_09_exclusive_3",
        "4": "prologue_09_exclusive_4"
      }
    },
    "prologue_09_exclusive_1": {
      "speaker": "{target1}",
      "content": "早。第一块曲奇留给你——昨晚睡得怎么样？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "{target1}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_09_date_invite"
    },
    "prologue_09_exclusive_2": {
      "speaker": "{target2}",
      "content": "早。花园里的柠檬树开花了，要不要一起去看一眼？",
      "background": "assets/background/garden.png",
      "characters": [
        "{target2}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_09_date_invite"
    },
    "prologue_09_exclusive_3": {
      "speaker": "{target3}",
      "content": "今天的花园有风，适合一起逃跑五分钟。走吗？",
      "background": "assets/background/garden.png",
      "characters": [
        "{target3}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_09_date_invite"
    },
    "prologue_09_exclusive_4": {
      "speaker": "{target4}",
      "content": "最后一块拼图，我留着。你来，我们就继续。",
      "background": "assets/background/balcony.png",
      "characters": [
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "prologue_09_date_invite"
    },
    "prologue_09_end": {
      "speaker": "旁白",
      "content": "心动短信的答案，只有月光知道。你选择了自己的偏爱，也走进了属于你的心动轨迹。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "hidden_gate_25",
      "dailyMessage": true,
      "messageDay": 1,
      "freeActivity": true
    },
    "prologue_10_ending_route": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": "prologue_10_be_ending",
      "endingBranches": {
        "HE": "prologue_10_he_ending",
        "BE": "prologue_10_be_ending"
      }
    },
    "prologue_10_he_ending": {
      "speaker": "旁白",
      "content": "你把偏爱说出口的那一刻，心动小屋的灯一盏盏亮了起来。这个夏天，终于有了答案。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "HE",
      "endingId": "{endingHEId}",
      "endingTitle": "{endingHETitle}"
    },
    "prologue_10_be_ending": {
      "speaker": "旁白",
      "content": "有些心动停在了没有说出口的那一秒。你带着这段旅程离开，也把某个人留在了夏天里。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "BE",
      "endingId": "{endingBEId}",
      "endingTitle": "{endingBETitle}"
    },
    "prologue_09_date_invite": {
      "speaker": "旁白",
      "content": "偏爱目标已经确定。回房之前，要不要邀约TA，去心动小屋的某个角落走一走？",
      "background": "assets/background/living_room.png",
      "options": [
        {
          "text": "邀约约会",
          "favorChange": null,
          "dateInvite": true,
          "nextNode": "prologue_09_end"
        },
        {
          "text": "今晚先把心动留在这里",
          "favorChange": null,
          "nextNode": "prologue_09_end"
        }
      ],
      "nextNode": null
    },
    "date_end_living_room": {
      "speaker": "旁白",
      "content": "这一晚的客厅很安静，只有两个人的呼吸和没说完的话。",
      "background": "assets/background/living_room.png",
      "options": null,
      "nextNode": null,
      "isDateEnd": true,
      "dateScene": "living_room"
    },
    "date_end_kitchen": {
      "speaker": "旁白",
      "content": "甜点的香气留在了厨房，也留在了这次约会的记忆里。",
      "background": "assets/background/kitchen.png",
      "options": null,
      "nextNode": null,
      "isDateEnd": true,
      "dateScene": "kitchen"
    },
    "date_end_balcony": {
      "speaker": "旁白",
      "content": "夜风吹过，阳台上的灯把两个人的影子靠得很近。",
      "background": "assets/background/balcony.png",
      "options": null,
      "nextNode": null,
      "isDateEnd": true,
      "dateScene": "balcony"
    },
    "date_end_entrance": {
      "speaker": "旁白",
      "content": "门外的雨声渐小，玄关的灯还亮着，像在替你们守夜。",
      "background": "assets/background/entrance.png",
      "options": null,
      "nextNode": null,
      "isDateEnd": true,
      "dateScene": "entrance"
    },
    "date_end_garden": {
      "speaker": "旁白",
      "content": "花园的路走到尽头，谁都没有先松开手。",
      "background": "assets/background/garden.png",
      "options": null,
      "nextNode": null,
      "isDateEnd": true,
      "dateScene": "garden"
    },
    "date_jiangling_living_room": {
      "speaker": "江玲",
      "content": "客厅的灯调得很柔。江玲把刚烤好的曲奇放在茶几上，自己却只拿了一块最小的。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "陪她坐在沙发上，把第一块曲奇递回去",
          "favorChange": {
            "jiangling": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "问她今天拍的镜头里有没有你",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "安静靠一会儿，听她说今天累不累",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_jiangling_kitchen": {
      "speaker": "江玲",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。我原本准备了很多话，真正见到你时却只想先听你说。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_jiangling_balcony": {
      "speaker": "江玲",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。我原本准备了很多话，真正见到你时却只想先听你说。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "jiangling": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_jiangling_entrance": {
      "speaker": "江玲",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。我原本准备了很多话，真正见到你时却只想先听你说。",
      "background": "assets/background/entrance.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "jiangling": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_jiangling_garden": {
      "speaker": "江玲",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。我原本准备了很多话，真正见到你时却只想先听你说。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "jiangling": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_linwanhe_living_room": {
      "speaker": "林晚禾",
      "content": "客厅只开了一盏落地灯，林晚禾把耳机分给你一半，稿纸摊在膝盖上。",
      "background": "assets/background/living_room.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真听完她没播出的那段节目",
          "favorChange": {
            "linwanhe": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "把最后一句诗读给她听",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "陪她安静地坐着，听窗外的风",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_linwanhe_kitchen": {
      "speaker": "林晚禾",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。今晚的背景音乐交给你选，我想知道你会不会也选中我。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_linwanhe_balcony": {
      "speaker": "林晚禾",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。今晚的背景音乐交给你选，我想知道你会不会也选中我。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "linwanhe": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_linwanhe_entrance": {
      "speaker": "林晚禾",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。今晚的背景音乐交给你选，我想知道你会不会也选中我。",
      "background": "assets/background/entrance.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "linwanhe": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_linwanhe_garden": {
      "speaker": "林晚禾",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。今晚的背景音乐交给你选，我想知道你会不会也选中我。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "linwanhe": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_chuzhao_living_room": {
      "speaker": "楚昭",
      "content": "楚昭把运动包丢在沙发旁，难得没有开电视，只抱着抱枕等你坐下。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "坐下来听她说今天训练的事",
          "favorChange": {
            "chuzhao": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "把毯子盖到她肩上",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "约她明早一起看日出",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_chuzhao_kitchen": {
      "speaker": "楚昭",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。别紧张，今天没有比赛，只有我们。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_chuzhao_balcony": {
      "speaker": "楚昭",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。别紧张，今天没有比赛，只有我们。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "chuzhao": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_chuzhao_entrance": {
      "speaker": "楚昭",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。别紧张，今天没有比赛，只有我们。",
      "background": "assets/background/entrance.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "chuzhao": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_chuzhao_garden": {
      "speaker": "楚昭",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。别紧张，今天没有比赛，只有我们。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "chuzhao": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_bailing_living_room": {
      "speaker": "白伶",
      "content": "白伶抱着键盘坐在客厅角落，见你过来，故意把刚弹的旋律停在一半。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "按住她下一个和弦，说想听完",
          "favorChange": {
            "bailing": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "问她是不是在等你",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "坐在旁边，安静听她弹完",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_bailing_kitchen": {
      "speaker": "白伶",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。这一场没有观众，你只需要看着我。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_bailing_balcony": {
      "speaker": "白伶",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。这一场没有观众，你只需要看着我。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "bailing": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_bailing_entrance": {
      "speaker": "白伶",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。这一场没有观众，你只需要看着我。",
      "background": "assets/background/entrance.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "bailing": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_bailing_garden": {
      "speaker": "白伶",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。这一场没有观众，你只需要看着我。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "bailing": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_zhangbiao_living_room": {
      "speaker": "张标",
      "content": "张标把最后一道菜端到客厅，茶几上摆着两只碗，电视没开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "拉他坐下，先一起吃",
          "favorChange": {
            "zhangbiao": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "问他今天累不累",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "主动去厨房拿他喜欢的杯子",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_zhangbiao_kitchen": {
      "speaker": "张标",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。我把时间空出来了，今天只想好好陪你。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_zhangbiao_balcony": {
      "speaker": "张标",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。我把时间空出来了，今天只想好好陪你。",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "zhangbiao": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_zhangbiao_entrance": {
      "speaker": "张标",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。我把时间空出来了，今天只想好好陪你。",
      "background": "assets/background/entrance.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "zhangbiao": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_zhangbiao_garden": {
      "speaker": "张标",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。我把时间空出来了，今天只想好好陪你。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "zhangbiao": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_wangpengxiang_living_room": {
      "speaker": "王鹏翔",
      "content": "王鹏翔盘腿坐在地毯上，手里转着篮球，电视里放着旧比赛，却没看。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "坐到他身边，陪他把比赛看完",
          "favorChange": {
            "wangpengxiang": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "问他今天是不是有心事",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "把篮球拿过来，和他约一场一对一",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_wangpengxiang_kitchen": {
      "speaker": "王鹏翔",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。我设计过很多空间，今天想把这一小块只留给我们。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_wangpengxiang_balcony": {
      "speaker": "王鹏翔",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。我设计过很多空间，今天想把这一小块只留给我们。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "wangpengxiang": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_wangpengxiang_entrance": {
      "speaker": "王鹏翔",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。我设计过很多空间，今天想把这一小块只留给我们。",
      "background": "assets/background/entrance.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "wangpengxiang": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_wangpengxiang_garden": {
      "speaker": "王鹏翔",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。我设计过很多空间，今天想把这一小块只留给我们。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "wangpengxiang": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_lihonglin_living_room": {
      "speaker": "李泓霖",
      "content": "李泓霖把电脑合上，难得坐在客厅里，茶几上放着两杯热饮。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "坐到他旁边，问他今天想聊什么",
          "favorChange": {
            "lihonglin": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "把热饮推给他，说先休息",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "陪他安静地坐一会儿",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_lihonglin_kitchen": {
      "speaker": "李泓霖",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。我准备了一个不太好笑的笑话，但见到你就忘了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_lihonglin_balcony": {
      "speaker": "李泓霖",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。我准备了一个不太好笑的笑话，但见到你就忘了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "lihonglin": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_lihonglin_entrance": {
      "speaker": "李泓霖",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。我准备了一个不太好笑的笑话，但见到你就忘了。",
      "background": "assets/background/entrance.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "lihonglin": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_lihonglin_garden": {
      "speaker": "李泓霖",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。我准备了一个不太好笑的笑话，但见到你就忘了。",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "lihonglin": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "date_liangzhijie_living_room": {
      "speaker": "梁智杰",
      "content": "梁智杰抱着吉他坐在客厅，茶几上摊着只写了一半的歌词。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "坐到他身边，听他把这首歌唱完",
          "favorChange": {
            "liangzhijie": 15
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "问他歌里的人是谁",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "date_end_living_room"
        },
        {
          "text": "拿过笔，替他把最后一句补上",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "date_end_living_room"
        }
      ],
      "nextNode": null
    },
    "date_liangzhijie_kitchen": {
      "speaker": "梁智杰",
      "content": "厨房里还留着刚出炉的甜香，窗外的天色慢慢暗下来。路线我都想好了，不过你要是想改，我跟着你走。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "系上围裙，和TA一起完成最后一道甜点",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "date_end_kitchen"
        },
        {
          "text": "把刚洗好的草莓递到TA嘴边",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "date_end_kitchen"
        }
      ],
      "nextNode": null
    },
    "date_liangzhijie_balcony": {
      "speaker": "梁智杰",
      "content": "阳台的风很轻，远处的灯一盏一盏亮起来。路线我都想好了，不过你要是想改，我跟着你走。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "把外套披在TA肩上，一起看远处的灯",
          "favorChange": {
            "liangzhijie": 15
          },
          "nextNode": "date_end_balcony"
        },
        {
          "text": "轻声问TA：「此刻最想留住什么？」",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "date_end_balcony"
        }
      ],
      "nextNode": null
    },
    "date_liangzhijie_entrance": {
      "speaker": "梁智杰",
      "content": "玄关的灯亮着，门外是刚下过雨的夜色。路线我都想好了，不过你要是想改，我跟着你走。",
      "background": "assets/background/entrance.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "替TA整理被风吹乱的衣领",
          "favorChange": {
            "liangzhijie": 9
          },
          "nextNode": "date_end_entrance"
        },
        {
          "text": "撑开伞，邀请TA一起走进小雨里",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "date_end_entrance"
        }
      ],
      "nextNode": null
    },
    "date_liangzhijie_garden": {
      "speaker": "梁智杰",
      "content": "花园里飘着潮湿的草木香，路灯把影子拉得很长。路线我都想好了，不过你要是想改，我跟着你走。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "摘一朵小花，轻轻别在TA耳边",
          "favorChange": {
            "liangzhijie": 12
          },
          "nextNode": "date_end_garden"
        },
        {
          "text": "牵住TA的手，走完花园最长的路",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "date_end_garden"
        }
      ],
      "nextNode": null
    },
    "jiangling_hidden_25_01": {
      "speaker": "旁白",
      "content": "第二天清晨，你被厨房里轻微的响动吵醒。江玲站在烤箱前，对着一盘塌下去的舒芙蕾发呆，围裙上还沾着一点面粉。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_hidden_25_02",
      "hiddenStoryId": "jiangling_hidden_25"
    },
    "jiangling_hidden_25_02": {
      "speaker": "江玲",
      "content": "本来想给大家一个惊喜，结果先被烤箱教训了。第一个发现的人，要不要尝尝失败品？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "坐下陪她把失败品吃完，说味道依然很好",
          "favorChange": {
            "jiangling": 6
          },
          "nextNode": "jiangling_hidden_25_03"
        },
        {
          "text": "笑着说这是限量版「塌陷心情」",
          "favorChange": {
            "jiangling": 3
          },
          "nextNode": "jiangling_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "jiangling_hidden_25_03": {
      "speaker": "江玲",
      "content": "江玲愣了一下，随即把叉子递给你，眼里的懊恼慢慢化开：「你怎么总能在这种时候，把话说得刚刚好。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_hidden_25_05"
    },
    "jiangling_hidden_25_04": {
      "speaker": "江玲",
      "content": "她被逗得笑出声，拿刮刀轻轻敲了下你的手背：「行，那第一份限量版就归你了。不许嫌弃。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_hidden_25_05"
    },
    "jiangling_hidden_25_05": {
      "speaker": "旁白",
      "content": "那盘不完美的舒芙蕾被你们分着吃完。江玲把空盘收进水池，轻声说：「以后失败的第一口，也想先给你尝。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "jiangling_hidden_45_01": {
      "speaker": "旁白",
      "content": "偏爱夜后的阳台很安静。江玲抱着一台旧相机，镜头对着你，却很久没有按下快门。",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_hidden_45_02",
      "hiddenStoryId": "jiangling_hidden_45"
    },
    "jiangling_hidden_45_02": {
      "speaker": "江玲",
      "content": "我拍过很多人，可每次镜头转到你，就会想很多。这样是不是不太专业？",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "告诉她，镜头里的她也在发光",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "jiangling_hidden_45_03"
        },
        {
          "text": "认真给她提一个拍摄建议",
          "favorChange": {
            "jiangling": 4
          },
          "nextNode": "jiangling_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "jiangling_hidden_45_03": {
      "speaker": "江玲",
      "content": "她怔了怔，把相机放下，眼睛弯起来：「那这卷胶片，我想只拍你。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_hidden_45_05"
    },
    "jiangling_hidden_45_04": {
      "speaker": "江玲",
      "content": "她认真听完，点头记下，忽然又笑：「你知不知道，你越认真，我越没办法把镜头移开。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_hidden_45_05"
    },
    "jiangling_hidden_45_05": {
      "speaker": "旁白",
      "content": "她最终按下快门。取景框里不是风景，是你和她并肩的影子。江玲轻声说：「这张不洗出来，只留给我。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "jiangling_20"
    },
    "jiangling_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "jiangling_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "jiangling_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "jiangling_20"
        }
      ]
    },
    "jiangling_perfect_ending": {
      "speaker": "旁白",
      "content": "小屋最后一场放映会上，江玲把镜头留给了你们一起做过的每一件小事。片尾亮起时，她递来一只系着缎带的木盒，里面是第一块写着「偏爱」的曲奇，还有一张新节目的嘉宾邀请函。她认真地看着你：「这一次，不是学姐照顾后辈，是我想把往后每一段故事，都和你一起拍完。」放映厅的灯一盏盏亮起来，她终于不再只是站在镜头后面的人，而是走进了属于你们的画面。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "jiangling_perfect",
      "endingTitle": "把偏爱写进片尾曲"
    },
    "linwanhe_hidden_25_01": {
      "speaker": "旁白",
      "content": "夜里，你在阳台找到林晚禾。她戴着耳机，面前摊着一页写满又划掉的稿纸，手机里的录音停在半句话上。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_hidden_25_02",
      "hiddenStoryId": "linwanhe_hidden_25"
    },
    "linwanhe_hidden_25_02": {
      "speaker": "林晚禾",
      "content": "这一段我录了很多次，还是觉得不对。你……要听吗？",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "安静听完，说这是今晚最好的一段节目",
          "favorChange": {
            "linwanhe": 6
          },
          "nextNode": "linwanhe_hidden_25_03"
        },
        {
          "text": "问她为什么一直没有播出去",
          "favorChange": {
            "linwanhe": 3
          },
          "nextNode": "linwanhe_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "linwanhe_hidden_25_03": {
      "speaker": "林晚禾",
      "content": "林晚禾把耳机分给你一只。录音播完，她低头笑了一下：「原来被人认真听完，是这种感觉。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_hidden_25_05"
    },
    "linwanhe_hidden_25_04": {
      "speaker": "林晚禾",
      "content": "她沉默了几秒，把稿纸折好：「因为有些话，只想先说给一个人听。今晚刚好你在。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_hidden_25_05"
    },
    "linwanhe_hidden_25_05": {
      "speaker": "旁白",
      "content": "风把稿纸吹得轻轻作响。她没有再重录，只把那段没有播出的声音，连同今晚一起留在了阳台。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "linwanhe_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的石桌上放着一本薄薄的诗集，林晚禾翻到最后一页，那里只有一行空白。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_hidden_45_02",
      "hiddenStoryId": "linwanhe_hidden_45"
    },
    "linwanhe_hidden_45_02": {
      "speaker": "林晚禾",
      "content": "这首诗写了很久，最后一句一直空着。我想过很多词，都觉得不对。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把最后一句写成她的名字",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "linwanhe_hidden_45_03"
        },
        {
          "text": "说想把空白留给以后",
          "favorChange": {
            "linwanhe": 4
          },
          "nextNode": "linwanhe_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "linwanhe_hidden_45_03": {
      "speaker": "林晚禾",
      "content": "她看着那行字，很久没有说话。最后把书合上，声音很轻：「那这首诗，以后只给你看。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_hidden_45_05"
    },
    "linwanhe_hidden_45_04": {
      "speaker": "林晚禾",
      "content": "林晚禾点点头，把书收进包里：「也好。等我们有了更好的句子，再一起写。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_hidden_45_05"
    },
    "linwanhe_hidden_45_05": {
      "speaker": "旁白",
      "content": "夜风穿过花园，她走在你旁边，脚步比平时慢。那页空白没有被填上，却好像已经有了答案。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "linwanhe_20"
    },
    "linwanhe_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "linwanhe_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "linwanhe_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "linwanhe_20"
        }
      ]
    },
    "linwanhe_perfect_ending": {
      "speaker": "旁白",
      "content": "最后一晚，林晚禾把直播间搬到阳台，只留一盏小灯和两只耳机。她念完写给自己的最后一封信，又把频道的备用钥匙放进你手心：「以后不管多晚，只要你按下播放键，我都会在。」频道没有关闭，片尾音乐里藏着你们第一次见面时的那首歌。她靠在你肩上，声音很轻，却比任何一次深夜电台都更清楚：「这一次，我不想只做你睡不着时的声音。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "linwanhe_perfect",
      "endingTitle": "深夜电台永不落幕"
    },
    "chuzhao_hidden_25_01": {
      "speaker": "旁白",
      "content": "清晨的花园里，楚昭一个人绕着跑道慢跑。她比平时慢很多，最后一圈几乎是走完的，额前的头发全被汗浸湿。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_hidden_25_02",
      "hiddenStoryId": "chuzhao_hidden_25"
    },
    "chuzhao_hidden_25_02": {
      "speaker": "楚昭",
      "content": "别笑我。昨天训练输得有点难看，今天想把这个句号补上。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "陪她跑完最后一圈",
          "favorChange": {
            "chuzhao": 6
          },
          "nextNode": "chuzhao_hidden_25_03"
        },
        {
          "text": "递水给她，听她把不甘心说完",
          "favorChange": {
            "chuzhao": 3
          },
          "nextNode": "chuzhao_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "chuzhao_hidden_25_03": {
      "speaker": "楚昭",
      "content": "你跟上她的步子，两个人并肩跑过终点。楚昭喘着气笑：「输赢先不说，这一圈有你，算赢。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_hidden_25_05"
    },
    "chuzhao_hidden_25_04": {
      "speaker": "楚昭",
      "content": "她接过水，仰头喝了一大口，然后把瓶子捏得咔咔响：「其实我不是怕输，是怕自己不够好。」你说，那今天就先休息。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_hidden_25_05"
    },
    "chuzhao_hidden_25_05": {
      "speaker": "旁白",
      "content": "太阳升过树梢，楚昭把空瓶扔进回收箱，转身朝你伸手：「明天的训练，也来监督我？」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "chuzhao_hidden_45_01": {
      "speaker": "旁白",
      "content": "阳台的灯只开了一盏。楚昭靠在栏杆上，手里攥着一条没送出去的发带，远处的城市亮成一片。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_hidden_45_02",
      "hiddenStoryId": "chuzhao_hidden_45"
    },
    "chuzhao_hidden_45_02": {
      "speaker": "楚昭",
      "content": "我一直觉得，只要跑得够快，就不会怕失去。可最近好像不灵了。",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "握住她的手，说会一直在",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "chuzhao_hidden_45_03"
        },
        {
          "text": "告诉她，输赢不会影响她的光",
          "favorChange": {
            "chuzhao": 4
          },
          "nextNode": "chuzhao_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "chuzhao_hidden_45_03": {
      "speaker": "楚昭",
      "content": "她的手先僵了一下，随后用力回握。楚昭低着头笑：「你最好记住这句话。我跑得很快的，追不上可别怪我。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_hidden_45_05"
    },
    "chuzhao_hidden_45_04": {
      "speaker": "楚昭",
      "content": "她抬头看你，眼眶有点红，却还是笑：「你这话，比我拿过的所有奖都管用。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_hidden_45_05"
    },
    "chuzhao_hidden_45_05": {
      "speaker": "旁白",
      "content": "风把她的头发吹到脸上，她没去拨，只把那条发带系到你手腕上：「先替我保管。等我下一次赢。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "chuzhao_20"
    },
    "chuzhao_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "chuzhao_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "chuzhao_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "chuzhao_20"
        }
      ]
    },
    "chuzhao_perfect_ending": {
      "speaker": "旁白",
      "content": "楚昭兑现了那个看日出的约定。山顶风很大，她把第一块完赛奖牌挂到你脖子上，又把自己的外套披到你肩上。太阳跃出云海时，她笑着大声喊你的名字：「以后每一场比赛、每一段路，我都想在看台上第一眼找到你。」这一次，终点不是奖杯，是你。她朝你伸出手，像每一次直球又热烈的靠近，只是这一次，她不再需要猜你会不会接住。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "chuzhao_perfect",
      "endingTitle": "晴天终点是你"
    },
    "bailing_hidden_25_01": {
      "speaker": "旁白",
      "content": "傍晚，白伶一个人坐在阳台调音。同一段旋律反复停在同一小节，她皱着眉，把拨片在指间转来转去。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_hidden_25_02",
      "hiddenStoryId": "bailing_hidden_25"
    },
    "bailing_hidden_25_02": {
      "speaker": "白伶",
      "content": "别站在那儿看。要么进来听，要么当没看见。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "在她旁边坐下，安静听完这段旋律",
          "favorChange": {
            "bailing": 6
          },
          "nextNode": "bailing_hidden_25_03"
        },
        {
          "text": "故意说这段很适合当起床铃",
          "favorChange": {
            "bailing": 3
          },
          "nextNode": "bailing_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "bailing_hidden_25_03": {
      "speaker": "白伶",
      "content": "你坐下后，她反而没那么急了。旋律完整地走了一遍，白伶别开脸：「……有人在，好像就没那么难听。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_hidden_25_05"
    },
    "bailing_hidden_25_04": {
      "speaker": "白伶",
      "content": "她瞪了你一眼，嘴角却没压住：「起床铃？你明天最好真的起得来。」指尖重新落下时，节奏轻快了许多。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_hidden_25_05"
    },
    "bailing_hidden_25_05": {
      "speaker": "旁白",
      "content": "最后一个音落下，她合上琴盖，像是随口地说：「以后写不下去的时候，你可以再来听。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "bailing_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的长椅上，白伶抱着键盘，膝盖上摊着一张写满和弦的纸。她看见你，第一反应是把纸翻过去。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_hidden_45_02",
      "hiddenStoryId": "bailing_hidden_45"
    },
    "bailing_hidden_45_02": {
      "speaker": "白伶",
      "content": "别看。还没写完，而且……是写给你的。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说歌名就叫「偏爱」",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "bailing_hidden_45_03"
        },
        {
          "text": "说等她想好名字再听",
          "favorChange": {
            "bailing": 4
          },
          "nextNode": "bailing_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "bailing_hidden_45_03": {
      "speaker": "白伶",
      "content": "她愣了两秒，耳尖一下子红了：「你倒会省事。行，那就叫这个。反正……本来就是。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_hidden_45_05"
    },
    "bailing_hidden_45_04": {
      "speaker": "白伶",
      "content": "白伶松了口气，又把纸翻回来一点：「那你要等。我写歌很慢的，但答应你的不会赖。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_hidden_45_05"
    },
    "bailing_hidden_45_05": {
      "speaker": "旁白",
      "content": "她最终弹了一小段副歌，没唱词。最后一个和弦落下时，她小声说：「先听旋律。剩下的，等我准备好。」",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "bailing_20"
    },
    "bailing_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "bailing_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "bailing_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "bailing_20"
        }
      ]
    },
    "bailing_perfect_ending": {
      "speaker": "旁白",
      "content": "散场后的 livehouse 只剩一盏顶灯，白伶却重新抱起键盘，把你叫到舞台中央。她唱了一首从未公开的歌，唱到副歌时耳尖通红：「这首歌没有名字，因为我想等你来取。」灯灭之前，她把唯一的 demo 放进你手里，嘴硬地补了一句：「以后安可只唱给你，听见没有。」台下的椅子空着，可她的舞台第一次不再需要观众，只需要你。",
      "background": "assets/background/garden.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "bailing_perfect",
      "endingTitle": "偏爱是唯一安可"
    },
    "zhangbiao_hidden_25_01": {
      "speaker": "旁白",
      "content": "厨房的灯亮到很晚。张标坐在餐桌前，面前摊着一本记满口味偏好的笔记，自己的那一页却空着。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_hidden_25_02",
      "hiddenStoryId": "zhangbiao_hidden_25"
    },
    "zhangbiao_hidden_25_02": {
      "speaker": "张标",
      "content": "大家喜欢什么我都记得。轮到自己，反而不知道该怎么写。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，你记得他喜欢清淡的汤",
          "favorChange": {
            "zhangbiao": 6
          },
          "nextNode": "zhangbiao_hidden_25_03"
        },
        {
          "text": "拉他一起做一顿只属于他自己的饭",
          "favorChange": {
            "zhangbiao": 3
          },
          "nextNode": "zhangbiao_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_hidden_25_03": {
      "speaker": "张标",
      "content": "张标抬起头，愣了几秒才笑：「原来我也有被人记住的时候。」他把那一页翻到正面，认真写下「清淡的汤」。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_hidden_25_05"
    },
    "zhangbiao_hidden_25_04": {
      "speaker": "张标",
      "content": "他被你拉起来，嘴上说着浪费食材，手上却熟练地系好围裙。那顿饭很简单，他却吃了很久。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_hidden_25_05"
    },
    "zhangbiao_hidden_25_05": {
      "speaker": "旁白",
      "content": "收拾完厨房，他把笔记合上：「以后你来点菜，我来做。也算给我自己留一页。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "zhangbiao_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的灯下，张标摊开一张房屋平面图，手指在厨房和餐桌之间来回比划。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_hidden_45_02",
      "hiddenStoryId": "zhangbiao_hidden_45"
    },
    "zhangbiao_hidden_45_02": {
      "speaker": "张标",
      "content": "我想建一个房子，厨房要大一点，餐桌要能坐很多人。只是还没想好，留给你的是哪一间。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想看看有你的那个版本",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "zhangbiao_hidden_45_03"
        },
        {
          "text": "认真听他讲每个房间的用途",
          "favorChange": {
            "zhangbiao": 4
          },
          "nextNode": "zhangbiao_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "zhangbiao_hidden_45_03": {
      "speaker": "张标",
      "content": "张标的手指停住，抬头看你。他把图纸往你那边推了推：「那这间朝南的，留给你。采光好，早上不会被油烟吵醒。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_hidden_45_05"
    },
    "zhangbiao_hidden_45_04": {
      "speaker": "张标",
      "content": "他讲得很慢，从厨房讲到阳台，最后停在一间空着的房间：「这间我还没想好。等你想好了，告诉我。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_hidden_45_05"
    },
    "zhangbiao_hidden_45_05": {
      "speaker": "旁白",
      "content": "图纸被夜风吹得轻轻起伏。张标把它收好，认真地说：「等房子真的建起来，第一个请你来吃饭。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "zhangbiao_20"
    },
    "zhangbiao_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "zhangbiao_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "zhangbiao_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "zhangbiao_20"
        }
      ]
    },
    "zhangbiao_perfect_ending": {
      "speaker": "旁白",
      "content": "张标把最后一顿晚餐做成四菜一汤，桌角放着一本手写菜谱和一把系着红绳的钥匙。他解下围裙，第一次没有急着收拾厨房，而是认真地说：「菜谱里留了空白页，想和你一起写。以后三餐、四季、逢年过节，都让我来照顾你，好不好？」窗外的灯亮起来，像一桌永远不会散的晚饭。他把第一碗汤推到你面前，眼神比任何时候都笃定。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "zhangbiao_perfect",
      "endingTitle": "三餐四季都有你"
    },
    "wangpengxiang_hidden_25_01": {
      "speaker": "旁白",
      "content": "训练结束很久，王鹏翔还坐在花园长椅上，手里转着一颗篮球。夕阳把他的影子拉得很长。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_hidden_25_02",
      "hiddenStoryId": "wangpengxiang_hidden_25"
    },
    "wangpengxiang_hidden_25_02": {
      "speaker": "王鹏翔",
      "content": "今天最后一个球，如果我投进了，是不是就不一样了？",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "陪他复盘最后一球，说下一次会进",
          "favorChange": {
            "wangpengxiang": 6
          },
          "nextNode": "wangpengxiang_hidden_25_03"
        },
        {
          "text": "先把水递给他，告诉他先休息",
          "favorChange": {
            "wangpengxiang": 3
          },
          "nextNode": "wangpengxiang_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_hidden_25_03": {
      "speaker": "王鹏翔",
      "content": "他一边比划一边说，最后自己先笑了：「你这么认真听，我都不好意思一直丧着了。下次一定进。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_hidden_25_05"
    },
    "wangpengxiang_hidden_25_04": {
      "speaker": "王鹏翔",
      "content": "他接过水，沉默着喝了几口，肩膀慢慢松下来：「你说得对，球不会跑。明天再练。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_hidden_25_05"
    },
    "wangpengxiang_hidden_25_05": {
      "speaker": "旁白",
      "content": "夜色落下来，他站起来拍了拍裤子：「谢谢你没急着安慰我。走吧，回去吃饭。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "wangpengxiang_hidden_45_01": {
      "speaker": "旁白",
      "content": "阳台的栏杆上放着两张旧球票。王鹏翔拿起其中一张，票根已经有些发软。",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_hidden_45_02",
      "hiddenStoryId": "wangpengxiang_hidden_45"
    },
    "wangpengxiang_hidden_45_02": {
      "speaker": "王鹏翔",
      "content": "这是你第一次来看我比赛的那场。我一直留着。是不是有点傻？",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说以后每场都去",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "wangpengxiang_hidden_45_03"
        },
        {
          "text": "笑着把票收好，说这是好运",
          "favorChange": {
            "wangpengxiang": 4
          },
          "nextNode": "wangpengxiang_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "wangpengxiang_hidden_45_03": {
      "speaker": "王鹏翔",
      "content": "他眼睛一下亮起来，又努力装得镇定：「那我可记住了。第一排，别迟到。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_hidden_45_05"
    },
    "wangpengxiang_hidden_45_04": {
      "speaker": "王鹏翔",
      "content": "王鹏翔看着你把票放进手机壳后面，笑得露出虎牙：「行，那这就是我的幸运符。下一场一定要赢。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_hidden_45_05"
    },
    "wangpengxiang_hidden_45_05": {
      "speaker": "旁白",
      "content": "他把另一张票塞进你手里：「这张是下一场的。位置我挑过了，离球场最近。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "wangpengxiang_20"
    },
    "wangpengxiang_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "wangpengxiang_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "wangpengxiang_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "wangpengxiang_20"
        }
      ]
    },
    "wangpengxiang_perfect_ending": {
      "speaker": "旁白",
      "content": "最后一场比赛结束，王鹏翔穿过人群，把冠军奖杯塞进你怀里，又把一件印着你名字的球衣披到你肩上。他喘着气笑：「他们都说我是今天的关键先生，可我知道，是因为看台上有人一直在。」他郑重地牵起你的手：「下一场、下下场，还有以后每一场，你愿意一直坐我的第一排吗？」球场的灯还亮着，他眼里的光比奖杯更亮。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "wangpengxiang_perfect",
      "endingTitle": "冠军看台与你"
    },
    "lihonglin_hidden_25_01": {
      "speaker": "旁白",
      "content": "客厅角落，李泓霖对着电脑皱眉。屏幕上是一段对话程序，输入框里反复出现「今天天气不错」。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_hidden_25_02",
      "hiddenStoryId": "lihonglin_hidden_25"
    },
    "lihonglin_hidden_25_02": {
      "speaker": "李泓霖",
      "content": "我想让它学会安慰人，但它只会报天气。是不是很失败？",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "告诉他，聊天不需要算法",
          "favorChange": {
            "lihonglin": 6
          },
          "nextNode": "lihonglin_hidden_25_03"
        },
        {
          "text": "陪他一起测试，直到程序跑通",
          "favorChange": {
            "lihonglin": 3
          },
          "nextNode": "lihonglin_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "lihonglin_hidden_25_03": {
      "speaker": "李泓霖",
      "content": "他怔了一下，慢慢合上电脑：「不需要算法……那我现在说的话，算及格吗？」你点头，他耳根有点红。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "lihonglin_hidden_25_05"
    },
    "lihonglin_hidden_25_04": {
      "speaker": "李泓霖",
      "content": "你们改到很晚，程序终于回出一句「辛苦了」。李泓霖盯着屏幕，轻声说：「好像……真的有点用。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "lihonglin_hidden_25_05"
    },
    "lihonglin_hidden_25_05": {
      "speaker": "旁白",
      "content": "关机前，他把程序名字改成「和你聊天」。解释的时候，他没有看你，只说明天再继续改。",
      "background": "assets/background/living_room.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "lihonglin_hidden_45_01": {
      "speaker": "旁白",
      "content": "厨房里，李泓霖把一杯颜色很淡的饮料推到你面前。杯壁上贴着一张小小的标签，写着你的名字。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_hidden_45_02",
      "hiddenStoryId": "lihonglin_hidden_45"
    },
    "lihonglin_hidden_45_02": {
      "speaker": "李泓霖",
      "content": "我按你之前说过的口味调了三次。这次应该……不会太甜。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想每天喝到他调的这杯",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "lihonglin_hidden_45_03"
        },
        {
          "text": "认真问他自己的口味",
          "favorChange": {
            "lihonglin": 4
          },
          "nextNode": "lihonglin_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "lihonglin_hidden_45_03": {
      "speaker": "李泓霖",
      "content": "他握着杯子的手停了一下，随后低声说：「每天的话，我得把配方再优化一下。」耳朵却红了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lihonglin_hidden_45_05"
    },
    "lihonglin_hidden_45_04": {
      "speaker": "李泓霖",
      "content": "李泓霖想了想，说他其实喜欢很苦的咖啡。你把自己的杯子推过去让他尝，他喝了一口，笑了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lihonglin_hidden_45_05"
    },
    "lihonglin_hidden_45_05": {
      "speaker": "旁白",
      "content": "那杯饮料最后被你们分着喝完。他把标签撕下来，夹进笔记本：「配方存档。以后随时可以复现。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "lihonglin_20"
    },
    "lihonglin_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "lihonglin_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "lihonglin_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "lihonglin_20"
        }
      ]
    },
    "lihonglin_perfect_ending": {
      "speaker": "旁白",
      "content": "李泓霖把电脑转向你，屏幕上是运行了一整个夏天的程序。输入你的名字，画面里便亮起小屋的灯、厨房的热气、花园的晚风，还有每一天的晚安。他把代码最后一行留给你亲手按下运行键：「这个项目没有备份，也没有别人。我的未来只对你开源。」说完，他轻轻握住了你的手。屏幕上跳出一行小小的字：运行成功，余生继续。",
      "background": "assets/background/garden.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "lihonglin_perfect",
      "endingTitle": "只为你开源的未来"
    },
    "liangzhijie_hidden_25_01": {
      "speaker": "旁白",
      "content": "阳台上传来断断续续的吉他声。梁智杰坐在灯下，同一段旋律弹到一半就停下，谱纸上只写了几行。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_hidden_25_02",
      "hiddenStoryId": "liangzhijie_hidden_25"
    },
    "liangzhijie_hidden_25_02": {
      "speaker": "梁智杰",
      "content": "这首还没写完。我总觉得下一句应该有人接，但我不知道会是谁。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "轻声哼出下一句",
          "favorChange": {
            "liangzhijie": 6
          },
          "nextNode": "liangzhijie_hidden_25_03"
        },
        {
          "text": "安静听完，说已经很好听",
          "favorChange": {
            "liangzhijie": 3
          },
          "nextNode": "liangzhijie_hidden_25_04"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_hidden_25_03": {
      "speaker": "梁智杰",
      "content": "他抬眼看你，指尖跟着你的哼唱落下。旋律自然地接了下去，他笑了：「原来我等的下一句，是这个。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_hidden_25_05"
    },
    "liangzhijie_hidden_25_04": {
      "speaker": "梁智杰",
      "content": "他没有再弹，只把谱纸递给你看：「你说好听，那我就先不急着改。等哪天想明白了再写。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_hidden_25_05"
    },
    "liangzhijie_hidden_25_05": {
      "speaker": "旁白",
      "content": "夜风翻动谱纸，梁智杰把吉他靠回墙边：「下次写完，第一个弹给你听。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch2_01"
    },
    "liangzhijie_hidden_45_01": {
      "speaker": "旁白",
      "content": "花园的篝火还没点起来。梁智杰坐在台阶上，吉他盒开着，里面放着一张只写了一半的歌词。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_hidden_45_02",
      "hiddenStoryId": "liangzhijie_hidden_45"
    },
    "liangzhijie_hidden_45_02": {
      "speaker": "梁智杰",
      "content": "这首歌写的是一个人。但我怕写完以后，那个人会听见。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想成为歌里的那个人",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "liangzhijie_hidden_45_03"
        },
        {
          "text": "鼓励他先写完，再决定要不要唱",
          "favorChange": {
            "liangzhijie": 4
          },
          "nextNode": "liangzhijie_hidden_45_04"
        }
      ],
      "nextNode": null
    },
    "liangzhijie_hidden_45_03": {
      "speaker": "梁智杰",
      "content": "他看了你很久，最后低头笑了：「那你可能已经听见了。因为副歌第一句，就是你的名字。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_hidden_45_05"
    },
    "liangzhijie_hidden_45_04": {
      "speaker": "梁智杰",
      "content": "梁智杰点点头，把歌词收好：「你说得对。先写完，才对得起这段旋律。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_hidden_45_05"
    },
    "liangzhijie_hidden_45_05": {
      "speaker": "旁白",
      "content": "他抱起吉他，弹了那段已经写好的副歌。篝火还没亮，花园里却像先暖了起来。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "liangzhijie_20"
    },
    "liangzhijie_hidden_gate_45": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "liangzhijie_20",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "liangzhijie_hidden_45_01"
        },
        {
          "minFavor": 0,
          "nextNode": "liangzhijie_20"
        }
      ]
    },
    "liangzhijie_perfect_ending": {
      "speaker": "旁白",
      "content": "告别篝火燃到最亮时，梁智杰抱着吉他坐到你对面的木椅上。他把整个夏天写进一首歌，最后一句没有唱出来，只是看着你轻声说：「这首歌叫《偏爱轨迹》。谱子只写了一份，送给你。」火光里，他把手伸向你，像把往后的每一段旋律都交到你掌心。你握住他的手，篝火噼啪一声，像替你们把最后一个和弦补完。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isEnding": true,
      "endingType": "PERFECT",
      "endingId": "liangzhijie_perfect",
      "endingTitle": "写给你的最后一首"
    },
    "hidden_dispatch_25": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_01",
      "characterBranches": {
        "jiangling": "jiangling_hidden_25_01",
        "linwanhe": "linwanhe_hidden_25_01",
        "chuzhao": "chuzhao_hidden_25_01",
        "bailing": "bailing_hidden_25_01",
        "zhangbiao": "zhangbiao_hidden_25_01",
        "wangpengxiang": "wangpengxiang_hidden_25_01",
        "lihonglin": "lihonglin_hidden_25_01",
        "liangzhijie": "liangzhijie_hidden_25_01"
      }
    },
    "hidden_gate_25": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/living_room.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_01",
      "favorThresholdBranches": [
        {
          "minFavor": 25,
          "nextNode": "hidden_dispatch_25"
        },
        {
          "minFavor": 0,
          "nextNode": "ch2_01"
        }
      ]
    },
    "activity_living_room_jiangling_01": {
      "speaker": "旁白",
      "content": "傍晚的客厅只开了半排灯。江玲坐在沙发边，膝盖上摊着几页分镜稿，茶几上的热牛奶还冒着白气。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_jiangling_02"
    },
    "activity_living_room_jiangling_02": {
      "speaker": "江玲",
      "content": "来得正好。帮我看看这段镜头？我总觉得少了点人情味。",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真听她讲完，给出自己的镜头建议",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "activity_living_room_jiangling_03"
        },
        {
          "text": "说想先当她的第一个观众",
          "favorChange": {
            "jiangling": 2
          },
          "nextNode": "activity_living_room_jiangling_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_jiangling_03": {
      "speaker": "江玲",
      "content": "江玲把你的建议记在纸边，眼睛慢慢亮起来：「你好像总能看到我没说出口的那一层。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_jiangling_04": {
      "speaker": "江玲",
      "content": "她忍不住笑，把稿纸往你那边推了推：「行，那第一排就留给你。看完要给我真话。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_chuzhao_01": {
      "speaker": "旁白",
      "content": "楚昭把运动包丢在沙发旁，电视里循环播放着昨天的比赛。她盘腿坐在地毯上，眉头还没松开。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_chuzhao_02"
    },
    "activity_living_room_chuzhao_02": {
      "speaker": "楚昭",
      "content": "陪我复盘一下？最后一节我总觉得哪里不对。",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "坐下来陪她逐球分析",
          "favorChange": {
            "chuzhao": 5
          },
          "nextNode": "activity_living_room_chuzhao_03"
        },
        {
          "text": "先把水递给她，让她缓一缓",
          "favorChange": {
            "chuzhao": 2
          },
          "nextNode": "activity_living_room_chuzhao_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_chuzhao_03": {
      "speaker": "楚昭",
      "content": "你们把关键回合倒回去看了三遍，楚昭忽然拍了下腿：「对，就是这个空位！下次我一定能补上。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_chuzhao_04": {
      "speaker": "楚昭",
      "content": "她接过水愣了一下，随后笑了：「你怎么知道我现在最需要的是这个。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_bailing_01": {
      "speaker": "旁白",
      "content": "客厅角落，白伶抱着键盘，耳机只戴了一边。她看见你，先把食指竖在唇边，又拍了拍身边的地毯。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_bailing_02"
    },
    "activity_living_room_bailing_02": {
      "speaker": "白伶",
      "content": "别说话，先听这段。听完再告诉我好不好。",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "安静听完，认真说自己的感受",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "activity_living_room_bailing_03"
        },
        {
          "text": "故意跟着哼错一个音",
          "favorChange": {
            "bailing": 2
          },
          "nextNode": "activity_living_room_bailing_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_bailing_03": {
      "speaker": "白伶",
      "content": "最后一个音落下，白伶别开脸：「……算你有耳朵。这一段我改了很久。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_bailing_04": {
      "speaker": "白伶",
      "content": "她先是瞪你，随后没忍住笑出声：「你故意的吧？行，下次我偏要教到你会。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_jiangling_01": {
      "speaker": "旁白",
      "content": "厨房里飘着黄油和柠檬的香气。江玲戴着隔热手套，正把第一盘曲奇从烤箱里端出来。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_kitchen_jiangling_02"
    },
    "activity_kitchen_jiangling_02": {
      "speaker": "江玲",
      "content": "来得正好。第一盘刚出炉，你要不要负责试吃？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真尝一块，给出甜度建议",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "activity_kitchen_jiangling_03"
        },
        {
          "text": "趁她不注意偷吃第二块",
          "favorChange": {
            "jiangling": 2
          },
          "nextNode": "activity_kitchen_jiangling_04"
        }
      ],
      "nextNode": null
    },
    "activity_kitchen_jiangling_03": {
      "speaker": "江玲",
      "content": "江玲认真听完，拿起笔在配方旁记了一行：「下次少糖一点。你比烤箱更懂我的口味。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_jiangling_04": {
      "speaker": "江玲",
      "content": "她举着刮刀追了你半步，最后把整盘推到你面前：「算了，都给你。吃慢点。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_bailing_01": {
      "speaker": "旁白",
      "content": "厨房里，白伶正和咖啡机较劲。台面上摆着两只杯子，其中一只已经凉了。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_kitchen_bailing_02"
    },
    "activity_kitchen_bailing_02": {
      "speaker": "白伶",
      "content": "这机器又跟我作对。你来，我看看你能不能让它听话。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "帮她检查机器，一起把咖啡煮好",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "activity_kitchen_bailing_03"
        },
        {
          "text": "说想喝她手里那杯",
          "favorChange": {
            "bailing": 2
          },
          "nextNode": "activity_kitchen_bailing_04"
        }
      ],
      "nextNode": null
    },
    "activity_kitchen_bailing_03": {
      "speaker": "白伶",
      "content": "咖啡终于流出来时，白伶盯着杯子看了两秒，把第一杯推给你：「行，算你厉害。以后这事归你。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_bailing_04": {
      "speaker": "白伶",
      "content": "她低头看了看自己的杯子，耳尖有点红：「这杯已经凉了。等会儿重新给你煮一杯。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_linwanhe_01": {
      "speaker": "旁白",
      "content": "阳台的风很轻，林晚禾靠在栏杆边，耳机线垂在肩上。远处的城市刚刚亮起第一排灯。",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_balcony_linwanhe_02"
    },
    "activity_balcony_linwanhe_02": {
      "speaker": "林晚禾",
      "content": "今晚的风很适合听一首慢歌。你要一起吗？",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "和她分一只耳机，安静听完",
          "favorChange": {
            "linwanhe": 5
          },
          "nextNode": "activity_balcony_linwanhe_03"
        },
        {
          "text": "问她今晚想播什么",
          "favorChange": {
            "linwanhe": 2
          },
          "nextNode": "activity_balcony_linwanhe_04"
        }
      ],
      "nextNode": null
    },
    "activity_balcony_linwanhe_03": {
      "speaker": "林晚禾",
      "content": "歌播到一半，林晚禾轻声说：「这段我本来想留到节目里。现在觉得，先给你听更好。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_linwanhe_04": {
      "speaker": "林晚禾",
      "content": "她想了想，把耳机递给你：「你点吧。今晚的节目，只有你一个听众。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_bailing_01": {
      "speaker": "旁白",
      "content": "阳台上传来很轻的琴声。白伶坐在藤椅边，膝盖上放着键盘，脚边是一张写满和弦的纸。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_balcony_bailing_02"
    },
    "activity_balcony_bailing_02": {
      "speaker": "白伶",
      "content": "这段副歌，我还没给任何人听过。你是第一个。",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真听完，说想再听一遍",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "activity_balcony_bailing_03"
        },
        {
          "text": "问她歌名想好了吗",
          "favorChange": {
            "bailing": 2
          },
          "nextNode": "activity_balcony_bailing_04"
        }
      ],
      "nextNode": null
    },
    "activity_balcony_bailing_03": {
      "speaker": "白伶",
      "content": "白伶重新弹了一遍，这次没有停。最后一个音落下，她小声说：「再听一遍……也不是不行。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_bailing_04": {
      "speaker": "白伶",
      "content": "她看着那张纸，过了一会儿才说：「还没想好。等想好了，第一个告诉你。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_chuzhao_01": {
      "speaker": "旁白",
      "content": "花园里，楚昭刚跑完步，正沿着小路慢慢走。晚风把她的马尾吹得有些乱。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_chuzhao_02"
    },
    "activity_garden_chuzhao_02": {
      "speaker": "楚昭",
      "content": "来都来了，陪我走一圈？我今天不想一个人收尾。",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "陪她走完，听她说训练的事",
          "favorChange": {
            "chuzhao": 5
          },
          "nextNode": "activity_garden_chuzhao_03"
        },
        {
          "text": "递水给她，让她先休息",
          "favorChange": {
            "chuzhao": 2
          },
          "nextNode": "activity_garden_chuzhao_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_chuzhao_03": {
      "speaker": "楚昭",
      "content": "你们走到花园尽头，楚昭忽然放慢脚步：「有人在旁边，连累都不算什么了。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_chuzhao_04": {
      "speaker": "楚昭",
      "content": "她接过水，仰头喝了几口，然后朝你伸出手：「那陪我坐一会儿，也算休息。」",
      "background": "assets/background/garden.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_linwanhe_01": {
      "speaker": "旁白",
      "content": "花园的长椅上，林晚禾膝头摊着一本薄薄的诗集。夜风翻动书页，她伸手按住，抬头看见了你。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_linwanhe_02"
    },
    "activity_garden_linwanhe_02": {
      "speaker": "林晚禾",
      "content": "这一段我读了三遍，还是想读给你听。",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "坐下来，听她慢慢读完",
          "favorChange": {
            "linwanhe": 5
          },
          "nextNode": "activity_garden_linwanhe_03"
        },
        {
          "text": "问她为什么想到你",
          "favorChange": {
            "linwanhe": 2
          },
          "nextNode": "activity_garden_linwanhe_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_linwanhe_03": {
      "speaker": "林晚禾",
      "content": "她读完最后一句，没有立刻合上书，只轻声说：「你听的时候，这些字好像才真的有了声音。」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_linwanhe_04": {
      "speaker": "林晚禾",
      "content": "林晚禾把书往你那边推了推：「因为读到这一句的时候，我脑子里出现的是你。要听吗？」",
      "background": "assets/background/garden.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_jiangling_01": {
      "speaker": "旁白",
      "content": "夕阳落在花园的栅栏上，江玲举着相机，正对着一丛花反复调整角度。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_jiangling_02"
    },
    "activity_garden_jiangling_02": {
      "speaker": "江玲",
      "content": "别动，这个光正好。让我拍一张。",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "配合她，问她想要什么画面",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "activity_garden_jiangling_03"
        },
        {
          "text": "反过来举起手机拍她",
          "favorChange": {
            "jiangling": 2
          },
          "nextNode": "activity_garden_jiangling_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_jiangling_03": {
      "speaker": "江玲",
      "content": "江玲按下快门，低头看照片时笑了：「我想要的画面，好像已经拍到了。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_jiangling_04": {
      "speaker": "江玲",
      "content": "她愣了一下，随即抬手挡镜头，笑得很无奈：「别拍。……拍得好看也不行。」",
      "background": "assets/background/garden.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_zhangbiao_01": {
      "speaker": "旁白",
      "content": "傍晚的客厅里，张标把一张食材清单摊在茶几上，旁边放着几支不同颜色的笔。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_zhangbiao_02"
    },
    "activity_living_room_zhangbiao_02": {
      "speaker": "张标",
      "content": "今天想吃什么？现在说，还来得及。",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真点一道想吃的菜",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "activity_living_room_zhangbiao_03"
        },
        {
          "text": "说想吃他最拿手的那道",
          "favorChange": {
            "zhangbiao": 2
          },
          "nextNode": "activity_living_room_zhangbiao_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_zhangbiao_03": {
      "speaker": "张标",
      "content": "张标把菜名认真写下来，又在旁边标了一个小星号：「好。晚上做给你，第一次做也做。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_zhangbiao_04": {
      "speaker": "张标",
      "content": "他抬头看你，笑了：「你倒是会挑。行，那道菜我闭着眼都能做。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_wangpengxiang_01": {
      "speaker": "旁白",
      "content": "王鹏翔盘腿坐在客厅地毯上，电视里正放着一场旧球赛。他看见你，立刻朝旁边挪了挪。",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_wangpengxiang_02"
    },
    "activity_living_room_wangpengxiang_02": {
      "speaker": "王鹏翔",
      "content": "快来看，这个球我练了整整一周。是不是很帅？",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "坐下来陪他看完",
          "favorChange": {
            "wangpengxiang": 5
          },
          "nextNode": "activity_living_room_wangpengxiang_03"
        },
        {
          "text": "先问他最后进了没有",
          "favorChange": {
            "wangpengxiang": 2
          },
          "nextNode": "activity_living_room_wangpengxiang_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_wangpengxiang_03": {
      "speaker": "王鹏翔",
      "content": "球进的那一刻，王鹏翔比电视里还激动，转头冲你笑：「我就说我能行。你在旁边看着，我更来劲。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_wangpengxiang_04": {
      "speaker": "王鹏翔",
      "content": "他挠了挠头，有点不好意思：「进了。不过被你一问，我突然紧张了一下。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_liangzhijie_01": {
      "speaker": "旁白",
      "content": "客厅的落地灯下，梁智杰抱着吉他，正反复弹着一小段和弦。茶几上摊着一张只写了几个字的歌词。",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_living_room_liangzhijie_02"
    },
    "activity_living_room_liangzhijie_02": {
      "speaker": "梁智杰",
      "content": "这段和弦我总觉得少了点什么。你听听？",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真听完，说说自己的感觉",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "activity_living_room_liangzhijie_03"
        },
        {
          "text": "让他弹一段更轻的",
          "favorChange": {
            "liangzhijie": 2
          },
          "nextNode": "activity_living_room_liangzhijie_04"
        }
      ],
      "nextNode": null
    },
    "activity_living_room_liangzhijie_03": {
      "speaker": "梁智杰",
      "content": "梁智杰按着你的描述重新弹了一遍，忽然笑了：「原来我缺的是这个。你比我先听见了。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_living_room_liangzhijie_04": {
      "speaker": "梁智杰",
      "content": "他把节奏放慢，旋律变得很轻。弹完后看着你：「这样好多了。你是不是更喜欢这个版本？」",
      "background": "assets/background/living_room.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_zhangbiao_01": {
      "speaker": "旁白",
      "content": "厨房里，张标正端着锅铲试味，灶台上的汤冒着热气，围裙带子松松地系着。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_kitchen_zhangbiao_02"
    },
    "activity_kitchen_zhangbiao_02": {
      "speaker": "张标",
      "content": "来得正好，帮我尝一下咸淡。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真尝完，给出建议",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "activity_kitchen_zhangbiao_03"
        },
        {
          "text": "说想学这道菜",
          "favorChange": {
            "zhangbiao": 2
          },
          "nextNode": "activity_kitchen_zhangbiao_04"
        }
      ],
      "nextNode": null
    },
    "activity_kitchen_zhangbiao_03": {
      "speaker": "张标",
      "content": "张标依你的建议又加了一点水，重新尝过后点头：「可以了。你这舌头比我准。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_zhangbiao_04": {
      "speaker": "张标",
      "content": "他愣了一下，随后把锅铲递到你手里：「行，我教你。先从最简单的开始，别烫到。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_lihonglin_01": {
      "speaker": "旁白",
      "content": "厨房里，李泓霖正对着咖啡机的参数面板，手边放着一本记满数据的便签。",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_kitchen_lihonglin_02"
    },
    "activity_kitchen_lihonglin_02": {
      "speaker": "李泓霖",
      "content": "这个参数组合应该能更接近你喜欢的味道。要试试吗？",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "陪他一起测试，直到调出满意的味道",
          "favorChange": {
            "lihonglin": 5
          },
          "nextNode": "activity_kitchen_lihonglin_03"
        },
        {
          "text": "说其实更想喝他惯常那杯",
          "favorChange": {
            "lihonglin": 2
          },
          "nextNode": "activity_kitchen_lihonglin_04"
        }
      ],
      "nextNode": null
    },
    "activity_kitchen_lihonglin_03": {
      "speaker": "李泓霖",
      "content": "最后一杯终于对味，李泓霖看着你的表情，轻轻松了口气：「看来我的数据没白记。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_kitchen_lihonglin_04": {
      "speaker": "李泓霖",
      "content": "他停下操作，看了你两秒，随后换了豆子：「那这杯我来。你喜欢的，我其实也记得。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_lihonglin_01": {
      "speaker": "旁白",
      "content": "阳台上，李泓霖坐在藤椅里，膝盖上放着电脑，屏幕的微光映在他脸上。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_balcony_lihonglin_02"
    },
    "activity_balcony_lihonglin_02": {
      "speaker": "李泓霖",
      "content": "我在想，如果把今天的晚风写进程序，会是什么样。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "陪他一起想一个答案",
          "favorChange": {
            "lihonglin": 5
          },
          "nextNode": "activity_balcony_lihonglin_03"
        },
        {
          "text": "说晚风不用写进程序",
          "favorChange": {
            "lihonglin": 2
          },
          "nextNode": "activity_balcony_lihonglin_04"
        }
      ],
      "nextNode": null
    },
    "activity_balcony_lihonglin_03": {
      "speaker": "李泓霖",
      "content": "他想了一会儿，在屏幕上敲下一行注释：「晚风暂存，等一个人来读。」然后若无其事地合上电脑。",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_lihonglin_04": {
      "speaker": "李泓霖",
      "content": "李泓霖看了你一眼，慢慢点头：「也是。有些东西，留在当下就够了。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_liangzhijie_01": {
      "speaker": "旁白",
      "content": "阳台的灯串亮着，梁智杰抱着吉他坐在藤椅边，脚边是一小叠手写谱。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_balcony_liangzhijie_02"
    },
    "activity_balcony_liangzhijie_02": {
      "speaker": "梁智杰",
      "content": "今晚的旋律，想第一个弹给你听。",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "安静听完，说很好听",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "activity_balcony_liangzhijie_03"
        },
        {
          "text": "问他这首歌叫什么",
          "favorChange": {
            "liangzhijie": 2
          },
          "nextNode": "activity_balcony_liangzhijie_04"
        }
      ],
      "nextNode": null
    },
    "activity_balcony_liangzhijie_03": {
      "speaker": "梁智杰",
      "content": "最后一个音落下，梁智杰没有立刻收手，只轻声说：「你觉得好听，那就够了。」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_balcony_liangzhijie_04": {
      "speaker": "梁智杰",
      "content": "他看着谱纸笑了笑：「还没定。要不……你帮我取一个？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_wangpengxiang_01": {
      "speaker": "旁白",
      "content": "花园的空地上，王鹏翔拍着篮球，看见你便抬了抬下巴，把球抛过来。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_wangpengxiang_02"
    },
    "activity_garden_wangpengxiang_02": {
      "speaker": "王鹏翔",
      "content": "来，教你一个投篮的小技巧。学会了算你厉害。",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真跟他学，试着投进",
          "favorChange": {
            "wangpengxiang": 5
          },
          "nextNode": "activity_garden_wangpengxiang_03"
        },
        {
          "text": "故意投偏，让他手把手教",
          "favorChange": {
            "wangpengxiang": 2
          },
          "nextNode": "activity_garden_wangpengxiang_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_wangpengxiang_03": {
      "speaker": "王鹏翔",
      "content": "球擦着篮板落进网里，王鹏翔比你还高兴，跑过来和你击掌：「看吧，我就说你能行！」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_wangpengxiang_04": {
      "speaker": "王鹏翔",
      "content": "他从身后握住你的手腕，带着你把球投出去。进球后立刻松开，耳朵有点红：「……这次算我的。」",
      "background": "assets/background/garden.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_liangzhijie_01": {
      "speaker": "旁白",
      "content": "花园的小路上，梁智杰慢慢走着，手里拿着一支笔和一张折起来的纸。",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_liangzhijie_02"
    },
    "activity_garden_liangzhijie_02": {
      "speaker": "梁智杰",
      "content": "花园里很适合写歌。你要不要给我一个词？",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "认真想一个词给他",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "activity_garden_liangzhijie_03"
        },
        {
          "text": "说就用他的名字",
          "favorChange": {
            "liangzhijie": 2
          },
          "nextNode": "activity_garden_liangzhijie_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_liangzhijie_03": {
      "speaker": "梁智杰",
      "content": "他把那个词写在纸上，念了两遍，笑着说：「好，就把它写进副歌。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_liangzhijie_04": {
      "speaker": "梁智杰",
      "content": "梁智杰愣了一下，随后低头笑：「用我的名字？那这首歌，可能就只唱给你一个人了。」",
      "background": "assets/background/garden.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_zhangbiao_01": {
      "speaker": "旁白",
      "content": "花园的角落，张标蹲在花坛边，正认真看着一株刚冒头的香草。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "activity_garden_zhangbiao_02"
    },
    "activity_garden_zhangbiao_02": {
      "speaker": "张标",
      "content": "我在想，这里种点香草应该不错。以后做菜就能现摘。",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "陪他一起规划这片小菜园",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "activity_garden_zhangbiao_03"
        },
        {
          "text": "说想以后来帮他浇水",
          "favorChange": {
            "zhangbiao": 2
          },
          "nextNode": "activity_garden_zhangbiao_04"
        }
      ],
      "nextNode": null
    },
    "activity_garden_zhangbiao_03": {
      "speaker": "张标",
      "content": "张标听得很认真，还在地上画了个简单的分区：「行。这块归你，想种什么都告诉我。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "activity_garden_zhangbiao_04": {
      "speaker": "张标",
      "content": "他抬头看你，眼神很稳：「那你得常来。浇水这事，我可不会替你记。」",
      "background": "assets/background/garden.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isActivityEnd": true
    },
    "ch1_dinner_group_01": {
      "speaker": "旁白",
      "content": "第一顿饭的热气把四个人的性格照得很清楚：{target1}在灶前掌控火候，{target2}默默把每个人的杯子摆好，{target3}负责把沉默填满，{target4}不太说话，却总在别人需要时递上东西。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "ch1_20"
    },
    "ch1_dinner_group_02": {
      "speaker": "旁白",
      "content": "晚餐接近尾声，最后一道甜点上桌。四个人的目光都落在你身上，这一次，你想怎么分？",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "把甜点分成四份，先递给忙了一晚的{target1}和一直打下手的{target2}",
          "favorChange": {
            "{target1}": 5,
            "{target2}": 5,
            "{target4}": 2
          },
          "nextNode": "ch1_dinner_group_02_a"
        },
        {
          "text": "把最后一块留给刚才被冷落的{target4}，再给{target3}倒一杯饮料",
          "favorChange": {
            "{target4}": 6,
            "{target3}": 4,
            "{target1}": 0
          },
          "nextNode": "ch1_dinner_group_02_b"
        },
        {
          "text": "提议大家一起干杯，把剩下的时间留给聊天",
          "favorChange": {
            "{target1}": 3,
            "{target2}": 3,
            "{target3}": 3,
            "{target4}": 3
          },
          "nextNode": "ch1_dinner_group_02_c"
        }
      ],
      "nextNode": null
    },
    "ch1_dinner_group_02_a": {
      "speaker": "{target1}",
      "content": "第一块甜点……你怎么知道我想先给谁？{target2}在旁边轻轻笑了一下，把自己那块也推近了一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_24"
    },
    "ch1_dinner_group_02_b": {
      "speaker": "{target4}",
      "content": "给我的？那我明天把花园最好的位置留给你。{target3}立刻举手：「那我呢？」{target4}难得笑了：「你负责带零食。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_24"
    },
    "ch1_dinner_group_02_c": {
      "speaker": "{target3}",
      "content": "干杯！今晚谁都不许先走。{target1}举杯，{target2}把最后一盘水果推到桌子中央，{target4}安静地碰了碰你的杯子。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "ch1_24"
    },
    "group_truth_01": {
      "speaker": "旁白",
      "content": "厨房的水声还没停，客厅里忽然传来{target3}的起哄声：「别收拾了！难得大家都在，今晚玩真心话大冒险！」于是四个人围坐到客厅地毯上，茶几被清空，只留下一盏暖灯。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": "group_truth_02"
    },
    "group_truth_02": {
      "speaker": "旁白",
      "content": "第一轮，瓶口慢悠悠地转向你。{target3}已经把问题卡举到半空：「选真心话，还是大冒险？」",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "选真心话：说出对小屋的第一印象",
          "favorChange": {
            "{target1}": 3,
            "{target2}": 2,
            "{target3}": 0,
            "{target4}": 0
          },
          "nextNode": "group_truth_03a"
        },
        {
          "text": "选大冒险：给左手边的人一个拥抱",
          "favorChange": {
            "{target3}": 4,
            "{target4}": 2,
            "{target1}": 0,
            "{target2}": 0
          },
          "nextNode": "group_truth_03b"
        },
        {
          "text": "把问题抛给全场：谁的反差最大",
          "favorChange": {
            "{target1}": -1,
            "{target3}": 3,
            "{target4}": 2
          },
          "nextNode": "group_truth_03c"
        }
      ],
      "nextNode": null
    },
    "group_truth_03a": {
      "speaker": "{target1}",
      "content": "第一印象啊……大概是有人一进门就问我需不需要帮忙。那一刻我就觉得，这一个月应该不会太安静。{target2}轻轻点头，像是把这句话记了下来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_04"
    },
    "group_truth_03b": {
      "speaker": "{target3}",
      "content": "抱一下怎么了！来，别躲——{target3}大大方方地张开手，{target4}被抱得整个人都僵住了，耳尖慢慢红起来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_04"
    },
    "group_truth_03c": {
      "speaker": "{target3}",
      "content": "反差最大？当然是{target1}！看着最稳，其实昨晚为了那道菜试了三遍味道。{target1}咳了一声：「我只是不想浪费食材。」{target4}低头笑了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_04"
    },
    "group_truth_04": {
      "speaker": "{target2}",
      "content": "第二轮。抽到最小牌的人问，其他人只能回答，不许反问。{target2}把问题卡推到你面前。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "group_truth_05"
    },
    "group_truth_05": {
      "speaker": "旁白",
      "content": "卡片上的问题很多，你只能选一个问出口。你想问——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "问{target1}：最想和谁一起做饭？",
          "favorChange": {
            "{target1}": 5,
            "{target2}": 2,
            "{target3}": 0,
            "{target4}": 0
          },
          "nextNode": "group_truth_06a"
        },
        {
          "text": "问{target2}：最近一次心动是什么时候？",
          "favorChange": {
            "{target2}": 5,
            "{target3}": 2,
            "{target1}": 0,
            "{target4}": 0
          },
          "nextNode": "group_truth_06b"
        },
        {
          "text": "问{target3}：有没有偷偷哭过？",
          "favorChange": {
            "{target3}": 4,
            "{target4}": 2,
            "{target1}": -1,
            "{target2}": 0
          },
          "nextNode": "group_truth_06c"
        }
      ],
      "nextNode": null
    },
    "group_truth_06a": {
      "speaker": "{target1}",
      "content": "最想和谁一起做饭？……那个总在厨房门口探头的人。{target2}原本在喝水，闻言把杯子放慢了半拍。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_07"
    },
    "group_truth_06b": {
      "speaker": "{target2}",
      "content": "最近一次心动……是有人记得我不喝冰的。就那一瞬间。{target3}立刻凑近：「谁啊谁啊？」{target2}把卡片盖回桌上，不说了。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "group_truth_07"
    },
    "group_truth_06c": {
      "speaker": "{target3}",
      "content": "偷偷哭过啊……看老电影会。你们谁敢说出去——{target4}默默递过去一张纸巾，{target1}没忍住笑了一声，被{target3}瞪了回去。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "sad",
      "options": null,
      "nextNode": "group_truth_07"
    },
    "group_truth_07": {
      "speaker": "{target4}",
      "content": "最后一轮。{target4}抽到了鬼牌，难得没有推辞，只把牌扣在膝盖上：「问吧。别太过分。」",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "group_truth_08"
    },
    "group_truth_08": {
      "speaker": "旁白",
      "content": "客厅忽然安静下来，连{target3}都没有起哄。最后一轮，你提议——",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "让{target4}选真心话：说一个只有自己知道的小秘密",
          "favorChange": {
            "{target4}": 5,
            "{target1}": 2,
            "{target2}": 2,
            "{target3}": 0
          },
          "nextNode": "group_truth_09a"
        },
        {
          "text": "让{target4}选大冒险：对在场最在意的人说一句真心话",
          "favorChange": {
            "{target4}": 5,
            "{target1}": -1,
            "{target2}": 0,
            "{target3}": 0
          },
          "nextNode": "group_truth_09b"
        },
        {
          "text": "把最后一轮改成全员夸夸，每个人说一个别人的小细节",
          "favorChange": {
            "{target1}": 3,
            "{target2}": 3,
            "{target3}": 3,
            "{target4}": 0
          },
          "nextNode": "group_truth_09c"
        }
      ],
      "nextNode": null
    },
    "group_truth_09a": {
      "speaker": "{target4}",
      "content": "我其实有点怕安静。每次大家都在客厅，我才睡得着。所以……今晚这样挺好的。{target1}把音量调低了一点，{target2}把毯子往{target4}那边推了推。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "group_truth_10"
    },
    "group_truth_09b": {
      "speaker": "{target4}",
      "content": "{target4}看了你很久，最后说：「今天这局，我最想坐你旁边。」{target1}低头整理卡片，{target3}吹了声口哨，客厅一下子热了起来。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_10"
    },
    "group_truth_09c": {
      "speaker": "{target3}",
      "content": "那我先来！{target1}虽然嘴硬，但每次都会多做一份早餐；{target2}看起来冷，其实记得所有人不吃什么；{target4}……{target4}今天笑得最多。被点到的人都没反驳。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": null,
      "nextNode": "group_truth_10"
    },
    "group_truth_10": {
      "speaker": "旁白",
      "content": "游戏散场，客厅的灯还亮着。有人去倒水，有人收拾卡片，谁都没提刚才那些真心话。但空气里，好像有什么悄悄靠近了一点。",
      "background": "assets/background/living_room.png",
      "characters": [
        "{target1}",
        "{target2}",
        "{target3}",
        "{target4}"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": null,
      "nextNode": null,
      "isGroupEnd": true
    },
    "hidden_low_gate": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/kitchen.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_11",
      "favorThresholdBranches": [
        {
          "minFavor": 25,
          "nextNode": "hidden_low_dispatch"
        },
        {
          "minFavor": 0,
          "nextNode": "ch2_11"
        }
      ]
    },
    "hidden_low_dispatch": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/kitchen.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_11",
      "characterBranches": {
        "jiangling": "jiangling_hidden_01",
        "linwanhe": "linwanhe_hidden_01",
        "chuzhao": "chuzhao_hidden_01",
        "bailing": "bailing_hidden_01",
        "zhangbiao": "zhangbiao_hidden_01",
        "wangpengxiang": "wangpengxiang_hidden_01",
        "lihonglin": "lihonglin_hidden_01",
        "liangzhijie": "liangzhijie_hidden_01"
      }
    },
    "hidden_high_gate": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/balcony.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_22",
      "favorThresholdBranches": [
        {
          "minFavor": 45,
          "nextNode": "hidden_high_dispatch"
        },
        {
          "minFavor": 0,
          "nextNode": "ch2_22"
        }
      ]
    },
    "hidden_high_dispatch": {
      "speaker": "系统",
      "content": "",
      "background": "assets/background/balcony.png",
      "characters": [],
      "speakerPosition": "right",
      "expression": "normal",
      "options": null,
      "nextNode": "ch2_22",
      "characterBranches": {
        "jiangling": "jiangling_hidden_02",
        "linwanhe": "linwanhe_hidden_02",
        "chuzhao": "chuzhao_hidden_02",
        "bailing": "bailing_hidden_02",
        "zhangbiao": "zhangbiao_hidden_02",
        "wangpengxiang": "wangpengxiang_hidden_02",
        "lihonglin": "lihonglin_hidden_02",
        "liangzhijie": "liangzhijie_hidden_02"
      }
    },
    "jiangling_hidden_01": {
      "speaker": "江玲",
      "content": "（晚餐后的厨房里，江玲把剪辑用的平板扣在桌上，锅里的粥正冒着热气）「正好，帮我尝一下咸淡。我一边剪片一边煮，可能手抖了。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "认真尝一口，说味道刚好",
          "favorChange": {
            "jiangling": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "说有点淡，接过盐罐帮她调味",
          "favorChange": {
            "jiangling": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "jiangling_hidden_01"
    },
    "linwanhe_hidden_01": {
      "speaker": "林晚禾",
      "content": "（你走进厨房时，林晚禾正在水池边洗一篮青提，旁边的书翻到一半）「……要帮忙吗？不用的话，也可以坐这儿看书。只是厨房有点吵。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "留下来帮她把青提一颗颗擦干",
          "favorChange": {
            "linwanhe": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "拿起她看到一半的书，安静坐在旁边",
          "favorChange": {
            "linwanhe": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "linwanhe_hidden_01"
    },
    "chuzhao_hidden_01": {
      "speaker": "楚昭",
      "content": "（楚昭刚训练完，头发还湿着，正往榨汁机里丢香蕉）「来得正好，帮我按住这个盖子，它老弹。你也来一杯？运动完补点糖。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "smile",
      "options": [
        {
          "text": "帮她按住盖子，说要多加一根香蕉",
          "favorChange": {
            "chuzhao": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "接过杯子先尝一口，说味道不错",
          "favorChange": {
            "chuzhao": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "chuzhao_hidden_01"
    },
    "bailing_hidden_01": {
      "speaker": "白伶",
      "content": "（白伶踮脚够着高处的糖罐，围裙上沾了一点面粉）「你来得正好！帮我扶一下凳子好不好？我想做个小蛋糕，奶油又打多了。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "扶稳凳子，让她顺利拿到糖罐",
          "favorChange": {
            "bailing": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "接过打蛋器，替她把奶油打发",
          "favorChange": {
            "bailing": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "bailing_hidden_01"
    },
    "zhangbiao_hidden_01": {
      "speaker": "张标",
      "content": "（张标蹲在橱柜前，手里拿着螺丝刀，柜门歪向一边）「铰链松了。帮我扶一下门，别让它突然掉下来。很快就好。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真扶住柜门，等他修完",
          "favorChange": {
            "zhangbiao": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "蹲下来给他递工具，问要不要换新的",
          "favorChange": {
            "zhangbiao": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "zhangbiao_hidden_01"
    },
    "wangpengxiang_hidden_01": {
      "speaker": "王鹏翔",
      "content": "（王鹏翔刚洗完澡，头发还滴着水，正把鸡胸肉和米饭装进便当盒）「训练完饿得能吃一头牛。你来得正好，帮我尝尝这个酱够不够味？」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "尝一口，说味道刚好，顺便夸他手艺",
          "favorChange": {
            "wangpengxiang": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "说太淡了，拿起酱瓶又给他加了一勺",
          "favorChange": {
            "wangpengxiang": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "wangpengxiang_hidden_01"
    },
    "lihonglin_hidden_01": {
      "speaker": "李泓霖",
      "content": "（李泓霖站在咖啡机前，电脑屏幕上的程序还在编译。他递来一只空杯）「帮我试一下。新调的豆子，可能有点苦。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "认真喝一口，说苦但有回甘",
          "favorChange": {
            "lihonglin": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "说太苦了，问他能不能加一点奶",
          "favorChange": {
            "lihonglin": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "lihonglin_hidden_01"
    },
    "liangzhijie_hidden_01": {
      "speaker": "梁智杰",
      "content": "（梁智杰坐在厨房吧台边，怀里抱着吉他，锅里煮着简单的面。他轻轻拨了一段旋律）「帮我听听，这段像不像深夜的厨房？我总觉得差一点烟火气。」",
      "background": "assets/background/kitchen.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "smile",
      "options": [
        {
          "text": "说像，尤其是面汤沸腾的声音",
          "favorChange": {
            "liangzhijie": 6
          },
          "nextNode": "ch2_11"
        },
        {
          "text": "建议他把锅盖的轻响也写进去",
          "favorChange": {
            "liangzhijie": 4
          },
          "nextNode": "ch2_11"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "liangzhijie_hidden_01"
    },
    "jiangling_hidden_02": {
      "speaker": "江玲",
      "content": "（阳台夜聊散场后，江玲靠在栏杆上，手里转着一枚旧场记牌）「我以前做过一档校园综艺，第一期就搞砸了。那天之后，我差点把编导梦收起来。」她看向你，「你会不会觉得，我太固执了？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "jiangling"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "说正是因为固执，她才会走到今天",
          "favorChange": {
            "jiangling": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说固执也可以，但累的时候可以靠一下别人",
          "favorChange": {
            "jiangling": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "jiangling_hidden_02"
    },
    "linwanhe_hidden_02": {
      "speaker": "林晚禾",
      "content": "（阳台夜聊散场后，林晚禾把手机屏幕扣在膝上，过了很久才开口）「我写了一些东西，从来没给别人看过。太直白了，不像我。」她抬眼看你，「如果我给你看，你会不会觉得……我和平时不一样？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "linwanhe"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想看她真正的样子",
          "favorChange": {
            "linwanhe": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说等她准备好再看，不着急",
          "favorChange": {
            "linwanhe": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "linwanhe_hidden_02"
    },
    "chuzhao_hidden_02": {
      "speaker": "楚昭",
      "content": "（阳台夜聊散场后，楚昭抱着膝盖坐在台阶上，没了平时的咋呼）「其实我最怕的不是输。是拼尽全力，还是没人记得我打过那场球。」她偏过头，「这话是不是挺矫情的？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "chuzhao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "说她在场上拼的样子，很难让人忘记",
          "favorChange": {
            "chuzhao": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说不矫情，谁都会有害怕的时候",
          "favorChange": {
            "chuzhao": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "chuzhao_hidden_02"
    },
    "bailing_hidden_02": {
      "speaker": "白伶",
      "content": "（阳台夜聊散场后，白伶抱着靠垫，声音比平时轻）「我特别怕安静。一安静下来，我就会想，是不是大家不需要我了。」她低头抠着靠垫边缘，「所以我总说很多话。你会不会觉得我很吵？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "bailing"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说她的声音让小屋变得很热闹",
          "favorChange": {
            "bailing": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说安静也没关系，你可以陪她坐着",
          "favorChange": {
            "bailing": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "bailing_hidden_02"
    },
    "zhangbiao_hidden_02": {
      "speaker": "张标",
      "content": "（阳台夜聊散场后，张标把一杯热水放到你手边，沉默了一会儿）「我学建筑，是因为小时候总搬家。我一直想有个不用搬走的家。」他自嘲地笑了一下，「是不是挺没出息的理由？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "zhangbiao"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "说这是很温柔的理由",
          "favorChange": {
            "zhangbiao": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说以后他可以亲手建一个自己的家",
          "favorChange": {
            "zhangbiao": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "zhangbiao_hidden_02"
    },
    "wangpengxiang_hidden_02": {
      "speaker": "王鹏翔",
      "content": "（阳台夜聊散场后，王鹏翔手里转着篮球，转得很慢）「最后那场比赛，我其实怕得要命。怕投不进，怕拖累全队。」他停下来看你，「平时我总笑，是不是看不出来？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "wangpengxiang"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说看得出来，只是他藏得很好",
          "favorChange": {
            "wangpengxiang": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说队长也可以害怕，队友会接住他",
          "favorChange": {
            "wangpengxiang": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "wangpengxiang_hidden_02"
    },
    "lihonglin_hidden_02": {
      "speaker": "李泓霖",
      "content": "（阳台夜聊散场后，李泓霖合上电脑，望着远处）「有些话我说不出口，就会写成程序。阳台这个文件夹里，全是没发出去的消息。」他停了一下，「是不是很奇怪？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "lihonglin"
      ],
      "speakerPosition": "left",
      "expression": "normal",
      "options": [
        {
          "text": "说不奇怪，想看看其中一条",
          "favorChange": {
            "lihonglin": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说以后可以直接告诉他，不用只写进程序",
          "favorChange": {
            "lihonglin": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "lihonglin_hidden_02"
    },
    "liangzhijie_hidden_02": {
      "speaker": "梁智杰",
      "content": "（阳台夜聊散场后，梁智杰抱着吉他，指尖停在弦上）「我写过一首歌，送给一个很重要的人。后来那个人走了，歌就一直没写完。」他抬眼看你，「你想听未完成的那段吗？」",
      "background": "assets/background/balcony.png",
      "characters": [
        "liangzhijie"
      ],
      "speakerPosition": "right",
      "expression": "normal",
      "options": [
        {
          "text": "说想听，未完成也没关系",
          "favorChange": {
            "liangzhijie": 8
          },
          "nextNode": "ch2_22"
        },
        {
          "text": "说等他真正想弹的时候再听",
          "favorChange": {
            "liangzhijie": 5
          },
          "nextNode": "ch2_22"
        }
      ],
      "nextNode": null,
      "hiddenStoryId": "liangzhijie_hidden_02"
    }
  },
  "startNode": "ch1_01"
};

  let story = FALLBACK_STORY;
  let typeTimer = null;

  let backgroundLayers = [];
  let activeBackgroundIndex = 0;
  let lastBackgroundSignature = '';
  let backgroundInitialized = false;
  let characterLayers = [];
  let activeCharacterLayerIndex = 0;
  let lastCharacterSignature = '';
  let spawnedCharacterIds = new Set();
  let dialogueResizeObserver = null;

  const state = {
    nodeId: null,           // 当前剧情节点
    isTyping: false,        // 是否正在逐字输出
    fullText: '',           // 当前节点完整文本
    characters: [],         // 按字符拆分后的文本
    visibleCount: 0,        // 已显示字符数
    metCharacters: new Set(), // 本次游玩中已经登场的攻略角色 id
    hiddenStories: new Set(), // 本次游玩已触发的角色隐藏剧情 id
    favorTransitioning: false, // 偏爱确认动画播放中
    endingActive: false,       // 结局展示层是否正在显示
    dateMode: false,           // 是否正在播放约会专属剧情
    dateReturnNodeId: null,    // 约会结束后返回的主线节点
    dateSceneId: null,         // 当前约会场景
    activityMode: false,       // 是否正在播放自由活动互动
    activityReturnNodeId: null,// 自由活动结束后返回的主线节点
    activitySceneId: null,     // 当前自由活动场景
    groupMode: false,          // 是否正在播放集体互动剧情
    groupReturnNodeId: null,   // 集体剧情结束后返回的主线节点
    groupEventId: null         // 当前集体事件 id
  };

  const dom = {
    scene: null,
    sceneLabel: null,
    name: null,
    speaker: null,
    firstMeetTag: null,
    text: null,
    content: null,
    dialogueBox: null,
    options: null,
    favorStage: null,
    favorTitle: null,
    favorDesc: null,
    favorNote: null,
    favorCards: null,
    favorConfirm: null,
    favorConfirmTitle: null,
    favorConfirmName: null,
    endingStage: null,
    endingStageType: null,
    endingStageTitle: null,
    endingStageDesc: null,
    dialogueAvatar: null,
    dialogueAvatarImg: null,
    sceneBgA: null,
    sceneBgB: null,
    characterLayerA: null,
    characterLayerB: null
  };

  /* ==================== 初始化 ==================== */
  function cacheDom() {
    dom.scene = document.getElementById('gameScene');
    dom.sceneLabel = document.getElementById('sceneLabel');
    dom.name = document.getElementById('dialogueName');
    dom.speaker = document.getElementById('dialogueSpeaker');
    dom.firstMeetTag = document.getElementById('firstMeetTag');
    dom.text = document.getElementById('dialogueText');
    dom.content = document.getElementById('dialogueContent');
    dom.dialogueBox = document.getElementById('dialogueBox');
    dom.options = document.getElementById('dialogueOptions');
    dom.favorStage = document.getElementById('favorStage');
    dom.favorTitle = document.getElementById('favorTitle');
    dom.favorDesc = document.getElementById('favorDesc');
    dom.favorNote = document.getElementById('favorNote');
    dom.favorCards = document.getElementById('favorCards');
    dom.favorConfirm = document.getElementById('favorConfirm');
    dom.favorConfirmTitle = document.getElementById('favorConfirmTitle');
    dom.favorConfirmName = document.getElementById('favorConfirmName');
    dom.endingStage = document.getElementById('endingStage');
    dom.endingStageType = document.getElementById('endingStageType');
    dom.endingStageTitle = document.getElementById('endingStageTitle');
    dom.endingStageDesc = document.getElementById('endingStageDesc');
    dom.dialogueAvatar = document.getElementById('dialogueAvatar');
    dom.dialogueAvatarImg = document.getElementById('dialogueAvatarImg');
    dom.sceneBgA = document.getElementById('sceneBgA');
    dom.sceneBgB = document.getElementById('sceneBgB');
    dom.characterLayerA = document.getElementById('characterLayerA');
    dom.characterLayerB = document.getElementById('characterLayerB');

    backgroundLayers = [dom.sceneBgA, dom.sceneBgB].filter(Boolean);
    characterLayers = [dom.characterLayerA, dom.characterLayerB].filter(Boolean);

    if (window.ResizeObserver && dom.dialogueBox) {
      dialogueResizeObserver = new ResizeObserver(function () {
        window.requestAnimationFrame(updateCharacterLayout);
      });
      dialogueResizeObserver.observe(dom.dialogueBox);
    }
    window.addEventListener('resize', updateCharacterLayout);
  }

  async function init() {
    const data = await AppUtils.fetchJSON('data/story.json', FALLBACK_STORY);

    if (data && data.nodes && typeof data.nodes === 'object') {
      story = data;
      if (!story.startNode) {
        story.startNode = Object.keys(story.nodes)[0];
      }
    }
  }

  /* ==================== 数据与文本解析 ==================== */
  function getNode(nodeId) {
    if (!nodeId || !story.nodes) return null;
    return story.nodes[nodeId] || null;
  }

  function getStartNodeId() {
    if (story.startNode) return story.startNode;
    return story.nodes ? Object.keys(story.nodes)[0] : null;
  }

  /**
   * 替换文本占位符
   * @param {string} text
   * @returns {string}
   */
  function replacePlaceholders(text) {
    let result = String(text == null ? '' : text);

    result = result.split('{playerName}').join(playerName || '你');

    // target1-target4 按玩家性别对应的 currentTargetList 顺序解析
    result = result.replace(/\{target([1-4])\}/g, function (match, index) {
      const character = currentTargetList[Number(index) - 1];
      return character && character.name ? character.name : '心动嘉宾';
    });

    return result;
  }

  /**
   * 将节点的 speaker 转为展示文本
   * “你” → 玩家姓名；target 占位符 → 对应角色姓名
   */
  function resolveSpeaker(rawSpeaker) {
    const raw = rawSpeaker == null ? '旁白' : String(rawSpeaker);
    if (raw === '你') return playerName || '你';
    return replacePlaceholders(raw);
  }

  /**
   * 获取当前说话角色（旁白 / 玩家 / 系统返回 null）
   */
  function getSpeakerCharacter(rawSpeaker) {
    if (!rawSpeaker) return null;

    const raw = String(rawSpeaker);
    if (raw === '旁白' || raw === '系统' || raw === '你') return null;

    const displayName = resolveSpeaker(raw);

    return (
      currentTargetList.find(function (character) {
        return character.name === displayName;
      }) ||
      allCharacters.find(function (character) {
        return character.name === displayName;
      }) ||
      null
    );
  }

  function isTargetCharacter(character) {
    if (!character) return false;
    return currentTargetList.some(function (target) {
      return target.id === character.id;
    });
  }

  /**
   * 调整逐字打字速度（毫秒 / 字）
   * @param {number} value
   */
  function setTypeSpeed(value) {
    const parsed = Number(value);
    typeSpeed = Number.isFinite(parsed)
      ? Math.min(120, Math.max(10, Math.round(parsed)))
      : 38;
  }

  /**
   * options.favorChange 的键支持 {target1}-{target4} 或真实角色 id
   * @param {string} key
   * @returns {string|null}
   */
  function resolveFavorRoleId(key) {
    const raw = String(key);
    const tokenMatch = /^\{target([1-4])\}$/.exec(raw);

    if (tokenMatch) {
      const character = currentTargetList[Number(tokenMatch[1]) - 1];
      return character ? character.id : null;
    }

    return raw;
  }

  /**
   * 执行选项中的好感度变更
   * @param {Object} favorChange
   */
  function applyFavorChange(favorChange) {
    if (!favorChange || typeof favorChange !== 'object') return;

    let increased = false;
    Object.keys(favorChange).forEach(function (key) {
      const roleId = resolveFavorRoleId(key);
      const value = Number(favorChange[key]);

      if (roleId && Number.isFinite(value) && value !== 0) {
        FavorManager.addFavor(roleId, value);
        if (value > 0) increased = true;
      }
    });

    if (increased && window.SoundManager) {
      SoundManager.playSFX('favor_up');
    }
  }

  /* ==================== 结局系统 ==================== */
  function getCurrentFavorCharacter() {
    if (!window.currentFavorTarget) return null;
    return (
      currentTargetList.find(function (character) {
        return character.id === window.currentFavorTarget;
      }) || null
    );
  }

  /**
   * 结局目标：优先使用锁定的偏爱目标，缺失时回退到当前好感最高的角色
   */
  function getEndingTargetCharacter() {
    const locked = getCurrentFavorCharacter();
    if (locked) return locked;

    if (!Array.isArray(currentTargetList) || currentTargetList.length === 0) {
      return null;
    }

    return currentTargetList.reduce(function (best, character) {
      return FavorManager.getFavor(character.id) > FavorManager.getFavor(best.id)
        ? character
        : best;
    }, currentTargetList[0]);
  }

  function resolveEndingTokens(value) {
    let result = String(value == null ? '' : value);
    const character = getEndingTargetCharacter();
    if (!character) return result;

    const he = EndingManager.getEndingByType(character.id, 'HE');
    const be = EndingManager.getEndingByType(character.id, 'BE');

    result = result.split('{endingHEId}').join(he ? he.id : '');
    result = result.split('{endingHETitle}').join(he ? he.title : '');
    result = result.split('{endingBEId}').join(be ? be.id : '');
    result = result.split('{endingBETitle}').join(be ? be.title : '');

    return result;
  }

  function hideEndingStage() {
    if (dom.endingStage) {
      dom.endingStage.hidden = true;
    }
    if (dom.scene) {
      dom.scene.classList.remove('is-ending-mode');
      delete dom.scene.dataset.endingType;
    }
    state.endingActive = false;
  }

  /**
   * 展示结局标题、结束语与“结局已解锁”提示
   */
  function renderEndingNode(node) {
    stopTyping();
    state.isTyping = false;
    state.favorTransitioning = false;
    state.endingActive = true;

    hideOptions();
    hideFavorStage();
    hideFavorConfirm();

    if (dom.dialogueBox) {
      dom.dialogueBox.classList.remove('is-ready', 'has-options');
    }
    if (dom.scene) {
      dom.scene.classList.add('is-ending-mode');
    }
    if (dom.firstMeetTag) {
      dom.firstMeetTag.hidden = true;
    }

    const character = getEndingTargetCharacter();
    const rawType = String(node.endingType || '').toUpperCase();
    const type = rawType === 'BE' || rawType === 'PERFECT' ? rawType : 'HE';
    if (dom.scene) {
      dom.scene.dataset.endingType = type;
    }
    const ending =
      character && window.EndingManager
        ? EndingManager.getEndingByType(character.id, type)
        : null;

    if (window.SoundManager) {
      SoundManager.playBGM(type === 'BE' ? 'ending_be' : 'ending_he');
    }

    const endingId = resolveEndingTokens(node.endingId) || (ending ? ending.id : '');
    const endingTitle = resolveEndingTokens(node.endingTitle) || (ending ? ending.title : '');

    if (endingId && window.EndingManager) {
      const newlyUnlocked = EndingManager.unlock(endingId);
      if (newlyUnlocked && window.SoundManager) {
        SoundManager.playSFX('unlock');
      }
    }

    if (dom.endingStageType) {
      dom.endingStageType.textContent = 'ENDING · ' + type;
    }
    if (dom.endingStage) {
      dom.endingStage.classList.toggle('is-perfect', type === 'PERFECT');
    }
    if (dom.endingStageTitle) {
      dom.endingStageTitle.textContent = endingTitle || '心动终章';
    }
    if (dom.endingStageDesc) {
      dom.endingStageDesc.textContent = replacePlaceholders(node.content || '');
    }
    if (dom.endingStage) {
      dom.endingStage.hidden = false;
    }
  }

  /* ==================== 偏爱抉择 ==================== */
  function getFavorLevelConfig(level) {
    return FAVOR_LEVELS[Number(level)] || FAVOR_LEVELS[1];
  }

  function getTargetIndexById(roleId) {
    return currentTargetList.findIndex(function (character) {
      return character.id === roleId;
    });
  }

  /**
   * 当前偏爱目标是否已触发两条隐藏剧情（好感 25 / 45）
   * @param {string} characterId
   * @returns {boolean}
   */
  function hasSeenAllHiddenStories(characterId) {
    if (!characterId) return false;
    return (
      state.hiddenStories.has(characterId + '_hidden_25') &&
      state.hiddenStories.has(characterId + '_hidden_45')
    );
  }

  /**
   * 偏爱线路路由：节点配置 favorBranches 时，优先加载已锁定目标的专属分支
   * @param {string} nodeId
   * @returns {string}
   */
  function resolveNodeRoute(nodeId, depth) {
    const level = Number(depth) || 0;
    const node = getNode(nodeId);
    if (!node) return nodeId;

    // 路由可连续嵌套（如：隐藏剧情阈值门 → 角色分发表 → 角色隐藏剧情）
    function followRoute(branchId) {
      if (!branchId || !getNode(branchId) || branchId === nodeId) return nodeId;
      if (level >= 4) return branchId;
      return resolveNodeRoute(branchId, level + 1);
    }

    // 结局分流：依据当前偏爱目标的好感度选择 HE / BE
    if (node.endingBranches && window.EndingManager) {
      const endingCharacter = getEndingTargetCharacter();

      if (endingCharacter) {
        const ending = EndingManager.getEndingForFavor(
          endingCharacter.id,
          FavorManager.getFavor(endingCharacter.id)
        );

        if (ending) {
          const endingBranchId =
            node.endingBranches[ending.type] || node.endingBranches[ending.id];
          if (endingBranchId && getNode(endingBranchId)) {
            return followRoute(endingBranchId);
          }
        }
      }
    }

    // 角色专属线路由：按当前偏爱目标跳转
    if (node.characterBranches && window.currentFavorTarget) {
      const characterBranchId = node.characterBranches[window.currentFavorTarget];
      if (characterBranchId && getNode(characterBranchId)) {
        return followRoute(characterBranchId);
      }
    }

    // 好感阈值路由：用于角色专属线的结局分流
    if (Array.isArray(node.favorThresholdBranches) && window.currentFavorTarget) {
      const favor = Number(FavorManager.getFavor(window.currentFavorTarget)) || 0;
      const thresholdBranches = node.favorThresholdBranches
        .filter(function (item) {
          if (!item || !getNode(item.nextNode)) return false;
          if (
            item.requiresAllHiddenStories &&
            !hasSeenAllHiddenStories(window.currentFavorTarget)
          ) {
            return false;
          }
          return true;
        })
        .slice()
        .sort(function (a, b) { return Number(b.minFavor) - Number(a.minFavor); });
      const matched = thresholdBranches.find(function (item) {
        return favor >= Number(item.minFavor || 0);
      });
      if (matched) return followRoute(matched.nextNode);
    }

    if (!node.favorBranches || !window.currentFavorTarget) {
      return nodeId;
    }

    const targetIndex = getTargetIndexById(window.currentFavorTarget);
    if (targetIndex === -1) return nodeId;

    const routes = node.favorBranches;
    const branchId = routes[String(targetIndex + 1)] || routes[window.currentFavorTarget];

    return branchId && getNode(branchId) ? followRoute(branchId) : nodeId;
  }

  function hideFavorStage() {
    if (dom.favorStage) {
      dom.favorStage.hidden = true;
    }
    if (dom.scene) {
      dom.scene.classList.remove('is-favor-mode');
    }
    if (dom.favorCards) {
      dom.favorCards.innerHTML = '';
    }
  }

  function hideFavorConfirm() {
    if (!dom.favorConfirm) return;
    dom.favorConfirm.classList.remove('is-visible');
    dom.favorConfirm.hidden = true;
  }

  /**
   * 进入偏爱节点：变暗、标题、4 张角色卡
   * @param {Object} node
   */
  function renderFavorNode(node) {
    stopTyping();
    state.isTyping = false;
    state.favorTransitioning = false;

    if (window.SoundManager) {
      SoundManager.playBGM('favor');
      SoundManager.playSFX('favor_node');
    }

    hideOptions();
    hideFavorConfirm();
    hideEndingStage();

    if (dom.dialogueBox) {
      dom.dialogueBox.classList.remove('is-ready', 'has-options');
    }
    if (dom.scene) {
      dom.scene.classList.add('is-favor-mode');
    }
    if (dom.firstMeetTag) {
      dom.firstMeetTag.hidden = true;
    }

    const level = Number(node.favorLevel) || 1;
    const config = getFavorLevelConfig(level);

    if (dom.favorTitle) {
      dom.favorTitle.textContent = config.title;
    }
    if (dom.favorDesc) {
      dom.favorDesc.textContent = replacePlaceholders(node.content || '');
    }
    if (dom.favorNote) {
      dom.favorNote.textContent = config.note;
    }

    if (dom.favorCards) {
      dom.favorCards.innerHTML = '';

      const options = Array.isArray(node.options) ? node.options : [];

      options.forEach(function (option, index) {
        const targetIndex = Number(option.targetIndex) || index + 1;
        const character = currentTargetList[targetIndex - 1];
        if (!character) return;

        const favorValue = FavorManager.getFavor(character.id);
        const eligible =
          Boolean(node.finalConfession) ||
          config.minFavor === -Infinity ||
          favorValue >= config.minFavor;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'favor-card' + (eligible ? '' : ' is-locked');
        card.dataset.favorIndex = String(index);
        card.disabled = !eligible;
        card.setAttribute(
          'aria-label',
          replacePlaceholders(option.text || ('选择' + character.name)) +
            (eligible ? '' : '，好感度不足')
        );

        const portrait = document.createElement('span');
        portrait.className = 'favor-card-portrait';

        const image = document.createElement('img');
        image.alt = '';
        image.loading = 'lazy';

        if (character.avatar) {
          image.src = character.avatar;
          image.addEventListener('error', function () {
            image.classList.add('is-broken');
          });
        } else {
          image.classList.add('is-broken');
        }

        portrait.appendChild(image);

        const name = document.createElement('span');
        name.className = 'favor-card-name';
        name.textContent = character.name;

        const meta = document.createElement('span');
        meta.className = 'favor-card-meta';

        const favor = document.createElement('span');
        favor.textContent = '好感度 ' + favorValue;
        meta.appendChild(favor);

        if (!eligible) {
          const lock = document.createElement('span');
          lock.className = 'favor-card-lock';
          lock.textContent = '需 ' + config.minFavor;
          meta.appendChild(lock);
        }

        const info = document.createElement('span');
        info.className = 'favor-card-info';
        info.appendChild(name);
        info.appendChild(meta);

        card.appendChild(portrait);
        card.appendChild(info);
        dom.favorCards.appendChild(card);
      });
    }

    if (dom.favorStage) {
      dom.favorStage.hidden = false;
    }
  }

  /**
   * 全屏确认：你已将偏爱投向 XXX，随后淡出并进入专属分支
   */
  function showFavorConfirm(character, config, nextNodeId) {
    state.favorTransitioning = true;

    if (dom.favorStage) {
      dom.favorStage.hidden = true;
    }
    if (dom.favorConfirmTitle) {
      dom.favorConfirmTitle.textContent = config.title;
    }
    if (dom.favorConfirmName) {
      dom.favorConfirmName.textContent = character.name;
    }

    if (dom.favorConfirm) {
      dom.favorConfirm.hidden = false;
      void dom.favorConfirm.offsetWidth;
      dom.favorConfirm.classList.add('is-visible');
    }

    window.setTimeout(function () {
      if (dom.favorConfirm) {
        dom.favorConfirm.classList.remove('is-visible');
      }

      window.setTimeout(function () {
        if (dom.favorConfirm) {
          dom.favorConfirm.hidden = true;
        }

        state.favorTransitioning = false;

        if (nextNodeId && getNode(nextNodeId)) {
          renderNode(nextNodeId);
        }
      }, FAVOR_CONFIRM_FADE_MS);
    }, FAVOR_CONFIRM_HOLD_MS);
  }

  /**
   * 处理偏爱节点的角色卡选择
   * @param {number} index
   * @returns {{ok: boolean, message?: string}}
   */
  function chooseFavorOption(index) {
    if (!state.nodeId || state.favorTransitioning) {
      return { ok: false };
    }

    const node = getNode(state.nodeId);
    if (!node || !node.isFavorNode) {
      return { ok: false };
    }

    const options = Array.isArray(node.options) ? node.options : [];
    const option = options[index];
    if (!option) {
      return { ok: false };
    }

    const config = getFavorLevelConfig(node.favorLevel);
    const isFinalConfession = Boolean(node.finalConfession);
    const targetIndex = Number(option.targetIndex) || index + 1;
    const target = currentTargetList[targetIndex - 1];

    if (!target) {
      return { ok: false };
    }

    const currentValue = FavorManager.getFavor(target.id);
    if (!isFinalConfession && config.minFavor !== -Infinity && currentValue < config.minFavor) {
      return { ok: false, message: '好感度不足，暂时无法选择该角色' };
    }

    // 记录剧情选择历史（导出数据用）
    if (window.GameDataExporter) {
      GameDataExporter.recordChoice({
        source: 'favor',
        nodeId: state.nodeId,
        optionIndex: index,
        optionText: replacePlaceholders(option.text || ('选择 ' + target.name)),
        favorChange: isFinalConfession ? {} : { [target.id]: config.bonus },
        nextNode: option.nextNode || null
      });
    }

    if (window.SoundManager) {
      SoundManager.playSFX('select');
    }

    // 最终告白不额外加减好感，结局由此前累积的好感度决定
    if (!isFinalConfession) {
      FavorManager.addFavor(target.id, config.bonus);
      if (Number(config.bonus) > 0 && window.SoundManager) {
        SoundManager.playSFX('favor_up');
      }
      currentTargetList.forEach(function (character) {
        if (character.id !== target.id) {
          FavorManager.addFavor(character.id, config.penalty);
        }
      });
    }

    // 全局锁定偏爱目标
    window.currentFavorTarget = target.id;

    // 二级偏爱抉择完成：解锁偏爱专属约会
    if (Number(node.favorLevel) >= 2 && window.DateManager && DateManager.unlockPremium) {
      DateManager.unlockPremium();
    }

    showFavorConfirm(target, config, option.nextNode);

    return { ok: true };
  }

  /* ==================== 场景与角色渲染 ==================== */
  function resolveBackground(backgroundValue) {
    const raw = String(backgroundValue || '');
    const normalized = raw.replace(/^\.\//, '');

    if (SCENE_BACKGROUNDS[normalized]) {
      return SCENE_BACKGROUNDS[normalized];
    }

    if (
      normalized &&
      (/^assets\//.test(normalized) || /\.(png|jpe?g|webp|gif|avif)$/i.test(normalized))
    ) {
      return {
        color: '#f3dde5',
        label: BACKGROUND_LABELS[normalized] || '星榆心动小屋 · 场景',
        image: normalized
      };
    }

    return DEFAULT_BACKGROUND;
  }

  /**
   * 背景切换：双图层交叉淡入淡出 0.5s
   */
  function applyBackground(backgroundValue) {
    const config = resolveBackground(backgroundValue);

    if (dom.sceneLabel) {
      dom.sceneLabel.textContent = config.label;
    }

    if (dom.scene) {
      const image = config.image || '';
      let sceneType = 'default';

      if (image.indexOf('garden') !== -1 || image.indexOf('balcony') !== -1) {
        sceneType = 'outdoor';
      } else if (
        image.indexOf('living_room') !== -1 ||
        image.indexOf('entrance') !== -1 ||
        image.indexOf('kitchen') !== -1
      ) {
        sceneType = 'indoor';
      }

      dom.scene.dataset.scene = sceneType;
    }

    const signature =
      (config.image || '') + '|' + (config.color || '') + '|' + (config.label || '');

    if (backgroundInitialized && signature === lastBackgroundSignature) {
      return;
    }

    if (backgroundLayers.length >= 2) {
      const nextIndex = 1 - activeBackgroundIndex;
      const previousLayer = backgroundLayers[activeBackgroundIndex];
      const nextLayer = backgroundLayers[nextIndex];

      nextLayer.style.backgroundColor = config.color || '#f3dde5';
      nextLayer.style.backgroundImage = config.image ? 'url("' + config.image + '")' : 'none';

      void nextLayer.offsetWidth;

      if (previousLayer) {
        previousLayer.classList.remove('is-active');
      }
      nextLayer.classList.add('is-active');

      activeBackgroundIndex = nextIndex;
    }

    lastBackgroundSignature = signature;
    backgroundInitialized = true;
  }

  /* ==================== 角色立绘 ==================== */
  function normalizeExpression(value) {
    return value === 'smile' || value === 'sad' ? value : 'normal';
  }

  function expressionLabel(expression) {
    if (expression === 'smile') return '微笑';
    if (expression === 'sad') return '失落';
    return '普通';
  }

  function resolveCharacterId(value) {
    const raw = String(value || '');
    const match = /^\{target([1-4])\}$/.exec(raw);

    if (match) {
      const character = currentTargetList[Number(match[1]) - 1];
      return character ? character.id : '';
    }

    return raw;
  }

  function resolveSceneCharacters(list) {
    if (!Array.isArray(list)) return [];

    const result = [];

    list.forEach(function (rawId) {
      const id = resolveCharacterId(rawId);
      if (!id) return;

      const character = currentTargetList.find(function (item) {
        return item.id === id;
      });

      if (character && !result.some(function (item) { return item.id === id; })) {
        result.push(character);
      }
    });

    return result;
  }

  function resetCharacterLayers() {
    lastCharacterSignature = '';
    activeCharacterLayerIndex = 0;
    spawnedCharacterIds = new Set();

    characterLayers.forEach(function (layer) {
      layer.innerHTML = '';
      layer.classList.remove('is-active', 'is-crowded');
    });
  }

  function updateCharacterLayout() {
    if (!dom.scene || !dom.dialogueBox) return;
    if (!document.getElementById('screen-game').classList.contains('is-active')) return;
    if (dom.dialogueBox.offsetParent === null) return;

    const sceneRect = dom.scene.getBoundingClientRect();
    const dialogueRect = dom.dialogueBox.getBoundingClientRect();
    const offset = Math.max(0, Math.round(sceneRect.bottom - dialogueRect.top));

    dom.scene.style.setProperty('--character-bottom', offset + 'px');
  }

  function createCharacterSprite(character, expression, isSpeaking) {
    const sprite = document.createElement('div');
    const isFirstAppearance = !spawnedCharacterIds.has(character.id);
    spawnedCharacterIds.add(character.id);

    sprite.className =
      'character-sprite' +
      (isSpeaking ? ' is-speaking' : '') +
      (isFirstAppearance ? ' is-first-appearing' : '');
    sprite.dataset.characterId = character.id;

    const fallback = document.createElement('span');
    fallback.className = 'character-sprite-fallback';
    fallback.textContent = character.name + ' · ' + expressionLabel(expression);

    const image = document.createElement('img');
    image.alt = character.name + expressionLabel(expression) + '立绘';
    image.addEventListener('load', function () {
      sprite.classList.add('is-loaded');
    });
    image.addEventListener('error', function () {
      image.classList.add('is-broken');
    });
    image.src = 'assets/avatar/' + character.id + '_' + expression + '.png';

    sprite.appendChild(fallback);
    sprite.appendChild(image);

    return sprite;
  }

  /**
   * 渲染当前节点出场角色：说话者高亮，其余角色 60% 透明度
   */
  function renderCharacters(node) {
    const characters = resolveSceneCharacters(node.characters);
    const speakerCharacter = getSpeakerCharacter(node.speaker);
    const activeId = speakerCharacter ? speakerCharacter.id : null;
    const activeInScene = Boolean(
      activeId &&
      characters.some(function (character) { return character.id === activeId; })
    );

    const speakerSide = node.speakerPosition === 'left' ? 'left' : 'right';
    const speakerExpression = normalizeExpression(node.expression);
    const left = [];
    const right = [];

    if (activeInScene) {
      const speaker = characters.find(function (character) {
        return character.id === activeId;
      });
      (speakerSide === 'left' ? left : right).push({
        character: speaker,
        expression: speakerExpression,
        isSpeaking: true
      });
    }

    characters.forEach(function (character) {
      if (activeInScene && character.id === activeId) return;

      let side;
      if (left.length < right.length) {
        side = 'left';
      } else if (right.length < left.length) {
        side = 'right';
      } else {
        side = activeInScene
          ? (speakerSide === 'left' ? 'right' : 'left')
          : 'left';
      }

      (side === 'left' ? left : right).push({
        character: character,
        expression: 'normal',
        isSpeaking: false
      });
    });

    const signature = [
      'speaker:' + (activeInScene ? activeId : ''),
      'position:' + speakerSide,
      'left:' + left.map(function (item) { return item.character.id + ':' + item.expression; }).join(','),
      'right:' + right.map(function (item) { return item.character.id + ':' + item.expression; }).join(',')
    ].join('|');

    if (signature === lastCharacterSignature) {
      updateCharacterLayout();
      return;
    }

    if (characterLayers.length < 2) return;

    const nextIndex = 1 - activeCharacterLayerIndex;
    const nextLayer = characterLayers[nextIndex];
    const previousLayer = characterLayers[activeCharacterLayerIndex];

    nextLayer.innerHTML = '';
    nextLayer.classList.toggle('is-crowded', characters.length >= 4);

    const leftSide = document.createElement('div');
    leftSide.className = 'character-side character-side--left';
    left.forEach(function (item) {
      leftSide.appendChild(createCharacterSprite(item.character, item.expression, item.isSpeaking));
    });

    const rightSide = document.createElement('div');
    rightSide.className = 'character-side character-side--right';
    right.forEach(function (item) {
      rightSide.appendChild(createCharacterSprite(item.character, item.expression, item.isSpeaking));
    });

    nextLayer.appendChild(leftSide);
    nextLayer.appendChild(rightSide);

    void nextLayer.offsetWidth;

    if (previousLayer) {
      previousLayer.classList.remove('is-active');
    }
    nextLayer.classList.add('is-active');

    activeCharacterLayerIndex = nextIndex;
    lastCharacterSignature = signature;

    updateCharacterLayout();
  }

  function renderSpeaker(node) {
    const rawSpeaker = node.speaker || '旁白';
    const displayName = resolveSpeaker(rawSpeaker);
    const character = getSpeakerCharacter(rawSpeaker);
    const isNarrator = rawSpeaker === '旁白' || rawSpeaker === '系统';
    const isPlayer = rawSpeaker === '你';

    if (dom.speaker) {
      dom.speaker.textContent = displayName;
    }

    if (dom.name) {
      dom.name.classList.toggle('is-narrator', isNarrator);
      dom.name.classList.toggle('is-player', isPlayer);
    }

    // 角色名左侧小头像：角色使用角色头像，玩家使用玩家形象，旁白隐藏
    let avatarPath = '';
    let avatarAlt = '';

    if (character && character.avatar) {
      avatarPath = character.avatar;
      avatarAlt = character.name + '头像';
    } else if (isPlayer && window.PlayerManager) {
      const playerAvatar = PlayerManager.getPlayerAvatar();
      if (playerAvatar) {
        avatarPath = playerAvatar.avatar;
        avatarAlt = (playerName || '玩家') + '头像';
      }
    }

    if (dom.dialogueAvatar && dom.dialogueAvatarImg) {
      if (avatarPath) {
        dom.dialogueAvatarImg.src = avatarPath;
        dom.dialogueAvatarImg.alt = avatarAlt;
        dom.dialogueAvatar.hidden = false;
      } else {
        dom.dialogueAvatarImg.removeAttribute('src');
        dom.dialogueAvatarImg.alt = '';
        dom.dialogueAvatar.hidden = true;
      }
    }

    // 角色名使用各自主题色，旁白使用柔和灰色，玩家使用品牌玫瑰色
    let speakerColor = DEFAULT_SPEAKER_COLOR;
    if (character) {
      speakerColor = character.themeColor || CHARACTER_FALLBACK_COLOR;
    } else if (isPlayer) {
      speakerColor = PLAYER_SPEAKER_COLOR;
    }

    if (dom.dialogueBox) {
      dom.dialogueBox.style.setProperty('--speaker-color', speakerColor);
    }

    // 攻略角色首次登场时显示标识（按实际游玩路径记录，兼容分支剧情）
    let isFirstMeet = false;
    if (isTargetCharacter(character)) {
      if (!state.metCharacters.has(character.id)) {
        isFirstMeet = true;
        state.metCharacters.add(character.id);

        // 角色首次登场时同步解锁「初次见面」回忆 CG
        if (window.MemoryCGManager && MemoryCGManager.unlockMeet) {
          MemoryCGManager.unlockMeet(character.id);
        }
      }
    }

    if (dom.firstMeetTag) {
      dom.firstMeetTag.hidden = !isFirstMeet;
    }
  }

  /* ==================== 剧情选项 ==================== */
  function hideOptions() {
    if (dom.options) {
      dom.options.hidden = true;
      dom.options.innerHTML = '';
    }
    if (dom.dialogueBox) {
      dom.dialogueBox.classList.remove('has-options');
    }
  }

  function renderOptions(options) {
    if (!dom.options || !Array.isArray(options) || options.length === 0) return;

    dom.options.innerHTML = '';
    dom.options.classList.toggle('is-triple', options.length === 3);

    options.forEach(function (option, index) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'dialogue-option';
      button.dataset.optionIndex = String(index);
      button.textContent = replacePlaceholders(option.text || '');
      dom.options.appendChild(button);
    });

    dom.options.hidden = false;

    if (dom.dialogueBox) {
      dom.dialogueBox.classList.add('has-options');
      dom.dialogueBox.classList.remove('is-ready');
    }
  }

  /**
   * 选择剧情选项
   * @param {number} index 选项索引
   * @returns {{ok: boolean, message?: string}}
   */
  function chooseOption(index) {
    if (!state.nodeId) {
      return { ok: false, message: '剧情尚未开始' };
    }

    if (state.favorTransitioning) {
      return { ok: false };
    }

    if (state.isTyping) {
      return { ok: false, message: '请等待对话结束' };
    }

    const node = getNode(state.nodeId);
    if (!node || node.isFavorNode || !Array.isArray(node.options)) {
      return { ok: false };
    }

    const option = node.options[index];
    if (!option) {
      return { ok: false };
    }

    // 记录剧情选择历史（导出数据用）
    if (window.GameDataExporter) {
      GameDataExporter.recordChoice({
        source: 'story',
        nodeId: state.nodeId,
        optionIndex: index,
        optionText: replacePlaceholders(option.text || ''),
        favorChange: option.favorChange || {},
        nextNode: option.nextNode || null
      });
    }

    if (window.SoundManager) {
      SoundManager.playSFX('select');
    }

    // 邀约选项：不推进主线，先打开约会场景选择
    if (option.dateInvite && window.DateManager) {
      applyFavorChange(option.favorChange);
      hideOptions();
      if (dom.dialogueBox) {
        dom.dialogueBox.classList.remove('is-ready');
      }

      const result = DateManager.openHub({
        source: 'story',
        returnNodeId: option.nextNode || node.nextNode,
        cancelNodeId: state.nodeId
      });

      if (!result.ok) {
        replayCurrentNode();
        return result;
      }

      return { ok: true, awaitingDate: true };
    }

    applyFavorChange(option.favorChange);
    hideOptions();

    if (option.nextNode && getNode(option.nextNode)) {
      renderNode(option.nextNode);
      return { ok: true };
    }

    return { ok: false, message: '后续剧情正在筹备中' };
  }

  /* ==================== 逐字打字 ==================== */
  function stopTyping() {
    if (typeTimer !== null) {
      window.clearInterval(typeTimer);
      typeTimer = null;
    }
  }

  function finishTyping() {
    stopTyping();
    state.isTyping = false;

    if (dom.content) {
      dom.content.textContent = state.fullText;
    }
    if (dom.text) {
      dom.text.classList.remove('is-typing');
      dom.text.scrollTop = dom.text.scrollHeight;
    }

    const node = getNode(state.nodeId);
    const options = node && Array.isArray(node.options) ? node.options : [];

    if (options.length > 0) {
      // 选项节点不显示“点击继续”，改由选项推进
      renderOptions(options);
      if (dom.dialogueBox) {
        dom.dialogueBox.classList.remove('is-ready');
      }
    } else {
      hideOptions();
      if (dom.dialogueBox) {
        dom.dialogueBox.classList.add('is-ready');
      }
    }

    window.requestAnimationFrame(updateCharacterLayout);
  }

  function startTyping(text) {
    stopTyping();

    state.fullText = text;
    state.characters = Array.from(text);
    state.visibleCount = 0;
    state.isTyping = true;

    hideOptions();

    if (dom.content) {
      dom.content.textContent = '';
    }
    if (dom.text) {
      dom.text.classList.add('is-typing');
      dom.text.scrollTop = 0;
    }
    if (dom.dialogueBox) {
      dom.dialogueBox.classList.remove('is-ready');
    }

    if (state.characters.length === 0) {
      finishTyping();
      return;
    }

    typeTimer = window.setInterval(function () {
      state.visibleCount += 1;

      if (dom.content) {
        dom.content.textContent = state.characters.slice(0, state.visibleCount).join('');
      }
      if (dom.text && dom.text.scrollHeight > dom.text.clientHeight) {
        dom.text.scrollTop = dom.text.scrollHeight;
      }

      if (state.visibleCount >= state.characters.length) {
        finishTyping();
      }
    }, typeSpeed);
  }

  /* ==================== 剧情推进 ==================== */
  function renderNode(nodeId) {
    const routedNodeId = resolveNodeRoute(nodeId);
    const node = getNode(routedNodeId);
    if (!node) return false;

    state.nodeId = routedNodeId;
    state.favorTransitioning = false;

    // 剧情推进到约会 / 最终告白节点时，自动解锁对应回忆 CG
    if (window.MemoryCGManager && MemoryCGManager.onNodeEntered) {
      MemoryCGManager.onNodeEntered(routedNodeId);
    }

    if (node.hiddenStoryId) {
      state.hiddenStories.add(String(node.hiddenStoryId));
    }

    applyBackground(node.background);

    if (window.SoundManager && !node.isFavorNode && !node.isEnding) {
      SoundManager.playBGM('daily');
    }

    if (dom.firstMeetTag) {
      dom.firstMeetTag.hidden = true;
    }

    // 偏爱节点：全屏仪式 + 角色卡片，不走普通对话框
    if (node.isFavorNode) {
      renderFavorNode(node);
      return true;
    }

    // 结局节点：展示结局标题、结束语与解锁提示
    if (node.isEnding) {
      renderEndingNode(node);
      return true;
    }

    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();

    renderSpeaker(node);
    renderCharacters(node);
    startTyping(replacePlaceholders(node.content || ''));

    window.requestAnimationFrame(updateCharacterLayout);

    return true;
  }

  /**
   * 开始新游戏：从 startNode 自动播放序章，并重置好感度、登场记录与偏爱锁定
   * @returns {boolean}
   */
  function startNewGame() {
    const startId = getStartNodeId();
    if (!startId || !getNode(startId)) {
      console.warn('[剧情] 未找到起始节点');
      return false;
    }

    stopTyping();
    state.metCharacters = new Set();
    state.hiddenStories = new Set();
    state.favorTransitioning = false;
    state.dateMode = false;
    state.dateReturnNodeId = null;
    state.dateSceneId = null;
    state.activityMode = false;
    state.activityReturnNodeId = null;
    state.activitySceneId = null;
    state.groupMode = false;
    state.groupReturnNodeId = null;
    state.groupEventId = null;
    window.currentFavorTarget = null;

    if (dom.scene) {
      dom.scene.classList.remove('is-date-mode');
    }

    if (window.MessageManager) {
      MessageManager.reset();
    }
    if (window.DateManager) {
      DateManager.reset();
    }
    if (window.DailyEventManager) {
      DailyEventManager.reset();
    }
    if (window.FreeActivityManager) {
      FreeActivityManager.reset();
    }

    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();
    resetCharacterLayers();

    if (window.FavorManager) {
      FavorManager.resetAllFavor();
    }

    return renderNode(startId);
  }

  /**
   * 点击 / 空格推进剧情
   * 打字中调用会直接补全当前句；选项 / 偏爱节点必须通过选项推进
   * @returns {{ok: boolean, completed?: boolean, awaitingChoice?: boolean, ended?: boolean, message?: string}}
   */
  function advance(options) {
    if (!state.nodeId || state.favorTransitioning || state.endingActive) {
      return { ok: false };
    }

    // 打字中：第一次操作直接显示完整文本
    if (state.isTyping) {
      finishTyping();
      return { ok: true, completed: true };
    }

    const node = getNode(state.nodeId);

    // 偏爱节点、结局节点与普通选项节点都必须点击选项
    if (
      node &&
      (node.isFavorNode ||
        node.isEnding ||
        (Array.isArray(node.options) && node.options.length > 0))
    ) {
      return { ok: false, awaitingChoice: true };
    }

    // 集体剧情收尾：返回原主线节点
    if (state.groupMode && node && node.isGroupEnd) {
      const returnNodeId = state.groupReturnNodeId;

      state.groupMode = false;
      state.groupReturnNodeId = null;
      state.groupEventId = null;

      if (returnNodeId && getNode(returnNodeId)) {
        renderNode(returnNodeId);
      }

      return { ok: true, groupCompleted: true };
    }

    // 自由活动互动收尾：返回主线节点
    if (state.activityMode && node && node.isActivityEnd) {
      const returnNodeId = state.activityReturnNodeId;

      state.activityMode = false;
      state.activityReturnNodeId = null;
      state.activitySceneId = null;
      if (window.FreeActivityManager) {
        FreeActivityManager.completeActivity();
      }

      if (returnNodeId && getNode(returnNodeId)) {
        renderNode(returnNodeId);
      }

      return { ok: true, activityCompleted: true };
    }

    // 约会收尾节点：记录完成进度并返回主线
    if (state.dateMode && node && node.isDateEnd) {
      const returnNodeId = state.dateReturnNodeId;

      state.dateMode = false;
      state.dateReturnNodeId = null;
      state.dateSceneId = null;
      if (dom.scene) {
        dom.scene.classList.remove('is-date-mode');
      }
      if (window.DateManager) {
        DateManager.completeDate();
      }

      if (returnNodeId && getNode(returnNodeId)) {
        renderNode(returnNodeId);
      }

      return { ok: true, dateCompleted: true };
    }

    // 偏爱夜配对成功：自动进入当前偏爱目标的专属约会线
    if (
      node &&
      node.pairDateScene &&
      window.currentFavorTarget &&
      window.DateManager
    ) {
      const result = DateManager.startDate(node.pairDateScene, {
        force: true,
        returnNodeId: node.dateReturnNode || node.nextNode || null
      });
      if (result && result.ok) {
        return { ok: true, awaitingDate: true };
      }
    }

    // 章节结束节点：自动进入每日心动短信，关闭短信后继续剧情
    if (
      node &&
      node.dailyMessage &&
      !(options && options.skipDailyMessage) &&
      window.MessageManager
    ) {
      MessageManager.openDaily({
        day: Number(node.messageDay) || MessageManager.getDay(),
        source: 'story',
        resumeOnClose: function () {
          advance({ skipDailyMessage: true });
        }
      });
      return { ok: true, awaitingMessage: true };
    }

    // 章节日常结束：进入小屋自由活动
    if (
      node &&
      node.freeActivity &&
      !(options && options.skipFreeActivity) &&
      window.FreeActivityManager
    ) {
      const result = FreeActivityManager.beginDay({
        returnNodeId: node.nextNode || null
      });
      if (result && result.ok) {
        return { ok: true, awaitingActivity: true };
      }
    }

    // 二级偏爱确认后：弹出偏爱专属约会邀约
    if (
      node &&
      node.exclusiveDateInvite &&
      window.DateManager
    ) {
      DateManager.unlockPremium();
      const result = DateManager.openHub({
        mode: 'premium',
        source: 'story',
        returnNodeId: node.nextNode || null,
        continueNodeId: node.nextNode || null
      });
      if (result && result.ok) {
        return { ok: true, awaitingExclusiveDate: true };
      }
    }

    // 集体互动事件：进入共享群像支线，结束后自动返回主线
    if (node && node.groupEvent === 'truth_night' && getNode('group_truth_01')) {
      const started = startGroupStory(
        'group_truth_01',
        node.nextNode || null,
        node.groupEvent
      );
      if (started) {
        return { ok: true, awaitingGroup: true };
      }
    }

    // 正常情况下沿 nextNode 进入下一节点
    if (node && node.nextNode && getNode(node.nextNode)) {
      renderNode(node.nextNode);
      return { ok: true };
    }

    return {
      ok: false,
      ended: true,
      message: '序章已结束，后续剧情正在筹备中'
    };
  }

  /* ==================== 外部状态接口 ==================== */
  function getCurrentNodeId() {
    return state.nodeId;
  }

  function getMetCharacters() {
    return Array.from(state.metCharacters);
  }

  function getHiddenStories() {
    return Array.from(state.hiddenStories);
  }

  function hasNode(nodeId) {
    return Boolean(getNode(nodeId));
  }

  /**
   * 从存档恢复剧情节点（玩家、好感度、偏爱目标与结局由 SaveManager 先恢复）
   * @param {string} nodeId
   * @param {string[]} metCharacters
   * @returns {boolean}
   */
  function loadSaveNode(nodeId, metCharacters, hiddenStories) {
    if (!getNode(nodeId)) return false;

    const validTargetIds = new Set(
      currentTargetList.map(function (character) {
        return character.id;
      })
    );
    const savedMet = Array.isArray(metCharacters) ? metCharacters : [];
    const savedHidden = Array.isArray(hiddenStories) ? hiddenStories : [];

    state.metCharacters = new Set(
      savedMet.filter(function (id) {
        return validTargetIds.has(id);
      })
    );
    state.hiddenStories = new Set(
      savedHidden.filter(function (id) {
        return typeof id === 'string';
      })
    );

    // 读档时按已登场记录补齐「初次见面」回忆 CG
    if (window.MemoryCGManager && MemoryCGManager.syncMetCharacters) {
      MemoryCGManager.syncMetCharacters(Array.from(state.metCharacters));
    }
    state.favorTransitioning = false;
    state.endingActive = false;
    state.dateMode = false;
    state.dateReturnNodeId = null;
    state.dateSceneId = null;
    state.activityMode = false;
    state.activityReturnNodeId = null;
    state.activitySceneId = null;
    state.groupMode = false;
    state.groupReturnNodeId = null;
    state.groupEventId = null;

    if (dom.scene) {
      dom.scene.classList.remove('is-date-mode');
    }

    hideOptions();
    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();
    resetCharacterLayers();
    stopTyping();

    return renderNode(nodeId);
  }

  function closeEndingScreen() {
    hideEndingStage();
  }

  /**
   * 开始一段约会剧情（由 DateManager 调用）
   * @param {string} dateNodeId
   * @param {string} returnNodeId 约会结束后返回的主线节点
   * @param {string} sceneId
   */
  function startDateStory(dateNodeId, returnNodeId, sceneId) {
    if (!getNode(dateNodeId)) return false;

    state.dateMode = true;
    state.dateReturnNodeId = returnNodeId || state.nodeId;
    state.dateSceneId = sceneId || '';

    if (dom.scene) {
      dom.scene.classList.add('is-date-mode');
    }

    stopTyping();
    hideOptions();
    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();

    return renderNode(dateNodeId);
  }

  /**
   * 重新播放当前节点（用于取消邀约后恢复选项）
   */
  function replayCurrentNode() {
    if (!state.nodeId) return false;

    stopTyping();
    hideOptions();
    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();

    const rendered = renderNode(state.nodeId);
    // 取消邀约回到原节点时，台词已经读过，直接显示选项
    if (rendered && state.isTyping) {
      finishTyping();
    }
    return rendered;
  }

  function isDateMode() {
    return Boolean(state.dateMode);
  }

  /**
   * 开始一段自由活动互动剧情
   * @param {string} nodeId
   * @param {string} returnNodeId
   * @param {string} sceneId
   * @returns {boolean}
   */
  function startActivityStory(nodeId, returnNodeId, sceneId) {
    if (!getNode(nodeId)) return false;

    state.activityMode = true;
    state.activityReturnNodeId = returnNodeId || state.nodeId;
    state.activitySceneId = sceneId || '';
    state.dateMode = false;
    state.dateReturnNodeId = null;
    state.dateSceneId = null;
    state.favorTransitioning = false;
    state.endingActive = false;

    if (dom.scene) {
      dom.scene.classList.remove('is-date-mode');
    }

    stopTyping();
    hideOptions();
    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();
    resetCharacterLayers();

    return renderNode(nodeId);
  }

  function isActivityMode() {
    return Boolean(state.activityMode);
  }

  /**
   * 开始共享集体互动剧情
   * @param {string} nodeId
   * @param {string} returnNodeId
   * @param {string} eventId
   * @returns {boolean}
   */
  function startGroupStory(nodeId, returnNodeId, eventId) {
    if (!getNode(nodeId)) return false;

    state.groupMode = true;
    state.groupReturnNodeId = returnNodeId || state.nodeId;
    state.groupEventId = eventId || '';
    state.activityMode = false;
    state.activityReturnNodeId = null;
    state.activitySceneId = null;
    state.dateMode = false;
    state.dateReturnNodeId = null;
    state.dateSceneId = null;
    state.favorTransitioning = false;
    state.endingActive = false;

    if (dom.scene) {
      dom.scene.classList.remove('is-date-mode');
    }

    stopTyping();
    hideOptions();
    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();
    resetCharacterLayers();

    return renderNode(nodeId);
  }

  function isGroupMode() {
    return Boolean(state.groupMode);
  }

  function getSceneState() {
    const node = getNode(state.nodeId);
    if (!node) return null;

    const sceneCharacters = Array.isArray(node.characters)
      ? node.characters
          .map(resolveCharacterId)
          .filter(function (id) {
            return (
              Boolean(id) &&
              currentTargetList.some(function (character) {
                return character.id === id;
              })
            );
          })
      : [];

    return {
      background: node.background || '',
      characters: Array.from(new Set(sceneCharacters)),
      speakerPosition: node.speakerPosition === 'left' ? 'left' : 'right',
      expression: normalizeExpression(node.expression)
    };
  }

  function resetProgress() {
    stopTyping();
    state.nodeId = null;
    state.isTyping = false;
    state.fullText = '';
    state.characters = [];
    state.visibleCount = 0;
    state.metCharacters = new Set();
    state.hiddenStories = new Set();
    state.favorTransitioning = false;
    state.endingActive = false;
    state.dateMode = false;
    state.dateReturnNodeId = null;
    state.dateSceneId = null;
    state.activityMode = false;
    state.activityReturnNodeId = null;
    state.activitySceneId = null;
    state.groupMode = false;
    state.groupReturnNodeId = null;
    state.groupEventId = null;
    window.currentFavorTarget = null;

    if (dom.scene) {
      dom.scene.classList.remove('is-date-mode');
    }
    if (window.DateManager) {
      DateManager.reset();
    }

    hideFavorStage();
    hideFavorConfirm();
    hideEndingStage();
    resetCharacterLayers();
  }

  // 脚本位于 body 末尾，此时对话框节点已经存在，先缓存以便随时开始播放
  cacheDom();

  return {
    init,
    startNewGame,
    advance,
    chooseOption,
    chooseFavorOption,
    setTypeSpeed,
    getCurrentNodeId,
    getMetCharacters,
    getHiddenStories,
    getSceneState,
    refreshLayout: updateCharacterLayout,
    hasNode,
    startDateStory,
    startActivityStory,
    startGroupStory,
    replayCurrentNode,
    isDateMode,
    isActivityMode,
    isGroupMode,
    loadSaveNode,
    closeEndingScreen,
    resetProgress
  };
})();
