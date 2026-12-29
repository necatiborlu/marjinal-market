import { renderHome, bindHomeLinks, initActiveOrder } from './render-home.js';
import { subscribe } from './state.js';
import { initCart } from './render-cart.js';
import { initCheckout } from './render-checkout.js';
import { initOrder } from './render-order.js';
import { getCartCount, getCartSubtotal } from './cart.js';
import { formatMoney } from './formatters.js';
import { initAccount } from './render-account.js';
import { initAdmin } from './render-admin.js';
import { initProduct } from './render-product.js';
import { initSearch } from './render-search.js';

function updateCartBadge() {
  const count = getCartCount();
  const subtotalText = formatMoney(getCartSubtotal());
  document.querySelectorAll('.header-action').forEach(link => {
    if (link.classList.contains('mm-cart-pill')) {
      link.innerHTML = `
        <span class="mm-cart-pill__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10h14l-1.5 9h-11L5 10z"/><path d="M8 10l3-5M16 10l-3-5"/><line x1="9" y1="13" x2="9" y2="16"/><line x1="12" y1="13" x2="12" y2="16"/><line x1="15" y1="13" x2="15" y2="16"/></svg>
        </span>
        <span class="mm-cart-pill__badge" data-cart-count>${count}</span>
        <div class="mm-cart-pill__info">
          <small>Siparişiniz ${count ? `(${count})` : ''}</small>
          <strong>${subtotalText}</strong>
        </div>
        <span class="mm-cart-pill__arrow" aria-hidden="true">⌄</span>
      `;
    } else {
      link.innerHTML = `<span aria-hidden="true">🛍</span><strong>${subtotalText}</strong><span class="cart-count" aria-label="${count} ürün">${count}</span>`;
    }
  });
}

const page = document.body.dataset.page || window.location.pathname.split('/').pop().replace('.html', '') || 'index';

if (page === 'home' || page === 'index' || page === 'market' || page === 'water') {
  bindHomeLinks();
  renderHome();
  initActiveOrder();
  subscribe(renderHome);
}

if (page === 'cart') initCart();
if (page === 'checkout') initCheckout();
if (page === 'order') initOrder();
if (page === 'account') initAccount();
if (page === 'admin') initAdmin();
if (page === 'product') initProduct();
if (page === 'search') initSearch();

updateCartBadge();
subscribe(updateCartBadge);

// Footer Accordion (+ / -) Toggle Logic
document.querySelectorAll('[data-footer-acc]').forEach(col => {
  const btn = col.querySelector('.mm-footer__acc-btn');
  const icon = col.querySelector('.mm-footer__acc-icon');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const isOpen = col.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', String(isOpen));
    if (icon) icon.textContent = isOpen ? '−' : '+';
  });
});

// Announcement Popup Logic
const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
if (page !== 'admin') {
  fetch(`${API_BASE}/settings`).then(res => res.json()).then(({ settings }) => {
    if (settings && settings.announcement && settings.announcement.trim() !== '') {
      const text = settings.announcement.trim();
      if (sessionStorage.getItem('announcement_seen') !== text) {
        const overlay = document.createElement('div');
        overlay.className = 'announcement-overlay';
        overlay.innerHTML = `
          <div class="announcement-modal">
            <div class="announcement-icon">📢</div>
            <h2>Duyuru</h2>
            <p>${text.replace(/\n/g, '<br>')}</p>
            <button class="button" id="close-announcement">Anladım, Kapat</button>
          </div>
        `;
        document.body.appendChild(overlay);
        document.body.style.overflow = 'hidden';
        
        document.getElementById('close-announcement').addEventListener('click', () => {
          sessionStorage.setItem('announcement_seen', text);
          overlay.remove();
          document.body.style.overflow = '';
        });
      }
    }
  }).catch(() => {});
}
