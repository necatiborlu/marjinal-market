import { formatMoney } from './formatters.js';
import { subscribeRealtime } from './realtime.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
let orderRealtimeBound = false;
let orderVersion = 0;

export async function initOrder() {
  const root = document.querySelector('#main-content');
  if (!root) return;
  const orderId = new URLSearchParams(window.location.search).get('id');
  try {
    const response = await fetch(`${API_BASE}/orders${orderId ? `/${encodeURIComponent(orderId)}` : ''}`, { credentials: 'include', cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Sipariş bulunamadı.');
    const order = body.order || body.orders?.[0];
    if (!order) {
      root.innerHTML = '<a class="button button--light" href="index.html">Ana sayfaya dön</a><div class="status">Henüz bir siparişiniz yok. <a href="market.html">Markete git</a> veya <a href="water.html">su siparişi ver</a>.</div>';
      return;
    }
    orderVersion = order.statusVersion || 0;
    const historyResponse = await fetch(`${API_BASE}/orders/${encodeURIComponent(order.id)}/history`, { credentials: 'include', cache: 'no-store' });
    const historyBody = await historyResponse.json().catch(() => ({}));
    const history = historyResponse.ok ? historyBody.history || [] : [];

    const statusLabels = {
      pending_admin_review: 'Sipariş iletildi',
      received: 'Sipariş alındı',
      confirmed: 'Onaylandı',
      preparing: 'Hazırlanıyor',
      out_for_delivery: 'Yola çıktı',
      delivered: 'Teslim edildi',
      rejected: 'Sipariş reddedildi',
      cancelled: 'İptal edildi'
    };
    const titleMap = {
      pending_admin_review: 'Siparişin iletildi. Admin onayı bekleniyor.',
      received: 'Siparişin alındı.',
      confirmed: 'Siparişin onaylandı.',
      preparing: 'Siparişin hazırlanıyor.',
      out_for_delivery: 'Siparişin yola çıktı.',
      delivered: 'Sipariş teslim edildi.',
      rejected: 'Sipariş reddedildi.',
      cancelled: 'Sipariş iptal edildi.'
    };
    const statusSteps = [
      { key: 'pending_admin_review', label: 'Sipariş iletildi', detail: 'Siparişiniz alındı. Admin onayı bekleniyor.' },
      { key: 'confirmed', label: 'Onaylandı', detail: 'Siparişiniz onaylandı.' },
      { key: 'preparing', label: 'Hazırlanıyor', detail: 'Ürünler hazırlanıyor.' },
      { key: 'out_for_delivery', label: 'Yola çıktı', detail: 'Kuryemiz dağıtıma çıktı.' },
      { key: 'delivered', label: 'Teslim edildi', detail: 'Sipariş teslim edildi.' }
    ];
    const currentIndex = statusSteps.findIndex(step => step.key === order.status);
    const currentStatusLabel = statusLabels[order.status] || 'Durum bilinmiyor';
    const title = titleMap[order.status] || 'Sipariş durumu güncelleniyor.';

    const stepMarkup = order.status === 'cancelled' || order.status === 'rejected'
      ? `<div class="t-node t-node--danger"><div class="t-icon">✕</div><div class="t-content"><strong>İptal Edildi</strong><small>Bu sipariş teslim edilemedi.</small></div></div>`
      : statusSteps.map((step, index) => {
        const isDone = index < currentIndex;
        const isActive = index === currentIndex;
        const statusClass = isDone ? 't-node--done' : isActive ? 't-node--active' : 't-node--future';
        const label = index === 0 && order.status === 'pending_admin_review' ? 'Sipariş İletildi' : step.label;
        const icon = isDone ? '✓' : isActive ? '●' : '○';
        return `<div class="t-node ${statusClass}"><div class="t-icon">${icon}</div><div class="t-content"><strong>${label}</strong><small>${step.detail}</small></div></div>`;
      }).join('');

    const orderedItems = order.items.map(item => `
      <div class="t-item">
        <div class="t-item-qty">${item.quantity}x</div>
        <div class="t-item-info">
          <strong>${item.productName || item.name}</strong>
          <small>${formatMoney(item.unitPriceKurus)} / adet</small>
        </div>
        <div class="t-item-price">${formatMoney(item.lineTotalKurus)}</div>
      </div>
    `).join('');

    const metaDetails = [
      ['Sipariş No', order.orderNumber || order.publicOrderNumber || order.id],
      ['Tarih', new Date(order.createdAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })],
      ['Ödeme', 'Kapıda ödeme'],
      ['Teslimat', `${order.address.district}, ${order.address.neighborhood}`],
      ['Teslimat Tipi', order.deliveryMode === 'scheduled' ? `Randevulu (${order.deliverySlot?.label || 'Bilinmiyor'})` : 'Hemen Teslimat'],
      ['Durum', currentStatusLabel]
    ];

    const detailMarkup = metaDetails.map(([label, value]) => `
      <div class="t-meta-row">
        <span>${label}</span>
        <strong>${value}</strong>
      </div>
    `).join('');

    root.innerHTML = `
      <div class="track-layout">
        <!-- Mobile Header -->
        <div class="track-header">
          <a href="index.html" class="track-back">&larr;</a>
          <span class="track-title">Sipariş Takibi</span>
        </div>

        <!-- Status Banner -->
        <section class="track-banner track-banner--${order.status}">
          <div class="track-banner-icon">
            ${order.status === 'delivered' ? '🎉' : order.status === 'cancelled' || order.status === 'rejected' ? '❌' : '📦'}
          </div>
          <div class="track-banner-content">
            <span class="track-banner-eyebrow">${currentStatusLabel}</span>
            <h1>${title}</h1>
            <p>Sipariş Numarası: <strong>${order.orderNumber || order.publicOrderNumber || order.id}</strong></p>
          </div>
        </section>

        <div class="track-body">
          <!-- Timeline -->
          <section class="track-card">
            <div class="track-card-header">
              <h2>Durum Akışı</h2>
              <span id="order-connection" class="track-live-badge">Canlı Takip</span>
            </div>
            <div class="track-timeline">
              ${stepMarkup}
            </div>
          </section>

          <!-- Order Summary -->
          <section class="track-card">
            <div class="track-card-header">
              <h2>Sipariş Özeti</h2>
            </div>
            <div class="track-items">
              ${orderedItems}
            </div>
            <div class="track-totals">
              <div class="track-total-row"><span>Ürünler</span><strong>${formatMoney(order.subtotalKurus)}</strong></div>
              <div class="track-total-row"><span>Teslimat Ücreti</span><strong>${formatMoney(order.deliveryFeeKurus)}</strong></div>
              <div class="track-total-row track-total-row--grand"><span>Ödenecek Toplam</span><strong>${formatMoney(order.totalKurus)}</strong></div>
            </div>
          </section>

          <!-- Order Details -->
          <section class="track-card">
            <div class="track-card-header">
              <h2>Teslimat Bilgileri</h2>
            </div>
            <div class="track-meta">
              ${detailMarkup}
            </div>
          </section>
          
          <div style="height: 40px;"></div>
        </div>
      </div>
`;
    if (!orderRealtimeBound) {
      orderRealtimeBound = true;
      subscribeRealtime({
        onStatus: event => { if (event.orderId === order.id && Number(event.version || 0) > orderVersion) initOrder(); },
        onConnection: state => { const connection = document.querySelector('#order-connection'); if (connection) connection.textContent = state === 'connected' ? 'Canlı güncelleniyor' : 'Bağlantı yeniden kuruluyor'; }
      });
    }
  } catch (error) {
    root.innerHTML = `<a class="button button--light" href="index.html">Ana sayfaya dön</a><div class="status status--error" role="alert">${error.message} <a href="account.html">Hesabına git</a></div>`;
  }
}
