import os
from dotenv import load_dotenv
import pymysql

BASE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE, '.env'))

conn = pymysql.connect(host=os.getenv('DB_HOST', '127.0.0.1'),
                       port=int(os.getenv('DB_PORT', 3306)),
                       user=os.getenv('DB_USER'), password=os.getenv('DB_PASSWORD'),
                       database=os.getenv('DB_NAME', 'love_game_db'),
                       charset='utf8mb4', cursorclass=pymysql.cursors.DictCursor)
with conn, conn.cursor() as cur:
    cur.execute('SHOW TABLES')
    print('1 表：', [list(r.values())[0] for r in cur.fetchall()])
    cur.execute('SELECT username, player_name FROM users LIMIT 5')
    print('2 账号：', cur.fetchall())
    cur.execute('SELECT COUNT(*) AS n FROM game_saves')
    print('3 存档数：', cur.fetchone())
    cur.execute('SELECT save_slot, current_node, favor_data FROM game_saves LIMIT 1')
    print('4 存档样例：', cur.fetchone())
    cur.execute('SELECT COUNT(*) AS n FROM ending_records')
    print('5 结局记录：', cur.fetchone())
