const $ = selector => document.querySelector(selector);
const fields = ['judul', 'nominal', 'kategori', 'tanggal'];
const form = $('#expense-form');
const dialog = $('#expense-dialog');
const deleteDialog = $('#delete-dialog');
const categoryDialog = $('#category-dialog');
const money = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
const localDate = new Date();
const today = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
const currentMonth = today.slice(0, 7);
let records = [];
let catalog = [];
let selectedMonth = currentMonth;
let selectedType = '';
let editingId = null;
let deletingId = null;
let busy = false;
let deleteBusy = false;
let opener = null;
let deleteOpener = null;
let attempted = false;
let loading = true;
let failed = false;
let categoryBusy = false;
let categoryType = 'pengeluaran';
let lastFormCategory = '';

$('#today').textContent = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(localDate);
$('#today').dateTime = today;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers }, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('Server belum bisa dihubungi. Periksa koneksi dan pastikan server berjalan. Muat ulang daftar sebelum mengirim ulang catatan.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.message || 'Permintaan belum berhasil. Coba lagi.');
    error.fields = result.errors;
    throw error;
  }
  return result;
}

function notify(message) {
  $('#notice-text').textContent = message;
  $('#notice').hidden = false;
}

function updateMonths() {
  const months = [...new Set([currentMonth, selectedMonth, ...records.map(row => row.tanggal.slice(0, 7))].filter(Boolean))].sort().reverse();
  const options = months.map(month => {
    const option = element('option', '', monthLabel.format(new Date(`${month}-01T12:00:00`)));
    option.value = month;
    return option;
  });
  const all = element('option', '', 'Semua bulan');
  all.value = '';
  $('#month-filter').replaceChildren(...options, all);
  $('#month-filter').value = selectedMonth;
}

function categoryOptions(select, items, placeholder) {
  const selected = select.value;
  const empty = element('option', '', placeholder);
  empty.value = '';
  select.replaceChildren(empty, ...[...new Set(items)].sort((a, b) => a.localeCompare(b, 'id')).map(name => {
    const option = element('option', '', name);
    option.value = name;
    return option;
  }));
  select.value = items.includes(selected) ? selected : '';
}

function updateFormCategories() {
  categoryOptions($('#kategori'), catalog.filter(item => item.jenis === form.elements.jenis.value).map(item => item.nama), 'Pilih kategori');
  const add = element('option', '', '+ Tambah kategori…');
  add.value = '';
  add.dataset.action = 'add-category';
  $('#kategori').append(add);
}

function render() {
  updateMonths();
  const periodRecords = records.filter(row => !selectedMonth || row.tanggal.startsWith(selectedMonth));
  const income = periodRecords.filter(row => row.jenis === 'pendapatan').reduce((sum, row) => sum + row.nominal, 0);
  const expense = periodRecords.filter(row => row.jenis === 'pengeluaran').reduce((sum, row) => sum + row.nominal, 0);
  for (const [selector, value] of [['#total-income', income], ['#total-expense', expense], ['#total-balance', income - expense]]) $(selector).textContent = loading ? 'Memuat…' : failed ? 'Belum tersedia' : money.format(value);
  $('#total-foot').textContent = loading ? 'Mengambil catatanmu.' : failed ? 'Coba muat ulang daftar di bawah.' : `${periodRecords.length} transaksi pada periode ini.`;
  for (const button of $('#type-filters').querySelectorAll('button')) {
    const active = button.dataset.type === selectedType;
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  }
  categoryOptions($('#category-filter'), catalog.filter(item => !selectedType || item.jenis === selectedType).map(item => item.nama), 'Semua kategori');
  const query = $('#search').value.trim().toLocaleLowerCase('id-ID');
  const category = $('#category-filter').value;
  const visible = periodRecords.filter(row => (!selectedType || row.jenis === selectedType) && (!category || row.kategori === category) && `${row.judul} ${row.kategori} ${row.jenis}`.toLocaleLowerCase('id-ID').includes(query)).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.createdAt.localeCompare(a.createdAt));
  $('#visible-count').textContent = loading ? 'Memuat…' : failed ? 'Belum tersedia' : `${visible.length} catatan`;
  $('#reset-filter').hidden = !query && !category && !selectedType && selectedMonth === currentMonth;
  $('#loading').hidden = !loading;
  $('#load-error').hidden = !failed;
  $('#expense-list').hidden = loading || failed;
  $('#expense-list').replaceChildren(...visible.map(renderRow));
  const empty = !visible.length && !loading && !failed;
  $('#empty-state').hidden = !empty;
  const isFirst = !records.length;
  $('#empty-title').textContent = isFirst ? 'Mulai dari transaksi pertamamu' : 'Belum ada catatan yang cocok';
  $('#empty-description').textContent = isFirst ? 'Catat uang yang masuk atau pengeluaran hari ini.' : 'Coba pilih jenis, bulan, atau kategori lain, atau ubah kata pencarian.';
  $('#empty-add').hidden = !isFirst;
  $('#open-add').disabled = loading || failed;
}

function renderRow(row) {
  const item = element('li', 'expense-row');
  item.dataset.id = row.id;
  const date = element('time', 'expense-date', shortDate.format(new Date(`${row.tanggal}T12:00:00`)));
  date.dateTime = row.tanggal;
  const detail = element('div', 'expense-detail');
  const tag = element('span', 'category-tag', row.kategori);
  tag.dataset.tone = ['Makan & minum', 'Tagihan'].includes(row.kategori) ? 'green' : ['Kuliah', 'Lainnya'].includes(row.kategori) ? 'gold' : 'blue';
  const meta = element('div', 'transaction-meta');
  meta.append(element('span', row.jenis === 'pendapatan' ? 'transaction-kind income-amount' : 'transaction-kind', row.jenis === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'), tag);
  detail.append(element('h3', 'expense-title', row.judul), meta);
  const actions = element('div', 'row-actions');
  for (const [action, label] of [['edit', 'Edit'], ['delete', 'Hapus']]) {
    const button = element('button', action === 'delete' ? 'delete-button' : '', label);
    button.type = 'button';
    button.dataset.action = action;
    button.setAttribute('aria-label', `${label} ${row.judul}`);
    actions.append(button);
  }
  item.append(date, detail, element('strong', row.jenis === 'pendapatan' ? 'expense-amount income-amount' : 'expense-amount', `${row.jenis === 'pendapatan' ? '+' : '−'} ${money.format(row.nominal)}`), actions);
  return item;
}

async function load() {
  loading = true;
  failed = false;
  $('#retry').disabled = true;
  render();
  try {
    const [transactions, categories] = await Promise.all([request('/api/transaksi'), request('/api/kategori')]);
    records = transactions.data;
    catalog = categories.data;
  } catch (error) {
    failed = true;
    $('#load-error-text').textContent = error.message;
  } finally {
    loading = false;
    $('#retry').disabled = false;
    render();
  }
}

function showFieldErrors(errors = {}) {
  for (const name of fields) {
    $(`#${name}-error`).textContent = errors[name] || '';
    if (errors[name]) $(`#${name}`).setAttribute('aria-invalid', 'true');
    else $(`#${name}`).removeAttribute('aria-invalid');
  }
}

function validateForm() {
  const value = {
    jenis: form.elements.jenis.value,
    judul: $('#judul').value.trim().replace(/\s+/g, ' '),
    nominal: Number($('#nominal').value),
    kategori: $('#kategori').value,
    tanggal: $('#tanggal').value
  };
  const errors = {};
  if (value.judul.length < 3 || value.judul.length > 100) errors.judul = 'Gunakan nama transaksi sepanjang 3–100 karakter.';
  if (!Number.isSafeInteger(value.nominal) || value.nominal < 1 || value.nominal > 10_000_000_000) errors.nominal = 'Isi nominal rupiah bulat antara 1 dan 10 miliar.';
  if (!value.kategori) errors.kategori = 'Pilih kategori transaksi.';
  if (!value.tanggal || value.tanggal < '2000-01-01' || value.tanggal > '2100-12-31' || !$('#tanggal').validity.valid) errors.tanggal = 'Isi tanggal yang valid, dari tahun 2000 sampai 2100.';
  return { value, errors };
}

function openForm(entry, trigger) {
  opener = trigger;
  editingId = entry?.id || null;
  attempted = false;
  form.reset();
  showFieldErrors();
  $('#form-error').hidden = true;
  $('#form-title').textContent = entry ? 'Edit transaksi' : 'Tambah transaksi';
  $('#form-description').hidden = Boolean(entry);
  $('#save-expense').textContent = entry ? 'Simpan perubahan' : 'Simpan transaksi';
  form.elements.jenis.value = entry?.jenis || selectedType || 'pengeluaran';
  updateFormCategories();
  for (const name of fields) $(`#${name}`).value = entry ? entry[name] : name === 'tanggal' ? today : '';
  lastFormCategory = $('#kategori').value;
  dialog.showModal();
  $('#judul').focus();
}

function setBusy(value) {
  busy = value;
  for (const control of dialog.querySelectorAll('button,input,select')) control.disabled = value;
  $('#save-expense').textContent = value ? 'Menyimpan…' : editingId ? 'Simpan perubahan' : 'Simpan transaksi';
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  attempted = true;
  const { value, errors } = validateForm();
  showFieldErrors(errors);
  $('#form-error').hidden = true;
  if (Object.keys(errors).length) { $(`#${Object.keys(errors)[0]}`).focus(); return; }
  setBusy(true);
  try {
    const result = await request(editingId ? `/api/transaksi/${encodeURIComponent(editingId)}` : '/api/transaksi', { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(value) });
    records = editingId ? records.map(row => row.id === editingId ? result.data : row) : [...records, result.data];
    selectedMonth = result.data.tanggal.slice(0, 7);
    selectedType = '';
    $('#search').value = '';
    $('#category-filter').value = '';
    render();
    setBusy(false);
    dialog.close();
    notify(result.message);
  } catch (error) {
    showFieldErrors(error.fields);
    $('#form-error').textContent = error.message;
    $('#form-error').hidden = false;
    setBusy(false);
  }
});
form.addEventListener('input', () => { if (attempted) showFieldErrors(validateForm().errors); });
form.addEventListener('change', event => {
  if (event.target.name === 'jenis') { $('#kategori').value = ''; lastFormCategory = ''; updateFormCategories(); }
  if (attempted) showFieldErrors(validateForm().errors);
});
for (const button of document.querySelectorAll('[data-close-form]')) button.addEventListener('click', () => { if (!busy) dialog.close(); });
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
dialog.addEventListener('close', () => { if (opener?.isConnected) opener.focus(); else $('#open-add').focus(); });
$('#open-add').addEventListener('click', event => openForm(null, event.currentTarget));
$('#empty-add').addEventListener('click', event => openForm(null, event.currentTarget));

$('#expense-list').addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const entry = records.find(row => row.id === button.closest('.expense-row').dataset.id);
  if (!entry) return;
  if (button.dataset.action === 'edit') return openForm(entry, button);
  deletingId = entry.id;
  deleteOpener = button;
  $('#delete-name').textContent = entry.judul;
  $('#delete-amount').textContent = money.format(entry.nominal);
  $('#delete-error').hidden = true;
  deleteDialog.showModal();
  $('#cancel-delete').focus();
});
$('#confirm-delete').addEventListener('click', async () => {
  if (deleteBusy || !deletingId) return;
  deleteBusy = true;
  for (const control of deleteDialog.querySelectorAll('button')) control.disabled = true;
  $('#confirm-delete').textContent = 'Menghapus…';
  try {
    const result = await request(`/api/transaksi/${encodeURIComponent(deletingId)}`, { method: 'DELETE' });
    records = records.filter(row => row.id !== deletingId);
    render();
    deleteDialog.close();
    notify(result.message);
  } catch (error) {
    $('#delete-error').textContent = error.message;
    $('#delete-error').hidden = false;
  } finally {
    deleteBusy = false;
    for (const control of deleteDialog.querySelectorAll('button')) control.disabled = false;
    $('#confirm-delete').textContent = 'Ya, hapus';
  }
});
for (const button of document.querySelectorAll('[data-close-delete]')) button.addEventListener('click', () => { if (!deleteBusy) deleteDialog.close(); });
deleteDialog.addEventListener('cancel', event => { if (deleteBusy) event.preventDefault(); });
deleteDialog.addEventListener('close', () => { if (deleteOpener?.isConnected) deleteOpener.focus(); else $('#open-add').focus(); });

$('#kategori').addEventListener('change', () => {
  if ($('#kategori').selectedOptions[0]?.dataset.action !== 'add-category') {
    lastFormCategory = $('#kategori').value;
    return;
  }
  $('#kategori').value = lastFormCategory;
  categoryType = form.elements.jenis.value;
  $('#category-form').reset();
  $('#category-name').removeAttribute('aria-invalid');
  $('#category-error').textContent = '';
  $('#category-description').textContent = `Kategori baru untuk ${categoryType}.`;
  categoryDialog.showModal();
  $('#category-name').focus();
});
$('#category-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (categoryBusy) return;
  const nama = $('#category-name').value.trim().replace(/\s+/g, ' ');
  if (nama.length < 2 || nama.length > 40) {
    $('#category-error').textContent = 'Gunakan nama kategori sepanjang 2–40 karakter.';
    $('#category-name').setAttribute('aria-invalid', 'true');
    $('#category-name').focus();
    return;
  }
  categoryBusy = true;
  for (const control of categoryDialog.querySelectorAll('input,button')) control.disabled = true;
  $('#save-category').textContent = 'Menyimpan…';
  try {
    const result = await request('/api/kategori', { method: 'POST', body: JSON.stringify({ nama, jenis: categoryType }) });
    catalog.push(result.data);
    updateFormCategories();
    $('#kategori').value = result.data.nama;
    lastFormCategory = result.data.nama;
    showFieldErrors(attempted ? validateForm().errors : {});
    render();
    categoryDialog.close();
  } catch (error) {
    $('#category-error').textContent = error.message;
    $('#category-name').setAttribute('aria-invalid', 'true');
  } finally {
    categoryBusy = false;
    for (const control of categoryDialog.querySelectorAll('input,button')) control.disabled = false;
    $('#save-category').textContent = 'Simpan kategori';
    if (categoryDialog.open) $('#category-name').focus();
  }
});
for (const button of document.querySelectorAll('[data-close-category]')) button.addEventListener('click', () => { if (!categoryBusy) categoryDialog.close(); });
categoryDialog.addEventListener('cancel', event => { if (categoryBusy) event.preventDefault(); });
categoryDialog.addEventListener('close', () => $('#kategori').focus());
$('#category-name').addEventListener('input', () => { $('#category-name').removeAttribute('aria-invalid'); $('#category-error').textContent = ''; });

for (const modal of [dialog, deleteDialog, categoryDialog]) modal.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const controls = [...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(node => node.getClientRects().length);
  if (!controls.length) { event.preventDefault(); return; }
  const first = controls[0], last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

$('#month-filter').addEventListener('change', event => { selectedMonth = event.target.value; render(); });
$('#search').addEventListener('input', render);
$('#category-filter').addEventListener('change', render);
$('#type-filters').addEventListener('click', event => {
  const button = event.target.closest('button[data-type]');
  if (!button) return;
  selectedType = button.dataset.type;
  $('#category-filter').value = '';
  render();
});
$('#reset-filter').addEventListener('click', () => { selectedMonth = currentMonth; selectedType = ''; $('#search').value = ''; $('#category-filter').value = ''; render(); });
$('#retry').addEventListener('click', load);
$('#dismiss-notice').addEventListener('click', () => { $('#notice').hidden = true; });
load();
