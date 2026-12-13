import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);

async function loadPlugin(path, globals = {}) {
  let render;
  const context = vm.createContext({
    CrossPoint: {
      registerPlugin(fn) { render = fn; },
    },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    DataView,
    Map,
    Date,
    Math,
    Array,
    String,
    Number,
    Object,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
    atob,
    btoa,
    setTimeout,
    ...globals,
  });
  const source = await readFile(new URL(path, root), 'utf8');
  vm.runInContext(source, context, { filename: path });
  assert.equal(typeof render, 'function', path + ' should register a render function');
  return { render, context };
}

function fakeDocument(ids) {
  const elements = Object.fromEntries(ids.map((id) => [id, {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: id === 'lib-fulfill',
    onclick: null,
    onchange: null,
  }]));
  return {
    elements,
    getElementById(id) {
      assert.ok(elements[id], 'unexpected element lookup: ' + id);
      return elements[id];
    },
  };
}

function response({ status = 200, json, body = new ArrayBuffer(0), text = '' } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return json; },
    async arrayBuffer() { return body; },
    async text() { return text; },
  };
}

class XmlElement {
  constructor(attrs, text = '') {
    this.attrs = attrs;
    this.textContent = text;
  }
  getAttribute(name) { return this.attrs[name] || null; }
}

class TinyXmlDocument {
  constructor(source) {
    this.source = source;
  }
  getElementsByTagName(name) {
    return name === 'parsererror' ? [] : [];
  }
  getElementsByTagNameNS(_namespace, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const paired = new RegExp(
      '<(?:[\\w.-]+:)?' + escaped + '\\b([^>]*)>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + escaped + '>',
      'gi');
    const selfClosing = new RegExp('<(?:[\\w.-]+:)?' + escaped + '\\b([^>]*)\\/\\s*>', 'gi');
    const out = [];
    let match;
    while ((match = paired.exec(this.source))) {
      out.push(new XmlElement(parseAttrs(match[1]), stripTags(match[2]).trim()));
    }
    while ((match = selfClosing.exec(this.source))) {
      out.push(new XmlElement(parseAttrs(match[1])));
    }
    return out;
  }
}

function parseAttrs(source) {
  const attrs = {};
  const pattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = pattern.exec(source))) attrs[match[1]] = match[2] ?? match[3] ?? '';
  return attrs;
}

function stripTags(source) {
  return source.replace(/<[^>]+>/g, '');
}

class TinyDomParser {
  parseFromString(source) { return new TinyXmlDocument(source); }
}

test('all plugin manifests satisfy the manifest contract', async () => {
  const plugins = ['hello', 'organize-by-author', 'dictionaries', 'inoink'];
  for (const plugin of plugins) {
    const manifest = JSON.parse(await readFile(new URL(plugin + '/manifest.json', root), 'utf8'));
    assert.equal(typeof manifest.title, 'string', plugin + ' needs a title');
    assert.ok(manifest.title.trim(), plugin + ' needs a non-empty title');
    assert.ok(['files', 'settings'].includes(manifest.mount), plugin + ' has an invalid mount');
  }
});

// The firmware only offers an update when the catalog version is a newer
// MAJOR.MINOR.PATCH than the installed manifest's, so both must use it.
test('every catalog entry and installed manifest version is MAJOR.MINOR.PATCH', async () => {
  const semver = /^\d+\.\d+\.\d+$/;
  const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
  for (const entry of catalog.plugins) {
    assert.match(String(entry.version), semver, entry.name + ' catalog version');
  }
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    let manifest;
    try { manifest = JSON.parse(await readFile(new URL(entry.name + '/manifest.json', root), 'utf8')); }
    catch (e) { continue; }
    if (manifest.version !== undefined) assert.match(String(manifest.version), semver, entry.name + ' manifest version');
  }
});

test('InoInk manifest and catalog explicitly allowlist its static payload', async () => {
  const manifest = JSON.parse(await readFile(new URL('inoink/manifest.json', root), 'utf8'));
  const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
  const entry = catalog.plugins.find((plugin) => plugin.name === 'inoink');
  const files = ['manifest.json', 'device.json', 'plugin.js', 'README.md', 'LICENSE'];
  assert.deepEqual(manifest.files, files);
  assert.deepEqual(entry.files, files);
  assert.equal(entry.base, 'https://raw.githubusercontent.com/itsthisjustin/sd-plugins/main/inoink/');
  assert.equal(manifest.version, entry.version);
  assert.match(await readFile(new URL('inoink/plugin.js', root), 'utf8'), /SPDX-License-Identifier: AGPL-3\.0-or-later/);
  assert.match(await readFile(new URL('inoink/README.md', root), 'utf8'), /AGPL-3\.0-or-later/);
  assert.doesNotMatch(JSON.stringify(files), /config\.json|token/i);
  await assert.rejects(readFile(new URL('inoink/config.json', root)));
});

test('InoInk setup card opens only fixed loopback setup and stores no credentials', async () => {
  const { render } = await loadPlugin('inoink/plugin.js');
  const status = { textContent: '' };
  const button = { onclick: null };
  const lookups = [];
  const opened = [];
  const container = {
    innerHTML: '',
    querySelector(selector) {
      lookups.push(selector);
      if (selector === '#inoink-status') return status;
      if (selector === '#inoink-sign-in') return button;
      throw new Error('unexpected selector ' + selector);
    },
  };
  render(container, {
    name: 'inoink',
    relay() { throw new Error('must not relay'); },
    writeFile() { throw new Error('must not write'); },
    fetchToSd() { throw new Error('must not download'); },
  });
  assert.match(container.innerHTML, /inoink-crosspoint setup --data DIR/);
  assert.match(container.innerHTML, /Sign in with Inoreader/);
  assert.doesNotMatch(container.innerHTML, /<input|password|app key/i);
  assert.deepEqual(lookups, ['#inoink-status', '#inoink-sign-in']);
  const window = { open(...args) { opened.push(args); } };
  // The registered callback closes over the page's window; run in a context with a stub.
  const plugin = await readFile(new URL('inoink/plugin.js', root), 'utf8');
  const context = vm.createContext({ CrossPoint: { registerPlugin(fn) { fn(container, {}); } }, window });
  vm.runInContext(plugin, context);
  button.onclick();
  assert.deepEqual(opened, [['http://127.0.0.1:8788/setup', '_blank', 'noopener,noreferrer']]);
  assert.match(status.textContent, /Setup opened/);
  assert.doesNotMatch(status.textContent, /<|>/);
});

test('hello renders its settings card', async () => {
  const { render } = await loadPlugin('hello/plugin.js');
  const container = { innerHTML: '' };
  render(container, { name: 'hello' });
  assert.match(container.innerHTML, /Hello from the SD card/);
  assert.match(container.innerHTML, /plugin\.js/);
});

test('organizer uses the creator file-as and moves a rights sidecar', async () => {
  const document = fakeDocument(['org-go', 'org-status']);
  const moves = [];
  const files = new Map([
    ['META-INF/container.xml',
      "<container><rootfiles><rootfile full-path='OPS/package.opf'/></rootfiles></container>"],
    ['OPS/package.opf',
      '<package xmlns:dc="http://purl.org/dc/elements/1.1/">' +
      '<metadata><dc:title opf:file-as="Wrong Title">Title</dc:title>' +
      '<dc:creator id="author" opf:file-as="Le Guin, Ursula">Ursula K. Le Guin</dc:creator>' +
      '</metadata></package>'],
  ]);
  const JSZip = {
    async loadAsync() {
      return {
        file(path) {
          const content = files.get(path);
          return content === undefined ? null : { async: async () => content };
        },
      };
    },
  };
  async function fetch(url, options = {}) {
    if (url.startsWith('/api/files')) {
      return response({ json: [
        { name: 'Earthsea.epub', isDirectory: false, isEpub: true },
        { name: 'Earthsea.epub.rights', isDirectory: false, isEpub: false },
      ] });
    }
    if (url.startsWith('/download')) return response();
    if (url === '/mkdir') return response();
    if (url === '/move') {
      const form = new URLSearchParams(options.body);
      moves.push({ path: form.get('path'), dest: form.get('dest') });
      return response();
    }
    throw new Error('unexpected fetch: ' + url);
  }

  const { render } = await loadPlugin('organize-by-author/plugin.js', {
    document,
    window: { location: { search: '?path=%2FBooks' } },
    DOMParser: TinyDomParser,
    JSZip,
    fetch,
  });
  const container = { innerHTML: '' };
  render(container, { name: 'organize-by-author' });
  await document.elements['org-go'].onclick();

  assert.deepEqual(moves, [
    { path: '/Books/Earthsea.epub', dest: '/Books/Le Guin, Ursula' },
    { path: '/Books/Earthsea.epub.rights', dest: '/Books/Le Guin, Ursula' },
  ]);
  assert.match(document.elements['org-status'].textContent, /Filed 1/);
});

test('dictionaries installs through redirects and sets the active dictionary through the settings API', async () => {
  const document = fakeDocument([
    'fd-status', 'fd-list', 'fd-active', 'fd-set-active', 'fd-search', 'fd-active-note',
    'fd-install-afr-deu', 'fd-install-eng-deu', 'fd-remove-afr-deu', 'fd-remove-eng-deu',
  ]);
  const index = { items: [
    { id: 'afr-deu', title: 'Afrikaans - German', author: '4k entries, 0.1 MB',
      base: 'https://github.com/example/releases/download/freedict/',
      files: ['afr-deu.ifo', 'afr-deu.idx', 'afr-deu.dict.dz'] },
    { id: 'eng-deu', title: 'English - German', author: '460k entries, 31.3 MB',
      base: 'https://github.com/example/releases/download/freedict/',
      files: ['eng-deu.ifo', 'eng-deu.idx', 'eng-deu.dict.dz'] },
  ] };
  const writes = [];
  const downloads = [];
  const api = {
    dir: '/.crosspoint/plugins/dictionaries',
    async relay(method, url) {
      assert.equal(method, 'HEAD');
      if (url.includes('github.com/example')) {
        return { status: 302, body: '', headers: [['Location', url.replace('github.com/example', 'objects.example.com')]] };
      }
      return { status: 200, body: '', headers: [] };
    },
    async writeFile(path, dataB64) {
      writes.push({ path, data: Buffer.from(dataB64, 'base64').toString('utf8') });
      return { ok: true, bytes: dataB64.length };
    },
    async fetchToSd(url, dest) {
      downloads.push({ url, dest });
      return { status: 200, bytes: 1000, complete: true };
    },
  };
  const settingsPosts = [];
  async function fetch(url, init) {
    if (url.startsWith('https://raw.githubusercontent.com/')) return response({ json: index });
    if (url.startsWith('/api/files')) return response({ json: [{ name: 'afr-deu', isDirectory: true }] });
    if (url === '/api/settings' && init && init.method === 'POST') {
      settingsPosts.push(JSON.parse(init.body));
      return response({ text: 'Applied 1 setting(s)' });
    }
    if (url === '/api/settings') {
      return response({ json: [{ key: 'dictionaryName', type: 'enum', value: 1, options: ['None', 'afr-deu', 'eng-deu'] }] });
    }
    throw new Error('unexpected fetch: ' + url);
  }

  const { render } = await loadPlugin('dictionaries/plugin.js', { document, fetch });
  await render({ innerHTML: '' }, api);

  assert.match(document.elements['fd-status'].textContent, /2 dictionaries available/);
  assert.match(document.elements['fd-active'].innerHTML, /afr-deu/);
  assert.equal(document.elements['fd-active'].value, 'afr-deu');
  assert.match(document.elements['fd-list'].innerHTML, /English - German/);

  // Install follows the release-asset redirect before streaming to SD.
  await document.elements['fd-install-eng-deu'].onclick();
  assert.equal(downloads.length, 3);
  assert.equal(downloads[0].url, 'https://objects.example.com/releases/download/freedict/eng-deu.ifo');
  assert.equal(downloads[0].dest, '/dictionaries/eng-deu/eng-deu.ifo');
  assert.equal(downloads[2].dest, '/dictionaries/eng-deu/eng-deu.dict.dz');

  // Setting the active dictionary posts its option index; nothing writes settings.json.
  document.elements['fd-active'].value = 'eng-deu';
  await document.elements['fd-set-active'].onclick();
  assert.equal(writes.length, 0);
  assert.deepEqual(settingsPosts, [{ dictionaryName: 2 }]);
});


test('plugin store only offers a newer catalog version as an update', async () => {
  const src = await readFile(new URL('plugin-store/plugin.js', root), 'utf8');
  const body = /function isNewerVersion\(catalog, installed\) \{[\s\S]*?\n  \}\n/.exec(src);
  assert.ok(body, 'isNewerVersion not found in plugin-store/plugin.js');
  const isNewerVersion = new Function(body[0] + 'return isNewerVersion;')();
  assert.equal(isNewerVersion('1.1.0', '1.0.0'), true);
  assert.equal(isNewerVersion('0.1.10', '0.1.9'), true);
  assert.equal(isNewerVersion('1.0.0', '1.1.0'), false); // no downgrade offers
  assert.equal(isNewerVersion('1.2.0', '1.2.0'), false);
  assert.equal(isNewerVersion('1.0.0', null), true); // installed copy without a version
  assert.equal(isNewerVersion('1.2', '1.0.0'), false); // catalog must be MAJOR.MINOR.PATCH
});
