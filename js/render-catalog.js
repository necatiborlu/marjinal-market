import { addToCart, getCartCount, getCartSubtotal, getQuantity, updateCartQuantity } from './cart.js';
import { formatMoney } from './formatters.js';
import { productCardHtml, bindShareButtons } from './product-card.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export function bindProductCardInteractions(root, products, onChange) {
  bindShareButtons(root, products);

  root.querySelectorAll('[data-step-dir]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.product;
      const dir = Number(btn.dataset.stepDir);
      const valSpan = root.querySelector(`[data-step-val="${CSS.escape(pid)}"]`);
      if (!valSpan) return;
      const unit = valSpan.dataset.unit || 'Adet';
      const currentInCart = getQuantity(pid);
      if (currentInCart > 0) {
        const nextQty = Math.max(0, currentInCart + dir);
        updateCartQuantity(pid, nextQty);
        onChange?.();
      } else {
        const cur = Number(valSpan.dataset.count || 1);
        const next = Math.max(1, Math.min(99, cur + dir));
        valSpan.dataset.count = String(next);
        valSpan.textContent = `${next} ${unit}`;
      }
    });
  });

  root.querySelectorAll('[data-add]').forEach(button => {
    button.addEventListener('click', e => {
      e.preventDefault();
      const pid = button.dataset.add;
      const product = products.find(item => item.id === pid);
      if (!product) return;
      const valSpan = root.querySelector(`[data-step-val="${CSS.escape(pid)}"]`);
      const stagedCount = Number(valSpan?.dataset.count || 1);
      const currentInCart = getQuantity(pid);
      if (currentInCart === 0 && stagedCount > 1) {
        addToCart(pid, product);
        updateCartQuantity(pid, stagedCount);
      } else {
        addToCart(pid, product);
      }
      onChange?.();
    });
  });

  root.querySelectorAll('[data-product-modal]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      if (e.target.closest('button')) return;
      const product = products.find(p => p.id === link.dataset.productModal);
      if (product) openProductModal(product, product.service, onChange);
    });
  });

  root.querySelectorAll('[data-quantity-action]').forEach(button => {
    button.addEventListener('click', () => {
      const current = getQuantity(button.dataset.product);
      const next = button.dataset.quantityAction === 'decrease' ? current - 1 : current + 1;
      updateCartQuantity(button.dataset.product, next);
      onChange?.();
    });
  });
}

export async function renderCatalog({ root, service = '', filters = {}, onChange, onLoaded }) {
  const params = new URLSearchParams({
    ...(service ? { service } : {}),
    ...(filters.size ? { size: filters.size } : {}),
    ...(filters.brand ? { brand: filters.brand } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.query ? { query: filters.query } : {})
  });
  try {
    const response = await fetch(`${API_BASE}/products?${params}`);
    if (!response.ok) throw new Error('Ürünler yüklenemedi.');
    const { products } = await response.json();
    onLoaded?.(products);
    renderFloatingCart();
    let visible = [...products];
    if (filters.discounted) {
      visible = visible.filter(p => p.oldPriceKurus && p.discountPercent);
    }
    if (filters.brands && filters.brands.length) {
      const brandSet = new Set(filters.brands);
      visible = visible.filter(p => brandSet.has(p.brand));
    }
    if (filters.sort === 'priceAsc') {
      visible.sort((a, b) => a.priceKurus - b.priceKurus);
    } else if (filters.sort === 'priceDesc') {
      visible.sort((a, b) => b.priceKurus - a.priceKurus);
    } else if (filters.sort === 'newest') {
      visible.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } else if (filters.sort === 'popular') {
      visible.sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));
    }
    root.innerHTML = visible.map(product => productCardHtml(product, { quantity: getQuantity(product.id) })).join('')
      || `<p class="status">${filters.discounted ? 'Şu an indirimli ürün bulunmuyor.' : 'Bu kriterlere uygun ürün bulunamadı.'}</p>`;
    bindProductCardInteractions(root, products, onChange);
  } catch (error) {
    root.innerHTML = `<p class="status status--error" role="alert">Ürün servisine bağlanılamadı. Backend’i başlatıp sayfayı yenileyin.</p>`;
  }
}

export function renderFloatingCart() {
  const count = getCartCount();
  let control = document.querySelector('.catalog-floating-cart');
  if (!count) {
    control?.remove();
    return;
  }
  if (!control) {
    control = document.createElement('a');
    control.className = 'catalog-floating-cart';
    control.href = 'cart.html';
    control.setAttribute('aria-label', 'Sepete git');
    document.body.append(control);
  }
  control.innerHTML = `<span aria-hidden="true">🛍</span><strong>${formatMoney(getCartSubtotal())}</strong><b>${count}</b>`;
}

window.openProductModal = function(product, service, onChangeCallback) {
  if (document.getElementById('product-detail-modal')) {
    document.getElementById('product-detail-modal').remove();
  }
  
  const modal = document.createElement('div');
  modal.id = 'product-detail-modal';
  modal.className = 'address-sheet-backdrop is-open';
  modal.style.backdropFilter = 'blur(8px)';
  modal.style.WebkitBackdropFilter = 'blur(8px)';
  
  const renderInner = () => {
    import('./cart.js').then(({ getQuantity, addToCart, updateCartQuantity }) => {
      const quantity = getQuantity(product.id);
      const themeColor = 'var(--brand-700)';
      const buttonControl = quantity 
        ? `<div class="w-quantity-block" style="width:100%; justify-content:center; padding: 12px; margin-top:16px; background:#fff; border:2px solid var(--brand-700); color:var(--brand-700); border-radius:12px;"><button id="pm-dec" style="color:var(--brand-700); background:transparent; border:none; font-size:1.3rem; font-weight:800; cursor:pointer;" type="button">−</button><strong style="margin:0 20px; font-size:1.1rem;">${quantity}</strong><button id="pm-inc" style="color:var(--brand-700); background:transparent; border:none; font-size:1.3rem; font-weight:800; cursor:pointer;" type="button">+</button></div>` 
        : `<button id="pm-add" class="button" style="width:100%; margin-top:16px; padding: 14px; font-size:1.1rem; background:var(--brand-700); border-color:var(--brand-700);" type="button">Sepete Ekle 🧺</button>`;
      
      const oldPrice = product.oldPriceKurus && product.discountPercent ? `<span class="pm-discount" style="font-size: 1rem; margin-bottom: 4px; display:flex; align-items:center; gap:8px; color:var(--ink-600); text-decoration:none"><s>${formatMoney(product.oldPriceKurus)}</s><b style="padding:2px 8px; border-radius:999px; background:var(--promo-500); color:var(--ink-900); font-size:.8rem">%${product.discountPercent} İNDİRİM</b></span>` : '';
      
      modal.innerHTML = `
        <section class="address-sheet" role="dialog" aria-modal="true" style="margin: auto; width: 95%; max-width: 900px; border-radius: var(--radius-xl); transition: none; height: auto; padding: 0; display:flex; flex-direction:column; overflow:hidden;">
          <div style="background: #fff; display: flex; flex-direction: row; align-items: stretch; width: 100%; position:relative;" class="modal-flex-row">
            <button class="address-sheet__close" type="button" aria-label="Kapat" style="display:block; position:absolute; top: 16px; right: 16px; left:auto; border:none; font-size:1.5rem; cursor:pointer; z-index:10; background:#f3f0ff; color:var(--brand-800); width:38px; height:38px; border-radius:50%;">&times;</button>
            
            <div style="flex: 1; padding: 40px; display:flex; flex-direction:column; align-items:center; justify-content:center; border-right: 1px solid var(--border);" class="modal-left-panel">
              <img src="${product.imageUrl || product.imageThumbUrl}" style="max-width: 100%; max-height: 320px; object-fit: contain; margin-bottom:16px;" alt="${product.name}" onerror="this.style.display='none'">
            </div>
            
            <div style="flex: 1; padding: 40px; display:flex; flex-direction:column;" class="modal-right-panel">
              <span style="font-size:0.8rem; font-weight:800; color:var(--brand-700); text-transform:uppercase; letter-spacing:0.05em;">${product.brand || 'MARJİNAL MARKET'}</span>
              <h2 style="font-size: 1.65rem; margin:6px 0; color:var(--ink-900); font-weight:800">${product.name}</h2>
              <p style="color:var(--ink-600); font-size: 0.95rem; margin: 4px 0">${formatMoney(product.priceKurus)} / ${product.size || product.unitText}</p>
              
              <div style="margin-top:20px;">
                ${oldPrice}
                <span style="font-size:1.85rem; font-weight:900; color:${themeColor}">${formatMoney(product.priceKurus)}</span>
              </div>
              
              ${buttonControl}
              
              <div style="margin-top: 28px;">
                <div style="display:flex; border-bottom:1px solid var(--border)">
                  <div style="padding: 10px 20px; border: 1px solid var(--border); border-bottom: none; border-radius: 8px 8px 0 0; color: ${themeColor}; font-weight:800; font-size:0.9rem; background:#fff; transform:translateY(1px)">Ürün Detayları</div>
                </div>
                <div style="padding: 18px; border: 1px solid var(--border); border-top:none; border-radius: 0 8px 8px 8px; font-size: 0.92rem; color: var(--ink-900); line-height: 1.5; background:#fff">
                  ${product.description || 'Marjinal Market güvencesiyle taze ve hijyenik koşullarda kapınıza teslim edilir.'}
                </div>
              </div>
            </div>
          </div>
        </section>
      `;
      
      modal.querySelector('.address-sheet__close')?.addEventListener('click', () => { modal.remove(); onChangeCallback?.(); });
      modal.querySelector('#pm-add')?.addEventListener('click', () => { addToCart(product.id, product); onChangeCallback?.(); renderInner(); });
      modal.querySelector('#pm-dec')?.addEventListener('click', () => { updateCartQuantity(product.id, quantity - 1); onChangeCallback?.(); renderInner(); });
      modal.querySelector('#pm-inc')?.addEventListener('click', () => { updateCartQuantity(product.id, quantity + 1); onChangeCallback?.(); renderInner(); });
    });
  };
  
  renderInner();
  
  modal.addEventListener('click', e => { 
    if (e.target === modal) {
      modal.remove();
      onChangeCallback?.();
    }
  });
  
  document.body.append(modal);
};
