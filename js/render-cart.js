import { getState, setState, subscribe } from './state.js';
import { getCartItems, updateCartQuantity, clearLocalCart, getCartSubtotal } from './cart.js';
import { formatMoney } from './formatters.js';
import { openAddressSheet } from './render-home.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'İstek başarısız.');
  return body;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

// Custom In-Site Confirmation Modal (No browser confirm() alert)
function openCustomConfirmModal({ title, message, confirmLabel = 'Evet, Sil', cancelLabel = 'Vazgeç', onConfirm }) {
  document.getElementById('mm-confirm-modal')?.remove();
  const backdrop = document.createElement('div');
  backdrop.id = 'mm-confirm-modal';
  backdrop.className = 'address-sheet-backdrop is-open';
  backdrop.style.backdropFilter = 'blur(8px)';
  backdrop.innerHTML = `
    <section class="address-sheet mm-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="mm-confirm-title">
      <div class="mm-confirm-dialog__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
      </div>
      <h2 id="mm-confirm-title">${escapeHtml(title)}</h2>
      <p>${escapeHtml(message)}</p>
      <div class="mm-confirm-dialog__actions">
        <button type="button" class="mm-confirm-btn mm-confirm-btn--cancel" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
        <button type="button" class="mm-confirm-btn mm-confirm-btn--danger" data-confirm-ok>${escapeHtml(confirmLabel)}</button>
      </div>
    </section>
  `;
  document.body.append(backdrop);

  const close = () => {
    backdrop.classList.remove('is-open');
    setTimeout(() => backdrop.remove(), 160);
  };

  backdrop.addEventListener('click', e => {
    if (e.target === backdrop || e.target.closest('[data-confirm-cancel]')) close();
  });

  backdrop.querySelector('[data-confirm-ok]')?.addEventListener('click', () => {
    close();
    onConfirm?.();
  });
}

export function initCart() {
  const root = document.getElementById('main-content');
  if (!root) return;

  function render() {
    const items = getCartItems();
    const state = getState();

    if (!items.length) {
      root.innerHTML = `
      <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding: 12vh 20px; text-align:center;">
        <div style="width:140px; height:140px; background:linear-gradient(135deg, #e7f7ff, #fff0e6); border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:70px; margin-bottom:32px; box-shadow: 0 10px 30px rgba(0,0,0,0.05);">🛒</div>
        <h2 style="font-size:2.2rem; color:var(--ink-900); margin-bottom:16px; font-weight:800;">Sepetiniz şu an boş</h2>
        <p style="color:var(--ink-600); font-size:1.1rem; max-width:450px; margin-bottom:40px; line-height:1.6;">Marjinal Market'in birbirinden taze ürünleri ve dakikalar içinde kapınıza gelen su siparişi avantajıyla hemen alışverişe başlayın!</p>
        <div style="display:flex; gap:16px;">
          <a class="button" href="index.html" style="background:var(--brand-700); border-color:var(--brand-700); padding:16px 36px; font-size:1.1rem; border-radius:30px; color:#fff !important;">Alışverişe Başla</a>
        </div>
      </div>`;
      return;
    }

    const subtotalKurus = getCartSubtotal();
    const deliveryFee = 0;
    const totalKurus = subtotalKurus;

    const currentAddr = state.address;
    const addrTitle = currentAddr?.label || currentAddr?.title || 'Teslimat Adresi';
    const addrLine = currentAddr
      ? `${currentAddr.fullAddress ? `${currentAddr.fullAddress} · ` : ''}${currentAddr.district || ''}`
      : 'Teslimat adresinizi seçmek için Değiştir butonuna dokunun';

    const currentNote = state.delivery?.note === 'null' ? '' : (state.delivery?.note || '');

    const listHtml = items.map(item => {
      const isWater = item.priceKurus === 6500 || item.priceKurus === 9500 || (item.unitText || '').includes('Damacana');
      const badgeHtml = isWater
        ? `<span class="c-item-badge c-item-badge--water">🔄 Boş kapıda teslim • 0 TL Depozito</span>`
        : `<span class="c-item-badge c-item-badge--market">❄️ Soğuk Zincir Taşımacılığı</span>`;

      const unitPriceHtml = `<span class="c-item-unit-price">Birim: ${formatMoney(item.priceKurus)} ${item.quantity > 1 ? `<span class="c-item-qty-badge">${item.quantity} Adet</span>` : ''}</span>`;

      return `
        <article class="c-item-card">
          <button class="c-item-remove" type="button" data-id="${escapeHtml(item.productId)}" aria-label="Kaldır">✕</button>

          <div class="c-item-top">
            <div class="c-item-image">
              ${item.imageUrl || item.imageThumbUrl
                ? `<img src="${escapeHtml(item.imageUrl || item.imageThumbUrl)}" alt="${escapeHtml(item.name)}">`
                : `<span class="c-img-placeholder">${isWater ? '💧' : '🛍️'}</span>`}
            </div>
            <div class="c-item-info">
              <h3>${escapeHtml(item.name)}</h3>
              ${unitPriceHtml}
              <div style="margin-top:6px">${badgeHtml}</div>
            </div>
          </div>

          <div class="c-item-bottom">
            <div class="c-qty-pill">
              <button class="c-qty-btn c-qty-minus" type="button" data-action="minus" data-id="${escapeHtml(item.productId)}">
                ${item.quantity === 1 ? '<span style="color:#f23a3a; font-size:1.1rem">🗑</span>' : '−'}
              </button>
              <span class="c-qty-val">${item.quantity}</span>
              <button class="c-qty-btn c-qty-plus" type="button" data-action="plus" data-id="${escapeHtml(item.productId)}">+</button>
            </div>
            <div class="c-item-total">
              <strong>${formatMoney(item.priceKurus * item.quantity)}</strong>
            </div>
          </div>
        </article>
      `;
    }).join('');

    root.innerHTML = `
      <div class="c-header-mobile">
        <div style="display:flex; align-items:center; gap:8px;">
          <a href="index.html" style="font-size:1.4rem; color:var(--ink-900); text-decoration:none">&larr;</a>
          <h1 style="margin:0; font-size:1.2rem; font-weight:800; color:var(--ink-900)">Sepetim <span style="font-size:0.9rem; font-weight:400; color:var(--ink-600)">(${items.length} Ürün)</span></h1>
        </div>
        <button id="clear-cart-btn" type="button" style="background:transparent; border:none; color:#d32f2f; font-weight:800; font-size:0.8rem; display:flex; align-items:center; gap:4px; cursor:pointer;">🗑 TEMİZLE</button>
      </div>

      <div class="c-address-strip" id="cart-address-strip" role="button" tabindex="0">
        <div class="c-address-strip-icon">📍</div>
        <div class="c-address-strip-info">
          <div style="display:flex; align-items:center; gap:8px;">
            <strong>${escapeHtml(addrTitle)}</strong> <span class="c-eta">15-25 dk</span>
          </div>
          <small>${escapeHtml(addrLine)}</small>
        </div>
        <button type="button" class="c-address-change" id="cart-change-address-btn">Değiştir</button>
      </div>

      <div class="c-mobile-layout">
        <div class="c-mobile-list">
          ${listHtml}

          <!-- ORDER NOTE -->
          <div class="c-note-card">
            <div class="c-note-header">
              <span style="color:#0277bd; font-size:1.2rem">📝</span>
              <strong>Sipariş &amp; Kurye Notu</strong>
              <small>(İsteğe Bağlı)</small>
            </div>
            <textarea id="cart-courier-note" placeholder="Örn: Zili çalmayın lütfen bebek uyuyor, kapıya bırakıp bildirim gönderin.">${escapeHtml(currentNote)}</textarea>
            <div class="c-note-tags">
              <button type="button" class="c-note-tag-btn" data-quick-note="Zili Çalmayın">🔕 Zili Çalma</button>
              <button type="button" class="c-note-tag-btn" data-quick-note="Kapıya Bırakın">🚪 Kapıya Bırak</button>
            </div>
          </div>

          <!-- SUMMARY -->
          <div class="c-summary-card" style="margin-bottom: 120px;">
            <h3>Sipariş Özeti</h3>
            <div class="c-summary-line">
              <span>Ürünler Toplamı</span>
              <strong>${formatMoney(subtotalKurus)}</strong>
            </div>
            <div class="c-summary-line">
              <span>Teslimat Ücreti ⓘ</span>
              <strong style="color:#0277bd">ÜCRETSİZ</strong>
            </div>
            <div class="c-summary-line">
              <span>Boş Damacana Değişimi</span>
              <strong>₺0,00</strong>
            </div>
            <hr>
            <div class="c-summary-line c-summary-total">
              <strong>Ödenecek Toplam Tutar</strong>
              <strong style="color:#0277bd; font-size:1.4rem">${formatMoney(totalKurus)}</strong>
            </div>
            <small style="color:var(--ink-400); display:block; margin-bottom:16px">Tüm vergiler ve harçlar dahildir</small>

            <div class="c-guarantee-box">
              <div style="display:flex; gap:8px; align-items:flex-start">
                <span style="color:#0277bd">🛡️</span>
                <p><strong>Marjinal Market Kurye Güvencesi:</strong> Özel termal çantalarla soğuk zincir bozulmadan dakikalar içinde kapınızda.</p>
              </div>
              <div class="c-guarantee-icons">
                <span>🔒 256-Bit SSL</span>
                <span>💳 Masterpass</span>
                <span>📦 Kapıda Temassız</span>
              </div>
            </div>
            <div style="text-align:center; font-size:0.7rem; color:var(--ink-400); margin-top:16px">
              © 2026 Marjinal Market. Tüm hakları saklıdır.<br>Bu site <a href="https://locenta.com" target="_blank" style="color:inherit; text-decoration:underline;">Locenta Yazılım</a> tarafından yapılmıştır.
            </div>
          </div>
        </div>
      </div>

      <!-- STICKY BOTTOM CHECKOUT -->
      <div class="c-sticky-checkout">
        <div class="c-sticky-left">
          <small>Ödenecek Tutar</small>
          <strong>${formatMoney(totalKurus)}</strong>
        </div>
        <button id="checkout-btn" type="button" class="c-checkout-btn">
          Siparişi Onayla &rarr;
        </button>
      </div>
    `;

    // 1. Address Change Button Interaction
    const addressTrigger = root.querySelector('#cart-address-strip');
    addressTrigger?.addEventListener('click', () => {
      openAddressSheet();
    });

    // 2. Courier Note & Quick Shortcut Buttons (Only "Zili Çalma" & "Kapıya Bırak")
    const noteTextarea = root.querySelector('#cart-courier-note');
    noteTextarea?.addEventListener('input', () => {
      const prevDelivery = getState().delivery || {};
      setState({ delivery: { ...prevDelivery, note: noteTextarea.value } });
    });

    root.querySelectorAll('[data-quick-note]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!noteTextarea) return;
        const snippet = btn.dataset.quickNote;
        const currentVal = noteTextarea.value.trim();
        if (!currentVal.includes(snippet)) {
          noteTextarea.value = currentVal ? `${currentVal}, ${snippet}` : snippet;
        }
        noteTextarea.focus();
        const prevDelivery = getState().delivery || {};
        setState({ delivery: { ...prevDelivery, note: noteTextarea.value } });
      });
    });

    // 3. Custom In-Site Clear Cart Modal
    root.querySelector('#clear-cart-btn')?.addEventListener('click', () => {
      openCustomConfirmModal({
        title: 'Sepeti Temizle',
        message: 'Sepetinizdeki tüm ürünleri silmek istediğinize emin misiniz?',
        confirmLabel: 'Evet, Sepeti Temizle',
        cancelLabel: 'Vazgeç',
        onConfirm: () => clearLocalCart()
      });
    });

    // 4. Quantity +/- and Custom Remove Item Modal
    root.querySelectorAll('.c-qty-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        const item = items.find(i => i.productId === id);
        if (!item) return;

        if (action === 'minus') {
          if (item.quantity === 1) {
            openCustomConfirmModal({
              title: 'Ürünü Kaldır',
              message: `"${item.name}" ürününü sepetinizden çıkarmak istiyor musunuz?`,
              confirmLabel: 'Evet, Çıkar',
              cancelLabel: 'Vazgeç',
              onConfirm: () => updateCartQuantity(id, 0)
            });
          } else {
            updateCartQuantity(id, item.quantity - 1);
          }
        } else {
          updateCartQuantity(id, item.quantity + 1);
        }
      });
    });

    root.querySelectorAll('.c-item-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const item = items.find(i => i.productId === id);
        openCustomConfirmModal({
          title: 'Ürünü Kaldır',
          message: `"${item?.name || 'Bu'}" ürününü sepetinizden çıkarmak istiyor musunuz?`,
          confirmLabel: 'Evet, Çıkar',
          cancelLabel: 'Vazgeç',
          onConfirm: () => updateCartQuantity(id, 0)
        });
      });
    });

    // 5. Checkout button
    const checkoutBtn = root.querySelector('#checkout-btn');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', async () => {
        checkoutBtn.disabled = true;
        let isAuthenticated = false;
        try {
          await api('/me');
          isAuthenticated = true;
        } catch (e) {}
        checkoutBtn.disabled = false;

        if (!isAuthenticated) {
          if (document.getElementById('auth-modal')) return;
          const authModal = document.createElement('div');
          authModal.id = 'auth-modal';
          authModal.className = 'address-sheet-backdrop is-open';
          authModal.style.backdropFilter = 'blur(8px)';
          authModal.innerHTML = `
            <div class="address-sheet" style="margin: auto; width: 90%; max-width: 400px; padding: 24px; border-radius: 16px; text-align: center; display:flex; flex-direction:column; gap:16px;">
              <h2 style="margin:0; font-size:1.4rem">Giriş Yapmalısın</h2>
              <p style="color:var(--ink-600); margin:0">Siparişini tamamlayabilmek için giriş yapman veya kayıt olman gerekiyor.</p>
              <div style="display:flex; flex-direction:column; gap:12px; margin-top:8px">
                <a href="account.html?returnTo=checkout.html" class="button" style="background:var(--brand-700); color:#fff; border:none; padding:12px; border-radius:10px; justify-content:center">Giriş Yap / Kayıt Ol</a>
                <button id="close-auth" type="button" style="background:transparent; border:1px solid var(--border); padding:12px; border-radius:10px; font-weight:700">İptal</button>
              </div>
            </div>`;
          document.body.append(authModal);
          document.getElementById('close-auth').addEventListener('click', () => authModal.remove());
        } else {
          window.location.href = 'checkout.html';
        }
      });
    }
  }

  render();
  subscribe(() => {
    // Do not wipe textarea while the user is actively typing a note
    if (document.activeElement?.id === 'cart-courier-note') return;
    render();
  });
}
