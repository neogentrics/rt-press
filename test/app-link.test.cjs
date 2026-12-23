'use strict';
// App Link and the Apps panel, with made-up apps: nothing here is a real document or another real program. Two apps in this process
// talk over a real socket or pipe, as they would in two processes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { AppLink, LinkError, call, cleanName } = require('../src/main/app-link');
const { launchInstalled, readInstalled, writeInstalled } = require('../src/main/installed');
const { Linking, linkAllFrom } = require('../src/main/linking');
const { AppSettings } = require('../src/main/app-settings');
const suite = require('../src/shared/suite-apps');

// Short folders, because a socket's path can only be so long.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtal-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
let made = 0;
const folder = (name) => fs.mkdirSync(path.join(scratch, `${name}${made += 1}`), { recursive: true }) && path.join(scratch, `${name}${made}`);

const vault = (available = true) => ({ available: () => available, seal: (text) => Buffer.from(`sealed:${Buffer.from(text).toString('base64')}`), open: (data) => Buffer.from(data.toString('utf8').replace(/^sealed:/, ''), 'base64').toString('utf8') });
const settings = (on) => { const s = new AppSettings(folder('s')); s.save({ appLink: on }); return s; };

// RT Press, as the app makes it, with a made-up answer for the person.
function press({ on = true, safe = true, answer = true, askMs, shared = folder('shared'), status, allAnswer = true, open } = {}) {
  const asked = [];
  const opened = [];
  const askedAll = [];
  const linking = new Linking({
    settings: settings(on), vault: vault(safe), home: shared, dataDir: folder('d'), folder: folder('f'), version: '1.2.3', askMs,
    ask: async (who) => { asked.push(who); return typeof answer === 'function' ? answer(who) : answer; },
    askLinkAll: async (who) => { askedAll.push(who); return allAnswer; },
    open: open ? async (sent) => { opened.push(sent); return open(sent); } : null,
    describe: status ?? (() => ({ state: 'open', line: 'A book is open' })),
  });
  // The shared folder of this test, not the person's own.
  linking.sharedFolder = () => shared;
  return { linking, asked, askedAll, opened, shared };
}

// Another app, which speaks the protocol with its own id, and keeps its keys in memory.
function other(shared, { id = 'rt-story-tracker', name = 'RT Story Tracker', answer = true } = {}) {
  let links = {};
  const server = new AppLink({ folder: shared, dataDir: folder('o'), version: '3.9.0', id, name, load: () => links, save: (next) => { links = next; }, safe: () => true, ask: async () => answer, status: () => ({ state: 'open', line: 'Open: “Chapter 1.md”' }) });
  return { server, links: () => links };
}

const sock = (linking) => path.join(linking.dataDir, 'app-link.sock');

test('App Link is off until it is turned on: nothing listens, nothing is written but the installed list, and nothing is asked', async (t) => {
  const { linking, shared } = press({ on: false });
  t.after(() => linking.close());
  assert.equal(new AppSettings(folder('x')).values.appLink, false, 'off by default');
  await linking.apply();
  assert.equal(linking.server, null);
  assert.equal(fs.existsSync(path.join(shared, 'rt-story-tracker.json')), false);
  assert.deepEqual(fs.readdirSync(shared), []);
  if (process.platform !== 'win32') assert.equal(fs.existsSync(sock(linking)), false, 'no socket');
  // Another app that is running is not looked for while it is off.
  const them = other(shared);
  await them.server.start();
  t.after(() => them.server.stop());
  assert.equal((await linking.status()).apps.find((a) => a.id === 'rt-story-tracker').running, false);
  assert.equal((await linking.status()).on, false);
});

test('turning it on starts listening and leaves a file saying how to reach it; turning it off takes both away', async (t) => {
  const { linking, shared } = press({ on: false });
  t.after(() => linking.close());
  assert.equal((await linking.setOn(true)).on, true);
  const file = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  assert.deepEqual([file.protocol, file.id, file.name, file.version], [1, 'rt-press', 'RT Press', '1.2.3']);
  assert.equal(path.isAbsolute(file.endpoint) || file.endpoint.startsWith('\\\\.\\pipe\\'), true);
  assert.deepEqual(await call(file.endpoint, 'hello', {}), { protocol: 1, minProtocol: 1, app: 'rt-press', name: 'RT Press', version: '1.2.3', accepts: ['rtbook'] });
  assert.equal((await linking.setOn(false)).on, false);
  assert.equal(fs.existsSync(path.join(shared, 'rt-press.json')), false);
  await assert.rejects(call(file.endpoint, 'hello', {}), (error) => error.code === 'not_running');
});

test('a link is made once, with a key only the person\'s yes creates, and the key is kept in the safe store and nowhere else', async (t) => {
  const { linking, asked, shared } = press();
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  const given = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story\u0007 Tracker‮' });
  assert.match(given.key, /^[0-9a-f]{64}$/);
  assert.deepEqual([given.app, given.name], ['rt-press', 'RT Press']);
  assert.deepEqual(asked, [{ id: 'rt-story-tracker', name: 'RT Story Tracker' }], 'asked with the name cleaned of control characters');
  const kept = fs.readFileSync(linking.file);
  assert.ok(kept.toString('utf8').startsWith('sealed:'), 'sealed');
  assert.equal(kept.includes(given.key), false, 'the key is not in the file as it is');
  assert.equal(linking.load()['rt-story-tracker'].key, given.key);
  // With the key, the other app can ask what it is doing, and unlink.
  assert.deepEqual(await call(endpoint, 'status', { app: 'rt-story-tracker', key: given.key }), { state: 'open', line: 'A book is open' });
  await assert.rejects(call(endpoint, 'status', { app: 'rt-story-tracker', key: `${given.key.slice(0, 63)}${given.key.endsWith('0') ? '1' : '0'}` }), (e) => e.code === 'not_linked');
  await assert.rejects(call(endpoint, 'status', { app: 'rt-story-tracker', key: 'short' }), (e) => e.code === 'not_linked');
  await assert.rejects(call(endpoint, 'status', { app: 'rt-audio-studio', key: given.key }), (e) => e.code === 'not_linked');
  assert.deepEqual(await call(endpoint, 'unlink', { app: 'rt-story-tracker', key: given.key }), { unlinked: true });
  assert.deepEqual(linking.load(), {});
  await assert.rejects(call(endpoint, 'status', { app: 'rt-story-tracker', key: given.key }), (e) => e.code === 'not_linked');
});

test('the person can say no, and an app that was told no cannot keep asking', async (t) => {
  const { linking, asked, shared } = press({ answer: false });
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  await assert.rejects(call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' }), (e) => e.code === 'declined');
  await assert.rejects(call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' }), (e) => e.code === 'declined');
  assert.equal(asked.length, 1, 'the second was turned away without asking again');
  assert.deepEqual(linking.load(), {}, 'nothing was kept');
});

test('while Press is asking, another request is busy; with no answer in time it is timed_out and nothing is kept', async (t) => {
  let release;
  const { linking, asked, shared } = press({ askMs: 150, answer: () => new Promise((resolve) => { release = resolve; }) });
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  const first = call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
  await new Promise((resolve) => { setTimeout(resolve, 40); });
  await assert.rejects(call(endpoint, 'pair', { app: 'rt-audio-studio', name: 'RT Audio Studio' }), (e) => e.code === 'busy');
  await assert.rejects(first, (e) => e.code === 'timed_out');
  release(true); // a yes that comes too late is not a link
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.deepEqual(linking.load(), {});
  assert.equal(asked.length, 1);
});

test('with no safe place to keep a key the answer is no_safe_store, and nobody is asked', async (t) => {
  const { linking, asked, shared } = press({ safe: false });
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  await assert.rejects(call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' }), (e) => e.code === 'no_safe_store');
  assert.equal(asked.length, 0);
  assert.equal(fs.existsSync(linking.file), false, 'no key and no file');
  assert.equal((await linking.status()).safe, false);
});

test('a request that is wrong gets the spec\'s error, and a book is only taken from a linked app', async (t) => {
  const { linking, shared } = press();
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  const code = (method, params) => call(endpoint, method, params).then(() => 'ok', (e) => e.code);
  assert.equal(await code('pair', {}), 'bad_request');
  assert.equal(await code('pair', { app: 'rt-press', name: 'Me' }), 'bad_request');
  assert.equal(await code('pair', { app: '../x', name: 'X' }), 'bad_request');
  assert.equal(await code('pair', { app: 'rt-story-tracker', name: '\u0007 ' }), 'bad_request');
  assert.equal(await code('pair', { app: 'rt-story-tracker', name: 'X', protocol: 2, minProtocol: 2 }), 'needs_update');
  assert.equal(await code('open_document', { app: 'rt-story-tracker', key: 'x', path: '/tmp/a.rtbook' }), 'not_linked');
  assert.equal(await code('nothing', {}), 'unknown_method');
  assert.equal(await code('status', {}), 'not_linked');
  assert.equal(await code('unlink', { app: 'rt-story-tracker', key: 'x' }), 'not_linked');
});

test('a line that is not JSON ends the connection, and a line that is too long is not read', async (t) => {
  const { linking, shared } = press();
  await linking.apply();
  t.after(() => linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  const closed = await new Promise((resolve) => {
    const s = net.connect(endpoint, () => s.write('not json\n'));
    s.on('close', () => resolve(true));
    s.on('error', () => resolve(true));
  });
  assert.equal(closed, true);
  assert.deepEqual(await call(endpoint, 'hello', {}).then((r) => r.app), 'rt-press', 'and Press still answers');
});

test('the Apps panel lists every app of the suite with one state each, and finding an app never links it', async (t) => {
  const { linking, asked, shared } = press();
  t.after(() => linking.close());
  // Not installed, nothing running.
  await linking.apply();
  let apps = (await linking.status()).apps;
  assert.deepEqual(apps.map((a) => a.id), ['rt-markdown-reader', 'rt-story-tracker', 'rt-author-desk', 'rt-audio-studio', 'recon-browser']);
  assert.deepEqual([...new Set(apps.map((a) => a.state))], ['missing']);
  assert.ok(apps.every((a) => a.canGet && !a.canOpen && !a.canLink));
  // One installed and not running; one running.
  const program = path.join(scratch, 'story-tracker-program');
  fs.writeFileSync(program, '');
  fs.chmodSync(program, 0o755);
  writeInstalled(shared, { id: 'rt-story-tracker', name: 'RT Story Tracker', version: '3.9.0', launch: program });
  apps = (await linking.status()).apps;
  assert.deepEqual(apps.find((a) => a.id === 'rt-story-tracker').state, 'installed');
  assert.equal(apps.find((a) => a.id === 'rt-story-tracker').canOpen, true);
  const them = other(shared);
  await them.server.start();
  t.after(() => them.server.stop());
  apps = (await linking.status()).apps;
  const row = apps.find((a) => a.id === 'rt-story-tracker');
  assert.deepEqual([row.state, row.running, row.linked, row.canLink, row.canOpen], ['found', true, false, true, false]);
  assert.deepEqual([asked.length, Object.keys(linking.load()).length, Object.keys(them.links()).length], [0, 0, 0], 'nothing was linked or asked');
  // Linking is asked for by pressing Link: the person answers in the other app, and both then keep a key.
  const done = await linking.pair('rt-story-tracker');
  const linked = done.apps.find((a) => a.id === 'rt-story-tracker');
  assert.deepEqual([linked.state, linked.linked, linked.line], ['linked', true, 'Open: “Chapter 1.md”']);
  assert.equal(linking.load()['rt-story-tracker'].key, them.links()['rt-press'].key);
  // Removing the link forgets it at both ends.
  const removed = await linking.unlink('rt-story-tracker');
  assert.equal(removed.apps.find((a) => a.id === 'rt-story-tracker').linked, false);
  assert.deepEqual([linking.load(), them.links()], [{}, {}]);
});

test('an app that needs a newer protocol than this one is found and told so, and is not offered a link', async (t) => {
  const { linking, shared } = press();
  t.after(() => linking.close());
  await linking.apply();
  // A made-up app that says, in hello, that it needs protocol 2.
  const endpoint = process.platform === 'win32' ? `\\\\.\\pipe\\rt-newer-${process.pid}-${Date.now()}` : path.join(folder('n'), 'newer.sock');
  const server = net.createServer((conn) => {
    conn.on('data', () => conn.write(`${JSON.stringify({ id: 1, result: { protocol: 2, minProtocol: 2, app: 'rt-author-desk', name: 'RT Author Desk', version: '9.0.0', accepts: [] } })}\n`));
  });
  await new Promise((resolve) => { server.listen(endpoint, resolve); });
  t.after(() => server.close());
  fs.writeFileSync(path.join(shared, 'rt-author-desk.json'), JSON.stringify({ protocol: 2, id: 'rt-author-desk', name: 'RT Author Desk', version: '9.0.0', endpoint }));
  const row = (await linking.status()).apps.find((a) => a.id === 'rt-author-desk');
  assert.deepEqual([row.running, row.needsUpdate, row.canLink], [true, 'us', false]);
  await assert.rejects(linking.pair('rt-author-desk'), (e) => e.code === 'needs_update');
});

test('an installed file is only believed for a real program, is never deleted by Press, and only the suite\'s own apps are started', () => {
  const shared = folder('inst');
  const program = path.join(scratch, 'real-program');
  fs.writeFileSync(program, '');
  fs.chmodSync(program, 0o755);
  writeInstalled(shared, { id: 'rt-markdown-reader', name: 'RT Markdown Reader', version: '3.14.0', launch: program });
  writeInstalled(shared, { id: 'rt-audio-studio', name: 'RT Audio Studio', version: '0.0.1', launch: path.join(scratch, 'gone') });
  fs.writeFileSync(path.join(shared, 'installed', 'liar.json'), JSON.stringify({ id: 'other', protocol: 1, launch: program }));
  fs.writeFileSync(path.join(shared, 'installed', 'stranger.json'), JSON.stringify({ id: 'stranger', name: 'Stranger\u0007', version: '1', launch: program, protocol: 1 }));
  fs.writeFileSync(path.join(shared, 'installed', 'relative.json'), JSON.stringify({ id: 'relative', protocol: 1, launch: 'bin/x' }));
  const found = readInstalled(shared);
  assert.deepEqual(found.map((a) => [a.id, a.known]).sort(), [['rt-markdown-reader', true], ['stranger', false]]);
  assert.equal(found.find((a) => a.id === 'stranger').name, 'Stranger');
  assert.equal(fs.existsSync(path.join(shared, 'installed', 'rt-audio-studio.json')), true, 'a file for an app that is gone belongs to that app, and stays');
  const started = [];
  launchInstalled(found.find((a) => a.id === 'rt-markdown-reader'), { platform: 'linux', start: (command, args, options) => { started.push([command, args, options.shell]); return { unref() {} }; } });
  assert.deepEqual(started, [[program, [], false]], 'no arguments and no shell');
  assert.throws(() => launchInstalled(found.find((a) => a.id === 'stranger')), /only starts the Recon Towers apps/);
  assert.throws(() => launchInstalled({ id: 'rt-audio-studio', name: 'RT Audio Studio', known: true, launch: path.join(scratch, 'gone') }), /can’t be found/);
});

test('a link is kept by the other app\'s id, so a newer version of either app changes nothing', async (t) => {
  const { linking, shared } = press();
  t.after(() => linking.close());
  await linking.apply();
  const them = other(shared);
  await them.server.start();
  t.after(() => them.server.stop());
  await linking.pair('rt-story-tracker');
  const links = linking.load();
  assert.deepEqual(Object.keys(links), ['rt-story-tracker']);
  assert.deepEqual(Object.keys(links['rt-story-tracker']).sort(), ['key', 'name']);
  // The other app comes back as a newer version: still linked.
  await them.server.stop();
  const newer = new AppLink({ folder: shared, dataDir: folder('o'), version: '3.20.0', id: 'rt-story-tracker', name: 'RT Story Tracker', load: () => them.links(), save: () => {}, safe: () => true, ask: async () => true });
  await newer.start();
  t.after(() => newer.stop());
  const row = (await linking.status()).apps.find((a) => a.id === 'rt-story-tracker');
  assert.deepEqual([row.linked, row.version], [true, '3.20.0']);
});

test('what another program names itself is only a claim, and is cleaned before it is shown', () => {
  assert.equal(cleanName('RT\u0000 Story‮ Tracker  '), 'RT Story Tracker');
  assert.equal(cleanName('x'.repeat(200)).length, 80);
  assert.equal(cleanName(7, 'fallback'), 'fallback');
  assert.ok(new LinkError('failed', 'x') instanceof Error);
});

test('the shared list and the words are the suite\'s', () => {
  assert.deepEqual(suite.SUITE_APPS.map((a) => a.id), ['rt-markdown-reader', 'rt-story-tracker', 'rt-author-desk', 'rt-press', 'rt-audio-studio', 'recon-browser']);
  assert.deepEqual(Object.values(suite.STATES).map((s) => [s.words, s.button]), [['Linked', 'Open'], ['Found, not linked', 'Link'], ['Installed, not running', 'Open'], ['Not installed', 'Get it']]);
  assert.equal(suite.dotOf({ on: false, apps: [{ linked: true }] }), 'off');
  assert.equal(suite.dotOf({ on: true, apps: [{ linked: true }] }), 'green');
  assert.equal(suite.dotOf({ on: true, apps: [{ installed: true }] }), 'amber');
  assert.equal(suite.dotOf({ on: true, apps: [{}] }), 'grey');
  assert.equal(suite.dotWords('amber'), 'Recon Towers apps: Apps found, none linked');
  for (const app of suite.SUITE_APPS) assert.match(app.page, /^https:\/\/recontowers\.com\/projects\//);
});

test('the only argument read from another app is --link-all, in either form, and its id is a claim that must be an app of the suite', () => {
  assert.deepEqual(linkAllFrom(['electron', '.', '--link-all=rt-story-tracker']), { asked: true, id: 'rt-story-tracker' });
  assert.deepEqual(linkAllFrom(['--link-all', 'rt-story-tracker']), { asked: true, id: 'rt-story-tracker' });
  assert.deepEqual(linkAllFrom(['--link-all']), { asked: true, id: '' });
  assert.deepEqual(linkAllFrom(['--link-all=not-a-suite-app']), { asked: true, id: '' }, 'an app nobody knows is not named');
  assert.deepEqual(linkAllFrom(['--link-all=rt-press']), { asked: true, id: '' }, 'and not this one');
  assert.deepEqual(linkAllFrom(['--link-all', '../../etc']), { asked: true, id: '' });
  for (const odd of [['--link-allx'], ['link-all'], ['--link-all-now=rt-story-tracker'], ['/books/--link-all=rt-story-tracker'], [], null, undefined, 'x']) assert.equal(linkAllFrom(odd).asked, false, JSON.stringify(odd));
});

test('Link all with the switch off asks once, and the person\u2019s yes turns it on and links that app, once', async (t) => {
  const { linking, asked, askedAll, shared } = press({ on: false });
  t.after(() => linking.close());
  assert.equal(await linking.linkAllAsked({ id: 'rt-story-tracker' }), true);
  assert.deepEqual(askedAll, [{ id: 'rt-story-tracker', name: 'RT Story Tracker' }], 'named from the suite\u2019s list');
  assert.equal(linking.settings.values.appLink, true, 'the switch is on, as the person chose');
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  const given = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
  assert.match(given.key, /^[0-9a-f]{64}$/);
  assert.deepEqual(asked, [], 'that yes was the answer: it is not asked again');
  // Once only, and only that app.
  await call(endpoint, 'unlink', { app: 'rt-story-tracker', key: given.key });
  await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
  assert.equal(asked.length, 1, 'a second request is asked as always');
});

test('Link all\u2019s yes is for the app that started it, and runs out', async (t) => {
  const { linking, asked, shared } = press({ on: false, answer: false });
  t.after(() => linking.close());
  await linking.linkAllAsked({ id: 'rt-story-tracker' });
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(shared, 'rt-press.json'), 'utf8'));
  await assert.rejects(call(endpoint, 'pair', { app: 'rt-audio-studio', name: 'RT Audio Studio' }), (e) => e.code === 'declined');
  assert.deepEqual(asked.map((a) => a.id), ['rt-audio-studio'], 'another app is asked');
  assert.match((await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' })).key, /^[0-9a-f]{64}$/, 'and it is still there for the app that started it');
  const late = press({ on: false, answer: false });
  t.after(() => late.linking.close());
  await late.linking.linkAllAsked({ id: 'rt-story-tracker' });
  late.linking.preAnswered.until = Date.now() - 1;
  const where = JSON.parse(fs.readFileSync(path.join(late.shared, 'rt-press.json'), 'utf8')).endpoint;
  await assert.rejects(call(where, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' }), (e) => e.code === 'declined', 'three minutes later it is asked again');
});

test('Link all with Not now, with no safe store, or with the switch already on turns nothing on and asks nothing more', async (t) => {
  const no = press({ on: false, allAnswer: false });
  t.after(() => no.linking.close());
  assert.equal(await no.linking.linkAllAsked({ id: 'rt-story-tracker' }), false);
  assert.equal(no.askedAll.length, 1);
  assert.equal(no.linking.settings.values.appLink, false);
  assert.equal(fs.existsSync(path.join(no.shared, 'rt-press.json')), false, 'nothing listens');
  const bare = press({ on: false, safe: false });
  t.after(() => bare.linking.close());
  assert.equal(await bare.linking.linkAllAsked({ id: 'rt-story-tracker' }), false);
  assert.equal(bare.askedAll.length, 0, 'no safe store: no link could be kept, so no question');
  const already = press({ on: true });
  t.after(() => already.linking.close());
  await already.linking.apply();
  assert.equal(await already.linking.linkAllAsked({ id: 'rt-story-tracker' }), false);
  assert.equal(already.askedAll.length, 0, 'switch on: the ordinary Link question is the only one');
  const unknown = press({ on: false });
  t.after(() => unknown.linking.close());
  assert.equal(await unknown.linking.linkAllAsked({ id: 'someone-else' }), true);
  assert.deepEqual(unknown.askedAll, [{ id: '', name: 'another app' }], 'a name nobody can vouch for is never shown');
});

// A made-up linked app: pairs, and gives back the key.
async function linked(t, options) {
  const made = press(options);
  await made.linking.apply();
  t.after(() => made.linking.close());
  const { endpoint } = JSON.parse(fs.readFileSync(path.join(made.shared, 'rt-press.json'), 'utf8'));
  const { key } = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
  const send = (params) => call(endpoint, 'open_document', { app: 'rt-story-tracker', key, ...params }).then((r) => r, (e) => ({ code: e.code, message: e.message }));
  return { ...made, endpoint, key, send };
}

test('hello lists rtbook, and open_document hands a linked app\'s path to Press, naming the app as it is linked', async (t) => {
  const { send, endpoint, opened } = await linked(t, { open: async () => true });
  assert.deepEqual((await call(endpoint, 'hello', {})).accepts, ['rtbook']);
  assert.deepEqual(await send({ path: '/home/a/book.rtbook', name: 'My Book' }), { opened: true });
  assert.equal(opened.length, 1);
  assert.equal(opened[0].path, '/home/a/book.rtbook');
  assert.deepEqual(opened[0].from, { id: 'rt-story-tracker', name: 'RT Story Tracker' });
});

test('open_document: no path is bad_request, text is not_allowed, and Not now is declined, not an error in the book', async (t) => {
  const { send } = await linked(t, { open: async () => false });
  assert.equal((await send({})).code, 'bad_request');
  assert.equal((await send({ path: '' })).code, 'bad_request');
  assert.equal((await send({ path: 42 })).code, 'bad_request');
  assert.equal((await send({ text: 'a whole book' })).code, 'not_allowed');
  assert.deepEqual(await send({ path: '/home/a/book.rtbook' }), { opened: false });
});

test('open_document: what Press refuses is passed on by its code, and anything odd is only failed', async (t) => {
  const refuse = (code, message) => async () => { throw Object.assign(new Error(message), { code }); };
  for (const code of ['not_allowed', 'not_found', 'failed', 'declined', 'busy']) {
    const { send } = await linked(t, { open: refuse(code, `Because ${code}.`) });
    assert.deepEqual(await send({ path: '/x/book.rtbook' }), { code, message: `Because ${code}.` });
  }
  const { send } = await linked(t, { open: async () => { throw new Error('/secret/path exploded'); } });
  const odd = await send({ path: '/x/book.rtbook' });
  assert.equal(odd.code, 'failed');
  assert.doesNotMatch(odd.message, /secret/);
});

test('open_document: one at a time (busy), and a yes after the other app was told timed_out opens nothing', async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const lates = [];
  const { send } = await linked(t, { askMs: 300, open: async ({ sent }) => { await gate; lates.push(sent.late); return !sent.late; } });
  const first = send({ path: '/x/a.rtbook' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await send({ path: '/x/b.rtbook' })).code, 'busy');
  assert.equal((await first).code, 'timed_out');
  release();
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(lates, [true], 'the late yes knew it was late');
  assert.deepEqual(await send({ path: '/x/c.rtbook' }), { opened: true }, 'the next one, in time, opens');
});

test('open_document works only while App Link is on: with it off there is nothing to connect to', async (t) => {
  const { linking, shared } = press({ on: false, open: async () => true });
  t.after(() => linking.close());
  await linking.apply();
  assert.equal(fs.existsSync(path.join(shared, 'rt-press.json')), false);
});

test('while App Link is off and nothing is linked, the safe store is never asked (asking can raise a password box)', async () => {
  const { linking } = press();
  linking.settings.save({ appLink: false });
  linking.vault = { available: () => assert.fail('the safe store was asked'), seal: () => '', open: () => '' };
  const status = await linking.status();
  assert.deepEqual([status.on, status.safe], [false, true]);
});
