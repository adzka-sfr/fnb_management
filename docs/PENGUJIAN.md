# Panduan pengujian Tahap 1 (Mac)

## 1. Yang perlu terpasang

| Kebutuhan | Cek | Cara pasang di Mac |
| --- | --- | --- |
| Git | `git --version` | `xcode-select --install` |
| Node.js 22.12+ | `node -v` | `brew install node@22` atau installer LTS dari nodejs.org |
| MySQL / MariaDB | lihat di bawah | XAMPP (sudah ada), Homebrew, atau Docker |

Apache dan PHP dari XAMPP **tidak** dipakai. Yang dipakai dari XAMPP hanya database-nya (MariaDB). Folder repo boleh di mana saja, termasuk `htdocs`.

### Pilihan database

- **XAMPP**: buka `/Applications/XAMPP/manager-osx.app` > tab *Manage Servers* > Start **MySQL Database**. Di `apps/api/.env` isi:
  `DATABASE_URL="mysql://root@127.0.0.1:3306/fnb"` (root XAMPP bawaan tanpa sandi).
- **Homebrew**: `brew install mysql && brew services start mysql`, lalu `DATABASE_URL="mysql://root@127.0.0.1:3306/fnb"`.
- **Docker**: `docker compose up -d`, `DATABASE_URL` bawaan `.env.example` sudah cocok.

Pakai salah satu saja; semuanya memakai port 3306.

## 2. Menjalankan

```bash
git clone https://github.com/adzka-sfr/fnb_management.git   # atau: git fetch && git pull
cd fnb_management
git checkout claude/project-thread-xmzo4v
npm install
cp apps/api/.env.example apps/api/.env   # lalu sesuaikan DATABASE_URL
npm run cek        # cek Node, .env, koneksi database; membuat database bila belum ada
npm run db:setup   # buat tabel + data contoh
npm run dev
```

Buka **http://localhost:5173**. Dari HP di Wi-Fi yang sama: `http://<IP Mac>:5173` (IP: `ipconfig getifaddr en0`).

Data contoh: 12 kategori, 38 menu, 6 grup opsi, 3 karyawan, transaksi kemarin dan hari ini (termasuk 2 pesanan belum dibayar dan 1 dibatalkan). Untuk mengulang dari awal: `npm run db:reset` (menghapus semua data).

## 3. Akun

| Peran | Masuk |
| --- | --- |
| Pemilik Maya Sari | `pemilik@kopisenja.test` / `pemilik123`, PIN `0000` |
| Kasir Rina Putri | PIN `1234` |
| Kasir Dimas Arya | PIN `5678` |

Perangkat baru (termasuk HP) dimulai dengan login pemilik pakai email. Setelah itu layar masuk berganti ke pilihan karyawan + PIN.

## 4. Checklist tes

**Masuk dan akses**
- [ ] Login pemilik dengan email berhasil; sandi salah ditolak
- [ ] Keluar, lalu masuk sebagai Rina (PIN 1234); PIN salah 5x mengunci 5 menit
- [ ] Kasir hanya melihat Kasir, Pesanan, Ringkasan; menu Pengaturan dan Menu & harga tidak ada

**Kasir (POS)**
- [ ] Cari menu dari kotak pencarian, pindah kategori dari panel kiri
- [ ] Kopi Susu Gula Aren membuka pilihan ukuran/gula/es/tambahan; harga ikut berubah
- [ ] Croissant (habis) tidak bisa dipilih
- [ ] Ubah jumlah, tambah catatan, pilih makan di tempat (isi meja) atau bawa pulang
- [ ] Bayar tunai: nominal cepat, uang kurang ditolak, kembalian benar (subtotal + pajak 10%)
- [ ] Struk tampil dengan opsi di bawah nama item; tombol cetak membuka dialog cetak
- [ ] "Simpan pesanan, bayar nanti" membuat pesanan berstatus dibuka

**Pesanan dan ringkasan**
- [ ] Halaman Pesanan menampilkan 2 pesanan belum dibayar dari data contoh; bayar salah satunya
- [ ] Kasir bisa membatalkan pesanan yang belum dibayar, tetapi tidak yang sudah lunas
- [ ] Pemilik bisa membatalkan pesanan lunas dengan alasan
- [ ] Ringkasan: total penjualan, jumlah transaksi, perbandingan dengan kemarin, 5 menu terlaris

**Pemilik**
- [ ] Tambah kategori dan menu baru dengan foto (jpg/png/webp, maks 2 MB); muncul di kasir
- [ ] Buat grup opsi baru dan pasang ke satu menu
- [ ] Tampilan & tema: ganti warna, font, mode gelap; kasir ikut berubah tetapi tidak bisa mengubahnya
- [ ] Menu navigasi: sembunyikan menu, ubah urutan, pilih 4 menu bar bawah HP, matikan akses kasir ke Ringkasan, lalu cek sebagai kasir
- [ ] Info outlet: ubah nama, alamat, pajak, catatan struk; terlihat di struk

**Tampilan**
- [ ] Laptop: menu samping; tablet: menu samping ringkas; HP: bar bawah + "Lainnya"
- [ ] Header tetap terlihat saat halaman digulir
