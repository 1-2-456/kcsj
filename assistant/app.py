import streamlit as st
from agent import chat

USERS = ['小鹏', '小王', '小标']

st.set_page_config(page_title='心动顾问', page_icon='💗', layout='wide')

user = st.sidebar.selectbox('当前账号', USERS, index=0)
st.sidebar.caption('女视角：小鹏｜男视角：小王｜无存档：小标')

st.title('💗 心动顾问')
st.caption('只依据你的真实存档回答，查不到会说不知道')
st.caption(f'当前账号：{user}')

if 'cur_user' not in st.session_state:
    st.session_state.cur_user = user
elif st.session_state.cur_user != user:
    st.session_state.msgs = []
    st.session_state.cur_user = user

if 'msgs' not in st.session_state:
    st.session_state.msgs = []

for m in st.session_state.msgs:
    st.chat_message(m['role']).write(m['content'])

q = st.chat_input('例如：我还差多少能到江玲的结局？')
if q:
    st.session_state.msgs.append({'role': 'user', 'content': q})
    st.chat_message('user').write(q)
    with st.spinner('正在翻你的存档…'):
        ans, trace = chat(q, st.session_state.msgs[:-1], user)
    with st.chat_message('assistant'):
        if trace:
            with st.expander(f'工具调用 {len(trace)} 次'):
                for n, a, o in trace:
                    st.write(f'`{n}`', a, o)
        st.write(ans)
    st.session_state.msgs.append({'role': 'assistant', 'content': ans})
