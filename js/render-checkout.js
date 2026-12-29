import { getState, setState } from './state.js';
import { syncCartToServer, clearLocalCart } from './cart.js';
import { formatMoney } from './formatters.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'İstek tamamlanamadı.');
  return body;
}

export async function initCheckout() {
  const root = document.querySelector('#main-content');
  if (!root) return;
  try {
    const { user } = await api('/me');
    await syncCartToServer();
      const [{ cart }, addressResponse, slotsResponse, settingsResponse] = await Promise.all([api('/cart'), api('/addresses'), api('/delivery-slots'), api('/settings').catch(()=>({settings:{}}))]);
    const settings = settingsResponse.settings || {};
    const slots = slotsResponse.slots || [];
    const addresses = addressResponse.addresses;
    if (!cart.items.length) throw new Error('Sepetiniz boş. Sipariş vermek için ürün ekleyin.');
    if (!addresses.length) throw new Error('Sipariş vermek için önce bir teslimat adresi ekleyin.');
    const defaultAddress = addresses.find(address => address.isDefault) || addresses[0];
    const state = getState();
    
    const addressCards = addresses.map(a => `
      <label class="address-card ${a.id === defaultAddress.id ? 'active' : ''}">
        <input type="radio" name="addressId" value="${a.id}" ${a.id === defaultAddress.id ? 'checked' : ''}>
        <div class="ac-content">
          <div class="ac-top">
            <strong>${a.title}</strong>
            ${a.isDefault ? '<span class="badge-dark">VARSAYILAN ADRES</span>' : ''}
            <span class="badge-light">${a.district} / ${a.city}</span>
          </div>
          <p>${a.neighborhood}, ${a.fullAddress}, Kat ${a.floor || '-'} Daire ${a.apartment || '-'}</p>
        </div>
        <div class="ac-edit">✎</div>
      </label>
    `).join('');

    const slotsMarkup = slots.map(s => `<label class="slot-pill"><input type="radio" name="deliverySlotId" value="${s.id}"><span>${s.label}</span></label>`).join('');

    const hasWater = cart.items.some(item => String(item.product.categoryId) === '2');

    const allowDiff = settings.allow_different_brand_exchange !== 'false';
    const waterExchangeBox = hasWater ? `
      <div class="water-exchange-box">
        <div class="we-icon">💧</div>
        <div class="we-content">
          <strong>19L Damacana Su Takası:</strong>
          <p>${allowDiff ? 'Farklı marka olsa dahi temiz durumdaki 19L polikarbon boş damacananızı teslim alıyor, sizden ek depozito bedeli almıyoruz.' : 'Sadece kendi markamıza ait temiz durumdaki 19L polikarbon boş damacananızı teslim alıyor, sizden ek depozito bedeli almıyoruz.'}</p>
          <label><input type="checkbox" name="waterExchange" ${state.waterExchange.enabled ? 'checked' : ''}> Kapıda 1 adet boş damacana iade edeceğim (0 ₺ Ek Ücret)</label>
        </div>
      </div>
    ` : '';

    const summaryItems = cart.items.map(item => `
        <div class="s-item">
          <img src="${item.product.imageUrl || 'images/logo.png'}" alt="${item.product.name}">
          <div class="s-item-info">
            <strong>${item.product.name}</strong>
            <small>${item.product.categoryName || 'Ürün'} • ${item.quantity} Adet</small>
            ${state.waterExchange.enabled && String(item.product.categoryId) === '2' ? '<span class="badge-green">Boş Damacana Takası</span>' : ''}
          </div>
          <div class="s-item-price">
            <strong>${formatMoney(item.lineTotalKurus)}</strong>
          </div>
        </div>
    `).join('');

    root.innerHTML = `
      <a href="cart.html" class="checkout-back-link"><span>&larr;</span> Sepete Dön</a>
      <div class="checkout-stepper">
        <div class="step done"><span class="step-icon">✓</span><div class="step-text"><small>Aşama 1</small><strong>Sepet Detayı</strong></div></div>
        <div class="step-line"></div>
        <div class="step active"><span class="step-icon">2</span><div class="step-text"><small>Aşama 2 (Aktif)</small><strong>Teslimat & Ödeme</strong></div></div>
        <div class="step-line"></div>
        <div class="step"><span class="step-icon">3</span><div class="step-text"><small>Aşama 3</small><strong>Sipariş Onayı</strong></div></div>
      </div>

      <div class="checkout-header">
        <span class="badge-blue">⚙ TESLİMAT VE ÖDEME ADIMI</span>
        <h1>Siparişi tamamla</h1>
        <p>Merhaba <strong>${user.name}</strong>. Bu sürümde sipariş tutarını kapıda nakit veya temassız kartla kolayca ödeyebilirsiniz. 🟢</p>
      </div>

      <form id="checkout-form" class="checkout-layout">
        <div class="checkout-left">
          
          <section class="checkout-section">
            <div class="checkout-section-header">
              <h2><span class="sec-icon">📍</span> 1. Teslimat Adresi</h2>
              <a href="account.html?returnTo=checkout.html#yeni-adres" class="add-address-btn">⊕ Yeni Adres Ekle</a>
            </div>
            <div class="address-cards">
              ${addressCards}
            </div>
          </section>

          <section class="checkout-section">
            <div class="checkout-section-header">
              <h2><span class="sec-icon">🕒</span> 2. Teslimat Tipi & Zamanı</h2>
            </div>
            <p class="sec-subtitle">Siparişinizi nasıl almak istediğinizi belirleyin.</p>
            
            <div class="delivery-mode-cards">
              <label class="d-mode-card active">
                <div class="d-mode-top">
                  <input type="radio" name="deliveryMode" value="now" checked>
                  <strong>Hemen Teslimat</strong>
                  <span class="badge-green">⚡ ÖNERİLEN</span>
                </div>
                <p>Siparişiniz hemen hazırlanıp yola çıkar.</p>
                <div class="d-eta">◷ 15 - 25 dakika içinde kapında</div>
              </label>
              
              <label class="d-mode-card">
                <div class="d-mode-top">
                  <input type="radio" name="deliveryMode" value="scheduled">
                  <strong>Randevulu Teslimat</strong>
                  <span>📅</span>
                </div>
                <p>Belirli bir saat aralığında teslimat seçin.</p>
                <div class="d-slots">
                  ${slotsMarkup}
                </div>
              </label>
            </div>

            ${waterExchangeBox}

            <div class="checkout-note-area">
              <strong>Teslimat Notu & Kurye Talimatı</strong>
              <textarea name="deliveryNote" rows="3" placeholder="Siparişinizle ilgili kuryeye iletmek istediğiniz notları buraya yazabilirsiniz.">${state.delivery.note === 'null' ? '' : (state.delivery.note || '')}</textarea>
              <div class="quick-notes">
                <span>Hızlı Notlar:</span>
                <button type="button" class="qn-btn" data-quick-note="Zili Çalmayın">🔕 Zili Çalma</button>
                <button type="button" class="qn-btn" data-quick-note="Kapıya Bırakın">🚪 Kapıya Bırak</button>
              </div>
            </div>
          </section>

          <section class="checkout-section">
            <div class="checkout-section-header">
              <h2><span class="sec-icon">💳</span> 3. Ödeme Yöntemi</h2>
            </div>
            <p class="sec-subtitle">Kapıda veya güvenli online kanalla ödeme seçeneğini seçin.</p>

            <label class="payment-card active">
              <div class="p-card-top">
                <input type="radio" name="payment" value="cash_on_delivery" checked>
                <strong>Kapıda Ödeme</strong>
                <span class="badge-dark">SEÇİLDİ</span>
              </div>
              <p>Teslimat sırasında kapıda nakit veya POS cihazı ile temassız kartınızla ödeyin.</p>
              
              <div class="p-sub-options">
                <label class="p-sub"><input type="radio" name="cod_type" value="pos" checked> 💳 Kredi Kartı / Banka Kartı (POS)</label>
                <label class="p-sub"><input type="radio" name="cod_type" value="cash"> 💵 Nakit Para ile Ödeme</label>
              </div>
            </label>
          </section>
        </div>

        <aside class="checkout-sidebar">
          <div class="summary-card">
            <div class="summary-header">
              <h2>Sipariş özeti</h2>
              <span class="badge-light">${cart.items.length} Ürün</span>
            </div>
            
            <div class="summary-items">
              ${summaryItems}
            </div>

            <div class="summary-lines">
              <div class="s-line"><span>Ürünler Toplamı</span><strong>${formatMoney(cart.subtotalKurus)}</strong></div>
              <div class="s-line"><span>Teslimat Hizmet Bedeli ⓘ</span><strong class="text-green">Adresle hesaplanır</strong></div>
              <div class="s-line"><span>Boş Damacana Değişimi</span><strong>₺0,00</strong></div>
              <div class="s-line"><span>KDV (%1)</span><strong>Dahil</strong></div>
            </div>

            <div class="summary-total">
              <div class="t-left">
                <strong>Toplam</strong>
                <small>KDV ve getirme ücreti dahil</small>
              </div>
              <div class="t-right">
                ${formatMoney(cart.subtotalKurus)}
              </div>
            </div>

            <button type="submit" form="checkout-form" class="btn-checkout-submit">🔒 KAPIDA ÖDEME SİPARİŞİNİ VER</button>

            <div class="info-box">
              <strong>Önemli Bilgilendirme:</strong> Kart bilgisi online olarak kaydedilmez. Tutar, stok ve hizmet bölgesi teslimat anında kurye tarafından doğrulanır.
            </div>

            <div class="trust-badges">
              <div class="tb"><span class="tb-icon">🛡</span><small>Hijyenik Teslimat</small></div>
              <div class="tb"><span class="tb-icon">⚡</span><small>15-25 dk Teslimat</small></div>
              <div class="tb"><span class="tb-icon">🔄</span><small>Koşulsuz İade</small></div>
            </div>
          </div>

          <div class="support-box">
            <div class="sb-icon">🎧</div>
            <div class="sb-text">
              <strong>Yardıma mı ihtiyacınız var?</strong>
              <small>0(555) 000 00 00 (Destek Hattı)</small>
            </div>
            <a href="tel:05550000000" class="sb-link">Hemen Ara</a>
          </div>
        </aside>
      </form>
    `;
    
    const formEl = root.querySelector('#checkout-form');
    
    // Address Cards Selection Logic
    formEl.querySelectorAll('input[name="addressId"]').forEach(radio => {
      radio.addEventListener('change', e => {
        formEl.querySelectorAll('.address-card').forEach(c => c.classList.remove('active'));
        e.target.closest('.address-card').classList.add('active');
      });
    });

    // Delivery Mode Cards Logic
    formEl.querySelectorAll('input[name="deliveryMode"]').forEach(radio => {
      radio.addEventListener('change', e => {
        formEl.querySelectorAll('.d-mode-card').forEach(c => c.classList.remove('active'));
        const card = e.target.closest('.d-mode-card');
        card.classList.add('active');
        const isScheduled = e.target.value === 'scheduled';
        formEl.querySelectorAll('input[name="deliverySlotId"]').forEach(slotInput => {
            slotInput.required = isScheduled;
            if (!isScheduled) slotInput.checked = false;
        });
      });
    });

    // Quick Notes Logic
    const textarea = formEl.querySelector('textarea[name="deliveryNote"]');
    formEl.querySelectorAll('.qn-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const textToAdd = btn.dataset.quickNote || btn.textContent.trim();
        if (textarea.value.includes(textToAdd)) return;
        textarea.value = textarea.value.trim() ? `${textarea.value.trim()}, ${textToAdd}` : textToAdd;
        textarea.focus();
      });
    });

    formEl.addEventListener('submit', async event => {

      event.preventDefault();
      const formElement = event.currentTarget;
      const button = formElement.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const form = new FormData(formElement);
        const delivery = { ...getState().delivery, mode: 'now', slotId: null, note: form.get('deliveryNote') || '' };
        setState({ delivery, payment: { method: 'cash_on_delivery' } });
        const result = await api('/orders', { method: 'POST', body: JSON.stringify({ addressId: Number(form.get('addressId')), deliveryMode: form.get('deliveryMode'), deliverySlotId: form.get('deliverySlotId') ? Number(form.get('deliverySlotId')) : null, deliveryNote: delivery.note, paymentMethod: 'cash_on_delivery', waterExchange: getState().waterExchange }) });
        clearLocalCart();
        window.location.href = `order.html?id=${encodeURIComponent(result.order.id)}`;
      } catch (error) {
        button.disabled = false;
        const alert = document.createElement('p');
        alert.className = 'status status--error';
        alert.setAttribute('role', 'alert');
        alert.textContent = error.message;
        formElement.prepend(alert);
      }
    });
  } catch (error) {
    root.innerHTML = `<div class="status status--error" role="alert">${error.message} <a href="account.html?returnTo=checkout.html${error.message.includes('adres') ? '#yeni-adres' : ''}">Profilime git</a></div>`;
  }
}
