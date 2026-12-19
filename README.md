# F&B Management System

Aplikasi kasir dan manajemen outlet F&B (cafe, restoran, usaha kuliner). Repo ini berisi:

- `apps/api` — backend **NestJS 12 + Prisma 7 + MySQL**
- `apps/web` — frontend **Vue 3 + TypeScript + Vite + Tailwind CSS 4 + Pinia**

Saat produksi, backend juga menyajikan hasil build frontend, jadi cukup **satu aplikasi Node.js** (cocok untuk Hostinger Web Apps).

## Tahap 1: kasir dasar

- Login pemilik (email + kata sandi saja) dan kasir/dapur (PIN 4 angka di perangkat yang sudah didaftarkan pemilik)
- Peran Pemilik, Kasir, dan Dapur, plus fondasi Super Admin untuk penyedia platform
- Perangkat terdaftar: pemilik membuat link aktivasi sekali pakai (dengan kode QR) untuk tiap HP/tablet
- Keluar otomatis saat perangkat tidak dipakai: menit bebas per peran (pemilik/kasir/dapur) dan khusus per akun; buka kunci akun yang salah PIN
- Pilih karyawan yang tampil di layar PIN tiap perangkat
- Kelola kategori, menu, harga, foto (dipotong persegi), Signature, dan tandai stok habis; pilih banyak menu sekaligus atau seret ke kategori
- Stok menu: berkurang saat terjual, kembali saat batal, tampil di tiap menu kasir, batas menipis per menu
- Bahan baku (gas, beras, es batu, ...): catat masuk, pakai, terbuang, hitung ulang, dengan riwayat dan peringatan menipis
- Grup opsi menu (ukuran, gula, es, tambahan berbayar) yang dipasang ke banyak menu sekaligus
- Meja: pemilik membuat daftar meja per area dan menggambar denah (dinding, pintu, bar, zona, meja kotak/bundar, kursi); kasir memilih meja dari daftar atau denah; meja tetap terisi sampai dikosongkan
- Layar dapur: antrean dan kolom "Siap diantar" untuk pelayan, batas waktu kuning/merah diatur pemilik
- Realtime antar perangkat lewat WebSocket (socket.io di `/api/socket.io`), dengan polling sebagai cadangan
- Desain struk: kertas 58/80 mm, logo, teks, dan isi struk dengan pratinjau langsung
- Kasir: kategori vertikal + pencarian, keranjang, dine-in (nomor meja) atau take away, catatan per item, bayar tunai dengan numpad di layar, nominal cepat, dan kembalian, struk di layar dan cetak lewat browser, simpan pesanan untuk dibayar nanti
- Daftar pesanan (dibuka, lunas, dibatalkan) dengan detail dan cetak ulang struk
- Ringkasan penjualan hari ini
- Pengaturan khusus pemilik: tampilan (warna, font, terang/gelap), menu navigasi (tampil, urutan, 4 menu bar bawah HP, akses kasir), info outlet dan pajak
- Tampilan responsif: menu samping di laptop/tablet, bar bawah di HP, header tetap saat scroll

## Tahap 2: kasir operasional

- Peran baru: **Manajer**, **Pelayan**, **Gudang** (selain Kasir dan Dapur); hak akses menu diatur per peran di Pengaturan › Menu & hak akses
- Pajak (PBJT/PB1), service charge, dan pembulatan total per outlet; tampil di keranjang dan struk
- Bayar tunai, QRIS statis (gambar QRIS outlet, konfirmasi manual), kartu debit/kredit, transfer, lainnya, atau campuran
- Open bill: simpan tagihan, tambah item belakangan (dapur melihat item tambahan), lanjutkan dari meja atau daftar tagihan
- Diskon manual (persen/nominal), void item, dan batal pesanan dengan **PIN manajer**; tercatat di **Jejak aktivitas**
- **Kas & shift**: buka kas dengan modal, kas masuk/keluar, laporan X, tutup kas dengan hitung per pecahan, laporan Z dan selisih
- **Laporan penjualan**: per hari, per jam, per metode bayar, menu terlaris, per kasir, unduh CSV

### Multi-outlet dan paket fitur

Data dirancang untuk dijual ke banyak usaha sejak awal:

- `Tenant` (usaha) punya banyak `Outlet`, karyawan, menu, dan pesanan sendiri.
- Setiap modul punya **kode fitur** (`POS`, `ORDERS`, `MENU`, `MENU_MODIFIER`, `REPORT_BASIC`, `KDS`, `INVENTORY`, dst.; lihat `apps/api/src/common/nav.ts`).
- `Plan` (paket) berisi daftar fitur; `OutletFeature` bisa menyalakan/mematikan fitur per outlet di luar paket.
- Menu hanya tampil jika **fiturnya aktif di paket outlet dan perannya diizinkan**. Backend mengecek hal yang sama di setiap endpoint, jadi menyembunyikan menu juga mengunci API-nya.
- Panel super admin untuk mengelola paket belum dibangun; fondasinya sudah ada di database.

## Menjalankan di laptop

Yang dibutuhkan:

- **Node.js 22.12 atau lebih baru** (cek: `node -v`)
- **MySQL 8** (atau MariaDB 10.6+). Pilih salah satu:
  - Docker: `docker compose up -d` dari folder repo ini (otomatis membuat database `fnb`, user `fnb`, sandi `fnb`)
  - MySQL yang terpasang sendiri (Homebrew, installer resmi, dll.), lalu buat database dan user:
    ```sql
    CREATE DATABASE fnb;
    CREATE USER 'fnb'@'localhost' IDENTIFIED BY 'fnb';
    GRANT ALL PRIVILEGES ON *.* TO 'fnb'@'localhost';
    ```
    (Hak `*.*` dibutuhkan Prisma saat `migrate dev` untuk membuat database bayangan sementara.)

 - **XAMPP** di Mac juga bisa: Start "MySQL Database" di manager-osx, lalu `DATABASE_URL="mysql://root@127.0.0.1:3306/fnb"`.

Langkah (panduan lengkap untuk Mac dan checklist tes ada di [docs/PENGUJIAN.md](docs/PENGUJIAN.md)):

```bash
npm install
cp apps/api/.env.example apps/api/.env   # sesuaikan DATABASE_URL bila perlu
npm run cek                              # cek Node, .env, dan koneksi database
npm run db:setup                         # buat tabel + isi data contoh
npm run dev                              # API di :3000, web di :5173
```

Buka **http://localhost:5173**. Untuk mencoba dari HP/tablet di Wi-Fi yang sama, buka alamat "Network" yang muncul di terminal (mis. `http://192.168.1.10:5173`).

### Akun contoh

| Peran | Cara masuk |
| --- | --- |
| Pemilik (Maya Sari) | Email `pemilik@kopisenja.test`, sandi `pemilik123` |
| Kasir (Rina Putri) | PIN `1234` |
| Kasir (Dimas Arya) | PIN `5678` |
| Dapur (Bayu Dapur) | PIN `2468` |
| Manajer (Sari Manajer) | PIN `9999` (juga untuk menyetujui void/diskon/kas keluar) |
| Pelayan (Joko Pelayan) | PIN `1111` |
| Gudang (Wawan Gudang) | PIN `3333` |
| Super Admin platform | Email `admin@platform.test`, sandi `admin12345` |

Perangkat baru didaftarkan dengan dua cara: pemilik masuk dengan email di perangkat itu, atau pemilik membuat **link aktivasi** di **Pengaturan › Perangkat** lalu link/QR-nya dibuka di perangkat tujuan. Setelah terdaftar, layar masuk menampilkan pilihan kasir/dapur + PIN.

## Skenario uji Tahap 1

Checklist lengkap: [docs/PENGUJIAN.md](docs/PENGUJIAN.md).

1. Masuk sebagai pemilik, buka **Menu & harga > Daftar menu**, tambah kategori dan menu dengan foto dan harga.
2. Keluar, masuk sebagai kasir Rina dengan PIN, pilih menu, ubah jumlah, pilih dine-in (isi meja) atau take away.
3. Pilih menu yang punya opsi (mis. Kopi Susu Gula Aren), atur ukuran/gula/es/tambahan dan catatan.
4. Bayar tunai, coba tombol nominal cepat, lihat kembalian, lalu cetak struk.
5. Tandai satu menu habis di Daftar menu; pastikan tidak bisa dipilih di kasir.
6. Simpan pesanan tanpa bayar, lalu bayar dari halaman **Pesanan**. Batalkan satu pesanan (kasir hanya bisa membatalkan yang belum dibayar).
7. Lihat **Ringkasan** penjualan hari ini.
8. Sebagai pemilik, buka **Pengaturan › Tampilan & tema** (warna, font, gelap) dan **Menu navigasi** (sembunyikan menu, ubah urutan, pilih 4 menu bar bawah HP, matikan akses kasir ke Ringkasan), lalu masuk lagi sebagai kasir untuk melihat hasilnya.
9. Coba tampilan di laptop, tablet, dan HP.

## Perintah lain

| Perintah | Fungsi |
| --- | --- |
| `npm run cek` | Cek kesiapan: versi Node, file .env, koneksi database, migrasi |
| `npm run dev` | Jalankan API dan web sekaligus (mode pengembangan) |
| `npm run build` | Build web lalu API untuk produksi |
| `npm start` | Jalankan hasil build (API + web di satu port) |
| `npm run db:migrate` | Buat migrasi baru setelah mengubah `apps/api/prisma/schema.prisma` |
| `npm run db:deploy` | Terapkan migrasi di server produksi (tanpa menghapus data) |
| `npm run db:setup` | Buat tabel lalu isi data contoh (pertama kali) |
| `npm run db:seed` | Isi data contoh (aman diulang) |
| `npm run db:reset` | Hapus semua data, buat ulang tabel, isi data contoh |
| `npm test` | Uji API otomatis (butuh database berisi data contoh) |

## Catatan deploy ke Hostinger (Web Apps Node.js)

Ringkasnya, nanti setelah Tahap 1 lolos uji:

1. Buat database MySQL di hPanel, isi `DATABASE_URL` dan `JWT_SECRET` (teks acak panjang) sebagai environment variable.
2. Perintah build: `npm install && npm run build && npm run db:deploy`; perintah start: `npm start`; versi Node 22.
3. Isi data awal sekali dengan `npm run db:seed` (atau buat tenant/outlet sendiri).

Realtime memakai WebSocket di alamat yang sama dengan aplikasi; Web Apps Node.js Hostinger mendukungnya. Bila proxy hosting memblokir WebSocket, socket.io otomatis turun ke long-polling.

Tidak ada ketergantungan yang butuh VPS: Prisma memakai driver MySQL murni JavaScript, foto menu disimpan di folder `apps/api/uploads`.
