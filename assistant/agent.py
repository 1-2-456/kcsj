import json, os
from datetime import datetime
from dotenv import load_dotenv
from openai import OpenAI
from chromadb.api.types import EmbeddingFunction
import pymysql

BASE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE, '.env'))
MODEL = os.getenv('ZHIPU_MODEL', 'glm-4-flash')
CHROMA_DIR = os.path.join(BASE, 'data', 'chroma')
EMB_MODEL = os.getenv('ZHIPU_EMBEDDING_MODEL', 'embedding-3')
HISTORY_ROUNDS = 3
MEMORY_PATH = os.path.join(BASE, 'data', 'memory.json')
MEMORY_CATEGORIES = ['preferred_character', 'answer_style', 'view_mode', 'other']
client = OpenAI(api_key=os.getenv('ZHIPU_API_KEY'),
                base_url=os.getenv('ZHIPU_BASE_URL'), timeout=15, max_retries=0)

def load(name, default=None):
    p = os.path.join(BASE, 'data', name)
    if not os.path.exists(p):
        return {} if default is None else default
    with open(p, encoding='utf-8') as f:
        return json.load(f)

def db():
    return pymysql.connect(host=os.getenv('DB_HOST', '127.0.0.1'),
                           port=int(os.getenv('DB_PORT', 3306)),
                           user=os.getenv('DB_USER'), password=os.getenv('DB_PASSWORD'),
                           database=os.getenv('DB_NAME', 'love_game_db'),
                           charset='utf8mb4', cursorclass=pymysql.cursors.DictCursor)

SYSTEM = '''你是「心动信号簿」游戏内的恋爱顾问。铁律：
1. 只使用工具返回的事实回答，角色性格、好感数值、结局都必须来自工具结果。
2. 涉及游戏但资料未覆盖的话题（星座、身高、血型等），回答“资料里没有这条，我无法确认”，禁止推测。
3. 不剧透未解锁结局，只说“有结局尚未解锁”。
4. 与游戏完全无关的问题（天气、新闻等），只回答“我只负责游戏内的恋爱建议”，不要使用“资料里没有”这个句式。
5. 回答不超过 120 字，先给结论再给依据。
6. 判定口径：主线好感阈值 30 为 HE；角色线需好感≥40 开启、≥80 达成角色结局。
7. 只有当用户明确说「记住」「以后按这个来」时才调用 save_player_memory；用户只是陈述喜好但没有要求记住时，不要写入记忆。
8. 「我偏爱谁」「我喜欢谁」问的是玩家自己声明过的偏好，先看系统末尾注入的「已知玩家偏好」。那里没有记录就直接回答“你还没有告诉过我你偏爱谁”，不要拿存档好感度顶替。玩家追问时再补充存档里好感最高的角色，并说明那是存档数值、不是他的声明。
9. 涉及角色名一律使用工具结果里的中文名（favor_cn 字段），不要输出英文 id，也不要自己翻译或改写名字。
10. 回答角色资料、剧情设定、玩法规则、结局条件这类问题时，必须先调用 search_knowledge 检索；返回 found=false 就如实告诉玩家知识库里没有这部分资料，绝对不要凭印象编造。玩家自己的存档与好感数字仍然用存档类工具查。'''

def load_memory(username):
    """读取指定账号的长期记忆；文件不存在、损坏或账号无记录时返回空字典。"""
    if not username or not os.path.exists(MEMORY_PATH):
        return {}

    try:
        with open(MEMORY_PATH, encoding='utf-8') as f:
            data = json.load(f)
    except Exception:
        return {}

    if not isinstance(data, dict):
        return {}
    memory = data.get(username)
    return memory if isinstance(memory, dict) else {}


def save_memory(username, category, value):
    """写入或覆盖某账号的某个记忆类别，保留该账号其他类别与其他账号的数据。"""
    if category not in MEMORY_CATEGORIES:
        return {'ok': False, 'msg': f'不支持的记忆类别：{category}'}

    name = str(username or '').strip()
    text = str(value or '').strip()
    if not name:
        return {'ok': False, 'msg': '缺少账号，无法保存记忆'}
    if not text:
        return {'ok': False, 'msg': '记忆内容不能为空'}

    updated = datetime.now().strftime('%Y-%m-%d %H:%M')

    try:
        data = {}
        if os.path.exists(MEMORY_PATH):
            with open(MEMORY_PATH, encoding='utf-8') as f:
                data = json.load(f)
        if not isinstance(data, dict):
            data = {}

        account = data.get(name)
        if not isinstance(account, dict):
            account = {}
        account[category] = {'value': text, 'updated': updated}
        data[name] = account

        os.makedirs(os.path.dirname(MEMORY_PATH), exist_ok=True)
        with open(MEMORY_PATH, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except Exception as e:
        return {'ok': False, 'msg': f'保存记忆失败：{type(e).__name__}: {e}'}

    return {'ok': True, 'username': name, 'category': category,
            'value': text, 'updated': updated}


def render_memory(username):
    """把账号记忆拼成中文文本；没有可用记忆时返回空字符串。"""
    memory = load_memory(username)
    if not memory:
        return ''

    labels = {
        'preferred_character': '偏爱角色',
        'answer_style': '回答偏好',
        'view_mode': '视角',
        'other': '其他'
    }

    parts = []
    for category in MEMORY_CATEGORIES:
        item = memory.get(category)
        if not isinstance(item, dict):
            continue
        value = str(item.get('value') or '').strip()
        if value:
            parts.append(f'{labels[category]}：{value}')
    return '；'.join(parts)


def _favor(raw):
    if isinstance(raw, str):
        try:
            raw = json.loads(raw or '{}')
        except Exception:
            return {}
    if isinstance(raw, dict):
        out = {}
        for k, v in raw.items():
            if isinstance(v, (int, float)):
                out[k] = v
            elif isinstance(v, dict):
                out[k] = v.get('value', v.get('favor', 0))
        return out
    if isinstance(raw, list):
        return {i.get('id') or i.get('name'): i.get('value', i.get('favor', 0))
                for i in raw if isinstance(i, dict)}
    return {}

def q_character(name):
    for k, v in load('characters.json').items():
        if name in (k, v.get('name')):
            return {'found': True, 'id': k, **v}
    return {'found': False, 'msg': f'角色库中没有{name}，无法确认'}

def _cn(key):
    """把角色英文 id 换成中文名，查不到就原样返回。"""
    chars = load('characters.json')
    item = chars.get(key)
    if isinstance(item, dict) and item.get('name'):
        return item['name']
    return key

def q_save(username):
    with db() as conn, conn.cursor() as cur:
        cur.execute('SELECT user_id, player_name, gender FROM users WHERE username=%s', (username,))
        u = cur.fetchone()
        if not u:
            return {'found': False, 'msg': f'账号 {username} 不存在'}
        cur.execute('SELECT save_slot, current_node, favor_data, game_progress, update_time '
                    'FROM game_saves WHERE user_id=%s ORDER BY update_time DESC LIMIT 1', (u['user_id'],))
        s = cur.fetchone()
    if not s:
        return {'found': False, 'msg': '该账号还没有存档'}
    favor = _favor(s['favor_data'])
    return {'found': True, 'player_name': u.get('player_name'), 'gender': u.get('gender'),
            'save_slot': s['save_slot'], 'current_node': s['current_node'],
            'favor': favor, 'favor_cn': {_cn(k): v for k, v in favor.items()},
            'progress': s['game_progress'], 'updated': str(s['update_time'])}

def q_gap(username, character, threshold=30):
    s = q_save(username)
    if not s.get('found'):
        return s
    c = q_character(character)
    if not c.get('found'):
        return c
    val = s['favor'].get(c['id'], s['favor'].get(c['name'], 0)) or 0
    return {'character': c['name'], 'current': val, 'threshold': threshold,
            'gap': max(0, threshold - val),
            'perfect_threshold': 90, 'perfect_gap': max(0, 90 - val),
            'line_opened': val >= 40}

def q_endings(username):
    with db() as conn, conn.cursor() as cur:
        cur.execute('SELECT user_id FROM users WHERE username=%s', (username,))
        u = cur.fetchone()
        if not u:
            return {'found': False, 'msg': '账号不存在'}
        cur.execute('SELECT ending_name, ending_type FROM ending_records WHERE user_id=%s', (u['user_id'],))
        rows = cur.fetchall()
    return {'found': True, 'count': len(rows), 'unlocked': [r['ending_name'] for r in rows]}

TOOLS = [
    {'type': 'function', 'function': {'name': 'query_character',
        'description': '查询角色的性格、偏好、雷点和角色线开启条件',
        'parameters': {'type': 'object', 'properties': {'name': {'type': 'string', 'description': '角色ID或中文名'}},
                       'required': ['name']}}},
    {'type': 'function', 'function': {'name': 'query_save_state',
        'description': '查询某账号最新存档：章节节点、各角色好感、存档位',
        'parameters': {'type': 'object', 'properties': {'username': {'type': 'string'}}, 'required': ['username']}}},
    {'type': 'function', 'function': {'name': 'calc_affection_gap',
        'description': '计算某角色距 HE 门槛（默认 30）还差多少好感，并给出完美结局 90 的缺口',
        'parameters': {'type': 'object', 'properties': {'username': {'type': 'string'},
                       'character': {'type': 'string'},
                       'threshold': {'type': 'integer', 'default': 30,
                                     'description': '好感门槛，默认 30（HE 门槛）'}},
                       'required': ['username', 'character']}}},
    {'type': 'function', 'function': {'name': 'query_endings',
        'description': '查询账号已解锁的结局',
        'parameters': {'type': 'object', 'properties': {'username': {'type': 'string'}}, 'required': ['username']}}},
    {'type': 'function', 'function': {'name': 'save_player_memory',
        'description': '仅在用户明确要求记住某事时调用，不要主动保存普通对话内容。',
        'parameters': {'type': 'object', 'properties': {
            'category': {'type': 'string', 'enum': MEMORY_CATEGORIES,
                         'description': '记忆类别：偏爱角色、回答详略偏好、男女视角、其他'},
            'value': {'type': 'string', 'description': '要记住的具体内容'}},
            'required': ['category', 'value']}}},
    {'type': 'function', 'function': {'name': 'search_knowledge',
        'description': '在游戏知识库中检索玩法规则、结局条件、角色资料。回答设定、玩法、结局、角色这类问题时必须先调用。',
        'parameters': {'type': 'object', 'properties': {
            'query': {'type': 'string', 'description': '检索关键词，用玩家问题里的核心词'},
            'top_k': {'type': 'integer', 'description': '返回条数，默认 3'}},
            'required': ['query']}}},
]

class _ZhipuEF(EmbeddingFunction):
    def __call__(self, input):
        r = client.embeddings.create(model=EMB_MODEL, input=list(input))
        return [d.embedding for d in r.data]
    def name(self):
        return 'zhipu-embedding-3'

_col = None
def _kb():
    global _col
    if _col is None:
        import chromadb
        _col = chromadb.PersistentClient(path=CHROMA_DIR).get_collection('game_kb', embedding_function=_ZhipuEF())
    return _col

def search_knowledge(query, top_k=3):
    try:
        col = _kb()
        r = col.query(query_texts=[query], n_results=top_k)
        docs = (r.get('documents') or [[]])[0]
        metas = (r.get('metadatas') or [[]])[0]
        dists = (r.get('distances') or [[]])[0]
        hits = [{'text': d, 'source': (m or {}).get('source', ''), 'score': round(1 - float(dist), 3)}
                for d, m, dist in zip(docs, metas, dists)]
        good = [h for h in hits if h['score'] >= 0.35]
        if not good:
            return {'found': False, 'msg': '知识库中没有收录相关内容，不要凭印象编造',
                    'best_score': hits[0]['score'] if hits else 0}
        return {'found': True, 'hits': good}
    except Exception as e:
        return {'found': False, 'msg': f'检索失败：{type(e).__name__}: {e}'}

def dispatch(name, args, username=None):
    try:
        if name == 'query_character':
            return q_character(args.get('name', ''))
        if name == 'query_save_state':
            return q_save(args.get('username', ''))
        if name == 'calc_affection_gap':
            return q_gap(args.get('username', ''), args.get('character', ''), args.get('threshold', 30))
        if name == 'query_endings':
            return q_endings(args.get('username', ''))
        if name == 'save_player_memory':
            return save_memory(username, args.get('category', ''), args.get('value', ''))
        if name == 'search_knowledge':
            return search_knowledge(args.get('query', ''), int(args.get('top_k', 3)))
    except Exception as e:
        return {'found': False, 'msg': f'查询失败：{type(e).__name__}: {e}'}
    return {'found': False, 'msg': '未知工具'}

def _tc(t):
    return {'id': t.id, 'type': 'function',
            'function': {'name': t.function.name, 'arguments': t.function.arguments}}

def rule_answer(q, username):
    chars = load('characters.json')
    hit = [v['name'] for v in chars.values() if v.get('name') and v['name'] in q]
    s = q_save(username)
    if not s.get('found'):
        return s['msg']
    if hit:
        g = q_gap(username, hit[0])
        if g.get('found', True) and 'gap' in g:
            return (f'【离线速答】{g["character"]}当前好感 {g["current"]}，'
                    f'距角色线 {g["threshold"]} 还差 {g["gap"]}；'
                    f'角色线{"已" if g["line_opened"] else "尚未"}开启。')
    favor = s['favor']
    top = sorted(favor.items(), key=lambda x: -x[1])[:3]
    tip = '、'.join(f'{_cn(k)} {v}' for k, v in top) if top else '暂无好感记录'
    return f'【离线速答】你在 {s["current_node"]}（{s["save_slot"]} 号存档位），好感前列：{tip}。'

def _trim_history(history, rounds=HISTORY_ROUNDS):
    """只保留最近 rounds 轮完整的用户/助手问答，落单消息整条丢弃。"""
    if not history or rounds <= 0:
        return []

    pairs = []
    pending_user = None

    for msg in history:
        role = msg.get('role') if isinstance(msg, dict) else None
        if role == 'user':
            # 上一条用户消息没有等到回复，直接被新用户消息覆盖并丢弃
            pending_user = msg
        elif role == 'assistant':
            if pending_user is not None:
                pairs.append((pending_user, msg))
                pending_user = None
            # 没有对应 user 的 assistant 消息直接忽略
        # 其他角色不参与问答配对

    result = []
    for user_msg, assistant_msg in pairs[-rounds:]:
        result.append(user_msg)
        result.append(assistant_msg)
    return result


def _print_input(msgs):
    """打印本次模型输入：先输出总条数，再逐条输出序号、角色和内容前 80 字。"""
    print(f'===== 本次输入共 {len(msgs)} 条消息 =====')
    for index, msg in enumerate(msgs, start=1):
        role = msg.get('role', 'unknown') if isinstance(msg, dict) else 'unknown'
        content = msg.get('content', '') if isinstance(msg, dict) else ''
        text = str(content or '').replace('\r', ' ').replace('\n', ' ')
        if len(text) > 80:
            text = text[:80] + '…'
        print(f'{index} [{role}] {text}')


def chat(question, history, username='demo01'):
    for k, v in load('answers.json').items():
        if k in question:
            return v, [('cache', {'hit': k}, {'ok': True})]
    system = SYSTEM + f'\n当前玩家账号：{username}，所有查询都使用该账号。'
    memory_text = render_memory(username)
    if memory_text:
        system += '\n已知玩家偏好（仅为偏好，不代表存档事实）：' + memory_text
    msgs = ([{'role': 'system', 'content': system}] + _trim_history(history)
            + [{'role': 'user', 'content': question}])
    trace = []
    try:
        _print_input(msgs)
        for _ in range(2):
            r = client.chat.completions.create(model=MODEL, messages=msgs, tools=TOOLS, tool_choice='auto')
            m = r.choices[0].message
            if not m.tool_calls:
                return m.content, trace
            msgs.append({'role': 'assistant', 'content': m.content or '',
                         'tool_calls': [_tc(t) for t in m.tool_calls]})
            for t in m.tool_calls:
                args = json.loads(t.function.arguments or '{}')
                out = dispatch(t.function.name, args, username)
                trace.append((t.function.name, args, out))
                msgs.append({'role': 'tool', 'tool_call_id': t.id,
                             'content': json.dumps(out, ensure_ascii=False)})
        r = client.chat.completions.create(model=MODEL, messages=msgs + [
            {'role': 'user', 'content': '请基于以上工具结果直接给结论，不要再调用工具。'}])
        return r.choices[0].message.content, trace
    except Exception as e:
        return rule_answer(question, username) + f'\n（模型不可用：{type(e).__name__}）', trace
