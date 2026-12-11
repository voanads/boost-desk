// PM Dashboard home: every element id the script fills exists in the page, and the dashboard tab loads it.
const assert = require('assert');
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
const js = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
const start = js.indexOf('async function loadPmHome'), end = js.indexOf('async function loadTodo');
assert.ok(start > 0 && end > start, 'loadPmHome is in app.js');
const ids = [...new Set([...js.slice(start, end).matchAll(/\$\('([A-Za-z0-9]+)'\)/g)].map((m) => m[1]))];
assert.ok(ids.length > 20);
for (const id of ids) assert.ok(html.includes(`id="${id}"`), `index.html has #${id}`);
assert.ok(/name === 'dashboard'\) \{[^}]*loadPmHome\(\)/.test(js), 'the Dashboard tab loads the PM home');
assert.ok(fs.readFileSync(__dirname + '/../src/routes/auto-report-handoff.js', 'utf8').includes("api.get('/pm-home'"), '/api/pm-home exists');
console.log('pmHome ok');
