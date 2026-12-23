import net from 'node:net';

/** عناوين الـ proxies الداخلية: loopback والشبكات الخاصة وlink-local (Cloud Run). */
const internal = new net.BlockList();
internal.addSubnet('127.0.0.0', 8, 'ipv4');
internal.addSubnet('10.0.0.0', 8, 'ipv4');
internal.addSubnet('172.16.0.0', 12, 'ipv4');
internal.addSubnet('192.168.0.0', 16, 'ipv4');
internal.addSubnet('169.254.0.0', 16, 'ipv4');
internal.addAddress('::1', 'ipv6');
internal.addSubnet('fc00::', 7, 'ipv6');
internal.addSubnet('fe80::', 10, 'ipv6');

function isInternal(address: string | undefined): boolean {
  const family = net.isIP(address ?? '');
  return family !== 0 && internal.check(address!, family === 6 ? 'ipv6' : 'ipv4');
}

/**
 * خيار trustProxy لـ Fastify: يثق في عدد `hops` من الـ proxies بشرط أن المتصل المباشر
 * عنوان داخلي. Fastify لم يعد يقبل الرقم وحده لأنه لا يتحقق ممن يرسل X-Forwarded-For.
 */
export function trustProxyHops(
  hops: number
): false | ((address: string, hop: number) => boolean) {
  if (hops <= 0) return false;
  return (address, hop) => hop < hops && (hop > 0 || isInternal(address));
}
