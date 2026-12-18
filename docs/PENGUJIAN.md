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
git checkout claude/project-thread-8m8uiz   # perbaikan hasil uji Tahap 1 (lanjutan dari claude/project-thread-xmzo4v)
npm install
cp apps/api/.env.example apps/api/.env   # lalu sesuaikan DATABASE_URL (sekali saja)
npm run cek        # cek Node, .env, koneksi database; membuat database bila belum ada
npm run db:setup   # buat/ubah tabel + data contoh (aman diulang, data lama tidak dihapus)
npm run dev
```

**Sudah pernah menjalankan Tahap 1 sebelumnya?** Cukup `git fetch && git checkout claude/project-thread-8m8uiz && git pull`, lalu `npm install` dan `npm run db:setup`. Perintah itu menambah kolom baru (Signature, stok, perangkat, dapur) tanpa menghapus data, menambah akun dapur Bayu, menghapus PIN pemilik, dan mengisi stok contoh. Karena cara pendaftaran perangkat berubah, semua perangkat perlu didaftarkan ulang: pemilik masuk sekali dengan email.

Buka **http://localhost:5173**. Dari HP di Wi-Fi yang sama: buat link di **Pengaturan › Perangkat** lalu pindai QR-nya.

Data contoh: 12 kategori, 38 menu (7 dengan stok), 10 meja, 6 grup opsi, akun pemilik + 2 kasir + 1 dapur, transaksi kemarin dan hari ini (termasuk 2 pesanan belum dibayar dan 1 dibatalkan). Untuk mengulang dari awal: `npm run db:reset` (menghapus semua data).

## 3. Akun

| Peran | Masuk |
| --- | --- |
| Pemilik Maya Sari | `pemilik@kopisenja.test` / `pemilik123` (tanpa PIN) |
| Kasir Rina Putri | PIN `1234` |
| Kasir Dimas Arya | PIN `5678` |
| Dapur Bayu | PIN `2468` |

## 4. Checklist tes

**Masuk dan akses**
- [ ] Login pemilik dengan email berhasil; sandi salah ditolak
- [ ] Pemilik tidak muncul di layar PIN; masuk pemilik hanya lewat email + kata sandi
- [ ] Keluar, lalu masuk sebagai Rina (PIN 1234); PIN salah 5x mengunci 5 menit
- [ ] Kasir hanya melihat Kasir, Pesanan, Stok menu (lihat saja), Ringkasan; Pengaturan dan Menu & harga tidak ada

**Perangkat, keamanan, akun** *(baru)*
- [ ] Pengaturan › Perangkat: alamat IP komputer tampil; buat link "Tablet kasir", QR dan link muncul
- [ ] Buka link di HP/tablet (Wi-Fi sama) › Aktifkan › layar PIN muncul dengan nama perangkat
- [ ] Buka link yang sama di perangkat/browser lain: ditolak "sudah dipakai perangkat lain"
- [ ] "Cabut" perangkat: perangkat itu kembali ke layar belum terdaftar. "Link baru" mencabut yang lama dan membuat link baru
- [ ] Pengaturan › Profil & keamanan (atau ketuk nama di header): ubah "Keluar otomatis" ke 5 menit; diamkan, 30 detik sebelum keluar muncul peringatan, lalu kembali ke layar masuk
- [ ] Kunci Dimas dengan PIN salah 5x; sebagai pemilik, lonceng menampilkan "Dimas terkunci"; Pengaturan › Akun karyawan › **Buka kunci**; Dimas bisa langsung masuk
- [ ] Akun karyawan: tambah akun kasir/dapur baru, ganti PIN, nonaktifkan akun
- [ ] Ganti kata sandi pemilik di Profil & keamanan

**Kasir (POS)**
- [ ] Pintasan **Signature**, **Terlaris hari ini**, dan **Semua menu** menampilkan label jenis menu (Kopi, Teh, Nasi, …) di atas tiap kelompok; hasil pencarian juga
- [ ] Semua gambar/kotak menu berbentuk persegi dan seragam
- [ ] Tiap menu yang stoknya dilacak menampilkan "Stok N" (kuning bila menipis ≤5); tidak bisa menambah melebihi stok
- [ ] Croissant (habis) tidak bisa dipilih
- [ ] Kopi Susu Gula Aren membuka pilihan ukuran/gula/es/tambahan; harga ikut berubah
- [ ] Ubah jumlah, tambah catatan, pilih dine-in (isi meja) atau take away
- [ ] Bayar tunai: nominal cepat, uang kurang ditolak, kembalian benar (subtotal + pajak 10%)
- [ ] Struk tampil sesuai Desain struk; tombol cetak membuka dialog cetak
- [ ] "Simpan pesanan, bayar nanti": angka di lonceng notifikasi **langsung** bertambah

**Meja** *(baru: menu Meja, khusus pemilik)*
- [ ] Data contoh punya meja 1 sampai 6 (Indoor) dan 7 sampai 10 (Teras)
- [ ] Tambah satu meja (mis. VIP1, area Lantai 2, 6 kursi), ubah, nonaktifkan, dan hapus
- [ ] "Banyak meja": buat mis. T1 sampai T5 sekaligus; nomor yang sudah ada dilewati
- [ ] Ubah urutan meja dengan panah
- [ ] Di kasir, dine-in tidak lagi mengetik nomor: tombol **Pilih meja** membuka daftar meja per area; meja yang ada pesanan belum dibayar ditandai kuning "Terisi"
- [ ] Meja nonaktif tidak muncul di kasir; kalau daftar meja dikosongkan, kasir kembali mengetik nomor meja

**Stok menu** *(baru: Inventori › Stok menu)*
- [ ] Filter Semua / Dilacak / Menipis / Habis
- [ ] Nyalakan "Lacak" untuk satu menu, isi jumlah, pakai tombol − / +
- [ ] Jual menu itu di kasir: stok berkurang. Batalkan pesanannya: stok kembali

**Dapur** *(baru)*
- [ ] Masuk sebagai Bayu (PIN 2468): hanya menu Dapur dan Stok menu
- [ ] Antrean menampilkan pesanan hari ini, paling lama di depan, dengan opsi dan catatan; warna berubah setelah 8 dan 15 menit
- [ ] "Selesai" memindahkan pesanan ke "Baru selesai"; "Kembalikan" mengembalikannya
- [ ] Pesanan baru dari kasir muncul di dapur dalam 10 detik

**Pesanan dan ringkasan**
- [ ] Halaman Pesanan menampilkan pesanan belum dibayar; bayar salah satunya, lonceng ikut berkurang
- [ ] Kasir bisa membatalkan pesanan yang belum dibayar, tetapi tidak yang sudah lunas
- [ ] Pemilik bisa membatalkan pesanan lunas dengan alasan
- [ ] Ringkasan: total penjualan, jumlah transaksi, perbandingan dengan kemarin, 5 menu terlaris

**Pemilik: menu**
- [ ] Tambah menu dengan foto: foto dipotong persegi (geser dan perbesar), lalu tampil di kasir
- [ ] **Atur Signature**: centang banyak menu sekaligus (bisa per kategori), simpan, cek pintasan Signature di kasir
- [ ] Centang beberapa menu di Daftar menu › bar bawah: Pindah ke kategori, Jadikan/Hapus Signature, Tandai habis/Tersedia
- [ ] Di laptop: seret menu (pegangan titik-titik) ke kategori di panel kiri untuk memindahkannya
- [ ] Opsi menu › **Pilih menu** di satu grup: centang banyak menu sekaligus

**Pemilik: pengaturan**
- [ ] Tampilan & tema sekarang halaman biasa (bukan panel kanan): ganti warna, font, mode gelap; kasir ikut berubah tetapi tidak bisa mengubahnya
- [ ] Desain struk: ubah kertas 58/80 mm, ukuran huruf, unggah logo, teks atas dan pesan penutup, sembunyikan beberapa baris; pratinjau langsung berubah; cetak struk dari kasir mengikuti desain
- [ ] Menu navigasi: sembunyikan menu, ubah urutan, pilih 4 menu bar bawah HP, matikan akses kasir ke Ringkasan, lalu cek sebagai kasir
- [ ] Info outlet: ubah nama, alamat, pajak; terlihat di struk

**Tampilan**
- [ ] Laptop: menu samping; tablet: menu samping ringkas; HP: bar bawah + "Lainnya"
- [ ] Header tetap terlihat saat halaman digulir

## 5. Asumsi dari catatan uji

- **Perangkat unik**: link aktivasi hanya bisa dipakai satu perangkat dan berlaku 24 jam. Perangkat yang sedang aktif tidak bisa "dipinjam" lewat link yang sama; untuk perangkat pengganti, buat link baru (yang lama otomatis dicabut). Pemilik yang masuk dengan email di perangkat baru juga mendaftarkan perangkat itu.
- **Keluar otomatis** berlaku untuk pemilik dan kasir di semua perangkat outlet (bawaan 15 menit, bisa dimatikan). Akun dapur tidak ikut karena layar dapur memang dibiarkan menyala.
- **Stok** di tahap ini adalah stok menu siap jual (mis. roti, botolan). Stok bahan baku dengan resep tetap di Tahap 5. Hanya pemilik yang bisa mengubah stok; kasir dan dapur bisa melihat.
- **Akun dapur** melihat antrean semua pesanan hari ini (termasuk yang belum dibayar) dan menandai selesai. Kasir tidak melihat menu Dapur kecuali pemilik mengizinkannya di Menu navigasi.
- **Favorit** diganti **Signature**; menu yang dulu favorit otomatis menjadi Signature.
