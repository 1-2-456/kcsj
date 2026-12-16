from agent import q_save

for acc in ['小标', '小鹏', '小王']:
    r = q_save(acc)
    if r.get('found'):
        print(acc, '| 有存档 |', r['current_node'], '| favor:', r['favor'])
    else:
        print(acc, '|', r.get('msg'))
