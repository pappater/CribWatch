import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const certsDir = path.resolve(process.cwd(), 'certs');
fs.mkdirSync(certsDir, { recursive: true });

const lanIps = [];
const interfaces = os.networkInterfaces();
for (const iface of Object.values(interfaces)) {
  if (!iface) continue;
  for (const alias of iface) {
    if (alias.family === 'IPv4' && !alias.internal) {
      lanIps.push(alias.address);
    }
  }
}

const sanEntries = ['DNS:localhost', 'IP:127.0.0.1', ...lanIps.map((ip) => `IP:${ip}`)];
const opensslConfig = `[req]
default_bits = 2048
prompt = no
default_md = sha256
x509_extensions = v3_req
distinguished_name = dn

[dn]
CN = CribWatch Local Nursery

[v3_req]
subjectAltName = ${sanEntries.join(',')}
`;

const confPath = path.join(certsDir, 'openssl.cnf');
const keyPath = path.join(certsDir, 'key.pem');
const certPath = path.join(certsDir, 'cert.pem');

fs.writeFileSync(confPath, opensslConfig);

try {
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-nodes',
      '-days',
      '825',
      '-newkey',
      'rsa:2048',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-config',
      confPath,
    ],
    { stdio: 'inherit' },
  );
  fs.unlinkSync(confPath);
  console.log('\nLocal HTTPS certificate generated in ./certs/');
  console.log('Now run: npm start');
  for (const ip of lanIps) {
    console.log(`  Open on Android phones: https://${ip}:3000`);
  }
} catch (err) {
  console.error('Failed to generate HTTPS cert with openssl:', err);
  process.exit(1);
}
