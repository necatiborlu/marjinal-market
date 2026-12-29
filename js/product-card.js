// Ortak ürün kartı: ana sayfa vitrini, kategori görünümü ve arama sayfalarında kullanılır.
import { formatMoney } from './formatters.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

export function productUrl(product) {
  return new URL(`product.html?id=${encodeURIComponent(product.id)}`, window.location.href).href;
}

const shareIcon = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
const basketSvg = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 10l2-6m10 6l-2-6"/><path d="M3 10h18l-1.8 9.2a2 2 0 0 1-2 1.6H6.8a2 2 0 0 1-2-1.6L3 10z"/><path d="M10 14v4m4-4v4"/></svg>';

function getFavSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem('marjinal_favorites') || '[]'));
  } catch {
    return new Set();
  }
}

export function toggleFavorite(productId) {
  const favs = getFavSet();
  const added = !favs.has(productId);
  if (added) favs.add(productId);
  else favs.delete(productId);
  try {
    localStorage.setItem('marjinal_favorites', JSON.stringify([...favs]));
  } catch {}
  showToast(added ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı');
  return added;
}

export function productCardHtml(product, { quantity = 0 } = {}) {
  const name = escapeHtml(product.name);
  const image = product.imageThumbUrl || product.imageUrl;
  const hasDiscount = Boolean(product.oldPriceKurus && product.discountPercent);
  const unitLabel = escapeHtml(product.size || product.unitText || '1 Adet');
  const soldOut = product.available === false;
  const isFav = getFavSet().has(product.id);
  const stagedQty = quantity > 0 ? quantity : 1;

  return `<article class="mm-card ${hasDiscount ? 'mm-card--discounted' : ''} ${soldOut ? 'is-sold-out' : ''}" data-card-product="${escapeHtml(product.id)}">
    ${hasDiscount ? `<div class="mm-card__ribbon">%${product.discountPercent} İNDİRİM</div>` : `<div class="mm-card__ribbon mm-card__ribbon--empty"></div>`}
    <div class="mm-card__media">
      <button class="mm-card__share" type="button" data-share="${escapeHtml(product.id)}" aria-label="${name} ürününü paylaş">${shareIcon}</button>
      <a class="mm-card__image ${image ? '' : 'is-fallback'}" href="${escapeHtml(productUrl(product))}" data-product-modal="${escapeHtml(product.id)}" aria-label="${name} ürününü incele">
        ${image ? `<img src="${escapeHtml(image)}" alt="${name}" loading="lazy" onerror="this.parentElement.classList.add('is-fallback');this.remove();">` : ''}
        <span class="mm-card__fallback" aria-hidden="true">${basketSvg}</span>
      </a>
    </div>
    <a class="mm-card__info" href="${escapeHtml(productUrl(product))}" data-product-modal="${escapeHtml(product.id)}">
      <h3 class="mm-card__title">${name}</h3>
    </a>
    <div class="mm-card__price-row">
      <strong class="mm-card__price">${formatMoney(product.priceKurus)}</strong>
      ${hasDiscount ? `<s class="mm-card__old-price">${formatMoney(product.oldPriceKurus)}</s>` : ''}
    </div>
    <div class="mm-card__stepper" data-stepper-for="${escapeHtml(product.id)}">
      <button type="button" class="mm-stepper-btn" data-step-dir="-1" data-product="${escapeHtml(product.id)}" aria-label="Miktarı azalt">−</button>
      <span class="mm-stepper-val" data-step-val="${escapeHtml(product.id)}" data-unit="${unitLabel}" data-count="${stagedQty}">${stagedQty} ${unitLabel}</span>
      <button type="button" class="mm-stepper-btn" data-step-dir="1" data-product="${escapeHtml(product.id)}" aria-label="Miktarı artır">+</button>
    </div>
    <div class="mm-card__actions">
      ${soldOut
        ? `<button class="mm-card__add-btn" type="button" disabled>Tükendi</button>`
        : `<button class="mm-card__add-btn ${quantity > 0 ? 'in-cart' : ''}" type="button" data-add="${escapeHtml(product.id)}">
            <span>${quantity > 0 ? `Sepette (${quantity}) · Ekle` : 'Sepete Ekle'}</span>
            ${basketSvg}
          </button>`
      }
      <button class="mm-card__fav-btn ${isFav ? 'is-fav' : ''}" type="button" data-fav="${escapeHtml(product.id)}">
        ${isFav ? '♥ Favorilerde' : 'Favorilere Ekle +'}
      </button>
    </div>
  </article>`;
}

let toastTimer = null;
export function showToast(message) {
  let toast = document.querySelector('.pc-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'pc-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch {}
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

export async function shareProduct(product) {
  const url = productUrl(product);
  const priceText = formatMoney(product.priceKurus);
  const data = { title: `${product.name} | MARJİNAL MARKET`, text: `${product.name} - ${priceText}`, url };
  if (navigator.share) {
    try { await navigator.share(data); return; }
    catch (error) { if (error?.name === 'AbortError') return; }
  }
  if (await copyText(url)) showToast('Ürün linki kopyalandı');
  else window.prompt('Ürün linkini kopyalayın:', url);
}

export function bindShareButtons(root, products) {
  root.querySelectorAll('[data-share]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const product = products.find(item => item.id === button.dataset.share);
    if (product) shareProduct(product);
  }));
  root.querySelectorAll('[data-fav]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const isNowFav = toggleFavorite(button.dataset.fav);
    button.classList.toggle('is-fav', isNowFav);
    button.textContent = isNowFav ? '♥ Favorilerde' : 'Favorilere Ekle +';
  }));
}
