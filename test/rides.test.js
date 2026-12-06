const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

async function start(file) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: '0', RIDES_FILE: file },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  const [data] = await once(child.stdout, 'data');
  const port = data.toString().match(/port (\d+)/)[1];
  return { child, url: `http://127.0.0.1:${port}` };
}

test('rides can be posted, found and persisted, while invalid rides are rejected', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rideshare-'));
  const file = path.join(dir, 'rides.json');
  let server = await start(file);
  const post = (ride) => fetch(`${server.url}/api/rides`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ride)
  });
  const ride = {
    origin: ' Conakry ', destination: 'Kindia', departure: new Date(Date.now() + 86400000).toISOString(),
    seats: 2, price: 50000, name: 'Mariama', phone: '+224 600 00 00 00'
  };
  try {
    assert.equal((await fetch(server.url)).status, 200);
    assert.equal((await post({ ...ride, seats: 0 })).status, 400);
    assert.equal((await post({ ...ride, departure: '2000-01-01' })).status, 400);
    assert.equal((await post({ ...ride, phone: 'javascript:alert(1)' })).status, 400);
    const responses = await Promise.all([post(ride), post({ ...ride, destination: 'Mamou' })]);
    assert.deepEqual(responses.map(response => response.status), [201, 201]);
    let results = await (await fetch(`${server.url}/api/rides`)).json();
    assert.equal(results.length, 2);
    assert.equal(results[0].origin, 'Conakry');
    server.child.kill();
    await once(server.child, 'exit');
    server = await start(file);
    results = await (await fetch(`${server.url}/api/rides`)).json();
    assert.deepEqual(results.map(result => result.destination).sort(), ['Kindia', 'Mamou']);
  } finally {
    server.child.kill();
    await once(server.child, 'exit');
    await rm(dir, { recursive: true, force: true });
  }
});
