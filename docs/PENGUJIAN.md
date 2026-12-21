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
| Manajer Sari *(Tahap 2)* | PIN `9999` (juga PIN persetujuan void, diskon, batal, kas keluar) |
| Pelayan Joko *(Tahap 2)* | PIN `1111` |
| Gudang Wawan *(Tahap 2)* | PIN `3333` |

## 4. Checklist tes

**Masuk dan akses**
- [ ] Login pemilik dengan email berhasil; sandi salah ditolak
- [ ] Pemilik tidak muncul di layar PIN; masuk pemilik hanya lewat email + kata sandi
- [ ] Keluar, lalu masuk sebagai Rina (PIN 1234); PIN salah 5x mengunci 5 menit
- [ ] Kasir hanya melihat Kasir, Pesanan, Inventori (Stok menu lihat saja, Bahan baku), Ringkasan; Pengaturan dan Menu & harga tidak ada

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
- [ ] Masuk sebagai Bayu (PIN 2468): hanya menu Dapur, Stok menu, dan Bahan baku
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

**Hasil uji PR 2, putaran 2** *(baru: perbaikan + tambahan dari catatan Notion)*

*Bug yang diperbaiki*
- [ ] Daftar menu › ubah menu › nyalakan/matikan Signature, Stok habis, Lacak stok: jendela **tidak tertutup** sampai Simpan/Batal ditekan
- [ ] Bayar langsung untuk dine-in Meja 3: setelah struk, buka **Pilih meja** lagi: Meja 3 tetap **Terisi** (biru "Terisi, lunas") sampai ditekan **Kosongkan**
- [ ] Perangkat kasir: tunggu keluar otomatis (atau matikan Wi-Fi sebentar lalu nyalakan). Layar kembali ke **PIN kasir & dapur**, bukan login email pemilik. Bila server belum terjangkau muncul "Server belum terjangkau" dan otomatis kembali ke layar PIN

*Keamanan dan akun*
- [ ] Pengaturan sekarang terpisah: **Profil saya** (nama, email, sandi pemilik) dan **Keamanan** (keluar otomatis)
- [ ] Keamanan: isi menit bebas per peran (Kasir, Pemilik, Dapur), 0 = tidak pernah; tombol cepat 5/15/30 menit, 1/2 jam
- [ ] Keamanan › Khusus per akun: beri Rina 1 menit, Dimas ikut peran. Rina keluar setelah 1 menit, Dimas mengikuti menit Kasir
- [ ] Profil saya › Ganti kata sandi: saat mengetik ulang muncul langsung "Lanjutkan mengetik…", "✕ Belum sama", atau "✓ Sandi cocok"; tombol baru aktif bila cocok dan minimal 8 karakter
- [ ] Perangkat › **Karyawan**: pilih hanya Rina untuk satu perangkat. Di perangkat itu layar PIN hanya menampilkan Rina; Dimas ditolak walau tahu PIN-nya

*Realtime antar perangkat (WebSocket)*
- [ ] Buka Dapur di satu perangkat dan Kasir di perangkat lain. Pesanan baru muncul di dapur **seketika** (tanpa menunggu 10 detik)
- [ ] Lonceng menampilkan titik hijau "Langsung" bila tersambung; matikan server sebentar: berubah "Menyambung…", lalu pulih sendiri
- [ ] Lonceng kasir/pelayan menampilkan "… siap diantar" begitu dapur menekan Selesai, dengan tombol **Sudah diantar**
- [ ] Ubah stok atau menu sebagai pemilik: layar kasir lain ikut berubah tanpa dimuat ulang

*Kasir (POS)*
- [ ] Label kategori (Kopi, Teh, …) lebih besar, berlatar dan bergaris warna aksen, jelas berbeda dari kartu menu
- [ ] Bayar: **numpad di layar** (1-9, 000, 0, hapus) dan tombol nominal cepat; keyboard HP/tablet tidak muncul. Di laptop, ketik angka dan Enter juga bisa
- [ ] Stok menu: kolom **Batas menipis** per menu (kosong = 5). Ubah batas Croissant ke 10: tanda "menipis" mengikuti angka itu. Bisa juga diisi di form ubah menu

*Meja dan denah*
- [ ] Meja › **Gambar denah**: pilih area, tambah Dinding, Pintu, Jendela, Zona, Bar/Kasir, Toilet, Tangga, Tanaman, Tulisan
- [ ] "Taruh semua" meja area itu, geser meja, tarik kotak kecil di pojok untuk ubah ukuran, putar ±15°/90°, bentuk Kotak/Bundar, tambah/kurangi **kursi** (kursi tergambar di sekeliling meja)
- [ ] Simpan denah, lalu tab **Denah**: warna meja hijau kosong, kuning belum bayar, biru terisi-lunas
- [ ] Di kasir, **Pilih meja** › tab **Denah**: ketuk meja di gambar untuk memilihnya
- [ ] Tombol **Kosongkan meja** ada di daftar meja kasir dan halaman Meja; ditolak bila masih ada pesanan belum dibayar

*Dapur*
- [ ] Dua kolom: kiri **Antrean**, kanan **Siap diantar** (di HP jadi dua tab). Selesai memindahkan kartu ke Siap diantar; pelayan menekan **Sudah diantar**; "Baru diantar" bisa dibatalkan
- [ ] Pemilik: tombol **Batas waktu** di Dapur, ubah kuning/merah (mis. 5 dan 10 menit); warna kartu di semua layar dapur langsung mengikuti

*Bahan baku* (Inventori › Bahan baku)
- [ ] Data contoh: Gas LPG, Beras, Es batu, Gula, Biji kopi, Susu UHT, Minyak goreng (menipis)
- [ ] Pemilik menambah bahan (nama, satuan, stok awal, batas menipis); kasir/dapur tidak bisa menambah, tetapi bisa mencatat
- [ ] Catat **Masuk**, **Pakai**, **Terbuang**, **Hitung ulang**; pratinjau "Stok menjadi …"; pemakaian melebihi stok ditolak
- [ ] Riwayat menampilkan siapa, kapan, catatan, dan stok setelahnya; bahan menipis/habis muncul di lonceng

**Tahap 2: kasir operasional** *(baru, branch `claude/tahap2-kasir-operasional`)*

Persiapan: `git fetch && git checkout claude/tahap2-kasir-operasional && git pull`, lalu `npm install` dan `npm run db:setup` (menambah tabel kas/shift dan jejak aktivitas, akun Sari/Joko/Wawan, dan fitur Tahap 2 di paket). Data lama tidak dihapus.

*Pajak, service, pembulatan, metode bayar* (Pengaturan › Pajak, service & bayar)
- [ ] Isi Pajak 10%, Service 5%, Pembulatan Rp 500 terdekat; kotak "Contoh di struk" langsung berubah
- [ ] Nyalakan QRIS dan unggah gambar QRIS outlet; nyalakan Transfer dan isi info rekening
- [ ] Nyalakan **Wajib buka kas sebelum menerima pembayaran**
- [ ] Info outlet tidak lagi berisi pajak (pindah ke halaman ini)

*Satu shift penuh* (masuk sebagai kasir Rina di perangkat kasir)
- [ ] Bayar sebelum buka kas: layar bayar menampilkan "Kas belum dibuka" + tombol **Buka kas sekarang**
- [ ] Kas & shift › Buka kas dengan modal Rp 200.000
- [ ] Pesanan dengan topping (Kopi Susu Gula Aren Large + Extra shot): keranjang menampilkan Subtotal, Service 5%, Pajak 10%, Pembulatan, Total
- [ ] **Tambah diskon** 10% dengan alasan › Bayar › muncul **Persetujuan manajer**: PIN salah ditolak, PIN Sari `9999` diterima
- [ ] Bayar campuran: pilih QRIS, isi Rp 10.000 › "Tambah QRIS…, lanjut bayar sisa" › Tunai › Uang pas › Selesaikan. Struk menampilkan diskon, service, pajak, pembulatan, QRIS dan Tunai
- [ ] Bayar dengan Kartu debit / Transfer (isi no. referensi); metode yang dimatikan pemilik tidak muncul
- [ ] Cetak struk ke printer thermal (58/80 mm sesuai Desain struk)

*Open bill (tagihan terbuka)*
- [ ] Dine-in Meja 2 › Bayar › **Simpan pesanan, bayar nanti**
- [ ] Pilih Meja 2 lagi untuk pesanan baru: muncul pilihan **Tambah ke tagihan …** atau **Pesanan baru terpisah**
- [ ] Tambah item ke tagihan, simpan: dapur menampilkan item itu dengan label **Tambahan baru** dan kartu kembali ke antrean
- [ ] Tombol **Tagihan terbuka** di keranjang menampilkan semua tagihan belum dibayar; Pesanan › detail › **Tambah / ubah** membuka tagihan di kasir

*Void dan batal dengan PIN manajer*
- [ ] Di tagihan terbuka, ketuk ikon void pada item › pilih jumlah dan alasan › PIN manajer › item berkurang dan stok kembali
- [ ] Pesanan › Batalkan (belum dibayar maupun lunas) sebagai kasir meminta PIN manajer; sebagai manajer/pemilik tidak diminta
- [ ] Pemilik bisa menyetujui dengan **kata sandi pemilik** (tautan "Pemilik? Pakai kata sandi" di dialog PIN)
- [ ] PIN salah 5 kali: dialog terkunci 5 menit

*Kas masuk/keluar dan tutup kas*
- [ ] Kas & shift › **Kas masuk** (tambah receh) tanpa PIN; **Kas keluar** (beli es batu) meminta PIN manajer
- [ ] **Laporan X** bisa dicetak kapan saja; kasir tidak melihat "seharusnya di laci" (hitung buta), manajer/pemilik melihat
- [ ] **Tutup kas**: isi jumlah lembar per pecahan + koin › Laporan Z menampilkan seharusnya, dihitung, dan **selisih** (lebih/kurang); cetak
- [ ] Riwayat shift menampilkan selisih tiap shift; buka laporan Z lama

*Laporan dan jejak aktivitas* (pemilik atau manajer Sari)
- [ ] **Laporan**: Hari ini, Kemarin, 7 hari, Bulan ini, 30 hari, atau tanggal bebas; ringkasan, per hari, per jam (jam paling ramai), metode bayar, menu terlaris, per kasir; **Unduh CSV** terbuka di Excel
- [ ] **Jejak aktivitas**: void, batal, diskon, kas masuk/keluar, buka/tutup kas, dengan pelaku dan **disetujui oleh**; filter jenis dan tanggal

*Peran dan hak akses*
- [ ] Akun karyawan › **Akun karyawan** baru dengan peran Kasir, Manajer, Pelayan, Dapur, atau Gudang
- [ ] Pengaturan › **Menu & hak akses** › "Atur akses untuk" Kasir/Manajer/Pelayan/Dapur/Gudang; pratinjau bar bawah per peran
- [ ] Masuk sebagai Sari (manajer): ada Laporan, Jejak aktivitas, Kas & shift, Menu & harga; tidak ada Pengaturan. Diskon/void tanpa PIN
- [ ] Masuk sebagai Joko (pelayan): Kasir, Pesanan, Dapur, Meja; tidak ada Kas & shift dan Laporan
- [ ] Masuk sebagai Wawan (gudang): hanya Inventori (Stok menu, Bahan baku)
- [ ] Keamanan: menit keluar otomatis untuk Manajer, Pelayan, Gudang

*Foto menu (baru)* (pemilik, Menu & harga)
- [ ] Setelah `npm run db:setup`, semua menu contoh yang belum punya foto mendapat foto ilustrasi (persegi); foto yang sudah kamu unggah sendiri (mis. Pecel, Tacos) tidak berubah
- [ ] Kasir: setiap kartu menu menampilkan fotonya, tidak ada kotak kosong
- [ ] Menu & harga: tombol **Tanpa foto** menampilkan angka menu yang belum punya foto; ditekan, daftar hanya berisi menu tanpa foto
- [ ] Klik foto/kotak kamera di daftar menu › pilih foto JPG/PNG/WEBP › atur posisi › **Pakai foto ini** › foto langsung tersimpan tanpa membuka formulir, dan langsung tampil di Kasir
- [ ] Mengganti/menghapus foto lewat formulir Ubah menu tetap berjalan

**Pengujian Tahap 3** *(baru, branch `claude/project-thread-n453ew`)*

Persiapan: `git fetch && git checkout claude/project-thread-n453ew && git pull`, lalu `npm install` dan `npm run db:setup` (menambah tabel member, permintaan dari meja, dan layar pelanggan; 3 member contoh; fitur Tahap 3 di paket). Data lama tidak dihapus. Untuk mencoba dari HP/tablet, buka alamat jaringan yang tampil saat `npm run dev` (mis. `http://192.168.x.x:5173`), HP harus di Wi-Fi yang sama.

*Perbaikan dari catatan Tahap 2*
- [ ] Pengaturan › Pajak & pembayaran › Info rekening transfer: angka dan tombol hapus (Backspace) berfungsi normal
- [ ] Saklar **Wajib buka kas** langsung tersimpan begitu digeser (tanpa tombol Simpan). Muat ulang halaman, saklar tetap di posisinya
- [ ] Dengan saklar aktif dan kas **belum dibuka** (tutup shift dulu di Kas & shift bila ada yang terbuka), kasir melihat "Kas belum dibuka" saat mau bayar; setelah buka kas, bisa bayar
- [ ] Semua saklar metode bayar, pilihan pembulatan, dan pilihan kelebihan bayar juga tersimpan otomatis

*Non-tunai lebih dari total* (Pengaturan › Pajak & pembayaran › Kelebihan bayar non-tunai)
- [ ] Pilihan: **Kasir memilih**, **Selalu jadi tip**, **Selalu kembalikan tunai**, **Tidak boleh**; plus batas tanpa PIN (bawaan Rp 50.000, 0 = tanpa batas)
- [ ] Kasir › Bayar › QRIS/Transfer/Kartu: tombol cepat **Dibulatkan Rp…**; nominal di atas total memunculkan kotak "Pelanggan membayar Rp… lebih" dengan pilihan **Simpan sebagai tip** / **Kembalikan tunai**
- [ ] Mode **Tidak boleh**: nominal di atas total ditolak
- [ ] Kelebihan di atas batas: kasir diminta PIN manajer (Sari 9999); pemilik/manajer tidak diminta
- [ ] Struk: baris "Tip / lebih bayar" atau kembalian tunai
- [ ] Kas & shift › laporan X/Z: kembalian tunai dari bayar non-tunai mengurangi kas seharusnya; daftar tip per metode
- [ ] Laporan penjualan › Metode bayar: ringkasan "Kelebihan bayar non-tunai" (jadi tip vs dikembalikan)
- [ ] Jejak aktivitas mencatat setiap kelebihan bayar

*No. referensi lewat numpad*
- [ ] Bayar non-tunai: ada dua kotak **Nominal** dan **No. referensi**; kotak yang aktif bertanda "NUMPAD MENGISI INI"
- [ ] Ketuk kotak No. referensi, tekan angka di numpad: angka masuk ke referensi, nominal tidak berubah. Tombol ⌫ menghapus referensi
- [ ] Tombol **ABC** membuka keyboard untuk huruf (mis. nama pengirim); Enter kembali ke numpad
- [ ] Keyboard fisik: Tab berpindah kotak
- [ ] Bila "Wajib isi no. referensi" aktif, kotak referensi otomatis aktif dan tombol bayar menunggu sampai diisi
- [ ] No. referensi tampil di struk

*Member & poin* (menu baru **Member**; kasir juga bisa)
- [ ] Daftar member contoh: Andi Pratama (125 poin), Bunga, Citra. Cari nama/HP
- [ ] Tambah member baru (nama + HP); nomor HP sama ditolak
- [ ] Pemilik mengatur aturan poin: tiap Rp 10.000 dapat 1 poin, 1 poin = Rp 100, minimal tukar 10 poin
- [ ] Kasir › tombol **Member** di keranjang › cari/pilih atau daftar cepat › nama member tampil di keranjang
- [ ] Bayar lunas: struk menampilkan poin didapat dan sisa poin; poin member bertambah
- [ ] Bayar dengan **Poin member** (muncul bila poin cukup): bisa digabung tunai/QRIS; di bawah minimal ditolak
- [ ] Batalkan pesanan lunas ber-member: poin yang didapat ditarik, poin yang ditukar dikembalikan
- [ ] Detail member: total belanja, kunjungan, riwayat pesanan, koreksi poin (pemilik/manajer, wajib alasan, tercatat di Jejak aktivitas)
- [ ] Open bill: member bisa dipasang ke tagihan terbuka

*Layar kedua untuk pelanggan* (Kasir › tombol **Layar pelanggan**)
- [ ] **Buat layar** › **Buka di monitor kedua** (jendela baru, seret ke monitor pelanggan, tekan F11) atau **QR untuk tablet** (pindai dari tablet di Wi-Fi sama)
- [ ] Layar pelanggan menampilkan nama outlet, jam, dan saat kosong: "Selamat datang"
- [ ] Tambah/ubah item di kasir: layar langsung menampilkan isi pesanan, pajak, service, total
- [ ] Pelanggan menekan **Pesanan sudah benar**: kasir melihat notifikasi dan tanda "✓ dikonfirmasi"
- [ ] Saat bayar: layar menampilkan metode dan nominal; untuk QRIS menampilkan gambar QRIS besar
- [ ] Setelah lunas: "Terima kasih" dengan kembalian/poin, lalu kembali ke layar sambutan
- [ ] **Cabut** layar: layar pelanggan langsung terputus dan link lama tidak berlaku
- [ ] Beberapa kasir bisa memakai layar masing-masing

*Pesan dari meja (QR)* (menu baru **Pesan dari meja**)
- [ ] Tab **QR meja & pengaturan**: QR per meja, pilih alamat jaringan, **Cetak semua QR**; **Ganti QR** membuat QR lama tidak berlaku
- [ ] Pengaturan: aktif/nonaktif, saklar **Pesanan langsung ke dapur** (mati = kasir menerima dulu), izinkan panggil pelayan, izinkan kirim bukti bayar, teks sambutan
- [ ] Pindai QR dari HP: halaman menu outlet (foto, kategori, cari, opsi seperti di kasir), tanpa login
- [ ] Pilih menu › **Lihat pesanan** › isi nama (opsional) › **Kirim pesanan**: kasir menerima di tab **Masuk** dan di lonceng notifikasi
- [ ] Kasir **Terima, kirim ke dapur**: pesanan masuk Dapur; bila meja sudah punya tagihan terbuka, item ditambahkan ke tagihan itu. **Tolak** wajib alasan dan alasannya tampil di HP pelanggan
- [ ] Saklar **Pesanan langsung ke dapur** aktif: pesanan masuk dapur tanpa konfirmasi
- [ ] HP pelanggan › **Pesanan & bayar**: status (menunggu, sedang dibuat, siap diantar, lunas) berubah langsung
- [ ] **Panggil pelayan**, **Minta bill / bayar di kasir**, **Bayar tunai di meja** muncul di kasir; kirim beruntun ditahan sebentar (anti-iseng)
- [ ] **Bayar QRIS / transfer**: HP menampilkan QRIS outlet atau info rekening dan nominal › foto bukti › **Kirim bukti bayar**
- [ ] Kasir › **Cek bukti**: foto besar, isi no. referensi (opsional) › **Dana masuk, lunasi tagihan** (tagihan lunas, HP pelanggan berubah "Pembayaran diterima") atau **Tolak** dengan alasan
- [ ] Tagihan lunas hilang dari HP setelah 30 menit atau setelah meja dikosongkan (tamu berikutnya tidak melihat pesanan tamu sebelumnya)
- [ ] Akun Pelayan Joko juga bisa membuka Pesan dari meja; dapur tidak

*Riset (tidak perlu diuji, untuk keputusan)*: lihat bagian 6 di bawah.

*Catatan temuan Tahap 3*
- 

## 5. Asumsi dari catatan uji

- **Perangkat unik**: link aktivasi hanya bisa dipakai satu perangkat dan berlaku 24 jam. Perangkat yang sedang aktif tidak bisa "dipinjam" lewat link yang sama; untuk perangkat pengganti, buat link baru (yang lama otomatis dicabut). Pemilik yang masuk dengan email di perangkat baru juga mendaftarkan perangkat itu.
- **Keluar otomatis** diatur per peran di Pengaturan › Keamanan (bawaan: kasir 15 menit, pemilik 30 menit, dapur tidak pernah) dan bisa dibuat khusus per akun. Untuk data lama yang dulu memakai satu angka, angka itu dipakai untuk pemilik dan kasir.
- **Meja terisi** = ada pesanan dine-in hari ini yang mejanya belum dikosongkan. Pesanan lunas tetap membuat meja terisi (biru) sampai kasir/pelayan menekan **Kosongkan meja**. Pergantian hari otomatis mengosongkan semua meja.
- **Bahan baku** di tahap ini dicatat manual (masuk, pakai, terbuang, hitung ulang). Pengurangan otomatis lewat resep menu tetap di Tahap 5.
- **Realtime** memakai WebSocket (socket.io) lewat alamat yang sama (/api/socket.io). Bila koneksi putus, layar tetap memuat ulang tiap 10-20 detik sebagai cadangan.
- **Stok** di tahap ini adalah stok menu siap jual (mis. roti, botolan). Stok bahan baku dengan resep tetap di Tahap 5. Hanya pemilik yang bisa mengubah stok; kasir dan dapur bisa melihat.
- **Akun dapur** melihat antrean semua pesanan hari ini (termasuk yang belum dibayar) dan menandai selesai. Kasir tidak melihat menu Dapur kecuali pemilik mengizinkannya di Menu navigasi.
- **Kas & shift (Tahap 2)**: satu laci kas per outlet, satu shift terbuka pada satu waktu (semua kasir di outlet itu memakai shift yang sama). Penjualan masuk ke shift yang terbuka saat pembayaran diterima. Pesanan lunas yang dibatalkan di shift yang sama tidak dihitung sebagai penjualan tunai.
- **Hitung urutan harga (Tahap 2)**: subtotal − diskon, + service, pajak dari (subtotal − diskon + service), lalu total dibulatkan. Tagihan terbuka memakai pajak/service saat pesanan dibuat.
- **Persetujuan manajer (Tahap 2)**: void, diskon, batal pesanan, dan kas keluar oleh kasir/pelayan perlu PIN manajer (atau kata sandi pemilik). Pemilik dan manajer menyetujui tindakannya sendiri. Semua tercatat di Jejak aktivitas.
- **Printer thermal & laci kas (Tahap 2)**: struk dicetak lewat dialog cetak browser ke printer thermal yang terpasang di komputer/tablet (pilih ukuran kertas 58/80 mm). Laci kas terbuka otomatis bila diatur di driver printer ("open cash drawer" saat mencetak). Cetak langsung tanpa dialog (ESC/POS lewat USB/Bluetooth) belum dibuat karena perlu diuji dengan printer fisik.
- **Favorit** diganti **Signature**; menu yang dulu favorit otomatis menjadi Signature.
- **Foto menu contoh** adalah ilustrasi buatan sendiri (bebas lisensi) di `apps/web/public/menu`, dibuat ulang dengan `node scripts/gen-menu-art.mjs`. Foto hanya dipasang ke menu bernama sama dengan menu contoh dan yang fotonya masih kosong; menu baru buatanmu tetap perlu diunggah fotonya sendiri.
- **Kelebihan bayar non-tunai (Tahap 3)**: kelebihan hanya dicatat pada baris non-tunai terakhir. "Jadi tip" dicatat terpisah dari penjualan (total pesanan tetap). "Kembalikan tunai" mengambil uang dari laci, jadi mengurangi kas seharusnya di shift.
- **Poin member (Tahap 3)**: poin dihitung dari total yang dibayar (setelah diskon/pajak), dibulatkan ke bawah; poin ditukar sebagai metode bayar "Poin member" dan tidak menghasilkan kembalian.
- **Pesan dari meja (Tahap 3)**: harga di HP pelanggan adalah perkiraan; harga final dihitung server saat kasir menerima. Pesanan dari QR yang ditolak tidak memotong stok. Pelanggan tidak perlu akun; QR meja bisa diganti kapan saja bila disalahgunakan.
- **Layar pelanggan (Tahap 3)**: setiap layar punya link rahasia sendiri, tanpa login, hanya menampilkan pesanan yang sedang dikerjakan kasir yang memakainya.

## 6. Riset Tahap 3

**OCR bukti bayar (baca no. referensi otomatis dari foto)**
- Bisa dibuat. Dua jalan: (1) **Tesseract.js** jalan di browser/server, gratis, data tidak keluar, tapi akurasi turun untuk tangkapan layar yang miring, gelap, atau font aplikasi bank yang beragam; (2) layanan cloud (Google Cloud Vision, gratis 1.000 gambar per bulan lalu berbayar, atau model AI penglihatan) yang lebih akurat untuk tata letak beragam.
- Usul: mulai dengan Tesseract di server + pola teks per bank/e-wallet (BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay) untuk mengambil nominal, waktu, dan no. referensi, lalu kasir tetap menekan "Dana masuk". OCR hanya membantu isi otomatis, **bukan bukti** bahwa dana masuk: foto bisa diedit. Kepastian dana masuk hanya dari mutasi rekening/notifikasi QRIS, atau QRIS dinamis di bawah.
- Butuh dari kamu: 10-20 contoh tangkapan layar bukti bayar asli (nominal boleh kecil) untuk melatih pola dan mengukur akurasi.

**QRIS dinamis (nominal otomatis + lunas otomatis)**
- QRIS dinamis = QR dibuat per transaksi berisi nominal; setelah pelanggan bayar, penyedia mengirim notifikasi (webhook) ke sistem sehingga tagihan lunas sendiri, tanpa cek bukti.
- Perlu kerja sama dengan PJP berizin BI: payment gateway (Midtrans, Xendit, DOKU, dll.) atau API bank (BRI, Mandiri, BCA). Umumnya perlu: badan usaha atau perorangan dengan KTP, NPWP, NIB/izin usaha, rekening atas nama usaha, verifikasi (KYC) beberapa hari kerja. Syarat persis berbeda per penyedia.
- Biaya (MDR) ditanggung merchant, tidak boleh dibebankan ke pelanggan. Ketentuan BI per 1 Oktober 2026 (dari berita, cek ke penyedia): usaha mikro 0% sampai Rp 500.000 lalu 0,3%; usaha kecil/menengah/besar 0% sampai Rp 100.000 lalu 0,7% dari seluruh nilai transaksi. Payment gateway bisa menambah biaya sendiri.
- Teknis di aplikasi ini: server butuh alamat publik (https) untuk menerima webhook, jadi perlu di-hosting (bukan hanya localhost). Alur: kasir/HP pelanggan minta QR → tampil di layar pelanggan atau HP → webhook "lunas" → pesanan otomatis lunas. Bisa dipasang di tahap hosting.
- Butuh dari kamu: pilih penyedia (saran: mulai dari payment gateway karena satu integrasi mencakup QRIS, VA, e-wallet) dan daftar akun merchant.

**Login sidik jari (fingerprint USB)**
- Jalan standar untuk aplikasi web adalah **WebAuthn/passkey**: browser memakai sensor sidik jari yang dikenali sistem operasi (Windows Hello, Touch ID). Pembaca USB yang lolos sertifikasi Windows Hello bisa dipakai di Windows; data sidik jari tidak pernah dikirim ke server, hanya kunci kriptografi.
- Pembaca murah untuk absensi (mis. ZKTeco, DigitalPersona) biasanya memakai SDK vendor sendiri; dari browser perlu program kecil di komputer kasir sebagai jembatan, dan template sidik jari perlu disimpan, sehingga lebih rumit dan berisiko.
- Catatan: WebAuthn mengikat sidik jari ke satu perangkat; satu komputer kasir dipakai beberapa karyawan berarti tiap karyawan mendaftarkan jarinya di komputer itu (Windows Hello mendukung beberapa jari, tapi per akun Windows). Untuk banyak kasir bergantian di satu PC, SDK vendor + jembatan lokal lebih cocok.
- Usul: tetap PIN sebagai dasar; tambah passkey/WebAuthn untuk pemilik & manajer dulu (cepat dibuat, aman). Untuk kasir bergantian, putuskan setelah kamu memilih alat (sebutkan merek/model pembaca yang mau dibeli).

Sumber: [BI: MDR QRIS](https://www.bi.go.id/id/publikasi/ruang-media/cerita-bi/pages/mdr-qris.aspx) · [BCA: penyesuaian MDR QRIS](https://www.bca.co.id/id/informasi/news-and-features/2026/09/01/18/50/informasi-penyesuaian-merchant-discount-rate-mdr-transaksi-qris) · [Katadata: MDR 0% diperluas Okt 2026](https://katadata.co.id/foto/6a882ffd488a8/foto-bi-perluas-mdr-qris-0-mulai-oktober-2026) · [Midtrans QRIS API](https://docs.midtrans.com/reference/qris) · [BRI QRIS MPM Dinamis](https://developers.bri.co.id/en/docs/qris-merchant-presented-mode-mpm-dinamis-v11) · [Microsoft: WebAuthn & Windows Hello](https://learn.microsoft.com/en-us/windows/security/identity-protection/hello-for-business/webauthn-apis) · [Tesseract vs Google Vision](https://medium.com/ixor/comparing-tesseract-ocr-with-google-vision-ocr-for-text-recognition-in-invoices-bddf98f3f3bd)
