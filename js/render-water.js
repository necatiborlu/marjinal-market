import { renderCatalog } from './render-catalog.js';
import { getState, subscribe, setWaterExchange } from './state.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export function initWater() {
  const root = document.querySelector('.water-page');
  if (!root) return;
  
  let filters = {};
  let catalogProducts = [];
  
  const update = () => renderCatalog({ 
    root: document.querySelector('#water-products'), 
    service: 'water', 
    filters, 
    onChange: () => { update(); updateExchange(); }, 
    onLoaded: products => { catalogProducts = products; } 
  });
  
  const updateExchange = async () => {
    // optional logic for mini cart or exchange
    const cartCount = getState().cart.reduce((s, i) => s + i.quantity, 0);
    const cartSubtotal = getState().cart.reduce((s, i) => s + (i.quantity * i.priceKurus), 0) / 100;
    const miniCart = document.querySelector('#water-mini-cart');
    if (cartCount > 0) {
      miniCart.style.display = 'flex';
      miniCart.innerHTML = `
        <div style="display:flex; align-items:center; gap: 12px">
           <span style="font-size:24px">🛍️</span>
           <div>
             <small style="color:var(--ink-600); display:block;">Sepetinizde ${cartCount} ürün var</small>
             <strong style="color:#18734a; font-size: 1.1rem;">Toplam Tutar: ${cartSubtotal.toFixed(2)} TL</strong>
           </div>
        </div>
        <a href="cart.html" class="button button--water" style="background:#18734a; color:#fff">Siparişi Tamamla &rarr;</a>
      `;
    } else {
      miniCart.style.display = 'none';
    }
  };
  
  root.querySelectorAll('#water-size-filters button').forEach(button => {
    button.addEventListener('click', () => { 
      filters = { ...filters, size: button.dataset.size }; 
      root.querySelectorAll('#water-size-filters button').forEach(item => item.classList.remove('is-active'));
      button.classList.add('is-active');
      update(); 
    });
  });
  
  fetch(`${API_BASE}/categories?service=water`).then(response => response.json()).then(({ categories }) => { 
    const filterRoot = root.querySelector('#water-category-filters'); 
    filterRoot.innerHTML = `<button class="is-active" data-category="" type="button">Su & İçecekler (Tümü)</button>` + 
      categories.map(category => `<button data-category="${category.slug}" type="button">${category.name}</button>`).join('');
      
    root.querySelectorAll('#water-category-filters button').forEach(button => {
      button.addEventListener('click', () => { 
        filters = { ...filters, category: button.dataset.category }; 
        root.querySelectorAll('#water-category-filters button').forEach(item => item.classList.remove('is-active'));
        button.classList.add('is-active');
        update(); 
      });
    });
  }).catch(() => {});
  
  update();
  updateExchange();
  subscribe(() => { update(); updateExchange(); });

  // Update promotional texts based on settings
  fetch(`${API_BASE}/settings`).then(res => res.json()).then(({ settings }) => {
    if (settings && settings.allow_different_brand_exchange === 'false') {
      // 1. Update the alert text in the hero section
      const alertDiv = document.querySelector('.wdc-alert');
      if (alertDiv) {
        alertDiv.innerHTML = `
          <small>Sepete 1 adet boş damacana teslim edeceğim.</small>
          <small>Sadece işletmemize ait damacanalar depozitosuz değiştirilebilir.</small>
        `;
      }
      
      // 2. Update the big promo banner
      const promoLeft = document.querySelector('.wep-left');
      if (promoLeft) {
        promoLeft.innerHTML = `
          <span class="badge badge--success">🔄 BOŞ DAMACANA İADESİ</span>
          <h2>Eski Damacananızı Verin, Depozito Ödemeyin!</h2>
          <p>Elinizdeki sağlam, çatlak veya yıpranmamış kendi markamıza ait 19 L polikarbon damacananızı kapıda kuryemize teslim edebilirsiniz. Hiçbir ek ücret veya değişim bedeli ödemeden yeni suyunuz anında kapınızda.</p>
        `;
      }
      
      // 3. Update the step 2 and 3 in the promo banner
      const promoRight = document.querySelector('.wep-right');
      if (promoRight) {
        const steps = promoRight.querySelectorAll('.wep-step');
        if (steps.length >= 3) {
          steps[1].innerHTML = `<div class="num">2</div><p><strong>Eskisini Hazırla:</strong> Kendi markamıza ait evdeki boş damacanayı kuryeye ver.</p>`;
          steps[2].innerHTML = `<div class="num">3</div><p><strong>0 TL Fark Öde:</strong> Boş damacananızı iade ederek sadece suyun ücretini (ek depozito bedeli olmadan) kapıda güvenle ödeyin.</p>`;
        }
      }
    }
  }).catch(() => {});

}