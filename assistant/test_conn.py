import os
from dotenv import load_dotenv
from openai import OpenAI

BASE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE, '.env'))

c = OpenAI(api_key=os.getenv('ZHIPU_API_KEY'),
           base_url=os.getenv('ZHIPU_BASE_URL'), timeout=20)
r = c.chat.completions.create(
    model=os.getenv('ZHIPU_MODEL'),
    messages=[{'role': 'user', 'content': '用一句话确认你已连通，并说出你的模型名称'}])
print(r.choices[0].message.content)