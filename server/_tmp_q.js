const mysql = require("mysql2/promise");
(async () => {
  const c = await mysql.createConnection({host:"127.0.0.1", port:3306, user:"root", password:"123456", database:"love_game_db"});
  const [a] = await c.query("SELECT save_slot, current_node, favor_data FROM game_saves WHERE user_id=54 ORDER BY update_time DESC LIMIT 3");
  a.forEach(x => console.log("slot=" + x.save_slot + " node=" + x.current_node + " favor=" + JSON.stringify(x.favor_data)));
  const [b] = await c.query("SELECT ending_id, create_time FROM ending_records WHERE user_id=54 ORDER BY id DESC LIMIT 3");
  b.forEach(x => console.log("ending=" + x.ending_id + " at=" + x.create_time));
  await c.end();
})().catch(e => console.error("ERR", e.message));
