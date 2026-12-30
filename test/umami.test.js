// Umami statistics on the server side: off without config (no script tag, no
// CSP change), on with config (one script tag, the one Umami host in the CSP).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';
import { umamiConfig, umamiWarning } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { securityHeaders, umamiTag } from '../server/http.js';

const ID = '0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b';
const URL_ = 'https://stats.example.test';

let off;
let on;
before(async () => {
  off = await startTestServer({ buildId: 'umamioff', umami: null });
  on = await startTestServer({ buildId: 'umamion', umami: umamiConfig(URL_, ID) });
});
after(() => {
  off.close();
  on.close();
});

const csp = (res) => Object.fromEntries(res.headers.get('content-security-policy').split('; ').map((d) => {
  const [name, ...rest] = d.split(' ');
  return [name, rest];
}));

test('umamiConfig needs both a valid URL and a website id', () => {
  assert.equal(umamiConfig('', ''), null);
  assert.equal(umamiConfig(URL_, ''), null);
  assert.equal(umamiConfig('', ID), null);
  assert.equal(umamiConfig(URL_, 'not-a-uuid'), null);
  assert.equal(umamiConfig('javascript:alert(1)', ID), null);
  assert.equal(umamiConfig('stats.example.test', ID), null);
  assert.equal(umamiConfig('https://user:pw@stats.example.test', ID), null);
  assert.deepEqual(umamiConfig(`${URL_}/`, ID.toUpperCase()), { origin: URL_, script: `${URL_}/script.js`, websiteId: ID });
  assert.deepEqual(umamiConfig(`${URL_}/umami/`, ID), { origin: URL_, script: `${URL_}/umami/script.js`, websiteId: ID });
});

test('umamiConfig allows http only for this machine', () => {
  for (const url of ['http://stats.example.test', 'http://localhost.example.test', 'http://127.0.0.1.example.test', 'http://192.168.1.10:3001']) {
    assert.equal(umamiConfig(url, ID), null, url);
  }
  for (const url of ['http://localhost:3001', 'http://127.0.0.1:3001', 'http://[::1]:3001']) {
    assert.equal(umamiConfig(url, ID)?.origin, url);
  }
});

test('spaces and line ends around the values are ignored', () => {
  assert.deepEqual(umamiConfig(` ${URL_}\r\n`, `\t${ID} \r`), umamiConfig(URL_, ID));
  assert.equal(umamiConfig('  ', ' '), null);
});

test('a half or rejected config gives one warning at startup, without the values', async () => {
  for (const [url, id] of [[undefined, undefined], ['', ' '], [URL_, ID], [` ${URL_} `, `${ID}\r`]]) {
    assert.equal(umamiWarning(url, id), null);
  }
  for (const [url, id] of [[URL_, ''], [undefined, ID], [URL_, 'geheim-id'], ['http://stats.example.test', ID]]) {
    const text = umamiWarning(url, id);
    assert.match(text, /^Statistieken uit: /);
    for (const value of [url, id]) if (value) assert.ok(!text.includes(value), text);
  }
  const warnings = [];
  const log = { ...createLogger('silent'), warn: (msg) => warnings.push(msg) };
  const text = umamiWarning(URL_, '');
  const app = await startTestServer({ umami: null, umamiWarning: text, log });
  await app.close();
  assert.deepEqual(warnings, [text]);
});

test('without config: no script tag and the CSP is unchanged', async () => {
  const res = await fetch(`${off.base}/`);
  const html = await res.text();
  assert.ok(!html.includes('<!--umami-->'), 'placeholder is removed');
  assert.ok(!/data-website-id|script\.js/.test(html));
  assert.equal(html.match(/<script\b/g).length, 1, 'only the hub module');
  const c = csp(res);
  assert.deepEqual(c['script-src'], ["'self'"]);
  assert.ok(!c['connect-src'].some((s) => s.includes('example.test')));
  assert.equal(umamiTag({ umami: null }), '');
});

test('with config: one external script tag with the right attributes', async () => {
  const html = await (await fetch(`${on.base}/`)).text();
  const tags = html.match(/<script\b[^>]*>/g);
  assert.equal(tags.length, 2);
  const tag = tags.find((t) => t.includes('data-website-id'));
  assert.ok(tag.startsWith('<script defer '));
  assert.ok(tag.includes(`src="${URL_}/script.js"`));
  assert.ok(tag.includes(`data-website-id="${ID}"`));
  for (const attr of ['data-do-not-track', 'data-exclude-search', 'data-exclude-hash']) {
    assert.ok(tag.includes(`${attr}="true"`), attr);
  }
  // Page views come from stats.js only (virtual paths), never automatically.
  assert.ok(tag.includes('data-auto-track="false"'));
  // No inline code: the tag is empty and the hub module is still there.
  assert.ok(html.includes(`${tag}</script>`));
  assert.ok(html.includes('/v/umamion/public/js/hub.js'));
});

test('a $ in the Umami path ends up in the tag literally', async () => {
  const app = await startTestServer({ buildId: 'umamidollar', umami: umamiConfig(`${URL_}/a$&b$$c`, ID) });
  try {
    const html = await (await fetch(`${app.base}/`)).text();
    assert.ok(html.includes(`src="${URL_}/a$&amp;b$$c/script.js"`));
    assert.ok(!html.includes('<!--umami-->'));
  } finally {
    await app.close();
  }
});

test('with config: only that Umami host is added to script-src and connect-src', async () => {
  const res = await fetch(`${on.base}/`);
  const c = csp(res);
  assert.deepEqual(c['script-src'], ["'self'", URL_]);
  assert.equal(c['connect-src'].at(-1), URL_);
  assert.equal(c['connect-src'].filter((s) => s.includes('example.test')).length, 1);
  for (const d of ['default-src', 'style-src', 'img-src']) assert.ok(!c[d].includes(URL_), d);
  // Same helper, same result.
  const headers = securityHeaders({ headers: { host: 'x' } }, { allowedOrigins: [], umami: umamiConfig(URL_, ID) });
  assert.match(headers['Content-Security-Policy'], /script-src 'self' https:\/\/stats\.example\.test;/);
});

test('the HTML ETag differs with and without config; assets stay the same', async () => {
  const a = await fetch(`${off.base}/`);
  const b = await fetch(`${on.base}/`);
  assert.notEqual(a.headers.get('etag').replace('umamioff', ''), b.headers.get('etag').replace('umamion', ''));
  const js = await fetch(`${on.base}/js/hub.js`);
  assert.equal(js.headers.get('content-security-policy'), null);
});

test('the phone controller page /pad: strict CSP, no Umami even with config, no inline code', async () => {
  const res = await fetch(`${on.base}/pad`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(!html.includes('stats.example.test') && !html.includes('data-website-id'), 'no statistics on /pad');
  assert.ok(html.includes('/v/umamion/public/js/pad.js'), 'build id injected');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'no inline script');
  assert.ok(!/\sstyle=/.test(html), 'no inline style');
  const policy = csp(res);
  assert.deepEqual(policy['style-src'], ["'self'"]);
  assert.deepEqual(policy['script-src'], ["'self'"], 'the Umami host is not even allowed here');
  assert.ok(!policy['connect-src'].includes(URL_));
  assert.equal(res.headers.get('referrer-policy'), 'same-origin');
});
