import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { trustProxyHops } from '../lib/trust-proxy.js';

async function seenIp(hops: number, remoteAddress: string, forwardedFor: string) {
  const app = Fastify({ trustProxy: trustProxyHops(hops) });
  app.get('/', async (req) => req.ip);
  const res = await app.inject({
    url: '/',
    remoteAddress,
    headers: { 'x-forwarded-for': forwardedFor }
  });
  await app.close();
  return res.body;
}

it('behind one proxy, uses the address the proxy added and ignores a forged one', async () => {
  expect(await seenIp(1, '169.254.1.1', '9.9.9.9, 41.1.1.1')).toBe('41.1.1.1');
  expect(await seenIp(1, '::ffff:169.254.1.1', '41.1.1.2')).toBe('41.1.1.2');
});

it('with a load balancer in front, skips both hops', async () => {
  expect(await seenIp(2, '169.254.1.1', '9.9.9.9, 41.1.1.1, 35.191.0.1')).toBe('41.1.1.1');
});

it('ignores the header from a public peer or when no proxy is configured', async () => {
  expect(await seenIp(1, '41.2.2.2', '9.9.9.9')).toBe('41.2.2.2');
  expect(await seenIp(0, '127.0.0.1', '9.9.9.9')).toBe('127.0.0.1');
});
