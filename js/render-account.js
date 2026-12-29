import { formatMoney, formatPhoneNumber, bindPhoneFormatter } from './formatters.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
const orderStatusLabels = {
  pending_admin_review: 'Admin onayı bekliyor',
  received: 'Sipariş alındı',
  confirmed: 'Onaylandı',
  preparing: 'Hazırlanıyor',
  ready: 'Hazır',
  out_for_delivery: 'Yola çıktı',
  delivered: 'Teslim edildi',
  rejected: 'Reddedildi',
  cancelled: 'İptal Edildi'
};
const neighborhoods = [
  'Başak Mahallesi', 'Hacıyusufmescit Mahallesi', 'Erenler Mahallesi', 'Fevziçakmak Mahallesi',
  'Akabe Mahallesi', 'Fetih Mahallesi', 'İstiklal Mahallesi', 'Ulubatlı Hasan Mahallesi',
  'Sedirler Mahallesi', 'Doğuş Mahallesi', 'Mengene Mahallesi', 'Gaziosmanpaşa Mahallesi',
  'Çataltömek Mahallesi', 'Yediler Mahallesi', 'Emirgazi Mahallesi', 'Karşehir Mahallesi',
  'Büyüksinan Mahallesi', 'Çatalhüyük Mahallesi'
];
const neighborhoodOptions = neighborhoods.map(name => `<option value="${name}">${name}</option>`).join('');
const PROFILE_TABS = ['adreslerim', 'siparislerim', 'hesap-bilgilerim'];

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'İstek tamamlanamadı.');
    error.status = response.status;
    error.details = body.details || {};
    throw error;
  }
  return body;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

const registrationAddressFields = `
  <div class="mm-auth-address-box">
    <div class="mm-auth-address-box__head">
      <span aria-hidden="true">📍</span>
      <div>
        <strong>İlk Teslimat Adresiniz</strong>
        <small>Siparişlerinizin hızlıca kapınıza ulaşması için adres bilgilerinizi girin.</small>
      </div>
    </div>

    <div class="mm-auth-field">
      <span class="mm-auth-label">Adres Başlığı</span>
      <div class="mm-auth-title-pills" role="group" aria-label="Adres başlığı">
        <button class="mm-auth-title-pill is-selected" data-address-title="Ev" type="button">🏠 Evim</button>
        <button class="mm-auth-title-pill" data-address-title="İş" type="button">💼 İş Yerim</button>
        <button class="mm-auth-title-pill" data-address-title="Diğer" type="button">📍 Diğer</button>
      </div>
      <input id="address-title" name="title" type="hidden" value="Ev">
    </div>

    <div class="mm-auth-grid-2">
      <div class="mm-auth-field">
        <label for="address-city">İl</label>
        <select id="address-city" name="city" required><option value="Konya">Konya</option></select>
      </div>
      <div class="mm-auth-field">
        <label for="address-district">İlçe</label>
        <select id="address-district" name="district" required><option value="Karatay">Karatay</option></select>
      </div>
    </div>

    <div class="mm-auth-grid-2">
      <div class="mm-auth-field">
        <label for="address-neighborhood">Mahalle *</label>
        <select id="address-neighborhood" name="neighborhood" required>
          <option value="">Mahalle Seçiniz</option>
          ${neighborhoodOptions}
        </select>
      </div>
      <div class="mm-auth-field">
        <label for="address-phone">Teslimat Telefonu *</label>
        <input id="address-phone" name="phone" required inputmode="tel" maxlength="17" placeholder="0 (5XX) XXX XXXX">
      </div>
    </div>

    <div class="mm-auth-grid-3">
      <div class="mm-auth-field">
        <label for="address-building">Bina No *</label>
        <input id="address-building" name="building" required placeholder="Örn: 12">
      </div>
      <div class="mm-auth-field">
        <label for="address-floor">Kat</label>
        <input id="address-floor" name="floor" placeholder="Örn: 3">
      </div>
      <div class="mm-auth-field">
        <label for="address-apartment">Daire No *</label>
        <input id="address-apartment" name="apartment" required placeholder="Örn: 8">
      </div>
    </div>

    <div class="mm-auth-field">
      <label for="address-full">Açık Adres Detayı *</label>
      <textarea id="address-full" name="fullAddress" required rows="2" placeholder="Cadde, sokak, apartman adı ve tarif bilgisi..."></textarea>
    </div>
  </div>
`;

const profileAddressForm = `
  <form id="pf-address-form" class="pf-form" novalidate>
    <div class="pf-form__head">
      <h3 id="pf-address-form-title">Yeni adres ekle</h3>
      <button class="pf-icon-button" type="button" data-cancel-address aria-label="Formu kapat">×</button>
    </div>
    <div class="form-field">
      <span class="field-label">Adres başlığı</span>
      <div class="pf-chips" role="group" aria-label="Adres başlığı">
        <button class="pf-chip is-selected" type="button" data-title-option="Ev">🏠 Ev</button>
        <button class="pf-chip" type="button" data-title-option="İş">💼 İş</button>
        <button class="pf-chip" type="button" data-title-option="Diğer">📍 Diğer</button>
      </div>
      <input id="pf-title" name="title" type="hidden" value="Ev">
    </div>
    <div class="form-field" id="pf-custom-title-field" hidden><label for="pf-custom-title">Adres adı</label><input id="pf-custom-title" maxlength="40" placeholder="Örn. Annemin evi"></div>
    <div class="pf-form-grid">
      <div class="form-field"><label for="pf-phone">Telefon</label><input id="pf-phone" name="phone" required inputmode="tel" autocomplete="tel" maxlength="17" placeholder="0 (5XX) XXX XXXX"></div>
      <div class="form-field"><label for="pf-city">İl</label><select id="pf-city" name="city" required><option value="Konya">Konya</option></select></div>
      <div class="form-field"><label for="pf-district">İlçe</label><select id="pf-district" name="district" required><option value="Karatay">Karatay</option></select></div>
      <div class="form-field"><label for="pf-neighborhood">Mahalle</label><select id="pf-neighborhood" name="neighborhood" required><option value="">Mahalle seçiniz</option>${neighborhoodOptions}</select></div>
      <div class="form-field"><label for="pf-building">Bina adı/no</label><input id="pf-building" name="building" required placeholder="No: 12"></div>
      <div class="form-field"><label for="pf-apartment">Daire no</label><input id="pf-apartment" name="apartment" required placeholder="D: 4"></div>
      <div class="form-field"><label for="pf-floor">Kat</label><input id="pf-floor" name="floor" placeholder="3"></div>
    </div>
    <div class="form-field"><label for="pf-full">Açık adres</label><textarea id="pf-full" name="fullAddress" required rows="3" placeholder="Sokak, cadde ve diğer ayrıntılar"></textarea></div>
    <div class="form-field"><label for="pf-note">Kurye notu <small class="muted">(isteğe bağlı)</small></label><textarea id="pf-note" name="courierNote" rows="2" placeholder="Giriş, zil veya teslimat notu"></textarea></div>
    <p class="status status--error" role="alert" data-form-error hidden></p>
    <div class="pf-form__actions">
      <button class="button pf-button" type="submit" data-submit-address>Adresi kaydet</button>
      <button class="button button--light" type="button" data-cancel-address>Vazgeç</button>
    </div>
  </form>`;

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function returnToParam() {
  return new URLSearchParams(window.location.search).get('returnTo');
}

export function initAccount() {
  const root = document.querySelector('#main-content');
  if (!root) return;
  renderAccount(root);
}

function currentTab() {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'yeni-adres') return 'adreslerim';
  return PROFILE_TABS.includes(hash) ? hash : 'adreslerim';
}

async function renderAccount(root, notice = '') {
  let user;
  try {
    ({ user } = await api('/me'));
  } catch (error) {
    renderAuth(root, error.message === 'Giriş yapmanız gerekiyor.' ? '' : error.message);
    return;
  }
  document.querySelectorAll('[data-account-label]').forEach(el => {
    el.textContent = user.name.split(' ')[0];
  });
  const initials = user.name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('').toLocaleUpperCase('tr-TR');
  const returnTo = returnToParam();
  const returnLink = returnTo ? `<a class="button button--light pf-return" href="${esc(returnTo)}">${returnTo.includes('checkout') ? '← Ödemeye dön' : '← Geri dön'}</a>` : '';
  root.innerHTML = `
    <div class="pf-page">
      <section class="pf-hero" aria-labelledby="pf-title-heading">
        <div class="pf-avatar" aria-hidden="true">${esc(initials)}</div>
        <div class="pf-hero__copy">
          <span class="pf-hero__eyebrow">MARJİNAL MARKET HESABIM</span>
          <h1 id="pf-title-heading">Merhaba, ${esc(user.name.split(' ')[0])} 👋</h1>
          <p><span>${esc(user.email)}</span>${user.phone ? `<span class="pf-hero__sep" aria-hidden="true"> · </span><span>${esc(user.phone)}</span>` : ''}</p>
        </div>
        <button class="pf-logout" id="logout-button" type="button">⇥ <span>Çıkış yap</span></button>
      </section>
      ${returnLink}
      <div class="pf-notice" data-notice>${notice ? `<div class="status status--success" role="status">${esc(notice)}</div>` : ''}</div>
      <div class="pf-layout">
        <nav class="pf-tabs" aria-label="Profil bölümleri" role="tablist">
          <a href="#adreslerim" role="tab" data-tab="adreslerim"><span aria-hidden="true">📍</span><strong>Adreslerim</strong><em data-address-count>${user.addresses.length}</em></a>
          <a href="#siparislerim" role="tab" data-tab="siparislerim"><span aria-hidden="true">🛒</span><strong>Siparişlerim</strong></a>
          <a href="#hesap-bilgilerim" role="tab" data-tab="hesap-bilgilerim"><span aria-hidden="true">👤</span><strong>Hesap Bilgilerim</strong></a>
        </nav>
        <div class="pf-content">
          <section class="pf-panel" id="panel-adreslerim" data-panel="adreslerim" role="tabpanel">
            <div class="pf-panel__head">
              <div><h2>Adreslerim</h2><p class="muted">Siparişte istediğin adresi seçebilirsin. Varsayılan adres ödeme sayfasında otomatik seçilir.</p></div>
              <button class="button pf-button" id="new-address-button" type="button">＋ Yeni adres ekle</button>
            </div>
            <div class="pf-form-wrap" id="pf-form-wrap" hidden>${profileAddressForm}</div>
            <div id="address-list" class="pf-address-grid"></div>
          </section>
          <section class="pf-panel" id="panel-siparislerim" data-panel="siparislerim" role="tabpanel" hidden>
            <div class="pf-panel__head"><div><h2>Siparişlerim</h2><p class="muted">Geçmiş ve devam eden siparişlerin.</p></div></div>
            <div id="order-history-list" class="order-history-list"></div>
            <div id="order-history-pagination" class="form-actions"></div>
          </section>
          <section class="pf-panel" id="panel-hesap-bilgilerim" data-panel="hesap-bilgilerim" role="tabpanel" hidden>
            <div class="pf-panel__head"><div><h2>Hesap Bilgilerim</h2><p class="muted">Hesabına kayıtlı iletişim bilgileri.</p></div></div>
            <dl class="pf-info">
              <div><dt>Ad soyad</dt><dd>${esc(user.name)}</dd></div>
              <div><dt>E-posta</dt><dd>${esc(user.email)}</dd></div>
              <div><dt>Telefon</dt><dd>${esc(user.phone || '-')}</dd></div>
            </dl>
          </section>
        </div>
      </div>
      <p class="profile-version">MARJİNAL MARKET · 1.0.0</p>
    </div>`;
  renderAddresses(root, user.addresses);
  bindAccount(root, user);
  showTab(root, currentTab());
  if (window.location.hash === '#yeni-adres') openAddressForm(root);
}

function showTab(root, tab) {
  root.querySelectorAll('[data-tab]').forEach(link => {
    const active = link.dataset.tab === tab;
    link.classList.toggle('is-active', active);
    link.setAttribute('aria-selected', String(active));
  });
  root.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== tab; });
  if (tab === 'siparislerim' && !root.dataset.ordersLoaded) {
    root.dataset.ordersLoaded = '1';
    renderOrderHistory(root);
  }
}

async function renderOrderHistory(root, page = 1) {
  const list = root.querySelector('#order-history-list');
  const pagination = root.querySelector('#order-history-pagination');
  if (!list || !pagination) return;
  list.innerHTML = '<p class="status">Siparişler yükleniyor…</p>';
  try {
    const response = await api(`/orders?page=${page}&limit=10`);
    list.innerHTML = response.orders.length ? response.orders.map(order => `<a class="order-history-card" href="order.html?id=${encodeURIComponent(order.id)}"><div><strong>${esc(order.orderNumber)}</strong><small>${new Date(order.createdAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</small></div><div><span class="status">${orderStatusLabels[order.status] || 'Durum bilinmiyor'}</span><small>${order.items.reduce((count, item) => count + item.quantity, 0)} ürün</small></div><strong>${formatMoney(order.totalKurus)}</strong></a>`).join('') : '<p class="status">Henüz siparişin yok.</p>';
    pagination.innerHTML = response.orders.length ? `${response.pagination.hasPrevious ? '<button class="button button--light" type="button" data-orders-page="previous">Önceki</button>' : ''}<span class="muted">${response.pagination.page} / ${response.pagination.totalPages || 1}</span>${response.pagination.hasNext ? '<button class="button button--light" type="button" data-orders-page="next">Sonraki</button>' : ''}` : '';
    pagination.querySelector('[data-orders-page="previous"]')?.addEventListener('click', () => renderOrderHistory(root, response.pagination.page - 1));
    pagination.querySelector('[data-orders-page="next"]')?.addEventListener('click', () => renderOrderHistory(root, response.pagination.page + 1));
  } catch (error) {
    list.innerHTML = `<p class="status status--error" role="alert">${esc(error.message)}</p>`;
  }
}

function addressIcon(title) {
  const normalized = String(title || '').toLocaleLowerCase('tr-TR');
  if (normalized === 'ev') return '🏠';
  if (normalized === 'iş' || normalized === 'is') return '💼';
  return '📍';
}

function renderAddresses(root, addresses) {
  const list = root.querySelector('#address-list');
  root.querySelector('[data-address-count]').textContent = addresses.length;
  if (!addresses.length) {
    list.innerHTML = '<div class="pf-empty"><span aria-hidden="true">📍</span><strong>Henüz kayıtlı adresin yok</strong><p class="muted">Sipariş verebilmek için bir teslimat adresi ekle.</p></div>';
    return;
  }
  list.innerHTML = addresses.map(address => `
    <article class="pf-address ${address.isDefault ? 'is-default' : ''}" data-address-card="${address.id}">
      <div class="pf-address__top">
        <span class="pf-address__icon" aria-hidden="true">${addressIcon(address.title)}</span>
        <strong class="pf-address__title">${esc(address.title)}</strong>
        ${address.isDefault ? '<span class="pf-badge">Varsayılan</span>' : ''}
      </div>
      <p class="pf-address__line">${esc(address.neighborhood)}, ${esc(address.district)} / ${esc(address.city)}</p>
      <p class="pf-address__line muted">${esc(address.fullAddress)} · Bina ${esc(address.building)} · Daire ${esc(address.apartment)}${address.floor ? ` · Kat ${esc(address.floor)}` : ''}</p>
      <p class="pf-address__line muted">📞 ${esc(address.phone)}</p>
      ${address.courierNote ? `<p class="pf-address__line muted">📝 ${esc(address.courierNote)}</p>` : ''}
      <div class="pf-address__actions">
        <button class="pf-link-button" type="button" data-edit-address="${address.id}">✎ Düzenle</button>
        ${address.isDefault ? '' : `<button class="pf-link-button" type="button" data-default-address="${address.id}">★ Varsayılan yap</button>`}
        <button class="pf-link-button pf-link-button--danger" type="button" data-delete-address="${address.id}">🗑 Sil</button>
      </div>
      <div class="pf-confirm" data-confirm="${address.id}" hidden>
        <span>Bu adres silinsin mi?</span>
        <button class="button pf-button--danger" type="button" data-confirm-delete="${address.id}">Evet, sil</button>
        <button class="button button--light" type="button" data-cancel-delete="${address.id}">Vazgeç</button>
      </div>
    </article>`).join('');
}

function setTitleOption(root, title) {
  const form = root.querySelector('#pf-address-form');
  const preset = ['Ev', 'İş'].includes(title) ? title : 'Diğer';
  form.querySelectorAll('[data-title-option]').forEach(chip => chip.classList.toggle('is-selected', chip.dataset.titleOption === preset));
  const customField = root.querySelector('#pf-custom-title-field');
  const customInput = root.querySelector('#pf-custom-title');
  customField.hidden = preset !== 'Diğer';
  if (preset === 'Diğer') customInput.value = title === 'Diğer' ? '' : title;
  root.querySelector('#pf-title').value = preset;
}

function openAddressForm(root, address = null) {
  const wrap = root.querySelector('#pf-form-wrap');
  const form = root.querySelector('#pf-address-form');
  form.reset();
  form.dataset.editId = address ? String(address.id) : '';
  form.querySelector('[data-form-error]').hidden = true;
  root.querySelector('#pf-address-form-title').textContent = address ? 'Adresi düzenle' : 'Yeni adres ekle';
  form.querySelector('[data-submit-address]').textContent = address ? 'Değişiklikleri kaydet' : 'Adresi kaydet';
  setTitleOption(root, address ? address.title : 'Ev');
  if (address) {
    form.phone.value = formatPhoneNumber(address.phone || '');
    form.city.value = address.city || 'Konya';
    form.district.value = address.district || 'Karatay';
    form.neighborhood.value = neighborhoods.includes(address.neighborhood) ? address.neighborhood : '';
    form.building.value = address.building || '';
    form.apartment.value = address.apartment || '';
    form.floor.value = address.floor || '';
    form.fullAddress.value = address.fullAddress || '';
    form.courierNote.value = address.courierNote || '';
  }
  wrap.hidden = false;
  root.querySelector('#new-address-button').hidden = true;
  wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => form.querySelector(address ? '#pf-phone' : '[data-title-option="Ev"]')?.focus({ preventScroll: true }), 250);
}

function closeAddressForm(root) {
  root.querySelector('#pf-form-wrap').hidden = true;
  root.querySelector('#new-address-button').hidden = false;
  if (window.location.hash === '#yeni-adres') history.replaceState(null, '', '#adreslerim');
}

function showNotice(root, message, type = 'success') {
  const holder = root.querySelector('[data-notice]');
  if (!holder) return;
  holder.innerHTML = message ? `<div class="status status--${type}" role="${type === 'error' ? 'alert' : 'status'}">${esc(message)}</div>` : '';
}

async function refreshAddresses(root, message) {
  const { addresses } = await api('/addresses');
  renderAddresses(root, addresses);
  root.__addresses = addresses;
  showNotice(root, message);
  root.querySelector('#panel-adreslerim')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bindAccount(root, user) {
  root.__addresses = user.addresses;
  root.querySelector('#logout-button').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    delete root.dataset.ordersLoaded;
    renderAuth(root, 'Oturum başarıyla kapatıldı.');
  });

  root.querySelectorAll('[data-tab]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    history.replaceState(null, '', `#${link.dataset.tab}`);
    showTab(root, link.dataset.tab);
  }));

  root.querySelector('#new-address-button').addEventListener('click', () => openAddressForm(root));
  root.querySelectorAll('[data-cancel-address]').forEach(button => button.addEventListener('click', () => closeAddressForm(root)));

  const form = root.querySelector('#pf-address-form');
  bindPhoneFormatter(root);
  form.querySelectorAll('[data-title-option]').forEach(chip => chip.addEventListener('click', () => {
    setTitleOption(root, chip.dataset.titleOption);
    if (chip.dataset.titleOption === 'Diğer') root.querySelector('#pf-custom-title').focus();
  }));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const errorBox = form.querySelector('[data-form-error]');
    errorBox.hidden = true;
    if (!form.checkValidity()) {
      errorBox.textContent = 'Lütfen zorunlu alanları doldurun.';
      errorBox.hidden = false;
      form.querySelector(':invalid')?.focus();
      return;
    }
    const values = formValues(form);
    if (values.title === 'Diğer') values.title = root.querySelector('#pf-custom-title').value.trim() || 'Diğer';
    const editId = form.dataset.editId;
    const submit = form.querySelector('[data-submit-address]');
    submit.disabled = true;
    try {
      await api(editId ? `/addresses/${editId}` : '/addresses', { method: editId ? 'PATCH' : 'POST', body: JSON.stringify(values) });
      closeAddressForm(root);
      const message = editId ? 'Adres güncellendi.' : 'Yeni adres eklendi.';
      await refreshAddresses(root, returnToParam()?.includes('checkout') && !editId ? `${message} Ödemeye dönerek bu adresi seçebilirsin.` : message);
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  root.querySelector('#address-list').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { editAddress, defaultAddress, deleteAddress, confirmDelete, cancelDelete } = button.dataset;
    try {
      if (editAddress) {
        const address = root.__addresses.find(item => String(item.id) === editAddress);
        if (address) openAddressForm(root, address);
      } else if (defaultAddress) {
        button.disabled = true;
        await api(`/addresses/${defaultAddress}/default`, { method: 'PATCH' });
        await refreshAddresses(root, 'Varsayılan adres güncellendi.');
      } else if (deleteAddress) {
        root.querySelectorAll('[data-confirm]').forEach(box => { box.hidden = box.dataset.confirm !== deleteAddress; });
      } else if (cancelDelete) {
        root.querySelector(`[data-confirm="${cancelDelete}"]`).hidden = true;
      } else if (confirmDelete) {
        button.disabled = true;
        await api(`/addresses/${confirmDelete}`, { method: 'DELETE' });
        if (root.querySelector('#pf-address-form').dataset.editId === confirmDelete) closeAddressForm(root);
        await refreshAddresses(root, 'Adres silindi.');
      }
    } catch (error) {
      button.disabled = false;
      showNotice(root, error.message, 'error');
    }
  });
}

function renderAuth(root, notice = '') {
  const returnToRaw = returnToParam();
  const returnTo = returnToRaw || 'index.html';
  const afterAuth = () => { if (returnToRaw) window.location.href = returnToRaw; else renderAccount(root); };
  const initialMode = window.location.hash === '#register' ? 'register' : 'login';

  const pending = {};
  const pendingState = key => {
    const item = pending[key];
    if (!item) return null;
    const elapsed = Math.floor((Date.now() - item.savedAt) / 1000);
    const expiresIn = Number(item.state.expiresIn) - elapsed;
    if (expiresIn <= 5) { delete pending[key]; return null; }
    return { ...item.state, expiresIn, resendAfter: Math.max(0, Number(item.state.resendAfter) - elapsed) };
  };
  const remember = (key, state) => { pending[key] = { state, savedAt: Date.now() }; };

  root.innerHTML = `
    <div class="mm-auth-shell">
      <!-- LEFT BRAND SHOWCASE PANEL -->
      <aside class="mm-auth-showcase">
        <a href="${esc(returnTo)}" class="mm-auth-back-pill">
          <span aria-hidden="true">←</span>
          <span>${returnToRaw?.includes('checkout') ? 'Ödeme Adımına Dön' : 'Mağazaya Dön'}</span>
        </a>

        <div class="mm-auth-showcase__hero">
          <span class="mm-auth-badge">⚡ MARJİNAL SANAL MARKET</span>
          <h1>Tüm Market &amp; Su İhtiyaçların <span>Dakikalar İçinde</span> Kapında!</h1>
          <p>Üye girişi yaparak veya saniyeler içinde yeni hesap oluşturarak siparişlerini canlı takip edebilir, kayıtlı adreslerinle tek tıkla alışveriş yapabilirsin.</p>
        </div>

        <div class="mm-auth-perks">
          <div class="mm-auth-perk">
            <span class="mm-auth-perk__icon" aria-hidden="true">🚀</span>
            <div>
              <strong>Hızlı &amp; Canlı Sipariş Takibi</strong>
              <small>Siparişin hazırlanırken ve kurye yoldayken anlık bildirim al.</small>
            </div>
          </div>
          <div class="mm-auth-perk">
            <span class="mm-auth-perk__icon" aria-hidden="true">📍</span>
            <div>
              <strong>Kayıtlı Adreslerle Kolay Ödeme</strong>
              <small>Ev ve iş adreslerini bir kez kaydet, her siparişte zahmetsizce seç.</small>
            </div>
          </div>
          <div class="mm-auth-perk">
            <span class="mm-auth-perk__icon" aria-hidden="true">🛡️</span>
            <div>
              <strong>Kapıda Nakit veya Temassız POS</strong>
              <small>Online kart bilgisi girmeden, teslimat anında güvenle öde.</small>
            </div>
          </div>
        </div>
      </aside>

      <!-- RIGHT INTERACTIVE AUTH CARD -->
      <section class="mm-auth-card" aria-label="Giriş ve Kayıt Formu">
        <div class="mm-auth-tabs" role="tablist">
          <button type="button" class="mm-auth-tab ${initialMode === 'login' ? 'is-active' : ''}" data-auth-switch="login" role="tab" aria-selected="${initialMode === 'login'}">
            <span aria-hidden="true">🔑</span> Giriş Yap
          </button>
          <button type="button" class="mm-auth-tab ${initialMode === 'register' ? 'is-active' : ''}" data-auth-switch="register" role="tab" aria-selected="${initialMode === 'register'}">
            <span aria-hidden="true">✨</span> Üye Ol (Kayıt Ol)
          </button>
        </div>

        ${notice ? `<div class="status status--success mm-auth-notice" role="status">${esc(notice)}</div>` : ''}

        <!-- LOGIN FORM -->
        <form class="mm-auth-form" id="login-form" ${initialMode === 'register' ? 'hidden' : ''}>
          <div class="mm-auth-form__header">
            <h2>Tekrar Hoş Geldiniz 👋</h2>
            <p>Hesabınıza giriş yapmak için e-posta adresinizi ve şifrenizi girin.</p>
          </div>

          <div class="mm-auth-field">
            <label for="login-email">E-posta Adresi</label>
            <div class="mm-auth-input-wrap">
              <span class="mm-auth-input-icon" aria-hidden="true">✉️</span>
              <input id="login-email" name="email" type="email" required placeholder="ornek@eposta.com" autocomplete="email">
            </div>
          </div>

          <div class="mm-auth-field">
            <label for="login-password">Şifre</label>
            <div class="mm-auth-input-wrap">
              <span class="mm-auth-input-icon" aria-hidden="true">🔒</span>
              <input id="login-password" name="password" type="password" minlength="8" required placeholder="••••••••" autocomplete="current-password">
              <button type="button" class="mm-auth-eye" data-toggle-pass="login-password" aria-label="Şifreyi göster/gizle">👁</button>
            </div>
          </div>

          <button class="mm-auth-submit" type="submit">
            <span>Giriş Yap</span>
            <span aria-hidden="true">→</span>
          </button>

          <p class="mm-auth-switch-prompt">
            Henüz hesabınız yok mu?
            <button type="button" class="mm-auth-inline-link" data-auth-switch="register">Hemen ücretsiz kayıt olun →</button>
          </p>
        </form>

        <!-- REGISTER FORM -->
        <form class="mm-auth-form" id="register-form" ${initialMode === 'login' ? 'hidden' : ''}>
          <div class="mm-auth-form__header">
            <h2>Yeni Hesap Oluştur ✨</h2>
            <p>Bilgilerinizi ve ilk teslimat adresinizi girerek hemen alışverişe başlayın.</p>
          </div>

          <div class="mm-auth-grid-2">
            <div class="mm-auth-field">
              <label for="register-name">Ad Soyad *</label>
              <div class="mm-auth-input-wrap">
                <span class="mm-auth-input-icon" aria-hidden="true">👤</span>
                <input id="register-name" name="name" required placeholder="Adınız Soyadınız" autocomplete="name">
              </div>
            </div>
            <div class="mm-auth-field">
              <label for="register-phone">Cep Telefonu *</label>
              <div class="mm-auth-input-wrap">
                <span class="mm-auth-input-icon" aria-hidden="true">📱</span>
                <input id="register-phone" name="phone" required inputmode="tel" maxlength="17" placeholder="0 (5XX) XXX XXXX" autocomplete="tel">
              </div>
            </div>
          </div>

          <div class="mm-auth-grid-2">
            <div class="mm-auth-field">
              <label for="register-email">E-posta Adresi *</label>
              <div class="mm-auth-input-wrap">
                <span class="mm-auth-input-icon" aria-hidden="true">✉️</span>
                <input id="register-email" name="email" type="email" required placeholder="ornek@eposta.com" autocomplete="email">
              </div>
            </div>
            <div class="mm-auth-field">
              <label for="register-password">Şifre (En az 8 karakter) *</label>
              <div class="mm-auth-input-wrap">
                <span class="mm-auth-input-icon" aria-hidden="true">🔒</span>
                <input id="register-password" name="password" type="password" minlength="8" required placeholder="En az 8 karakter" autocomplete="new-password">
                <button type="button" class="mm-auth-eye" data-toggle-pass="register-password" aria-label="Şifreyi göster/gizle">👁</button>
              </div>
            </div>
          </div>

          ${registrationAddressFields}

          <button class="mm-auth-submit" type="submit">
            <span>Hesabımı Oluştur ve Başla</span>
            <span aria-hidden="true">→</span>
          </button>

          <p class="mm-auth-switch-prompt">
            Zaten üye misiniz?
            <button type="button" class="mm-auth-inline-link" data-auth-switch="login">Giriş ekranına dön →</button>
          </p>
        </form>
      </section>
    </div>
  `;

  // Switch between Login and Register tabs
  const setAuthMode = mode => {
    const isLogin = mode === 'login';
    root.querySelector('#login-form').hidden = !isLogin;
    root.querySelector('#register-form').hidden = isLogin;
    root.querySelectorAll('.mm-auth-tab').forEach(tab => {
      const active = tab.dataset.authSwitch === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    window.history.replaceState(null, '', isLogin ? window.location.pathname + window.location.search : '#register');
  };

  root.querySelectorAll('[data-auth-switch]').forEach(btn => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authSwitch));
  });

  // Password show/hide toggle
  root.querySelectorAll('[data-toggle-pass]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = root.querySelector(`#${btn.dataset.togglePass}`);
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  // Bind 0 (5XX) XXX XXXX live phone formatter
  bindPhoneFormatter(root);

  // Auto-copy register phone to delivery phone if empty
  const regPhone = root.querySelector('#register-phone');
  const addrPhone = root.querySelector('#address-phone');
  regPhone?.addEventListener('input', () => {
    if (addrPhone && (!addrPhone.dataset.touched || !addrPhone.value)) {
      addrPhone.value = regPhone.value;
    }
  });
  addrPhone?.addEventListener('input', () => {
    addrPhone.dataset.touched = '1';
  });

  // Login submission
  root.querySelector('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const credentials = formValues(form);
    submit.disabled = true;
    try {
      const key = `login:${String(credentials.email).trim().toLowerCase()}`;
      const result = pendingState(key) || await api('/auth/login', { method: 'POST', body: JSON.stringify(credentials) });
      if (result.requiresVerification) {
        remember(key, result);
        await verifyWithSms(result, {
          onState: state => remember(key, state),
          title: 'Telefonunu doğrula',
          intro: 'Hesabının güvenliği için telefonunu bir kez doğrulaman gerekiyor. Sonraki girişlerinde kod sorulmayacak.',
          submit: (verificationId, smsCode) => api('/auth/login', { method: 'POST', body: JSON.stringify({ ...credentials, verificationId, smsCode }) }),
          resend: () => api('/auth/login', { method: 'POST', body: JSON.stringify(credentials) })
        });
        delete pending[key];
      }
      afterAuth();
    } catch (error) {
      if (error.message === 'cancelled') return;
      showFormError(form, error.message, () => {
        const email = form.querySelector('#login-email').value;
        setAuthMode('register');
        root.querySelector('#register-email').value = email;
        root.querySelector('#register-name')?.focus();
      });
    } finally {
      submit.disabled = false;
    }
  });

  // Address title pills
  root.querySelectorAll('[data-address-title]').forEach(button => {
    button.addEventListener('click', () => {
      root.querySelectorAll('[data-address-title]').forEach(option => option.classList.toggle('is-selected', option === button));
      root.querySelector('#address-title').value = button.dataset.addressTitle;
    });
  });

  // Register submission
  root.querySelector('#register-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const values = formValues(form);
    const address = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('title') || ['city', 'district', 'neighborhood', 'zip', 'building', 'apartment', 'floor', 'fullAddress', 'courierNote'].includes(key)));
    address.phone = form.querySelector('#address-phone')?.value || form.querySelector('#register-phone')?.value || '';
    const payload = { name: values.name, phone: form.querySelector('#register-phone').value, email: values.email, password: values.password, address };
    submit.disabled = true;
    try {
      const key = `register:${String(payload.email).trim().toLowerCase()}:${String(payload.phone).replace(/\D/g, '')}`;
      const result = pendingState(key) || await api('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
      if (result.requiresVerification) {
        remember(key, result);
        await verifyWithSms(result, {
          onState: state => remember(key, state),
          title: 'Telefonunu doğrula',
          intro: 'Hesabını oluşturmak için telefonuna gönderdiğimiz 6 haneli kodu gir.',
          submit: (verificationId, smsCode) => api('/auth/register', { method: 'POST', body: JSON.stringify({ ...payload, verificationId, smsCode }) }),
          resend: () => api('/auth/register', { method: 'POST', body: JSON.stringify(payload) })
        });
        delete pending[key];
      }
      afterAuth();
    } catch (error) {
      if (error.message === 'cancelled') return;
      showFormError(form, error.message);
      form.querySelector('[role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally {
      submit.disabled = false;
    }
  });
}

function showFormError(form, message, onSwitchRegister) {
  let error = form.querySelector('[role="alert"]');
  if (!error) {
    error = document.createElement('p');
    error.className = 'status status--error';
    error.setAttribute('role', 'alert');
    form.prepend(error);
  }
  if (message === 'Böyle bir hesap yok. Lütfen kayıt olun.') {
    error.innerHTML = `${esc(message)} <button type="button" class="mm-auth-inline-link" data-err-register>Hemen Kayıt Ol →</button>`;
    error.querySelector('[data-err-register]')?.addEventListener('click', () => onSwitchRegister?.());
    return;
  }
  error.textContent = message;
}

function verifyWithSms(initial, { title, intro, submit, resend, onState = () => {} }) {
  return new Promise((resolve, reject) => {
    let state = initial;
    let expiryTimer = null;
    let resendTimer = null;
    const previousFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'otp-overlay';
    overlay.innerHTML = `
      <section class="otp-dialog" role="dialog" aria-modal="true" aria-labelledby="otp-title" aria-describedby="otp-desc">
        <button class="otp-close" type="button" data-otp-cancel aria-label="Kapat">×</button>
        <div class="otp-icon" aria-hidden="true">📱</div>
        <h2 id="otp-title">${esc(title)}</h2>
        <p id="otp-desc" class="otp-intro">${esc(intro)}</p>
        <p class="otp-phone"><span data-otp-phone></span> numarasına kod gönderildi.</p>
        <div class="otp-test" data-otp-test hidden><strong>TEST MODU</strong><span>SMS gönderilmedi. Kodun: <b data-otp-test-code></b></span></div>
        <form class="otp-form" novalidate>
          <div class="otp-boxes" role="group" aria-label="6 haneli doğrulama kodu">
            ${Array.from({ length: 6 }, (_, i) => `<input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="${i + 1}. hane" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'}>`).join('')}
          </div>
          <p class="otp-timer" data-otp-timer aria-live="polite"></p>
          <p class="status status--error otp-error" role="alert" data-otp-error hidden></p>
          <button class="button otp-submit" type="submit" data-otp-submit disabled>Doğrula</button>
        </form>
        <div class="otp-footer">
          <button class="otp-link" type="button" data-otp-resend disabled>Kodu tekrar gönder</button>
          <button class="otp-link otp-link--muted" type="button" data-otp-cancel>Vazgeç</button>
        </div>
      </section>`;
    document.body.appendChild(overlay);
    document.body.classList.add('otp-open');
    const boxes = [...overlay.querySelectorAll('.otp-box')];
    const form = overlay.querySelector('.otp-form');
    const submitButton = overlay.querySelector('[data-otp-submit]');
    const resendButton = overlay.querySelector('[data-otp-resend]');
    const errorBox = overlay.querySelector('[data-otp-error]');
    const timerText = overlay.querySelector('[data-otp-timer]');

    const codeValue = () => boxes.map(box => box.value).join('');
    const showError = message => { errorBox.textContent = message; errorBox.hidden = !message; boxes.forEach(box => box.classList.toggle('is-error', Boolean(message))); };
    const clearBoxes = () => { boxes.forEach(box => { box.value = ''; }); submitButton.disabled = true; boxes[0].focus(); };
    const fillFrom = (startIndex, digits) => {
      digits.split('').slice(0, 6 - startIndex).forEach((digit, offset) => { boxes[startIndex + offset].value = digit; });
      const next = boxes.find(box => !box.value);
      (next || boxes[5]).focus();
      submitButton.disabled = codeValue().length !== 6;
      if (codeValue().length === 6) form.requestSubmit();
    };
    const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

    function applyState() {
      overlay.querySelector('[data-otp-phone]').textContent = state.maskedPhone || 'Telefonuna';
      const test = overlay.querySelector('[data-otp-test]');
      test.hidden = !state.testMode;
      overlay.querySelector('[data-otp-test-code]').textContent = state.testCode || '';
      clearInterval(expiryTimer); clearInterval(resendTimer);
      let expiresIn = Number(state.expiresIn) || 180;
      let resendIn = Number(state.resendAfter) || 60;
      timerText.classList.remove('is-expired');
      timerText.textContent = `Kod ${formatTime(expiresIn)} geçerli`;
      expiryTimer = setInterval(() => {
        expiresIn -= 1;
        if (expiresIn <= 0) { clearInterval(expiryTimer); timerText.textContent = 'Kodun süresi doldu. Yeni kod iste.'; timerText.classList.add('is-expired'); submitButton.disabled = true; return; }
        timerText.textContent = `Kod ${formatTime(expiresIn)} geçerli`;
      }, 1000);
      startResendCountdown(resendIn);
    }
    function startResendCountdown(seconds) {
      clearInterval(resendTimer);
      let left = Math.ceil(Number(seconds) || 0);
      if (left <= 0) { resendButton.disabled = false; resendButton.textContent = 'Kodu tekrar gönder'; return; }
      resendButton.disabled = true;
      resendButton.textContent = `Kodu tekrar gönder (${left} sn)`;
      resendTimer = setInterval(() => {
        left -= 1;
        if (left <= 0) { clearInterval(resendTimer); resendButton.disabled = false; resendButton.textContent = 'Kodu tekrar gönder'; return; }
        resendButton.textContent = `Kodu tekrar gönder (${left} sn)`;
      }, 1000);
    }
    function close() {
      clearInterval(expiryTimer); clearInterval(resendTimer);
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      document.body.classList.remove('otp-open');
      previousFocus?.focus?.();
    }
    function cancel() { close(); reject(new Error('cancelled')); }
    function onKey(event) {
      if (event.key === 'Escape') { cancel(); return; }
      if (event.key === 'Tab') {
        const focusables = [...overlay.querySelectorAll('button:not([disabled]), input')];
        const first = focusables[0]; const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    overlay.querySelectorAll('[data-otp-cancel]').forEach(button => button.addEventListener('click', cancel));
    overlay.addEventListener('click', event => { if (event.target === overlay) cancel(); });

    boxes.forEach((box, index) => {
      box.addEventListener('input', () => {
        const digits = box.value.replace(/\D/g, '');
        box.value = '';
        if (digits) fillFrom(index, digits);
        else submitButton.disabled = true;
        if (!errorBox.hidden) showError('');
      });
      box.addEventListener('keydown', event => {
        if (event.key === 'Backspace' && !box.value && index > 0) { boxes[index - 1].value = ''; boxes[index - 1].focus(); submitButton.disabled = true; event.preventDefault(); }
        if (event.key === 'ArrowLeft' && index > 0) boxes[index - 1].focus();
        if (event.key === 'ArrowRight' && index < 5) boxes[index + 1].focus();
      });
      box.addEventListener('paste', event => {
        const digits = (event.clipboardData?.getData('text') || '').replace(/\D/g, '');
        if (!digits) return;
        event.preventDefault();
        fillFrom(index, digits);
      });
      box.addEventListener('focus', () => box.select());
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const code = codeValue();
      if (code.length !== 6 || submitButton.dataset.busy) return;
      submitButton.dataset.busy = '1';
      submitButton.disabled = true;
      submitButton.textContent = 'Doğrulanıyor…';
      showError('');
      try {
        const result = await submit(state.verificationId, code);
        submitButton.textContent = 'Doğrulandı ✓';
        overlay.querySelector('.otp-dialog').classList.add('is-success');
        setTimeout(() => { close(); resolve(result); }, 450);
      } catch (error) {
        delete submitButton.dataset.busy;
        submitButton.textContent = 'Doğrula';
        showError(error.message);
        const reason = error.details?.reason;
        if (reason === 'expired' || reason === 'locked') { boxes.forEach(box => { box.value = ''; }); submitButton.disabled = true; resendButton.disabled = false; clearInterval(resendTimer); resendButton.textContent = 'Kodu tekrar gönder'; }
        else clearBoxes();
      }
    });

    resendButton.addEventListener('click', async () => {
      resendButton.disabled = true;
      resendButton.textContent = 'Gönderiliyor…';
      showError('');
      try {
        state = await resend();
        onState(state);
        applyState();
        clearBoxes();
        timerText.textContent = `Yeni kod gönderildi · ${timerText.textContent}`;
      } catch (error) {
        showError(error.message);
        if (error.details?.retryAfter) startResendCountdown(Number(error.details.retryAfter));
        else { resendButton.disabled = false; resendButton.textContent = 'Kodu tekrar gönder'; }
      }
    });

    applyState();
    setTimeout(() => boxes[0].focus(), 50);
  });
}
