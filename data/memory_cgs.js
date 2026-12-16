window.MEMORY_CGS_FALLBACK = {
  "version": 1,
  "note": "每位可攻略角色 3 张回忆 CG：初次见面 / 约会名场面 / 最终告白。初次见面按首次登场角色解锁，约会与告白由剧情节点解锁，记录保存在 localStorage。",
  "characters": {
    "jiangling": {
      "name": "江玲",
      "cgs": [
        {
          "id": "jiangling_memory_meet",
          "characterId": "jiangling",
          "characterName": "江玲",
          "type": "meet",
          "typeName": "初次见面",
          "title": "甜香里的第一句你好",
          "description": "江玲端着一盘刚出炉的曲奇站在暖灯下，笑着把第一块递给你。那一刻，小屋的夏天有了甜味。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/jiangling_normal.png",
          "unlockMeetIndex": 1
        },
        {
          "id": "jiangling_memory_date",
          "characterId": "jiangling",
          "characterName": "江玲",
          "type": "date",
          "typeName": "约会名场面",
          "title": "阳台上的企划与心跳",
          "description": "阳台上她把综艺企划递给你，城市的灯在身后亮起，晚风替你们收好那句没说完的话。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/jiangling_normal.png",
          "unlockNodes": [
            "jiang_ling_08",
            "jiang_ling_16",
            "jiang_ling_26"
          ]
        },
        {
          "id": "jiangling_memory_confession",
          "characterId": "jiangling",
          "characterName": "江玲",
          "type": "confession",
          "typeName": "最终告白",
          "title": "镜头里只剩我们",
          "description": "最后一天，江玲把镜头转向你，认真地告白。花园的灯串亮着，她终于把偏爱写进了片尾。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/jiangling_normal.png",
          "unlockNode": "jiang_ling_31"
        }
      ]
    },
    "linwanhe": {
      "name": "林晚禾",
      "cgs": [
        {
          "id": "linwanhe_memory_meet",
          "characterId": "linwanhe",
          "characterName": "林晚禾",
          "type": "meet",
          "typeName": "初次见面",
          "title": "安静女孩的第一句你好",
          "description": "林晚禾抱着书站在客厅一角，抬眼看你时轻轻点了点头。她的声音很轻，却让你记住了整个下午。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/linwanhe_normal.png",
          "unlockMeetIndex": 2
        },
        {
          "id": "linwanhe_memory_date",
          "characterId": "linwanhe",
          "characterName": "林晚禾",
          "type": "date",
          "typeName": "约会名场面",
          "title": "日落只够拍一张",
          "description": "她带你去阳台拍日落，把相机递给你。夕阳只剩几分钟，她站在光里，成了你最想留下的那一张。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/linwanhe_normal.png",
          "unlockNodes": [
            "lin_wanhe_08",
            "lin_wanhe_16",
            "lin_wanhe_26"
          ]
        },
        {
          "id": "linwanhe_memory_confession",
          "characterId": "linwanhe",
          "characterName": "林晚禾",
          "type": "confession",
          "typeName": "最终告白",
          "title": "诗集最后一页",
          "description": "最后一天，林晚禾翻开手写诗集的最后一页，抬眼看你。花园的风很轻，那句告白却比任何时候都清楚。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/linwanhe_normal.png",
          "unlockNode": "lin_wanhe_31"
        }
      ]
    },
    "chuzhao": {
      "name": "楚昭",
      "cgs": [
        {
          "id": "chuzhao_memory_meet",
          "characterId": "chuzhao",
          "characterName": "楚昭",
          "type": "meet",
          "typeName": "初次见面",
          "title": "直球少女的第一声招呼",
          "description": "楚昭笑着朝你走来，语气明亮得像正午的太阳。她伸手接过你的行李，也顺手闯进了你的夏天。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/chuzhao_normal.png",
          "unlockMeetIndex": 3
        },
        {
          "id": "chuzhao_memory_date",
          "characterId": "chuzhao",
          "characterName": "楚昭",
          "type": "date",
          "typeName": "约会名场面",
          "title": "夜风里的真心话",
          "description": "阳台的夜风把她的胜负心吹软。楚昭靠在栏杆上，第一次没有逞强，把最近的疲惫说给你听。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/chuzhao_normal.png",
          "unlockNodes": [
            "chu_zhao_10",
            "chu_zhao_18",
            "chu_zhao_28"
          ]
        },
        {
          "id": "chuzhao_memory_confession",
          "characterId": "chuzhao",
          "characterName": "楚昭",
          "type": "confession",
          "typeName": "最终告白",
          "title": "终点线前的告白",
          "description": "最后一天，楚昭站在花园的终点线旁，直截了当地问你。她向来不绕弯子，这一次也把心意说得清清楚楚。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/chuzhao_normal.png",
          "unlockNode": "chu_zhao_31"
        }
      ]
    },
    "bailing": {
      "name": "白伶",
      "cgs": [
        {
          "id": "bailing_memory_meet",
          "characterId": "bailing",
          "characterName": "白伶",
          "type": "meet",
          "typeName": "初次见面",
          "title": "学妹的第一句招呼",
          "description": "白伶抱着键盘从客厅探出头，朝你用力挥手。她笑得有点紧张，却让小屋一下子热闹起来。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/bailing_normal.png",
          "unlockMeetIndex": 4
        },
        {
          "id": "bailing_memory_date",
          "characterId": "bailing",
          "characterName": "白伶",
          "type": "date",
          "typeName": "约会名场面",
          "title": "秋千上的笑声",
          "description": "午后的花园里，她坐在秋千上让你推。笑声荡得很高，她回头看你时，眼睛比阳光还亮。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/bailing_normal.png",
          "unlockNodes": [
            "bai_ling_10",
            "bai_ling_18",
            "bai_ling_28"
          ]
        },
        {
          "id": "bailing_memory_confession",
          "characterId": "bailing",
          "characterName": "白伶",
          "type": "confession",
          "typeName": "最终告白",
          "title": "只给一个人听的告白",
          "description": "最后一天，白伶把你带进布置好的小播音间。她深吸一口气，问出了那句藏了整个夏天的话。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/bailing_normal.png",
          "unlockNode": "bai_ling_31"
        }
      ]
    },
    "zhangbiao": {
      "name": "张标",
      "cgs": [
        {
          "id": "zhangbiao_memory_meet",
          "characterId": "zhangbiao",
          "characterName": "张标",
          "type": "meet",
          "typeName": "初次见面",
          "title": "厨房里的第一份照顾",
          "description": "张标把刚做好的点心端到客厅，认真地问你合不合口味。他的照顾没有声响，却从第一顿饭就开始了。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/zhangbiao_normal.png",
          "unlockMeetIndex": 1
        },
        {
          "id": "zhangbiao_memory_date",
          "characterId": "zhangbiao",
          "characterName": "张标",
          "type": "date",
          "typeName": "约会名场面",
          "title": "阳台上的未来蓝图",
          "description": "傍晚的阳台，他聊起建筑系的课程和以后想做的事，也认真问起你的打算。那一刻，未来忽然有了形状。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/zhangbiao_normal.png",
          "unlockNodes": [
            "zhang_biao_10",
            "zhang_biao_18",
            "zhang_biao_28"
          ]
        },
        {
          "id": "zhangbiao_memory_confession",
          "characterId": "zhangbiao",
          "characterName": "张标",
          "type": "confession",
          "typeName": "最终告白",
          "title": "一把钥匙的告白",
          "description": "最后一天，张标站在小屋模型旁，把系着红绳的钥匙握在手心。他说话不快，却把往后的日子都认真放进了这句话里。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/zhangbiao_normal.png",
          "unlockNode": "zhang_biao_31"
        }
      ]
    },
    "wangpengxiang": {
      "name": "王鹏翔",
      "cgs": [
        {
          "id": "wangpengxiang_memory_meet",
          "characterId": "wangpengxiang",
          "characterName": "王鹏翔",
          "type": "meet",
          "typeName": "初次见面",
          "title": "球场少年的第一声招呼",
          "description": "王鹏翔把篮球夹在臂弯里，笑得很大声地跟你打招呼。他身上的阳光和汗味，成了小屋最热闹的记忆。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/wangpengxiang_normal.png",
          "unlockMeetIndex": 2
        },
        {
          "id": "wangpengxiang_memory_date",
          "characterId": "wangpengxiang",
          "characterName": "王鹏翔",
          "type": "date",
          "typeName": "约会名场面",
          "title": "夜风里的比赛计划",
          "description": "阳台的夜风里，他讲起最近的比赛和以后想打的联赛，眼睛一直发亮。说到最后，他认真问起你的打算。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/wangpengxiang_normal.png",
          "unlockNodes": [
            "wang_pengxiang_10",
            "wang_pengxiang_18",
            "wang_pengxiang_28"
          ]
        },
        {
          "id": "wangpengxiang_memory_confession",
          "characterId": "wangpengxiang",
          "characterName": "王鹏翔",
          "type": "confession",
          "typeName": "最终告白",
          "title": "罚球线前的真心",
          "description": "最后一天，花园被布置成小球场。王鹏翔抱着球站在罚球线旁，紧张得不像平时的他，却还是把喜欢说得清清楚楚。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/wangpengxiang_normal.png",
          "unlockNode": "wang_pengxiang_31"
        }
      ]
    },
    "lihonglin": {
      "name": "李泓霖",
      "cgs": [
        {
          "id": "lihonglin_memory_meet",
          "characterId": "lihonglin",
          "characterName": "李泓霖",
          "type": "meet",
          "typeName": "初次见面",
          "title": "代码少年的第一句你好",
          "description": "李泓霖从电脑后抬起头，很轻地说了一句你好。声音不大，却像一串认真运行过的代码，准确落在你心里。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/lihonglin_normal.png",
          "unlockMeetIndex": 3
        },
        {
          "id": "lihonglin_memory_date",
          "characterId": "lihonglin",
          "characterName": "李泓霖",
          "type": "date",
          "typeName": "约会名场面",
          "title": "阳台上的项目与心跳",
          "description": "夜里，他在阳台讲起正在写的项目，语速比平时快。说到最后，他问你觉得这个功能怎么样，其实更想问的是别的。",
          "background": "assets/background/balcony.png",
          "avatar": "assets/avatar/lihonglin_normal.png",
          "unlockNodes": [
            "li_honglin_10",
            "li_honglin_18",
            "li_honglin_28"
          ]
        },
        {
          "id": "lihonglin_memory_confession",
          "characterId": "lihonglin",
          "characterName": "李泓霖",
          "type": "confession",
          "typeName": "最终告白",
          "title": "编译通过的喜欢",
          "description": "最后一天，李泓霖把电脑转过来，屏幕上只有一行字。他说这不是玩笑，是编译通过的喜欢。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/lihonglin_normal.png",
          "unlockNode": "li_honglin_31"
        }
      ]
    },
    "liangzhijie": {
      "name": "梁智杰",
      "cgs": [
        {
          "id": "liangzhijie_memory_meet",
          "characterId": "liangzhijie",
          "characterName": "梁智杰",
          "type": "meet",
          "typeName": "初次见面",
          "title": "吉他声里的第一面",
          "description": "梁智杰抱着吉他坐在客厅窗边，抬头朝你笑了一下。弦音停下时，他已经记住了你的名字。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/liangzhijie_normal.png",
          "unlockMeetIndex": 4
        },
        {
          "id": "liangzhijie_memory_date",
          "characterId": "liangzhijie",
          "characterName": "梁智杰",
          "type": "date",
          "typeName": "约会名场面",
          "title": "花园里的共享耳机",
          "description": "傍晚的花园，他把一只耳机递给你，让你听那段前奏。风穿过树叶，你们在旋律里走得很慢。",
          "background": "assets/background/garden.png",
          "avatar": "assets/avatar/liangzhijie_normal.png",
          "unlockNodes": [
            "liang_zhijie_08",
            "liang_zhijie_16",
            "liang_zhijie_26"
          ]
        },
        {
          "id": "liangzhijie_memory_confession",
          "characterId": "liangzhijie",
          "characterName": "梁智杰",
          "type": "confession",
          "typeName": "最终告白",
          "title": "没有名字的歌",
          "description": "最后一天，梁智杰抱着吉他坐在灯下，说要把命名权交给你。这首没有名字的歌，从头到尾都是唱给你的。",
          "background": "assets/background/living_room.png",
          "avatar": "assets/avatar/liangzhijie_normal.png",
          "unlockNode": "liang_zhijie_31"
        }
      ]
    }
  }
};
