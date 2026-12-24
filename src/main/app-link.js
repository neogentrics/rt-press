'use strict';
// App Link, protocol 1: how the Recon Towers apps on one computer find each other and link once. The rules are in docs/app-link.md
// in the rt-markdown-reader repo, and this follows them; it is RT Story Tracker's own code with this app's name in it, taken out of
// Electron so that tests can run it with made-up apps. It does not use Electron: the caller gives it somewhere to keep keys, a way
// to ask the person, and a short line about what the app is doing.
//
// Press takes one kind of document: a book, as an .rtbook file on this computer, sent by a linked app (`open_document` with a path).
// It never takes the text itself, and never a path to another computer. The caller says what opening means: it asks the person first.
// Nothing here listens until the caller starts it, which it does only while the person has the Preferences switch on.
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { UPDATE, linkability } = require('../shared/suite-apps');
const { sharedFolder, validId } = require('./installed');

const PROTOCOL = 1;
// The oldest protocol this app will link with. It only goes up when a security fix needs it to, and then an older app is told it
// needs an update to link. An ordinary release never changes it.
const MIN_PROTOCOL = 1;
const APP_ID = 'rt-press';
const APP_NAME = 'RT Press';
const ACCEPTS = ['rtbook'];
// The refusals a caller's `open` may give, by the code other apps act on. Anything else it throws is only "failed".
const OPEN_REFUSALS = ['bad_request', 'not_allowed', 'not_found', 'declined', 'busy', 'failed'];
const MAX_LINE = 8 * 1024 * 1024;
const ASK_MS = 120000;
const CALL_MS = 5000;
const DECLINED_MS = 30000; // An app that's been told no can't keep asking.
const STATES = ['idle', 'open', 'busy'];

// A refusal with a reason other apps can act on.
class LinkError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function endpointFor(dir, platform = process.platform) {
  if (platform !== 'win32') return path.join(dir, 'app-link.sock');
  return `\\\\.\\pipe\\rt-app-link-${crypto.createHash('sha256').update(dir.toLowerCase()).digest('hex').slice(0, 16)}`;
}

// Only ever a pipe or socket on this computer, whatever a file in the folder says.
function validEndpoint(endpoint, platform = process.platform) {
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 1024) return false;
  if (platform === 'win32') return /^\\\\\.\\pipe\\[^\\/]+$/.test(endpoint);
  return path.isAbsolute(endpoint);
}

// A name another app gave us, safe to show: no control characters, nothing that reverses the text around it. It is still only a
// claim: any program running as this person could give any name.
function cleanName(name, fallback = '') {
  if (typeof name !== 'string') return fallback;
  return name.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, '').trim().slice(0, 80) || fallback;
}

// Constant time, whatever the lengths: both are hashed first.
function sameKey(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// One request to another app, on its own connection.
function call(endpoint, method, params, timeout = CALL_MS) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(endpoint);
    let buffer = '';
    const stop = (done, value) => {
      clearTimeout(timer);
      sock.destroy();
      done(value);
    };
    const timer = setTimeout(() => stop(reject, new LinkError('timed_out', 'That app didn’t answer.')), timeout);
    sock.setEncoding('utf8');
    sock.on('error', () => stop(reject, new LinkError('not_running', 'That app isn’t running.')));
    sock.on('connect', () => sock.write(`${JSON.stringify({ id: 1, method, params })}\n`));
    sock.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) {
        stop(reject, new LinkError('failed', 'That app sent too much.'));
        return;
      }
      const at = buffer.indexOf('\n');
      if (at < 0) return;
      let reply;
      try {
        reply = JSON.parse(buffer.slice(0, at));
      } catch {
        stop(reject, new LinkError('failed', 'That app sent something unreadable.'));
        return;
      }
      if (reply?.error) stop(reject, new LinkError(String(reply.error.code || 'failed'), cleanName(reply.error.message, 'That app couldn’t do it.')));
      else stop(resolve, reply?.result);
    });
  });
}

const MINE = { protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, accepts: ACCEPTS };
const words = (list) => (Array.isArray(list) ? list.filter((word) => typeof word === 'string' && /^[a-z0-9._-]{1,32}$/.test(word)).slice(0, 12) : []);
const versionOf = (text) => (typeof text === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(text) ? text : '');

// What another app says about itself, cleaned: its version, the protocol it speaks and the oldest it accepts, and the formats of
// document it takes. Whatever else it says is ignored. `fallback` is the file it left in the folder.
function describeHello(hello, fallback = {}) {
  const wanted = (value, otherwise) => (Number.isInteger(value) && value >= 1 && value <= 1000 ? value : otherwise);
  return {
    version: versionOf(hello?.version) || versionOf(fallback.version),
    protocol: wanted(hello?.protocol, fallback.protocol),
    minProtocol: wanted(hello?.minProtocol, 1),
    accepts: words(hello?.accepts),
  };
}

class AppLink {
  // load() and save(links) keep { id: { name, key } }, and save throws a LinkError('no_safe_store') where there is nowhere safe to
  // keep a key. safe() says whether there is. ask({ id, name }) resolves true or false. status() says what the app is doing, as
  // { state, line }.
  // askMs is how long to wait for an answer; only a test changes it.
  constructor({ folder, dataDir, version, load, save, safe, ask, open = null, status = null, platform = process.platform, id = APP_ID, name = APP_NAME, askMs = ASK_MS }) {
    Object.assign(this, { folder, dataDir, version, load, save, safe, ask, open, status, platform, id, name, askMs });
    this.server = null;
    this.asking = false;
    this.opening = false;
    this.declined = new Map();
    this.file = path.join(folder, `${id}.json`);
  }

  get running() {
    return Boolean(this.server);
  }

  async start() {
    if (this.server) return;
    const endpoint = endpointFor(this.dataDir, this.platform);
    if (this.platform !== 'win32') fs.rmSync(endpoint, { force: true }); // Left behind by a crash.
    const server = net.createServer((sock) => this.serve(sock));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(endpoint, resolve);
    });
    server.removeAllListeners('error');
    server.on('error', () => {});
    if (this.platform !== 'win32') fs.chmodSync(endpoint, 0o600);
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ protocol: PROTOCOL, id: this.id, name: this.name, version: this.version, endpoint }, null, 2));
    this.server = server;
  }

  async stop() {
    const { server } = this;
    this.server = null;
    fs.rmSync(this.file, { force: true });
    if (server) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
    if (server && this.platform !== 'win32') fs.rmSync(endpointFor(this.dataDir, this.platform), { force: true });
  }

  serve(sock) {
    let buffer = '';
    sock.setEncoding('utf8');
    sock.on('error', () => {});
    sock.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) {
        sock.destroy();
        return;
      }
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        this.answer(sock, line);
      }
    });
  }

  async answer(sock, line) {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      sock.destroy();
      return;
    }
    const given = request && typeof request === 'object' && !Array.isArray(request) ? request : {};
    let reply;
    try {
      reply = { id: given.id, result: await this.handle(given.method, given.params && typeof given.params === 'object' ? given.params : {}) };
    } catch (error) {
      reply = error instanceof LinkError
        ? { id: given.id, error: { code: error.code, message: error.message } }
        : { id: given.id, error: { code: 'failed', message: `${this.name} couldn’t do that.` } };
    }
    if (!sock.destroyed) sock.write(`${JSON.stringify(reply)}\n`);
  }

  handle(method, params) {
    if (method === 'hello') return { protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, app: this.id, name: this.name, version: this.version, accepts: ACCEPTS };
    if (method === 'pair') return this.pairRequest(params);
    if (method === 'unlink') return this.unlinkRequest(params);
    if (method === 'status') return this.statusRequest(params);
    if (method === 'open_document') return this.openDocumentRequest(params);
    throw new LinkError('unknown_method', `${this.name} doesn’t have that method.`);
  }

  // The app making this request, once its key has been checked.
  caller({ app: id, key }) {
    const links = this.load();
    const link = validId(id) && Object.hasOwn(links, id) ? links[id] : null;
    if (!link || !sameKey(key, link.key)) throw new LinkError('not_linked', 'That app isn’t linked. Link it first.');
    return { id, ...link };
  }

  async pairRequest({ app: id, name, protocol, minProtocol, accepts }) {
    if (!validId(id) || id === this.id) throw new LinkError('bad_request', 'Give the app’s id.');
    // An app that says which protocol it speaks is checked. One that doesn't is taken to be the first protocol.
    if (protocol !== undefined && !linkability({ mine: MINE, theirs: describeHello({ protocol, minProtocol, accepts }) }).ok) throw new LinkError('needs_update', `${UPDATE.needs}.`);
    const shown = cleanName(name);
    if (!shown) throw new LinkError('bad_request', 'Give the app’s name.');
    // A key kept only until the app closes is no key: where there is no safe place for it, nobody is asked.
    if (!this.safe()) throw new LinkError('no_safe_store', 'This computer has no safe place to keep a link.');
    if (this.asking) throw new LinkError('busy', `${this.name} is already asking something.`);
    if (Date.now() - (this.declined.get(id) ?? -Infinity) < DECLINED_MS) throw new LinkError('declined', 'The link was declined.');
    this.asking = true;
    let timer;
    try {
      const answer = await Promise.race([
        this.ask({ id, name: shown }),
        new Promise((resolve) => { timer = setTimeout(() => resolve('timed_out'), this.askMs); }),
      ]);
      if (answer === 'timed_out') throw new LinkError('timed_out', 'Nobody answered.');
      if (answer !== true) {
        this.declined.set(id, Date.now());
        throw new LinkError('declined', 'The link was declined.');
      }
    } finally {
      clearTimeout(timer);
      this.asking = false;
    }
    // Made only after the person said yes, from a secure random source, and kept only in the system's safe store.
    const key = crypto.randomBytes(32).toString('hex');
    this.save({ ...this.load(), [id]: { name: shown, key } });
    return { key, app: this.id, name: this.name };
  }

  // What this app is doing, for a linked app. Always a short line and never any of the book.
  statusRequest(params) {
    this.caller(params);
    const answer = this.status ? this.status() : null;
    const state = STATES.includes(answer?.state) ? answer.state : 'idle';
    const line = state === 'idle' ? '' : cleanName(answer?.line, '');
    return line ? { state, line } : { state };
  }

  // A linked app sends a book. Only a path on this computer is taken: the book itself never comes over the link. The caller's `open`
  // does the rest, which includes asking the person; it gets a `late` flag that is set if this stops waiting, so that a yes given
  // after the other app has been told it timed out does nothing.
  async openDocumentRequest(params) {
    const from = this.caller(params);
    if (typeof params.path !== 'string' || !params.path) {
      if (typeof params.text === 'string') throw new LinkError('not_allowed', `${this.name} takes a book as a file, not as text.`);
      throw new LinkError('bad_request', 'Give the path of the book file.');
    }
    if (!this.open) throw new LinkError('unknown_method', `${this.name} doesn’t have that method.`);
    if (this.opening) throw new LinkError('busy', `${this.name} is already asking about a book.`);
    this.opening = true;
    const sent = { late: false };
    let timer;
    try {
      const answer = await Promise.race([
        Promise.resolve().then(() => this.open({ from: { id: from.id, name: cleanName(from.name, from.id) }, path: params.path, sent })),
        new Promise((resolve) => { timer = setTimeout(() => { sent.late = true; resolve('timed_out'); }, this.askMs); }),
      ]);
      if (answer === 'timed_out') throw new LinkError('timed_out', 'Nobody answered.');
      return { opened: answer === true };
    } catch (error) {
      if (error instanceof LinkError) throw error;
      if (OPEN_REFUSALS.includes(error?.code) && typeof error.message === 'string') throw new LinkError(error.code, cleanName(error.message, 'That book couldn’t be opened.'));
      throw new LinkError('failed', `${this.name} couldn’t open that book.`);
    } finally {
      clearTimeout(timer);
      this.opening = false;
    }
  }

  unlinkRequest(params) {
    const { id } = this.caller(params);
    const links = this.load();
    delete links[id];
    this.save(links);
    return { unlinked: true };
  }

  // Every app that's left a file in the folder and answers.
  async found() {
    let names = [];
    try {
      names = fs.readdirSync(this.folder);
    } catch {
      return [];
    }
    const seen = await Promise.all(names.filter((name) => name.endsWith('.json') && name !== `${this.id}.json`).map(async (name) => {
      try {
        const info = JSON.parse(fs.readFileSync(path.join(this.folder, name), 'utf8'));
        // An app on another protocol is still found, so it can be told it needs an update. Whether it can be linked is decided below.
        if (!Number.isInteger(info?.protocol) || info.protocol < 1 || !validId(info.id) || `${info.id}.json` !== name || !validEndpoint(info.endpoint, this.platform)) return null;
        const hello = await call(info.endpoint, 'hello', {}, 1500);
        return { id: info.id, name: cleanName(info.name, info.id), endpoint: info.endpoint, ...describeHello(hello, info) };
      } catch {
        return null;
      }
    }));
    return seen.filter(Boolean);
  }

  async reach(id) {
    const found = (await this.found()).find((item) => item.id === id);
    if (!found) throw new LinkError('not_running', 'That app isn’t running.');
    if (!linkability({ mine: MINE, theirs: found }).ok) throw new LinkError('needs_update', `${UPDATE.needs}.`);
    return found;
  }

  // Asks another app to link with this one. The person answers over there.
  async pairWith(id) {
    if (!this.safe()) throw new LinkError('no_safe_store', 'This computer has no safe place to keep a link.');
    const other = await this.reach(id);
    const result = await call(other.endpoint, 'pair', { app: this.id, name: this.name, protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, accepts: ACCEPTS }, ASK_MS + 5000);
    if (typeof result?.key !== 'string' || !/^[0-9a-f]{64}$/.test(result.key)) throw new LinkError('failed', 'That app didn’t finish linking.');
    this.save({ ...this.load(), [id]: { name: other.name, key: result.key } });
    return { name: other.name };
  }

  // Hands a linked app the file of a book going back to it. The person answers over there.
  async sendBack(id, params) {
    return this.deliver(id, 'send_back', params);
  }

  // Tells a linked app that a book is finished. It goes on a list there for the person to accept.
  async recordMade(id, params) {
    return this.deliver(id, 'record_made', params);
  }

  async deliver(id, method, params) {
    const link = this.load()[id];
    if (!link) throw new LinkError('not_linked', 'That app isn’t linked.');
    const other = await this.reach(id);
    return call(other.endpoint, method, { app: this.id, key: link.key, ...params }, ASK_MS + 5000);
  }

  // What a linked app that's running says it's doing, or nothing if it can't say.
  async statusOf(id) {
    const link = this.load()[id];
    if (!link) throw new LinkError('not_linked', 'That app isn’t linked.');
    const other = await this.reach(id);
    const answer = await call(other.endpoint, 'status', { app: this.id, key: link.key }, 2500);
    const state = STATES.includes(answer?.state) ? answer.state : 'idle';
    return { state, line: cleanName(answer?.line, '') };
  }

  // Forgets a link here, and tells the other app if it's there to hear it.
  async unlink(id) {
    const links = this.load();
    const link = links[id];
    if (!link) return;
    delete links[id];
    this.save(links);
    try {
      const other = await this.reach(id);
      await call(other.endpoint, 'unlink', { app: this.id, key: link.key });
    } catch {
      // It isn't running, or it has forgotten already.
    }
  }
}

module.exports = { ACCEPTS, APP_ID, APP_NAME, AppLink, LinkError, MIN_PROTOCOL, PROTOCOL, call, cleanName, describeHello, endpointFor, sharedFolder, validEndpoint };
