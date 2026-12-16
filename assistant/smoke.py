from agent import q_character, q_save, q_gap, q_endings, chat

ACC = '小鹏'
print('1 角色：', q_character('江玲'))
print('2 存档：', q_save(ACC))
print('3 差距：', q_gap(ACC, '江玲'))
print('4 结局：', q_endings(ACC))

a, t = chat('江玲现在多少好感？', [], ACC)
print('5 问答：', a)
print('   工具：', [x[0] for x in t])

a2, t2 = chat('我该选谁', [], ACC)
print('6 缓存：', a2, '|', [x[0] for x in t2])

a3, _ = chat('张标是什么星座', [], ACC)
print('7 拒答：', a3)
