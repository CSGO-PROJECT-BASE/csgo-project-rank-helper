// Checks the parts of the rank helper that don't need Steam: node test.js
const assert = require('assert');
const fs = require('fs');
const h = require('./rank_helper.js');
const sample = '"5022"\n\t\t{\n\t\t\t"name"\t\t"premier season coin s=2 c=7 b=5"\n' +
  '"4986"\n\t\t{\n\t\t\t"name"\t\t"premier season coin s=1"\n';
assert.deepStrictEqual(h.parseCoins(sample), { '5022': [2, 7], '4986': [1, 0] });
const t = JSON.parse(fs.readFileSync('premier_coins.json', 'utf8'));
assert.ok(Object.keys(t).length >= 145);
h.setCoins(t);
// find a season 3 colour 4 coin and season 2 colour 2 coin
const pick = (s,c) => Object.keys(t).find(k => t[k][0]===s && t[k][1]===c);
const p = { account_id: 1, ranking: {rank_type_id: 6, rank_id: 15}, rankings: [{rank_type_id: 11, rank_id: 12345, wins: 40}, {rank_type_id: 7, rank_id: 9}],
  medals: { display_items_defidx: [Number(pick(3,4)), Number(pick(2,2)), Number(pick(3,2)), 4986, 874], featured_display_item_defidx: Number(pick(4,7)) }, vac_banned: 0, player_level: 30 };
const s = h.summarise('76561198000000009', p);
console.log(JSON.stringify(s));
assert.strictEqual(s.premier, 12345);
const m = Object.fromEntries(s.medals.map(x => [x.season, x.colour]));
assert.deepStrictEqual(m, {1:0, 2:2, 3:4, 4:7});
const none = h.summarise('x', {});
assert.strictEqual(none.premier, null); assert.strictEqual(none.medals.length, 0);
console.log('all ok');
process.exit(0);
