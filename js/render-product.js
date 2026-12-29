import { addToCart, getQuantity, updateCartQuantity } from './cart.js';
import { formatMoney } from './formatters.js';
import { escapeHtml, shareProduct } from './product-card.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export async function initProduct() {
  const root = document.querySelector('#main-content');
  if (!root) return;
  const id = new URLSearchParams(window.location.search).get('id');
  const notFound = message => {
    root.innerHTML = `<section class="pd-empty"><span aria-hidden="true">🔎</span><h1>${escapeHtml(message)}</h1><p class="muted">Ürün kaldırılmış veya stokta olmayabilir.</p><div class="pd-empty__actions"><a class="button" href="index.html">Alışverişe Başla</a></div></section>`;
  };
  if (!id) { notFound('Ürün bulunamadı'); return; }
  try {
    const response = await fetch(`${API_BASE}/products?query=${encodeURIComponent(id)}`);
    const body = await response.json();
    const product = (body.products || []).find(item => item.id === id);
    if (!response.ok || !product) { notFound('Ürün bulunamadı'); return; }
    document.title = `${product.name} | MARJİNAL MARKET`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', `${product.name} - ${formatMoney(product.priceKurus)}`);
    const hasDiscount = Boolean(product.oldPriceKurus && product.discountPercent);
    const image = product.imageUrl || product.imageThumbUrl;
    const draw = () => {
      const quantity = getQuantity(product.id);
      const soldOut = product.available === false;
      const action = soldOut
        ? '<button class="mm-card__add-btn" type="button" disabled>Tükendi</button>'
        : quantity
          ? `<div class="pc__qty" role="group" aria-label="Adet" style="border-color:var(--brand-700)"><button type="button" data-pd-qty="-1" aria-label="Bir azalt" style="color:var(--brand-700); background:var(--market-soft)">−</button><strong aria-live="polite">${quantity}</strong><button type="button" data-pd-qty="1" aria-label="Bir artır" style="color:var(--brand-700); background:var(--market-soft)">+</button></div>`
          : '<button class="mm-card__add-btn" type="button" data-pd-add style="min-height:48px; font-size:1rem;">Sepete Ekle 🧺</button>';
      root.innerHTML = `
        <nav class="pd-crumbs" aria-label="Konum"><a href="index.html">Ana Sayfa</a><span aria-hidden="true">›</span>${product.category ? `<a href="index.html?category=${encodeURIComponent(product.category)}">${escapeHtml(product.category)}</a><span aria-hidden="true">›</span>` : ''}<span aria-current="page">${escapeHtml(product.name)}</span></nav>
        <article class="pd">
          <div class="pd__media">
            ${hasDiscount ? `<span class="pc__badge" style="background:var(--promo-500); color:var(--ink-900)"><b>%${product.discountPercent}</b>İNDİRİM</span>` : ''}
            <button class="pc__share" type="button" data-pd-share aria-label="Bu ürünü paylaş"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button>
            <div class="pd__image ${image ? '' : 'is-fallback'}">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" onerror="this.parentElement.classList.add('is-fallback');this.remove();">` : ''}<span class="pc__fallback" aria-hidden="true">${product.service === 'water' ? '💧' : '🛍'}</span></div>
          </div>
          <div class="pd__body">
            <p class="pd__brand" style="color:var(--brand-700)">${escapeHtml(product.brand || '')}</p>
            <h1 class="pd__name">${escapeHtml(product.name)}</h1>
            <p class="pd__detail">${escapeHtml([product.size, product.unitText].filter(Boolean).join(' · '))}</p>
            <div class="mm-card__price-row" style="justify-content:flex-start; margin: 12px 0;">
              <strong class="mm-card__price" style="font-size:1.85rem;">${formatMoney(product.priceKurus)}</strong>
              ${hasDiscount ? `<s class="mm-card__old-price" style="font-size:1.1rem;">${formatMoney(product.oldPriceKurus)}</s>` : ''}
            </div>
            <p class="pd__stock ${soldOut ? 'is-out' : ''}">${soldOut ? '● Şu an stokta yok' : '● Stokta'}</p>
            <div class="pd__action">${action}</div>
            <button class="pd__share-link" type="button" data-pd-share style="color:var(--brand-700)">Bu ürünü paylaş</button>
            ${product.description ? `<section class="pd__desc"><h2>Ürün açıklaması</h2><p>${escapeHtml(product.description)}</p></section>` : ''}
          </div>
        </article>`;
      root.querySelector('[data-pd-add]')?.addEventListener('click', () => { addToCart(product.id, product); draw(); });
      root.querySelectorAll('[data-pd-qty]').forEach(button => button.addEventListener('click', () => { updateCartQuantity(product.id, getQuantity(product.id) + Number(button.dataset.pdQty)); draw(); }));
      root.querySelectorAll('[data-pd-share]').forEach(button => button.addEventListener('click', () => shareProduct(product)));
    };
    draw();
  } catch (error) {
    notFound('Ürün yüklenemedi');
  }
}
