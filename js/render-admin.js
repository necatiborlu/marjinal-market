const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
import { getRealtimeConnectionState, subscribeRealtime } from './realtime.js';
import { formatMoney } from './formatters.js';
const statusLabels = { pending_admin_review: 'Admin onayı bekliyor', received: 'Alındı', confirmed: 'Onaylandı', preparing: 'Hazırlanıyor', out_for_delivery: 'Kurye yolda', delivered: 'Teslim edildi', rejected: 'Reddedildi', cancelled: 'İptal edildi' };
const money = kurus => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(kurus / 100);
let adminRealtimeBound = false;
let adminRealtimeUnsubscribe = null;
let adminOrderFilter = '';
let adminActiveOrderId = null;
let dashboardRequestId = 0;

async function api(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include', headers: isFormData ? {} : { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'İstek tamamlanamadı.');
  return body;
}
function uploadProduct(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${API_BASE}${path}`, true);
    request.withCredentials = true;
    if (path.includes('/products/') ) { request.open('PATCH', `${API_BASE}${path}`, true); request.withCredentials = true; }
    request.upload.addEventListener('progress', event => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); });
    request.addEventListener('load', () => { let body = {}; try { body = JSON.parse(request.responseText || '{}'); } catch (_) {} if (request.status >= 200 && request.status < 300) resolve(body); else reject(new Error(body.error || 'Görsel yüklenemedi.')); });
    request.addEventListener('error', () => reject(new Error('Görsel yükleme bağlantısı başarısız.')));
    request.send(formData);
  });
}

export async function initAdmin() {
  const root = document.querySelector('#main-content');
  try { await api('/admin/me'); renderDashboard(root); } catch { renderLogin(root); }
}

function renderLogin(root, message = '') {
  root.innerHTML = `<section class="admin-login card"><span class="eyebrow">MARJİNAL MARKET yönetimi</span><h1>Admin girişi</h1><p class="muted">Bu alan public navigasyona dahil değildir.</p>${message ? `<p class="status status--error" role="alert">${message}</p>` : ''}<form id="admin-login-form" class="account-form"><div class="form-field"><label for="admin-email">E-posta</label><input id="admin-email" name="email" type="email" required value="admin@ibo.local"></div><div class="form-field"><label for="admin-password">Şifre</label><input id="admin-password" name="password" type="password" required minlength="8"></div><button class="button" type="submit">Giriş yap</button></form></section>`;
  root.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()); try { await api('/admin/login', { method: 'POST', body: JSON.stringify(values) }); renderDashboard(root); } catch (error) { renderLogin(root, error.message); } });
}

async function renderDashboard(root, notice = '') {
  adminActiveOrderId = null;
  const requestId = ++dashboardRequestId;
  if (!adminRealtimeBound) {
    adminRealtimeBound = true;
    adminRealtimeUnsubscribe = subscribeRealtime({
      onEvent: event => { if (event.event === 'order.created' && !adminActiveOrderId) renderDashboard(root, `Yeni sipariş geldi: #${event.order?.orderNumber || event.order?.id || ''}`); },
      onStatus: event => { if (adminActiveOrderId && event.orderId === adminActiveOrderId) renderAdminOrderDetail(root, adminActiveOrderId); else if (!adminActiveOrderId) renderDashboard(root, 'Sipariş durumu canlı olarak güncellendi.'); },
      onConnection: state => { const live = root.querySelector('#admin-live-status'); if (live) { live.textContent = state === 'connected' ? 'Canlı bağlantı açık' : 'Yeniden bağlanıyor'; live.className = `status ${state === 'connected' ? 'status--success' : 'status--error'}`; } }
    });
  }
  try {
    const [{ metrics, lowStock }, ordersResponse, productsResponse, categoriesResponse] = await Promise.all([api('/admin/dashboard'), api('/admin/orders'), api('/admin/products'), api('/admin/categories')]);
    if (requestId !== dashboardRequestId) return;
    root.innerHTML = `<div class="admin-header"><div><span class="eyebrow">MARJİNAL MARKET admin</span><h1>Operasyon paneli</h1><p class="muted">Sipariş, stok ve işletme yönetimi.</p></div><div class="admin-header__actions"><span id="admin-live-status" class="status status--success" role="status">Canlı bağlantı kuruluyor</span><button class="button button--light" id="admin-logout" type="button">Çıkış yap</button></div></div>${notice ? `<p class="status status--success" role="status">${notice}</p>` : ''}<nav class="admin-tabs" aria-label="Admin bölümleri"><button class="admin-tab is-active" data-admin-view="overview" type="button">Genel bakış</button><button class=\"admin-tab\" data-admin-view=\"products\" type=\"button\">Ürünler</button><button class=\"admin-tab\" data-admin-view=\"categories\" type=\"button\">Kategoriler</button><button class="admin-tab" data-admin-view="users" type="button">Kullanıcılar</button><button class="admin-tab" data-admin-view="zones" type="button">Teslimat bölgeleri</button><button class="admin-tab" data-admin-view="slots" type="button">Slotlar</button><button class="admin-tab" data-admin-view="settings" type="button">Ayarlar</button></nav><div id="admin-view"></div>`;
    const liveState = getRealtimeConnectionState();
    if (liveState !== 'disconnected') { const live = root.querySelector('#admin-live-status'); live.textContent = liveState === 'connected' ? 'Canlı bağlantı açık' : 'Yeniden bağlanıyor'; live.className = `status ${liveState === 'connected' ? 'status--success' : 'status--error'}`; }
    root.querySelector('#admin-logout').addEventListener('click', async () => { adminRealtimeUnsubscribe?.(); adminRealtimeUnsubscribe = null; adminRealtimeBound = false; await api('/admin/logout', { method: 'POST' }); renderLogin(root, 'Oturum kapatıldı.'); });
    const views = { overview: () => renderOverview(root, metrics, lowStock, ordersResponse.orders, productsResponse.products, categoriesResponse.categories), products: () => renderProducts(root, productsResponse.products, categoriesResponse.categories), categories: () => renderCategories(root), users: () => renderUsers(root), zones: () => renderZones(root), slots: () => renderSlots(root), settings: () => renderSettings(root) };
    root.querySelectorAll('[data-admin-view]').forEach(button => button.addEventListener('click', () => { root.querySelectorAll('[data-admin-view]').forEach(item => item.classList.toggle('is-active', item === button)); views[button.dataset.adminView](); }));
    views.overview();
  } catch (error) { renderLogin(root, error.message); }
}

function renderOverview(root, metrics, lowStock, orders, products, categories) {
  root.querySelector('#admin-view').innerHTML = `<section class="metric-grid" aria-label="Bugünkü metrikler"><article class="card metric-card"><span>Bugünkü sipariş</span><strong>${metrics.today}</strong></article><article class="card metric-card"><span>Bekleyen</span><strong>${metrics.received}</strong></article><article class="card metric-card"><span>Hazırlanan</span><strong>${metrics.preparing}</strong></article><article class="card metric-card"><span>Teslim edilen</span><strong>${metrics.delivered}</strong></article><article class="card metric-card"><span>Kapıda tahsilat</span><strong>${money(metrics.collectionKurus)}</strong></article></section><section class="admin-grid"><section class="card admin-panel"><div class="panel-heading"><div><h2>Siparişler</h2><p class="muted">Durum değişiklikleri kullanıcı takibine yansır.</p></div><div class="admin-order-tools"><input id="admin-order-search" class="search-input" type="search" placeholder="Sipariş, müşteri veya telefon" aria-label="Sipariş ara"><select id="order-filter" aria-label="Sipariş durumu filtresi"><option value="">Tümü</option>${Object.entries(statusLabels).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></div></div><div id="admin-orders"></div></section><section class="card admin-panel"><div class="panel-heading"><div><h2>Stok uyarıları</h2><p class="muted">10 ve altı stoklar.</p></div></div>${lowStock.length ? `<ul class="stock-list">${lowStock.map(item => `<li><span>${item.name}</span><strong>${item.stockCount}</strong></li>`).join('')}</ul>` : '<p class="status status--success">Düşük stok yok.</p>'}</section></section><section class="card admin-panel"><div class="panel-heading"><div><h2>Ürünler</h2><p class="muted">Aktiflik ve stok yönetimi.</p></div></div><div id="admin-products"></div></section>`;
  const renderOrders = rows => { root.querySelector('#admin-orders').innerHTML = rows.length ? `<div class="admin-table">${rows.map(order => { const nextStatuses = { confirmed: ['preparing', 'cancelled'], preparing: ['out_for_delivery', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'] }[order.status] || []; return `<article class="admin-order"><div><strong>${order.orderNumber || order.id}</strong><p>${order.user?.name || ''} · ${order.user?.phone || ''}</p><p class="muted">${new Date(order.createdAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })} · ${money(order.totalKurus)} &middot; <strong style=\"color:var(--brand);\">${order.deliveryMode === 'scheduled' ? (order.deliverySlot?.label || 'Randevulu') : 'Hemen Teslimat'}</strong></p></div><div class="admin-order__actions"><button class="button button--light" data-order-detail="${order.id}" type="button">Detay</button>${order.status === 'pending_admin_review' ? `<button class="button" data-approve-order="${order.id}" type="button">Onayla</button><button class="button button--light" data-reject-order="${order.id}" type="button">Reddet</button>` : nextStatuses.length ? `<select aria-label="Sipariş durumu" data-order-status="${order.id}" data-current-status="${order.status}"><option value="${order.status}" selected>${statusLabels[order.status]}</option>${nextStatuses.map(value => `<option value="${value}">${statusLabels[value]}</option>`).join('')}</select>` : `<span class="status">${statusLabels[order.status] || order.status}</span>`}<p class="muted">${order.waterExchangeEnabled ? `Takas: ${order.emptyCarboyCount}` : 'Takas yok'}</p></div></article>`; }).join('')}</div>` : '<p class="status">Sipariş bulunamadı.</p>'; root.querySelectorAll('[data-order-detail]').forEach(button => button.addEventListener('click', () => renderAdminOrderDetail(root, button.dataset.orderDetail))); root.querySelectorAll('[data-approve-order]').forEach(button => button.addEventListener('click', async () => { button.disabled = true; try { await api(`/admin/orders/${button.dataset.approveOrder}/approve`, { method: 'PATCH', body: '{}' }); renderDashboard(root, 'Sipariş onaylandı.'); } catch (error) { renderDashboard(root, error.message); } })); root.querySelectorAll('[data-reject-order]').forEach(button => button.addEventListener('click', async () => { const reason = window.prompt('Red nedeni'); if (reason === null) return; try { await api(`/admin/orders/${button.dataset.rejectOrder}/reject`, { method: 'PATCH', body: JSON.stringify({ reason }) }); renderDashboard(root, 'Sipariş reddedildi.'); } catch (error) { renderDashboard(root, error.message); } })); root.querySelectorAll('[data-order-status]').forEach(select => select.addEventListener('change', async event => { const previous = event.target.dataset.currentStatus; event.target.disabled = true; try { await api(`/admin/orders/${event.target.dataset.orderStatus}/status`, { method: 'PATCH', body: JSON.stringify({ status: event.target.value }) }); renderDashboard(root, 'Sipariş durumu güncellendi.'); } catch (error) { event.target.value = previous; event.target.disabled = false; showAdminOrderError(root, error.message); } })); };
  renderOrders(adminOrderFilter ? orders.filter(order => order.status === adminOrderFilter) : orders);
  const orderStatusObserver = new MutationObserver(() => ensureReadyStatusOptions(root));
  orderStatusObserver.observe(root.querySelector('#admin-orders'), { childList: true, subtree: true });
  ensureReadyStatusOptions(root);
  root.querySelector('#order-filter').value = adminOrderFilter;
  root.querySelector('#order-filter').addEventListener('change', async event => { adminOrderFilter = event.target.value; const response = await api(`/admin/orders${adminOrderFilter ? `?status=${encodeURIComponent(adminOrderFilter)}` : ''}`); renderOrders(response.orders); });
  root.querySelector('#admin-order-search').addEventListener('input', async event => { const query = event.target.value.trim(); const status = root.querySelector('#order-filter').value; const params = new URLSearchParams(); if (query) params.set('query', query); if (status) params.set('status', status); const response = await api(`/admin/orders${params.toString() ? `?${params}` : ''}`); renderOrders(response.orders); });
}


function renderProducts(root, products, categories) {
  root.querySelector('#admin-view').innerHTML = `<section class="card admin-panel"><div class="panel-heading"><div><h2>Ürünler</h2><p class="muted">Aktiflik ve stok yönetimi.</p></div></div><div id="admin-products"></div></section>`;
  const categoryNameMap = Object.fromEntries(categories.map(c => [c.slug, c.name]));
  const categoryOptions = categories.filter(category => category.active !== false).map(category => `<option value="${category.slug}" data-service="${category.service || 'market'}">${category.name}</option>`).join('');
  root.querySelector('#admin-products').innerHTML = `<div class="admin-products-toolbar"><div><h3>Ürün kataloğu (${products.length} ürün)</h3><p class="muted">Aktif ürünler katalogda görünür; pasif ürünler geçmiş siparişlerde korunur.</p></div><div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;"><select id="admin-product-category-filter" class="search-input" style="width: auto; min-width: 180px;" aria-label="Kategoriye göre filtrele"><option value="">Tüm Kategoriler</option>${categories.map(c => `<option value="${c.slug}">${c.name}</option>`).join('')}</select><input type="search" id="admin-product-search" class="search-input" placeholder="Ürün veya marka ara..." aria-label="Ürün ara"><button class="button" id="new-product-button" type="button">Yeni ürün ekle</button></div></div><div id="admin-product-form" hidden></div>
<div id="products-unified-list">
    ${products.length ? `<div class="admin-product-table">${products.map(product => `<article class="admin-product-row ${product.isActive ? '' : 'is-inactive'}" data-product-category="${product.category || ''}"><div class="admin-product-visual">${product.imageThumbUrl || product.imageUrl ? `<img src="${product.imageThumbUrl || product.imageUrl}" alt="${product.name}" onerror="this.remove();">` : '<span aria-hidden="true">🛍</span>'}</div><div class="admin-product-main"><strong>${product.name}</strong><small>${categoryNameMap[product.category] || product.category || 'Kategori yok'} · ${product.brand || ''}</small></div><strong>${money(product.priceKurus)}</strong><label class="admin-stock-field"><span>Stok</span><input aria-label="${product.name} stok" type="number" min="0" value="${product.stockCount}" data-product-stock="${product.id}"></label><span class="status ${product.isActive ? (product.stockCount > 0 ? 'status--success' : 'status--error') : 'status--error'}">${product.isActive ? (product.stockCount > 0 ? 'Aktif' : 'Tükendi') : 'Pasif'}</span><div class="admin-product-actions"><button class="button button--light" data-edit-product="${product.id}" type="button">Düzenle</button>${product.isActive ? `<button class="button button--light" data-archive-product="${product.id}" type="button">Pasifleştir</button>` : `<button class="button" data-activate-product="${product.id}" type="button">Aktifleştir</button>`}</div></article>`).join('')}</div>` : '<p class="status">Henüz ürün bulunmuyor.</p>'}
</div>`;
  const formRoot = root.querySelector('#admin-product-form');
  const renderProductForm = product => {
    const editing = Boolean(product);
    formRoot.hidden = false;
    formRoot.innerHTML = `<form id="product-admin-form" class="admin-product-form" enctype="multipart/form-data"><div class="panel-heading"><div><h3>${editing ? 'Ürünü düzenle' : 'Yeni ürün ekle'}</h3><p class="muted">Zorunlu alanları doldurun. Görsel JPEG, PNG veya WEBP ve en fazla 100 MB olmalıdır.</p></div><button class="button button--light" data-cancel-product type="button">Vazgeç</button></div><input type="hidden" id="product-service" name="service" value="${editing ? (product.service || 'market') : 'market'}"><div class="form-grid"><div class="form-field"><label for="product-name">Ürün adı *</label><input id="product-name" name="name" required value="${editing ? product.name : ''}"></div><div class="form-field"><label for="product-category">Kategori *</label><select id="product-category" name="category" required><option value="">Kategori seç</option>${categoryOptions}</select></div><div class="form-field"><label for="product-price">Fiyat (kuruş) *</label><input id="product-price" name="priceKurus" type="number" min="1" step="1" required value="${editing ? product.priceKurus : ''}"></div><div class="form-field"><label for="product-old-price">İndirimden önceki fiyat (kuruş)</label><input id="product-old-price" name="oldPriceKurus" type="number" min="1" step="1" placeholder="İndirim yoksa boş bırakın" value="${editing && product.oldPriceKurus ? product.oldPriceKurus : ''}"><small class="muted" data-discount-preview>Örnek: Fiyat 14995, eski fiyat 17950 girerseniz kartta üstü çizili ₺179,50 ve “%16 İNDİRİM” görünür.</small></div><div class="form-field"><label for="product-stock">Stok *</label><input id="product-stock" name="stockCount" type="number" min="0" step="1" required value="${editing ? product.stockCount : '0'}"></div><div class="form-field"><label for="product-brand">Marka *</label><input id="product-brand" name="brand" required value="${editing ? product.brand : ''}"></div><div class="form-field"><label for="product-unit">Birim *</label><input id="product-unit" name="unitText" required value="${editing ? product.unitText : 'Adet'}"></div><div class="form-field"><label for="product-size">Boyut</label><input id="product-size" name="size" value="${editing ? product.size : ''}"></div></div><div class="form-field"><label for="product-description">Açıklama</label><textarea id="product-description" name="description" rows="3">${editing ? product.description : ''}</textarea></div><div class="form-field"><label for="product-image">Ürün görseli</label><input id="product-image" name="image" type="file" accept="image/jpeg,image/png,image/webp"><div class="product-upload-preview" data-upload-preview>${editing && product.imageThumbUrl ? `<img src="${product.imageThumbUrl}" alt="Mevcut ürün görseli">` : ''}</div><progress class="product-upload-progress" data-upload-progress max="100" value="0" hidden></progress><small class="muted" data-upload-status>${editing && product.imageUrl ? 'Yeni dosya seçmezsen mevcut görsel korunur.' : 'Minimum 200 × 200 piksel.'}</small></div><label class="checkbox-field"><input name="exchangeEligible" type="checkbox" ${editing && product.exchangeEligible ? 'checked' : ''}> Damacana takasına uygun</label><button class="button" type="submit">${editing ? 'Değişiklikleri kaydet' : 'Ürünü oluştur'}</button></form>`;
    const categorySelect = formRoot.querySelector('#product-category');
    const serviceInput = formRoot.querySelector('#product-service');
    if (editing) categorySelect.value = product.category;
    categorySelect.addEventListener('change', () => {
      const selectedOpt = categorySelect.options[categorySelect.selectedIndex];
      if (selectedOpt && selectedOpt.dataset.service) {
        serviceInput.value = selectedOpt.dataset.service;
      }
    });
    formRoot.querySelector('#product-image').addEventListener('change', event => { const file = event.target.files[0]; const preview = formRoot.querySelector('[data-upload-preview]'); if (!file) return; const imageUrl = URL.createObjectURL(file); preview.innerHTML = `<img src="${imageUrl}" alt="Seçilen ürün görseli">`; formRoot.querySelector('[data-upload-status]').textContent = `${file.name} seçildi.`; });
    formRoot.querySelector('[data-cancel-product]').addEventListener('click', () => { formRoot.hidden = true; formRoot.innerHTML = ''; });
      (() => { const form = formRoot.querySelector('form'); const price = form.querySelector('#product-price'); const old = form.querySelector('#product-old-price'); const preview = form.querySelector('[data-discount-preview]'); const example = preview.textContent; const update = () => { const p = Number(price.value); const o = Number(old.value); old.setCustomValidity(''); if (!old.value) { preview.textContent = example; preview.style.color = ''; return; } if (!(o > p)) { preview.textContent = 'Eski fiyat, satış fiyatından yüksek olmalı. İndirim yoksa boş bırakın.'; preview.style.color = 'var(--danger)'; old.setCustomValidity('Eski fiyat, satış fiyatından yüksek olmalı.'); return; } preview.textContent = `Kartta: üstü çizili ${formatMoney(o)} → ${formatMoney(p)} · %${Math.floor((o - p) * 100 / o)} İNDİRİM`; preview.style.color = 'var(--success, #1f9d55)'; }; price.addEventListener('input', update); old.addEventListener('input', update); update(); })();
      formRoot.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return; const formData = new FormData(form); if (editing) formData.set('id', product.id); else formData.set('id', `product-${Date.now()}`); const progress = formRoot.querySelector('[data-upload-progress]'); const status = formRoot.querySelector('[data-upload-status]'); progress.hidden = false; status.textContent = 'Yükleniyor...'; try { await uploadProduct(editing ? `/admin/products/${product.id}` : '/admin/products', formData, value => { progress.value = value; status.textContent = `Yükleniyor... %${value}`; }); status.textContent = 'Görsel ve ürün kaydedildi.'; renderDashboard(root, editing ? 'Ürün güncellendi.' : 'Ürün oluşturuldu.'); } catch (error) { progress.hidden = true; status.textContent = error.message; const alert = document.createElement('p'); alert.className = 'status status--error'; alert.setAttribute('role', 'alert'); alert.textContent = error.message; form.prepend(alert); } });
  };

  const applyProductFilter = () => {
    const query = root.querySelector('#admin-product-search').value.toLocaleLowerCase('tr-TR').trim();
    const catFilter = root.querySelector('#admin-product-category-filter').value;
    root.querySelectorAll('.admin-product-row').forEach(row => {
      const name = row.querySelector('.admin-product-main').textContent.toLocaleLowerCase('tr-TR');
      const rowCat = row.dataset.productCategory || '';
      const matchesQuery = !query || name.includes(query) || rowCat.toLocaleLowerCase('tr-TR').includes(query);
      const matchesCat = !catFilter || rowCat === catFilter;
      row.style.display = (matchesQuery && matchesCat) ? '' : 'none';
    });
  };
  root.querySelector('#admin-product-search').addEventListener('input', applyProductFilter);
  root.querySelector('#admin-product-category-filter').addEventListener('change', applyProductFilter);
  root.querySelector('#new-product-button').addEventListener('click', () => renderProductForm(null));
  root.querySelectorAll('[data-edit-product]').forEach(button => button.addEventListener('click', () => renderProductForm(products.find(product => product.id === button.dataset.editProduct))));
  root.querySelectorAll('[data-product-stock]').forEach(input => input.addEventListener('change', async event => { const product = products.find(item => item.id === event.target.dataset.productStock); try { await api(`/admin/products/${product.id}`, { method: 'PATCH', body: JSON.stringify({ ...product, stockCount: Number(event.target.value), category: product.category, available: product.isActive }) }); renderDashboard(root, 'Stok güncellendi.'); } catch (error) { event.target.value = product.stockCount; window.alert(error.message); } }));
  root.querySelectorAll('[data-archive-product]').forEach(button => button.addEventListener('click', async () => { await api(`/admin/products/${button.dataset.archiveProduct}`, { method: 'DELETE' }); renderDashboard(root, 'Ürün pasifleştirildi.'); }));
  root.querySelectorAll('[data-activate-product]').forEach(button => button.addEventListener('click', async () => { const product = products.find(item => item.id === button.dataset.activateProduct); try { await api(`/admin/products/${product.id}`, { method: 'PATCH', body: JSON.stringify({ ...product, category: product.category, available: true }) }); renderDashboard(root, 'Ürün aktifleştirildi.'); } catch (error) { window.alert(error.message); } }));

}

function ensureReadyStatusOptions(root) {
  root.querySelectorAll('[data-order-status]').forEach(select => {
    if (select.dataset.currentStatus !== 'preparing' || select.querySelector('option[value="ready"]')) return;
    const option = document.createElement('option');
    option.value = 'ready';
    option.textContent = statusLabels.ready;
    select.insertBefore(option, select.querySelector('option[value="out_for_delivery"]') || null);
  });
}

function showAdminOrderError(root, message) {
  const container = root.querySelector('#admin-orders');
  if (!container) return;
  container.querySelector('[data-admin-order-error]')?.remove();
  const error = document.createElement('p');
  error.className = 'status status--error';
  error.dataset.adminOrderError = 'true';
  error.setAttribute('role', 'alert');
  error.textContent = message;
  container.prepend(error);
}

async function renderAdminOrderDetail(root, orderId, notice = '') {
  adminActiveOrderId = orderId;
  const view = root.querySelector('#admin-view');
  if (!view) return;
  try {
    const { order, history } = await api(`/admin/orders/${encodeURIComponent(orderId)}`);
    if (adminActiveOrderId !== orderId) return;
    const nextStatuses = { confirmed: ['preparing', 'cancelled'], preparing: ['out_for_delivery', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'] }[order.status] || [];
    const statusControl = order.status === 'pending_admin_review'
      ? `<button class="button" data-detail-approve type="button">Onayla</button><button class="button button--light" data-detail-reject type="button">Reddet</button>`
      : nextStatuses.length
        ? `<select class="admin-detail__status" data-detail-status aria-label="Sipariş durumu"><option value="${order.status}" selected>${statusLabels[order.status] || order.status}</option>${nextStatuses.map(status => `<option value="${status}">${statusLabels[status]}</option>`).join('')}</select>`
        : '';
    const itemMarkup = order.items.map(item => `<article class="admin-detail-item"><div class="admin-detail-item__image">${item.imageUrl ? `<img src="${item.imageUrl}" alt="${item.productName || item.name}">` : '<span aria-hidden="true">🛍</span>'}</div><div class="admin-detail-item__copy"><strong>${item.productName || item.name}</strong><small>${money(item.unitPriceKurus)} × ${item.quantity}</small></div><strong>${money(item.lineTotalKurus)}</strong></article>`).join('');
    const historyMarkup = history.length ? history.map(entry => `<li><span class="order-history__dot" aria-hidden="true"></span><div><strong>${statusLabels[entry.status] || entry.status}</strong><small>${entry.note || 'Sipariş durumu güncellendi.'}</small></div><time datetime="${entry.createdAt}">${new Date(entry.createdAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</time></li>`).join('') : '<li class="status">Durum geçmişi bulunamadı.</li>';
    view.innerHTML = `<div class="admin-detail-shell"><div class="admin-detail-topbar"><button class="button button--light" data-admin-back-orders type="button">Sipariş listesine dön</button>${notice ? `<span class="status status--success" role="status">${notice}</span>` : ''}</div><section class="admin-detail-header"><div><span class="eyebrow">Sipariş detayı</span><h2>${order.orderNumber || order.id}</h2><p class="muted">${new Date(order.createdAt).toLocaleString('tr-TR', { dateStyle: 'full', timeStyle: 'short' })}</p></div><div class="admin-detail-header__actions"><span class="status">${statusLabels[order.status] || order.status}</span>${statusControl}</div></section><section class="admin-detail-grid"><article class="card admin-panel"><div class="panel-heading"><div><h3>Sipariş ürünleri</h3><p class="muted">Ürün fiyatları sipariş anındaki snapshot değerleridir.</p></div></div><div class="admin-detail-items">${itemMarkup}</div><div class="admin-detail-summary"><div class="summary-row"><span>Ara toplam</span><strong>${money(order.subtotalKurus)}</strong></div><div class="summary-row"><span>Teslimat</span><strong>${money(order.deliveryFeeKurus)}</strong></div>${order.discountKurus ? `<div class="summary-row"><span>İndirim</span><strong>-${money(order.discountKurus)}</strong></div>` : ''}<div class="summary-row summary-row--total"><span>Toplam</span><strong>${money(order.totalKurus)}</strong></div></div></article><aside class="card admin-panel admin-customer-card"><div class="panel-heading"><div><h3>Müşteri ve teslimat</h3><p class="muted">Operasyon için gerekli bilgiler.</p></div></div><dl><div><dt>Müşteri</dt><dd>${order.user?.name || 'Bilinmiyor'}</dd></div><div><dt>Telefon</dt><dd>${order.user?.phone || 'Belirtilmemiş'}</dd></div><div><dt>Adres</dt><dd>${order.deliveryAddress.fullAddress}, ${order.deliveryAddress.building}, Daire ${order.deliveryAddress.apartment}, ${order.deliveryAddress.district}, ${order.deliveryAddress.city}</dd></div><div><dt>Ödeme</dt><dd>Kapıda ödeme</dd></div><div><dt>Teslimat Tipi</dt><dd>${order.deliveryMode === 'scheduled' ? `Randevulu (${order.deliverySlot?.label || 'Bilinmiyor'})` : 'Hemen Teslimat'}</dd></div><div><dt>Teslimat notu</dt><dd>${order.deliveryNote || 'Not yok'}</dd></div></dl></aside></section><section class="card admin-panel admin-detail-history"><div class="panel-heading"><div><h3>Durum geçmişi</h3><p class="muted">Sipariş lifecycle kayıtları ve timestamp.</p></div></div><ol class="order-history__list">${historyMarkup}</ol></section></div>`;
    view.querySelector('[data-admin-back-orders]').addEventListener('click', () => renderDashboard(root));
    view.querySelector('[data-detail-approve]')?.addEventListener('click', async event => { event.currentTarget.disabled = true; try { await api(`/admin/orders/${order.id}/approve`, { method: 'PATCH', body: '{}' }); await renderAdminOrderDetail(root, order.id, 'Sipariş onaylandı.'); } catch (error) { await renderAdminOrderDetail(root, order.id, error.message); } });
    view.querySelector('[data-detail-reject]')?.addEventListener('click', async () => { const reason = window.prompt('Red nedeni'); if (reason === null) return; try { await api(`/admin/orders/${order.id}/reject`, { method: 'PATCH', body: JSON.stringify({ reason }) }); await renderAdminOrderDetail(root, order.id, 'Sipariş reddedildi.'); } catch (error) { await renderAdminOrderDetail(root, order.id, error.message); } });
    view.querySelector('[data-detail-status]')?.addEventListener('change', async event => { const previous = event.target.value; event.target.disabled = true; try { await api(`/admin/orders/${order.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: event.target.value }) }); await renderAdminOrderDetail(root, order.id, 'Sipariş durumu güncellendi.'); } catch (error) { event.target.value = previous; event.target.disabled = false; window.alert(error.message); } });
  } catch (error) {
    view.innerHTML = `<div class="status status--error" role="alert">${error.message}</div><button class="button button--light" data-admin-back-orders type="button">Sipariş listesine dön</button>`;
    view.querySelector('[data-admin-back-orders]').addEventListener('click', () => renderDashboard(root));
  }
}

function slugifyTr(value) {
  const map = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };
  return String(value || '').replace(/[İIıŞşĞğÜüÖöÇç]/g, ch => map[ch] || ch).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function renderCategories(root, notice = '') {
  const view = root.querySelector('#admin-view');
  try {
    const { categories } = await api('/admin/categories');
    view.innerHTML = `<section class="card admin-panel"><div class="admin-products-toolbar"><div><h2>Kategoriler (${categories.length})</h2><p class="muted">Tüm ürün kategorilerinin adını, sırasını, görselini ve aktifliğini tek çatı altında yönetin.</p></div><div style="display: flex; gap: 12px; align-items: center;"><input type="search" id="admin-category-search" class="search-input" placeholder="Kategori ara..." aria-label="Kategori ara"><button class="button" id="new-category-button" type="button">Yeni kategori</button></div></div>${notice ? `<p class="status status--success" role="status">${notice}</p>` : ''}<div id="category-form" hidden></div>
<div id="categories-unified-list" class="admin-category-table">
    ${categories.length ? categories.map(category => `<article class="admin-category-row ${category.isActive ? '' : 'is-inactive'}"><div><strong>${category.name}</strong><small>${category.slug}${category.description ? ` · ${category.description}` : ''}</small></div><strong>${category.productCount} ürün</strong><span class="status ${category.isActive ? 'status--success' : 'status--error'}">${category.isActive ? 'Aktif' : 'Pasif'}</span><strong>Sıra: ${category.sortOrder}</strong><div class="admin-product-actions"><button class="button button--light" data-edit-category="${category.id}" type="button">Düzenle</button><button class="button button--light" data-view-category-products="${category.slug}" type="button">Ürünleri Gör</button>${category.isActive ? `<button class="button button--light" data-archive-category="${category.id}" type="button">Pasifleştir</button>` : `<button class="button" data-activate-category="${category.id}" type="button">Aktifleştir</button>`}</div></article>`).join('') : '<p class="status">Henüz kategori bulunmuyor.</p>'}
</div></section>`;
    const formRoot = view.querySelector('#category-form');
    const renderForm = category => {
      const editing = Boolean(category);
      formRoot.hidden = false;
      formRoot.innerHTML = `<form class="admin-product-form" id="category-admin-form"><div class="panel-heading"><div><h3>${editing ? 'Kategoriyi düzenle' : 'Yeni kategori ekle'}</h3></div><button class="button button--light" type="button" data-cancel-category>Vazgeç</button></div><input type="hidden" name="service" value="${editing ? (category.service || 'market') : 'market'}"><div class="form-grid"><div class="form-field"><label for="category-name">Kategori adı *</label><input id="category-name" name="name" required value="${editing ? category.name : ''}"></div><div class="form-field"><label for="category-slug">Slug (Kısa Kod) *</label><input id="category-slug" name="slug" required value="${editing ? category.slug : ''}"></div><div class="form-field"><label for="category-sort">Sıra</label><input id="category-sort" name="sortOrder" type="number" min="0" step="1" value="${editing ? category.sortOrder : '0'}"></div><div class="form-field"><label for="category-image">Görsel / İkon URL</label><input id="category-image" name="imageUrl" placeholder="İsteğe bağlı görsel URL" value="${editing ? category.imageUrl : ''}"></div></div><div class="form-field"><label for="category-description">Açıklama</label><textarea id="category-description" name="description" rows="2">${editing ? category.description : ''}</textarea></div><label class="checkbox-field"><input name="active" type="checkbox" ${!editing || category.isActive ? 'checked' : ''}> Kategori aktif (vitrinde göster)</label><button class="button" type="submit">${editing ? 'Değişiklikleri kaydet' : 'Kategori oluştur'}</button></form>`;
      const nameInput = formRoot.querySelector('#category-name');
      const slugInput = formRoot.querySelector('#category-slug');
      let slugTouched = editing;
      slugInput.addEventListener('input', () => { slugTouched = true; });
      nameInput.addEventListener('input', () => { if (!slugTouched) slugInput.value = slugifyTr(nameInput.value); });
      formRoot.querySelector('[data-cancel-category]').addEventListener('click', () => { formRoot.hidden = true; formRoot.innerHTML = ''; });
      formRoot.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form).entries());
        values.active = form.querySelector('input[name="active"]').checked;
        try {
          await api(editing ? `/admin/categories/${category.id}` : '/admin/categories', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(values) });
          renderCategories(root, editing ? 'Kategori güncellendi.' : 'Kategori oluşturuldu.');
        } catch (error) {
          form.querySelector('.status--error')?.remove();
          const alert = document.createElement('p');
          alert.className = 'status status--error';
          alert.setAttribute('role', 'alert');
          alert.textContent = error.message;
          form.prepend(alert);
        }
      });
    };

    view.querySelector('#admin-category-search').addEventListener('input', e => {
      const query = e.target.value.toLocaleLowerCase('tr-TR').trim();
      view.querySelectorAll('.admin-category-row').forEach(row => {
        const name = row.querySelector('strong').textContent.toLocaleLowerCase('tr-TR');
        row.style.display = name.includes(query) ? '' : 'none';
      });
    });

    view.querySelectorAll('[data-view-category-products]').forEach(btn => btn.addEventListener('click', () => {
      const catSlug = btn.dataset.viewCategoryProducts;
      const productsTab = root.querySelector('[data-admin-view="products"]');
      if (productsTab) {
        productsTab.click();
        setTimeout(() => {
          const catFilter = root.querySelector('#admin-product-category-filter');
          if (catFilter) {
            catFilter.value = catSlug;
            catFilter.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }, 50);
      }
    }));

    view.querySelector('#new-category-button').addEventListener('click', () => renderForm(null));
    view.querySelectorAll('[data-edit-category]').forEach(button => button.addEventListener('click', () => renderForm(categories.find(category => String(category.id) === button.dataset.editCategory))));
    view.querySelectorAll('[data-archive-category]').forEach(button => button.addEventListener('click', async () => { try { await api(`/admin/categories/${button.dataset.archiveCategory}`, { method: 'DELETE' }); renderCategories(root, 'Kategori pasifleştirildi.'); } catch (error) { window.alert(error.message); } }));
    view.querySelectorAll('[data-activate-category]').forEach(button => button.addEventListener('click', async () => { const cat = categories.find(c => String(c.id) === button.dataset.activateCategory); if (!cat) return; try { await api(`/admin/categories/${cat.id}`, { method: 'PATCH', body: JSON.stringify({ ...cat, active: true }) }); renderCategories(root, 'Kategori aktifleştirildi.'); } catch (error) { window.alert(error.message); } }));
  } catch (error) { view.innerHTML = `<p class="status status--error" role="alert">${error.message}</p>`; }
}

async function renderUsers(root) {
  const view = root.querySelector('#admin-view');
  view.innerHTML = `<section class="card admin-panel"><div class="panel-heading"><div><h2>Kullanıcılar</h2><p class="muted">Hesap aktifliği ve sipariş geçmişi.</p></div><input id="user-search" class="search-input" type="search" placeholder="Ad, e-posta veya telefon" aria-label="Kullanıcı ara"></div><div id="admin-users"></div></section>`;
  const load = async query => { const data = await api(`/admin/users${query ? `?query=${encodeURIComponent(query)}` : ''}`); view.querySelector('#admin-users').innerHTML = data.users.length ? `<div class="admin-table">${data.users.map(user => `<article class="admin-order"><div><strong>${user.name}</strong><p>${user.email} · ${user.phone}</p></div><div><span class="status">${user.active ? 'Aktif' : 'Pasif'}</span><button class="button button--light" data-user-active="${user.id}" data-active="${user.active}" type="button">${user.active ? 'Pasifleştir' : 'Aktifleştir'}</button><button class="button button--danger" data-user-delete="${user.id}" data-user-name="${user.name}" type="button">Sil</button></div></article>`).join('')}</div>` : '<p class="status">Kullanıcı bulunamadı.</p>'; view.querySelectorAll('[data-user-active]').forEach(button => button.addEventListener('click', async () => { await api(`/admin/users/${button.dataset.userActive}`, { method: 'PATCH', body: JSON.stringify({ active: button.dataset.active !== 'true' }) }); load(view.querySelector('#user-search').value); })); view.querySelectorAll('[data-user-delete]').forEach(button => button.addEventListener('click', async () => { const confirmed = window.confirm(`${button.dataset.userName} kullanıcısı ve tüm bağlı verileri kalıcı olarak silinecek. Bu işlem geri alınamaz. Emin misiniz?`); if (!confirmed) return; await api(`/admin/users/${button.dataset.userDelete}`, { method: 'DELETE' }); load(view.querySelector('#user-search').value); })); };
  view.querySelector('#user-search').addEventListener('input', event => load(event.target.value));
  load('');
}

async function renderZones(root) {
  const view = root.querySelector('#admin-view'); const data = await api('/admin/zones');
  view.innerHTML = `<section class="card admin-panel"><div class="panel-heading"><div><h2>Teslimat bölgeleri</h2><p class="muted">Ücret ve minimum sepet koşullarını yönetin.</p></div></div><form id="zone-form" class="admin-form"><input name="city" required placeholder="İl"><input name="district" required placeholder="İlçe"><input name="neighborhood" required placeholder="Mahalle"><input name="deliveryFeeKurus" type="number" min="0" placeholder="Teslimat ücreti (kuruş)"><input name="minimumCartKurus" type="number" min="0" placeholder="Minimum sepet (kuruş)"><label><input name="immediateDelivery" type="checkbox" checked> Hemen teslimat</label><button class="button" type="submit">Bölge ekle</button></form><div class="admin-table">${data.zones.map(zone => `<article class="admin-order"><div><strong>${zone.city}, ${zone.district}, ${zone.neighborhood}</strong><p>${money(zone.deliveryFeeKurus)} teslimat · minimum ${money(zone.minimumCartKurus)}</p></div><div><span class="status">${zone.active ? 'Aktif' : 'Pasif'}</span><button class="button button--light" data-zone-id="${zone.id}" type="button">Pasifleştir</button></div></article>`).join('')}</div></section>`;
  view.querySelector('#zone-form').addEventListener('submit', async event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()); values.immediateDelivery = event.currentTarget.immediateDelivery.checked; await api('/admin/zones', { method: 'POST', body: JSON.stringify(values) }); renderZones(root); });
  view.querySelectorAll('[data-zone-id]').forEach(button => button.addEventListener('click', async () => { await api(`/admin/zones/${button.dataset.zoneId}`, { method: 'DELETE' }); renderZones(root); }));
}

async function renderSlots(root) {
  const view = root.querySelector('#admin-view'); const data = await api('/admin/slots');
  view.innerHTML = `<section class="card admin-panel"><div class="panel-heading"><div><h2>Randevu slotları</h2><p class="muted">Checkout’ta açılacak zaman aralıklarını yönetin.</p></div></div><form id="slot-form" class="admin-form"><input name="label" required placeholder="Bugün akşam"><input name="startsAt" required type="datetime-local"><input name="endsAt" required type="datetime-local"><button class="button" type="submit">Slot ekle</button></form><div class="admin-table">${data.slots.map(slot => `<article class="admin-order"><div><strong>${slot.label}</strong><p>${slot.startsAt} - ${slot.endsAt}</p></div><button class="button button--light" data-slot-id="${slot.id}" type="button">Pasifleştir</button></article>`).join('')}</div></section>`;
  view.querySelector('#slot-form').addEventListener('submit', async event => { event.preventDefault(); await api('/admin/slots', { method: 'POST', body: JSON.stringify(({ allow_different_brand_exchange: event.currentTarget.querySelector('input[name="allow_different_brand_exchange"]').checked ? 'true' : 'false', ...Object.fromEntries(new FormData(event.currentTarget).entries()) })) }); renderSlots(root); });
  view.querySelectorAll('[data-slot-id]').forEach(button => button.addEventListener('click', async () => { await api(`/admin/slots/${button.dataset.slotId}`, { method: 'DELETE' }); renderSlots(root); }));
}

const settingLabels = {
  store_name: 'Mağaza Adı',
  default_delivery_fee_kurus: 'Varsayılan Getirme Ücreti (Kuruş)',
  default_minimum_cart_kurus: 'Minimum Sepet Tutarı (Kuruş)',
  allow_different_brand_exchange: 'Farklı Marka Damacana Takas (Evet/Hayır)',
  announcement: 'Duyuru Metni'
};

async function renderSettings(root) {
  const view = root.querySelector('#admin-view'); const { settings } = await api('/admin/settings');
  view.innerHTML = `<section class="card admin-panel"><div class="panel-heading"><div><h2>Mağaza ayarları</h2><p class="muted">Operasyon ve iletişim değerleri.</p></div></div><form id="settings-form" class="admin-form">${Object.entries(settings).map(([key, value]) => {
    if (key === 'allow_different_brand_exchange') {
      return `<label class="checkbox-field" style="margin-bottom: 16px;"><input type="checkbox" name="${key}" value="true" ${value === 'true' ? 'checked' : ''}> Farklı Marka Damacana Takası Kabul Edilsin</label>`;
    }
    return `<div class="form-field"><label for="setting-${key}">${settingLabels[key] || key}</label><input id="setting-${key}" name="${key}" value="${value}"></div>`;
  }).join('')}<button class="button" type="submit">Ayarları kaydet</button></form></section>`;
  view.querySelector('#settings-form').addEventListener('submit', async event => { event.preventDefault(); await api('/admin/settings', { method: 'PATCH', body: JSON.stringify(({ allow_different_brand_exchange: event.currentTarget.querySelector('input[name="allow_different_brand_exchange"]').checked ? 'true' : 'false', ...Object.fromEntries(new FormData(event.currentTarget).entries()) })) }); renderSettings(root); });
}
