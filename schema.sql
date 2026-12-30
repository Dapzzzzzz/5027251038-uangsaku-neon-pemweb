CREATE TABLE IF NOT EXISTS kategori (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama TEXT NOT NULL CHECK (length(nama) BETWEEN 2 AND 40),
  jenis TEXT NOT NULL CHECK (jenis IN ('pendapatan','pengeluaran'))
);
CREATE UNIQUE INDEX IF NOT EXISTS kategori_nama_jenis ON kategori (jenis,lower(nama));
CREATE TABLE IF NOT EXISTS transaksi (
  id UUID PRIMARY KEY,
  judul TEXT NOT NULL CHECK (length(judul) BETWEEN 3 AND 100),
  nominal BIGINT NOT NULL CHECK (nominal BETWEEN 1 AND 10000000000),
  tanggal DATE NOT NULL CHECK (tanggal BETWEEN '2000-01-01' AND '2100-12-31'),
  kategori_id BIGINT NOT NULL REFERENCES kategori(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ
);
