# UangSaku — Express dan PostgreSQL Neon

Daffa Rifqi As Shidiq · 5027251038

Aplikasi mencatat pendapatan dan pengeluaran, mengubah dan menghapus transaksi, serta menambah kategori sesuai jenis transaksi. Frontend menggunakan HTML, CSS, dan JavaScript; backend menggunakan Express dan driver PostgreSQL `pg`.

## Menjalankan

1. Gunakan Node.js 20 atau lebih baru, lalu jalankan `npm ci`.
2. Buat project PostgreSQL di Neon. Buka **Connect** dan salin connection string PostgreSQL project tersebut.
3. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL` dengan connection string Neon. Pertahankan parameter SSL dari Neon. Jangan membagikan atau memasukkan `.env` ke Git.
4. Jalankan `npm start`, lalu buka `http://127.0.0.1:3000`.

Saat server mulai, `initialize()` menjalankan `schema.sql` dalam transaksi dan menambahkan kategori bawaan jika belum tersedia. Data transaksi dibaca dan ditulis langsung ke PostgreSQL.

## Database

| Tabel | Kolom | Keterangan |
| --- | --- | --- |
| kategori | id, nama, jenis | Jenis `pendapatan` atau `pengeluaran`; nama unik per jenis tanpa membedakan kapital. |
| transaksi | id, judul, nominal, tanggal, kategori_id, created_at, updated_at | ID UUID; kategori_id mengacu ke kategori.id. |

Nominal disimpan sebagai rupiah bulat. Query memakai parameter `$1`, `$2`, dan seterusnya. Validasi server mencakup judul 3–100 karakter, nominal 1–10 miliar, tanggal valid tahun 2000–2100, serta kategori yang sesuai jenis transaksi.

## API

| Metode | Endpoint | Fungsi | Respons berhasil |
| --- | --- | --- | --- |
| GET | /api/transaksi | Daftar transaksi, tanggal terbaru dahulu | 200 |
| POST | /api/transaksi | Tambah transaksi | 201 |
| PUT | /api/transaksi/:id | Ubah transaksi | 200 |
| DELETE | /api/transaksi/:id | Hapus transaksi | 200 |
| GET | /api/kategori | Daftar kategori | 200 |
| POST | /api/kategori | Tambah kategori | 201 |

Contoh body POST/PUT transaksi:

```json
{
  "judul": "Makan siang",
  "nominal": 18000,
  "tanggal": "2026-12-30",
  "kategori": "Makan & minum",
  "jenis": "pengeluaran"
}
```

Contoh body POST kategori:

```json
{"nama":"Beasiswa","jenis":"pendapatan"}
```

Data salah menghasilkan 400, ID transaksi yang tidak ditemukan 404, kategori duplikat 409, dan kegagalan database 500.

## Status verifikasi

- Source backend dan frontend telah diperiksa sintaksnya.
- Pengujian integrasi ke Neon belum dilakukan karena akses akun Neon masih menunggu login.
- Gambar dalam `screenshots/` mendokumentasikan UI versi sebelumnya; belum menjadi bukti keberhasilan koneksi Neon.

Status ini diperbarui setelah koneksi dan pengujian CRUD pada Neon selesai.
