window.MESSAGE_TEXTS_FALLBACK = {
  "version": 3,
  "sendOptions": [
    {
      "id": "send_light",
      "label": "轻轻道晚安",
      "text": "今天也辛苦了，记得早点休息。",
      "favor": 3
    },
    {
      "id": "send_miss",
      "label": "说出想念",
      "text": "分开之后，我一直在想明天见到你。",
      "favor": 5
    },
    {
      "id": "send_favor",
      "label": "直球偏爱",
      "text": "今晚的心动只投给你一个人。",
      "favor": 8
    },
    {
      "id": "send_share",
      "label": "分享今天的小事",
      "text": "今天路过花园的时候，突然很想和你一起看看。",
      "favor": 4
    },
    {
      "id": "send_brave",
      "label": "再靠近一点",
      "text": "如果明天还能见到你，我想站得比今天更近一点。",
      "favor": 6
    }
  ],
  "tiers": [
    {
      "id": "cold",
      "label": "有点距离",
      "min": 0,
      "max": 20
    },
    {
      "id": "friendly",
      "label": "渐渐熟悉",
      "min": 21,
      "max": 50
    },
    {
      "id": "heart",
      "label": "心动升温",
      "min": 51,
      "max": null
    }
  ],
  "characters": {
    "jiangling": {
      "name": "江玲",
      "messages": {
        "cold": [
          {
            "id": "jiangling_cold_1",
            "text": "今晚的短信只是礼貌回复，早点休息吧。"
          },
          {
            "id": "jiangling_cold_2",
            "text": "谢谢你的心意。不过我还想再慢慢了解。"
          },
          {
            "id": "jiangling_cold_3",
            "text": "今天有点累，就先说晚安了。"
          }
        ],
        "friendly": [
          {
            "id": "jiangling_friendly_1",
            "text": "今天和你聊天很开心。明天记得来厨房吃早餐。"
          },
          {
            "id": "jiangling_friendly_2",
            "text": "曲奇给你留了一块，明天见。"
          },
          {
            "id": "jiangling_friendly_3",
            "text": "你今天的表现，比我想象中更让人在意。"
          }
        ],
        "heart": [
          {
            "id": "jiangling_heart_1",
            "text": "今晚的偏爱只想给你一个人。明晚也等我，好吗？"
          },
          {
            "id": "jiangling_heart_2",
            "text": "其实从你接过那块曲奇开始，我就有点在意你了。"
          },
          {
            "id": "jiangling_heart_3",
            "text": "烤箱还热着，第一块曲奇在等你。今晚的偏爱，只留给你。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "……那明天给你留一块曲奇。",
        "reply_direct": "被你这样一说，我反而有点不敢见你了。"
      }
    },
    "linwanhe": {
      "name": "林晚禾",
      "messages": {
        "cold": [
          {
            "id": "linwanhe_cold_1",
            "text": "深夜电台今晚不点歌，晚安。"
          },
          {
            "id": "linwanhe_cold_2",
            "text": "谢谢你的短信。我们还需要一点时间。"
          },
          {
            "id": "linwanhe_cold_3",
            "text": "耳机里刚好播到一首安静的曲子，先睡了。"
          }
        ],
        "friendly": [
          {
            "id": "linwanhe_friendly_1",
            "text": "今晚的歌单分你一半，明天记得告诉我哪首最好听。"
          },
          {
            "id": "linwanhe_friendly_2",
            "text": "和你聊天的时候，时间好像过得特别快。"
          },
          {
            "id": "linwanhe_friendly_3",
            "text": "我留了一首没命名的歌，等下次见面放给你听。"
          }
        ],
        "heart": [
          {
            "id": "linwanhe_heart_1",
            "text": "今晚的电台只为你一个人播出。"
          },
          {
            "id": "linwanhe_heart_2",
            "text": "如果把心动写成歌，副歌里一定会有你的名字。"
          },
          {
            "id": "linwanhe_heart_3",
            "text": "电台最后一首歌还没播。你来点，我就播给你一个人听。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "今晚的节目，就当作回给你的信。",
        "reply_direct": "……那我把最后一首歌留到明天。"
      }
    },
    "chuzhao": {
      "name": "楚昭",
      "messages": {
        "cold": [
          {
            "id": "chuzhao_cold_1",
            "text": "收到。今天先到这里，晚安。"
          },
          {
            "id": "chuzhao_cold_2",
            "text": "我还是更喜欢有话直说，慢慢来吧。"
          },
          {
            "id": "chuzhao_cold_3",
            "text": "训练完了，先休息。"
          }
        ],
        "friendly": [
          {
            "id": "chuzhao_friendly_1",
            "text": "明天早上一起跑步吗？我会在花园门口等你。"
          },
          {
            "id": "chuzhao_friendly_2",
            "text": "你今天的反应很可爱，我记住了。"
          },
          {
            "id": "chuzhao_friendly_3",
            "text": "下次有新鲜事，我还想第一个告诉你。"
          }
        ],
        "heart": [
          {
            "id": "chuzhao_heart_1",
            "text": "我好像已经习惯一回头就找你了。"
          },
          {
            "id": "chuzhao_heart_2",
            "text": "别躲了，我的偏爱很明显的。"
          },
          {
            "id": "chuzhao_heart_3",
            "text": "明天第一缕阳光出来的时候，我想第一个见到你。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "收到。明天训练完，我第一个找你。",
        "reply_direct": "行，明天别迟到，我会跑过去的。"
      }
    },
    "bailing": {
      "name": "白伶",
      "messages": {
        "cold": [
          {
            "id": "bailing_cold_1",
            "text": "今晚不唱歌，短信也先到这里。"
          },
          {
            "id": "bailing_cold_2",
            "text": "谢谢，不过我还不想太快。"
          },
          {
            "id": "bailing_cold_3",
            "text": "排练有点累，晚安。"
          }
        ],
        "friendly": [
          {
            "id": "bailing_friendly_1",
            "text": "新歌的副歌写好了，明天想第一个唱给你听。"
          },
          {
            "id": "bailing_friendly_2",
            "text": "你今天笑得挺好看，被我发现了。"
          },
          {
            "id": "bailing_friendly_3",
            "text": "演出结束后，留一盏灯给我，好吗？"
          }
        ],
        "heart": [
          {
            "id": "bailing_heart_1",
            "text": "今晚的安可只想唱给你一个人。"
          },
          {
            "id": "bailing_heart_2",
            "text": "嘴硬是假的，心动是真的。"
          },
          {
            "id": "bailing_heart_3",
            "text": "刚写完一段新旋律，名字还没想好。等你来了，再一起定。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "……知道了。早点睡，别回太晚。",
        "reply_direct": "你最好真的认出来。认错的话，我可要生气。"
      }
    },
    "zhangbiao": {
      "name": "张标",
      "messages": {
        "cold": [
          {
            "id": "zhangbiao_cold_1",
            "text": "收到，早点休息。"
          },
          {
            "id": "zhangbiao_cold_2",
            "text": "谢谢关心，我还在慢慢适应。"
          },
          {
            "id": "zhangbiao_cold_3",
            "text": "厨房收拾完了，晚安。"
          }
        ],
        "friendly": [
          {
            "id": "zhangbiao_friendly_1",
            "text": "明天的早餐我来做。你想吃什么？"
          },
          {
            "id": "zhangbiao_friendly_2",
            "text": "今天和你一起吃饭，感觉很自在。"
          },
          {
            "id": "zhangbiao_friendly_3",
            "text": "你碗里的最后一只虾，我其实故意留的。"
          }
        ],
        "heart": [
          {
            "id": "zhangbiao_heart_1",
            "text": "我想把往后每一顿饭，都做成你喜欢的味道。"
          },
          {
            "id": "zhangbiao_heart_2",
            "text": "厨房的灯还亮着，我在等你的晚安。"
          },
          {
            "id": "zhangbiao_heart_3",
            "text": "明天的早餐已经想好了。你负责起床，我负责等你。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "明天想吃什么？我提前准备。",
        "reply_direct": "……好。明天见面，我给你留第一碗汤。"
      }
    },
    "wangpengxiang": {
      "name": "王鹏翔",
      "messages": {
        "cold": [
          {
            "id": "wangpengxiang_cold_1",
            "text": "消息收到。今天先睡吧。"
          },
          {
            "id": "wangpengxiang_cold_2",
            "text": "谢谢。我们还有很多时间了解。"
          },
          {
            "id": "wangpengxiang_cold_3",
            "text": "图纸还没画完，晚安。"
          }
        ],
        "friendly": [
          {
            "id": "wangpengxiang_friendly_1",
            "text": "今晚抬头看月亮了吗？我想和你一起看。"
          },
          {
            "id": "wangpengxiang_friendly_2",
            "text": "下一张图纸里，我留了一个你的位置。"
          },
          {
            "id": "wangpengxiang_friendly_3",
            "text": "和你聊天很放松，明天继续。"
          }
        ],
        "heart": [
          {
            "id": "wangpengxiang_heart_1",
            "text": "我画过很多房子，第一次想认真画一个家。"
          },
          {
            "id": "wangpengxiang_heart_2",
            "text": "未来的蓝图里，有一个位置只留给你。"
          },
          {
            "id": "wangpengxiang_heart_3",
            "text": "下一场比赛的球票放在你门口了。第一排，别迟到。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "收到！明天给你留第一排。",
        "reply_direct": "那你明天可要坐近一点，别让我找不到。"
      }
    },
    "lihonglin": {
      "name": "李泓霖",
      "messages": {
        "cold": [
          {
            "id": "lihonglin_cold_1",
            "text": "收到。今晚就不讲冷笑话了。"
          },
          {
            "id": "lihonglin_cold_2",
            "text": "谢谢你的消息，早点睡。"
          },
          {
            "id": "lihonglin_cold_3",
            "text": "歌单随机到一首晚安曲，送你。"
          }
        ],
        "friendly": [
          {
            "id": "lihonglin_friendly_1",
            "text": "今天接住你的情绪了吗？明天继续。"
          },
          {
            "id": "lihonglin_friendly_2",
            "text": "我建了一个双人歌单，等你来加歌。"
          },
          {
            "id": "lihonglin_friendly_3",
            "text": "你笑起来的时候，比段子好笑多了。"
          }
        ],
        "heart": [
          {
            "id": "lihonglin_heart_1",
            "text": "歌单名字我想好了，就叫「和你的每一天」。"
          },
          {
            "id": "lihonglin_heart_2",
            "text": "今晚不逗你笑，只想认真说一句：我有点想你。"
          },
          {
            "id": "lihonglin_heart_3",
            "text": "程序跑通了。输出结果只有一句话：明天也想见到你。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "……我把这条回复存进备忘录了。",
        "reply_direct": "程序说，明天适合见面。我也这么觉得。"
      }
    },
    "liangzhijie": {
      "name": "梁智杰",
      "messages": {
        "cold": [
          {
            "id": "liangzhijie_cold_1",
            "text": "收到。今天先休息吧。"
          },
          {
            "id": "liangzhijie_cold_2",
            "text": "谢谢，不过我还想再想想。"
          },
          {
            "id": "liangzhijie_cold_3",
            "text": "夜跑结束，晚安。"
          }
        ],
        "friendly": [
          {
            "id": "liangzhijie_friendly_1",
            "text": "明天去海边走走吗？风应该很舒服。"
          },
          {
            "id": "liangzhijie_friendly_2",
            "text": "你今天很耀眼，我在终点都看到了。"
          },
          {
            "id": "liangzhijie_friendly_3",
            "text": "下次潜水，我想带你去看珊瑚。"
          }
        ],
        "heart": [
          {
            "id": "liangzhijie_heart_1",
            "text": "我不绕弯了，终点是你，偏爱也是你。"
          },
          {
            "id": "liangzhijie_heart_2",
            "text": "游到再远的地方，回头也想看见你。"
          },
          {
            "id": "liangzhijie_heart_3",
            "text": "最后一段旋律写完了。等你来听，我再唱最后一句。"
          }
        ]
      },
      "replyFeedback": {
        "reply_warm": "那今晚的旋律，就当是回信。",
        "reply_direct": "……好。明天我把最后一句唱给你听。"
      }
    }
  },
  "replyOptions": [
    {
      "id": "reply_warm",
      "label": "温柔回应",
      "text": "看到你的短信了，今晚的心情好像变轻了一点。",
      "favor": 3
    },
    {
      "id": "reply_direct",
      "label": "直球回应",
      "text": "我好像知道你是谁了。明天见面的时候，别躲。",
      "favor": 5
    }
  ]
};
