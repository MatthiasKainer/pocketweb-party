// Plain HTTP to the local relay with a real Host header, so short names (anna.pocketweb.party) and the edge cache
// behave as in production. The HOST_FROM header the Worker also understands is sent too.
import http from 'node:http';

export function relayRequest(port, { host = 'pocketweb.party', method = 'GET', path = '/', headers = {}, body = null, timeout = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { ...headers, host, 'x-test-host': host } }, res => {
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('relay request timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
