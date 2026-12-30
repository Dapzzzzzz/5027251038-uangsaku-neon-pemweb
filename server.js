import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
const projectDir = dirname(fileURLToPath(import.meta.url));
export const defaultCategories = {
  pengeluaran: ['Makan & minum', 'Transportasi', 'Kuliah', 'Belanja', 'Tagihan', 'Lainnya'],
  pendapatan: ['Uang saku', 'Gaji', 'Usaha', 'Hadiah', 'Lainnya']
};
const types = Object.keys(defaultCategories);
const normalizeName = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

function validate(body, catalog) {
  const errors = {};
  const judul = typeof body?.judul === 'string' ? body.judul.trim().replace(/\s+/g, ' ') : '';
  const nominal = body?.nominal;
  const kategori = body?.kategori;
  const tanggal = body?.tanggal;
  const jenis = body?.jenis;
  if (judul.length < 3 || judul.length > 100) errors.judul = 'Nama transaksi harus 3â€“100 karakter.';
  if (!Number.isSafeInteger(nominal) || nominal < 1 || nominal > 10_000_000_000) errors.nominal = 'Nominal harus berupa rupiah bulat antara 1 dan 10 miliar.';
  if (!types.includes(jenis)) errors.jenis = 'Pilih jenis pendapatan atau pengeluaran.';
  if (!catalog.some(item => item.jenis === jenis && item.nama === kategori)) errors.kategori = 'Pilih kategori yang sesuai dengan jenis transaksi.';
  const date = typeof tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? new Date(`${tanggal}T00:00:00.000Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== tanggal || tanggal < '2000-01-01' || tanggal > '2100-12-31') errors.tanggal = 'Gunakan tanggal yang valid antara tahun 2000 dan 2100.';
  return { errors, value: { judul, nominal, kategori, tanggal, jenis } };
}


export async function initialize(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(await readFile(join(projectDir, 'schema.sql'), 'utf8'));
    for (const [jenis, names] of Object.entries(defaultCategories)) {
      for (const nama of names) await client.query('INSERT INTO kategori (nama,jenis) VALUES ($1,$2) ON CONFLICT DO NOTHING', [nama,jenis]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
const projection = `SELECT t.id,t.judul,t.nominal::float8 AS nominal,to_char(t.tanggal,'YYYY-MM-DD') AS tanggal,k.nama AS kategori,k.jenis,t.created_at AS "createdAt",t.updated_at AS "updatedAt" FROM transaksi t JOIN kategori k ON k.id=t.kategori_id`;
export function createApp(pool) {
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'20kb'}));
  app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
  app.get('/api/kategori',async(req,res)=>res.json({data:(await pool.query('SELECT nama,jenis FROM kategori ORDER BY jenis,nama')).rows}));
  app.post('/api/kategori',async(req,res)=>{
    const nama=normalizeName(req.body?.nama),jenis=req.body?.jenis;
    if(!types.includes(jenis)||nama.length<2||nama.length>40)return res.status(400).json({message:'Nama kategori harus 2–40 karakter dan jenisnya harus valid.'});
    const result=await pool.query('INSERT INTO kategori(nama,jenis) VALUES($1,$2) RETURNING nama,jenis',[nama,jenis]);
    res.status(201).json({message:'Kategori ditambahkan.',data:result.rows[0]});
  });
  app.get('/api/transaksi',async(req,res)=>res.json({data:(await pool.query(projection+' ORDER BY t.tanggal DESC,t.created_at DESC')).rows}));
  for(const method of ['post','put']) app[method](method==='post'?'/api/transaksi':'/api/transaksi/:id',async(req,res)=>{
    const catalog=(await pool.query('SELECT id,nama,jenis FROM kategori')).rows;
    const {errors,value}=validate(req.body,catalog);
    if(Object.keys(errors).length)return res.status(400).json({message:'Periksa kembali isianmu.',errors});
    const category=catalog.find(k=>k.nama===value.kategori&&k.jenis===value.jenis);
    const id=method==='post'?randomUUID():req.params.id;
    const values=[id,value.judul,value.nominal,value.tanggal,category.id];
    const result=await pool.query(method==='post'?'INSERT INTO transaksi(id,judul,nominal,tanggal,kategori_id) VALUES($1,$2,$3,$4,$5) RETURNING id':'UPDATE transaksi SET judul=$2,nominal=$3,tanggal=$4,kategori_id=$5,updated_at=now() WHERE id=$1 RETURNING id',values);
    if(!result.rowCount)return res.status(404).json({message:'Transaksi tidak ditemukan.'});
    const saved=(await pool.query(projection+' WHERE t.id=$1',[id])).rows[0];
    res.status(method==='post'?201:200).json({message:method==='post'?'Transaksi ditambahkan.':'Perubahan disimpan.',data:saved});
  });
  app.delete('/api/transaksi/:id',async(req,res)=>{
    const result=await pool.query('DELETE FROM transaksi WHERE id=$1 RETURNING id',[req.params.id]);
    if(!result.rowCount)return res.status(404).json({message:'Transaksi tidak ditemukan.'});
    res.json({message:'Transaksi dihapus.',data:result.rows[0]});
  });
  app.use('/api',(req,res)=>res.status(404).json({message:'Endpoint tidak ditemukan.'}));
  app.use(express.static(join(projectDir,'public')));
  app.use((req,res)=>res.status(404).send('Halaman tidak ditemukan.'));
  app.use((error,req,res,next)=>{
    if(error.code==='23505')return res.status(409).json({message:'Kategori dengan nama ini sudah tersedia untuk jenis transaksi tersebut.'});
    if(['22P02','23503','23514','22003','22007'].includes(error.code)||error.type==='entity.parse.failed')return res.status(400).json({message:'Data permintaan tidak valid.'});
    if(error.type==='entity.too.large')return res.status(413).json({message:'Data permintaan terlalu besar.'});
    console.error('Database request failed:',error.code||'unknown');
    res.status(500).json({message:'Database belum bisa dihubungi. Coba lagi.'});
  });
  return app;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(!process.env.DATABASE_URL)throw new Error('Isi DATABASE_URL di .env terlebih dahulu.');
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:15000});
  pool.on('error',()=>console.error('Koneksi database terputus.'));
  await initialize(pool);
  const port=Number(process.env.PORT)||3000;
  createApp(pool).listen(port,'127.0.0.1',()=>console.log(`UangSaku: http://127.0.0.1:${port}`));
}
