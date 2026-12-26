// Client addresses: keys for limits and logs, and the proxy headers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, createIpHasher, ipKey, logOrigin, widerKey } from '../server/ip.js';

test('ipKey: IPv4 as is, IPv6 per /64 network', () => {
  assert.equal(ipKey('192.0.2.7'), '192.0.2.7');
  assert.equal(ipKey('::ffff:192.0.2.7'), '192.0.2.7');
  assert.equal(ipKey('::ffff:c000:207'), '192.0.2.7');
  const home = ipKey('2001:db8:1:2::1');
  assert.equal(home, '2001:db8:1:2::/64');
  for (const same of ['2001:db8:1:2:ffff:1:2:3', '2001:0DB8:0001:0002:0:0:0:9', '2001:db8:1:2::192.0.2.7', '2001:db8:1:2::1%eth0']) {
    assert.equal(ipKey(same), home, same);
  }
  assert.notEqual(ipKey('2001:db8:1:3::1'), home);
  assert.equal(ipKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipKey('::1'), '0:0:0:0::/64');
  for (const bad of ['', null, undefined, '::::', '1.2.3', 'x'.repeat(50)]) assert.equal(ipKey(bad), 'unknown');
});

test('widerKey: the /48 network, for IPv6 only', () => {
  assert.equal(widerKey(ipKey('2001:db8:1:2::1')), '2001:db8:1::/48');
  assert.equal(widerKey(ipKey('2001:db8:1:ff::1')), '2001:db8:1::/48');
  assert.equal(widerKey('192.0.2.7'), null);
  assert.equal(widerKey('unknown'), null);
});

test('proxy headers only count when the request comes from the proxy', () => {
  const req = (remoteAddress, headers) => ({ socket: { remoteAddress }, headers });
  const cf = { 'cf-connecting-ip': '192.0.2.7', 'x-real-ip': '198.51.100.1' };
  assert.equal(clientIp(req('::ffff:127.0.0.1', cf), 'loopback'), '192.0.2.7');
  assert.equal(clientIp(req('203.0.113.9', cf), 'loopback'), '203.0.113.9');
  assert.equal(clientIp(req('203.0.113.9', cf), 'always'), '192.0.2.7');
  assert.equal(clientIp(req('127.0.0.1', cf), 'never'), '127.0.0.1');
  assert.equal(clientIp(req('127.0.0.1', { 'cf-connecting-ip': 'nope', 'x-forwarded-for': '10.0.0.1, 192.0.2.8' }), 'loopback'), '192.0.2.8');
  assert.equal(clientIp(req('127.0.0.1', {}), 'loopback'), '127.0.0.1');
});

test('origins in the logs: only a host name', () => {
  assert.equal(logOrigin('https://games.example:8443'), 'games.example');
  for (const ip of ['http://192.0.2.7:3000', 'http://192.0.2.7.', 'https://3221225991', 'http://[2001:db8::1]:3000']) assert.equal(logOrigin(ip), 'ip', ip);
  assert.equal(logOrigin(undefined), 'none');
  assert.equal(logOrigin('null'), 'invalid');
  assert.equal(logOrigin('192.0.2.7'), 'invalid');
  assert.equal(logOrigin('app://192.0.2.7'), 'other');
});

test('addresses in the logs: a short hash that changes every day', () => {
  const hash = createIpHasher();
  const day = 86_400_000;
  const today = hash('192.0.2.7', day * 10);
  assert.match(today, /^[0-9a-f]{10}$/);
  assert.equal(hash('192.0.2.7', day * 10 + 1000), today);
  assert.notEqual(hash('192.0.2.8', day * 10), today);
  assert.notEqual(hash('192.0.2.7', day * 11), today);
  assert.notEqual(createIpHasher()('192.0.2.7', day * 10), today, 'every server start has its own key');
});
