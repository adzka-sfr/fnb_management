// Cek kesiapan sebelum menjalankan aplikasi: versi Node, file .env, koneksi database, dan status migrasi.
// Jalankan: npm run cek
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const api = join(root, 'apps/api');
const require = createRequire(join(api, 'package.json'));
let gagal = 0;
let langkah = '';
const ok = (m) => console.log(`  ✅ ${m}`);
const salah = (m, saran) => { gagal++; console.log(`  ❌ ${m}${saran ? `\n     → ${saran}` : ''}`); };
const info = (m, cmd) => { langkah ||= cmd; console.log(`  ℹ️  ${m} → jalankan: ${cmd}`); };

console.log('\nCek kesiapan F&B Management\n');

// 1. Node
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj > 22 || (maj === 22 && min >= 12)) ok(`Node ${process.versions.node}`);
else salah(`Node ${process.versions.node} terlalu lama, butuh 22.12 atau lebih baru`, 'Mac: brew install node@22  (atau unduh LTS dari nodejs.org)');

// 2. Paket terpasang
if (existsSync(join(root, 'node_modules')) && existsSync(join(api, 'src/generated/prisma'))) ok('Paket sudah terpasang');
else salah('Paket belum terpasang', 'jalankan: npm install');

// 3. File .env
const envPath = join(api, '.env');
let url;
if (!existsSync(envPath)) {
  salah('File apps/api/.env belum ada', 'jalankan: cp apps/api/.env.example apps/api/.env  lalu sesuaikan DATABASE_URL');
} else {
  const m = readFileSync(envPath, 'utf8').match(/^\s*DATABASE_URL\s*=\s*"?([^"\n]+)"?/m);
  url = m?.[1];
  if (url) ok(`DATABASE_URL: ${url.replace(/:[^:@/]*@/, ':****@')}`);
  else salah('DATABASE_URL kosong di apps/api/.env');
}

// 4. Database
if (url) {
  let mariadb;
  try { mariadb = require('mariadb'); } catch { /* paket belum terpasang, sudah dilaporkan di atas */ }
  if (mariadb) {
    const u = new URL(url);
    const db = u.pathname.replace(/^\//, '');
    const cfg = { host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), allowPublicKeyRetrieval: true, connectTimeout: 5000 };
    let conn;
    try {
      conn = await mariadb.createConnection(cfg);
      const [{ v }] = await conn.query('SELECT VERSION() AS v');
      ok(`Terhubung ke server database (${/mariadb/i.test(v) ? 'MariaDB' : 'MySQL'} ${v.split('-')[0]})`);
      await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.query(`USE \`${db}\``);
      ok(`Database "${db}" tersedia`);
      const tables = await conn.query("SHOW TABLES LIKE '_prisma_migrations'");
      const total = readdirSync(join(api, 'prisma/migrations')).filter((d) => /^\d/.test(d)).length;
      if (!tables.length) info('Tabel belum dibuat', 'npm run db:setup');
      else {
        const [{ n }] = await conn.query('SELECT COUNT(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL');
        if (Number(n) < total) info(`Ada ${total - Number(n)} migrasi baru`, 'npm run db:setup');
        else {
          const [{ t }] = await conn.query("SELECT COUNT(*) AS t FROM Tenant WHERE slug = 'kopi-senja'");
          if (Number(t)) ok('Tabel dan data contoh sudah siap');
          else info('Tabel siap, data contoh belum ada', 'npm run db:seed');
        }
      }
    } catch (e) {
      const saran = {
        ECONNREFUSED: 'server MySQL belum jalan. XAMPP: buka manager-osx lalu Start "MySQL Database". Docker: docker compose up -d',
        ER_ACCESS_DENIED_ERROR: 'user/password di DATABASE_URL salah. XAMPP bawaan: mysql://root@127.0.0.1:3306/fnb',
        ER_DBACCESS_DENIED_ERROR: 'user ini tidak boleh membuat database. Buat database-nya dulu atau pakai user root',
      }[e.code];
      salah(`Gagal ke database: ${e.code ?? ''} ${e.message.split('\n')[0]}`, saran);
    } finally {
      await conn?.end();
    }
  }
}

if (gagal) console.log(`\n${gagal} hal perlu dibereskan dulu.\n`);
else if (langkah) console.log(`\nHampir siap. Jalankan: ${langkah}  lalu: npm run dev\n`);
else console.log('\nSemua siap. Jalankan: npm run dev  lalu buka http://localhost:5173\n');
process.exit(gagal ? 1 : 0);
