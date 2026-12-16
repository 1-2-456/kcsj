import os, json, re, sys
import chromadb
from chromadb.api.types import EmbeddingFunction
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()
BASE = os.path.dirname(os.path.abspath(__file__))
CHROMA_DIR = os.path.join(BASE, 'data', 'chroma')
EMB_MODEL = os.getenv('ZHIPU_EMBEDDING_MODEL', 'embedding-3')
_client = OpenAI(api_key=os.getenv('ZHIPU_API_KEY'), base_url=os.getenv('ZHIPU_BASE_URL'))

def embed(texts):
    resp = _client.embeddings.create(model=EMB_MODEL, input=texts)
    return [d.embedding for d in resp.data]

class ZhipuEmbedding(EmbeddingFunction):
    def __call__(self, input):
        return embed(list(input))
    def name(self):
        return 'zhipu-embedding-3'

def build_chunks():
    chunks = []
    with open(os.path.join(BASE, 'data', 'characters.json'), encoding='utf-8') as f:
        chars = json.load(f)
    for cid, c in chars.items():
        fields = []
        for label, key in (('性别', 'gender'), ('性格', 'style'), ('喜欢', 'like'), ('讨厌', 'hate'), ('角色线', 'line')):
            v = c.get(key)
            if v and '待填' not in str(v):
                fields.append(f'{label}：{v}')
        if len(fields) < 3:
            print(f'  跳过 {c.get("name", cid)}：有效字段不足')
            continue
        chunks.append({'id': f'char_{cid}', 'text': f'角色：{c["name"]}\n' + '\n'.join(fields),
                       'source': f'characters.json#{c["name"]}'})
    kb = os.path.join(BASE, 'data', 'knowledge.md')
    if os.path.exists(kb):
        with open(kb, encoding='utf-8') as f:
            raw = f.read()
        for i, sec in enumerate(re.split(r'^##\s+', raw, flags=re.M)):
            sec = sec.strip()
            if not sec or i == 0:
                continue
            title = sec.split('\n', 1)[0].strip()
            chunks.append({'id': f'kb_{i:02d}', 'text': sec, 'source': f'knowledge.md#{title}'})
    return chunks

def main():
    chunks = build_chunks()
    if not chunks:
        print('没有可入库的分片，检查 data/characters.json 与 data/knowledge.md')
        sys.exit(1)
    print(f'共 {len(chunks)} 个分片，开始向量化…')
    client = chromadb.PersistentClient(path=CHROMA_DIR)
    try:
        client.delete_collection('game_kb')
    except Exception:
        pass
    col = client.create_collection('game_kb', embedding_function=ZhipuEmbedding(), metadata={'hnsw:space': 'cosine'})
    texts = [c['text'] for c in chunks]
    vectors = []
    for i in range(0, len(texts), 8):
        batch = texts[i:i + 8]
        vectors.extend(embed(batch))
        print(f'  已向量化 {min(i + 8, len(texts))}/{len(texts)}')
    col.add(ids=[c['id'] for c in chunks], documents=texts, embeddings=vectors,
            metadatas=[{'source': c['source']} for c in chunks])
    print(f'完成，集合内共 {col.count()} 条')

if __name__ == '__main__':
    main()
