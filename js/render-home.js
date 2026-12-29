import { getState, setAddress } from './state.js';
import { subscribeRealtime } from './realtime.js';
import { getQuantity } from './cart.js';
import { formatMoney } from './formatters.js';
import { productCardHtml, escapeHtml } from './product-card.js';
import { bindProductCardInteractions, renderFloatingCart } from './render-catalog.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';
const activeStatusLabels = { pending_admin_review: 'Admin onayı bekliyor', received: 'Sipariş alındı', confirmed: 'Onaylandı', preparing: 'Hazırlanıyor', out_for_delivery: 'Yola çıktı', delivered: 'Teslim edildi' };
const activeStatusSteps = ['pending_admin_review', 'confirmed', 'preparing', 'out_for_delivery', 'delivered'];
let activeOrderId = null;
let activeOrderVersion = 0;
let activeOrderInitialized = false;

let cachedCategories = null;
let cachedProducts = null;
let shuffledHomeProducts = null;
let heroSlideTimer = null;
let currentHeroIndex = 0;

let storefrontState = {
  categorySlug: '',
  discountedOnly: false,
  sort: 'newest',
  selectedBrands: new Set(),
  query: ''
};

function syncUrlParamsToState() {
  const params = new URLSearchParams(window.location.search);
  storefrontState.categorySlug = params.get('category') || '';
  storefrontState.discountedOnly = params.get('discounted') === '1';
  storefrontState.query = params.get('q') || '';
}

function pushStorefrontUrl() {
  const params = new URLSearchParams();
  if (storefrontState.categorySlug) params.set('category', storefrontState.categorySlug);
  if (storefrontState.discountedOnly) params.set('discounted', '1');
  if (storefrontState.query) params.set('q', storefrontState.query);
  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  window.history.pushState({}, '', nextUrl);
}

// High-resolution supermarket photography + custom vector SVGs for every category type (No emojis!)
function getCategoryVisual(cat) {
  const text = `${cat.name} ${cat.slug}`.toLocaleLowerCase('tr-TR');

  if (text.includes('damacana') || text.includes('su')) {
    return {
      photo: 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(16, 68, 120, 0.35) 0%, rgba(22, 127, 188, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>'
    };
  }
  if (text.includes('cam') || text.includes('pet')) {
    return {
      photo: 'https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(22, 100, 160, 0.35) 0%, rgba(16, 85, 140, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2h4v3l3 4v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l3-4V2z"/></svg>'
    };
  }
  if (text.includes('meyve') || text.includes('sebze') || text.includes('manav')) {
    return {
      photo: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(20, 83, 45, 0.3) 0%, rgba(21, 128, 61, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6c-3.5 0-6 2.5-6 6.5S9 21 12 21s6-4.5 6-8.5S15.5 6 12 6z"/><path d="M12 6V3m0 3c1.5-2 3.5-2.5 5-2"/></svg>'
    };
  }
  if (text.includes('et') || text.includes('tavuk') || text.includes('balık') || text.includes('şarküteri')) {
    return {
      photo: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(127, 29, 29, 0.35) 0%, rgba(153, 27, 27, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 5.5a5 5 0 0 1 3 8.5l-7 5.5a4 4 0 0 1-6-5.5l5.5-7a5 5 0 0 1 4.5-1.5z"/><circle cx="15" cy="9" r="1.5"/></svg>'
    };
  }
  if (text.includes('süt') || text.includes('kahvaltı') || text.includes('peynir')) {
    return {
      photo: 'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(61, 33, 142, 0.3) 0%, rgba(91, 54, 198, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14l9-9 9 9v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/><circle cx="9" cy="16" r="1"/><circle cx="15" cy="15" r="1.2"/></svg>'
    };
  }
  if (text.includes('içecek') || text.includes('meşrubat')) {
    return {
      photo: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(124, 45, 18, 0.35) 0%, rgba(180, 83, 9, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8h10l-1 12H8L7 8z"/><path d="M6 8h12M12 8V4l3-1"/></svg>'
    };
  }
  if (text.includes('deterjan') || text.includes('temizlik')) {
    return {
      photo: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(12, 74, 110, 0.35) 0%, rgba(2, 132, 199, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><circle cx="18" cy="18" r="2"/></svg>'
    };
  }
  if (text.includes('kağıt') || text.includes('kozmetik') || text.includes('bakım')) {
    return {
      photo: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(88, 28, 135, 0.35) 0%, rgba(109, 40, 217, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/></svg>'
    };
  }
  if (text.includes('bebek')) {
    return {
      photo: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(59, 130, 246, 0.35) 0%, rgba(37, 99, 235, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"/></svg>'
    };
  }
  if (text.includes('atıştırmalık') || text.includes('çikolata') || text.includes('şekerleme')) {
    return {
      photo: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(91, 54, 198, 0.35) 0%, rgba(61, 33, 142, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="14" cy="9" r="1"/><circle cx="11" cy="15" r="1"/><circle cx="15" cy="14" r="1"/></svg>'
    };
  }
  if (text.includes('fırın') || text.includes('ekmek') || text.includes('unlu')) {
    return {
      photo: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(120, 53, 15, 0.35) 0%, rgba(146, 64, 14, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10a5 5 0 0 1 14 0v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8z"/></svg>'
    };
  }
  if (text.includes('gıda') || text.includes('temel') || text.includes('bakliyat')) {
    return {
      photo: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=600&q=80',
      tint: 'linear-gradient(180deg, rgba(45, 25, 110, 0.35) 0%, rgba(91, 54, 198, 0.88) 100%)',
      svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>'
    };
  }
  return {
    photo: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=600&q=80',
    tint: 'linear-gradient(180deg, rgba(61, 33, 142, 0.35) 0%, rgba(91, 54, 198, 0.88) 100%)',
    svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>'
  };
}

const promoCardThemes = [
  'linear-gradient(135deg, #7c52e8 0%, #5b36c6 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
  'linear-gradient(135deg, #25a4df 0%, #167fbc 100%)',
  'linear-gradient(135deg, #22c55e 0%, #15803d 100%)'
];

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function ensureStorefrontData(force = false) {
  if (!force && cachedCategories && cachedProducts) {
    return { categories: cachedCategories, products: cachedProducts };
  }
  const [catRes, prodRes] = await Promise.all([
    fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
    fetch(`${API_BASE}/products`, { cache: 'no-store' })
  ]);
  const catData = catRes.ok ? await catRes.json() : { categories: [] };
  const prodData = prodRes.ok ? await prodRes.json() : { products: [] };
  cachedCategories = catData.categories || [];
  cachedProducts = prodData.products || [];
  shuffledHomeProducts = shuffleArray(cachedProducts);
  return { categories: cachedCategories, products: cachedProducts };
}

export async function renderHome() {
  const state = getState();
  updateHeaderAddress(state.address);
  updateAccountHeader();
  renderFloatingCart();

  const sidebar = document.querySelector('#mm-sidebar');
  const content = document.querySelector('#mm-content');
  if (!sidebar || !content) return;

  try {
    const { categories, products } = await ensureStorefrontData();
    const isCategoryMode = Boolean(storefrontState.categorySlug || storefrontState.discountedOnly || storefrontState.query);

    if (isCategoryMode) {
      renderCategoryView(sidebar, content, categories, products);
    } else {
      renderHomeShowcase(sidebar, content, categories, products);
    }
  } catch (err) {
    content.innerHTML = `<p class="status status--error" role="alert">Vitrin verileri yüklenemedi. Lütfen sayfayı yenileyin.</p>`;
  }
}

function renderSidebarCategoryList(sidebar, categories) {
  const isHomeAll = !storefrontState.categorySlug && !storefrontState.discountedOnly;
  sidebar.innerHTML = `
    <nav class="mm-cat-nav" aria-label="Kategoriler">
      <a href="index.html" class="mm-cat-nav__item mm-cat-nav__item--all ${isHomeAll ? 'is-active' : ''}" data-nav-all="1">
        <span class="mm-cat-nav__thumb mm-cat-nav__thumb--all" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
        </span>
        <span class="mm-cat-nav__name">Tümü</span>
        <span class="mm-cat-nav__arrow" aria-hidden="true">›</span>
      </a>
      ${categories.map(cat => {
        const visual = getCategoryVisual(cat);
        const thumbUrl = cat.imageUrl || visual.photo;
        const isActive = storefrontState.categorySlug === cat.slug;
        return `
          <a href="index.html?category=${encodeURIComponent(cat.slug)}" class="mm-cat-nav__item ${isActive ? 'is-active' : ''}" data-nav-category="${escapeHtml(cat.slug)}">
            <span class="mm-cat-nav__thumb">
              <img src="${escapeHtml(thumbUrl)}" alt="" loading="lazy" onerror="this.remove();">
              <span class="mm-cat-nav__svg" aria-hidden="true">${visual.svg}</span>
            </span>
            <span class="mm-cat-nav__name">${escapeHtml(cat.name)}</span>
            <span class="mm-cat-nav__arrow" aria-hidden="true">›</span>
          </a>
        `;
      }).join('')}
      <a href="index.html?discounted=1" class="mm-cat-nav__item mm-cat-nav__item--promo ${storefrontState.discountedOnly ? 'is-active' : ''}" data-nav-discounted="1">
        <span class="mm-cat-nav__thumb mm-cat-nav__thumb--promo" aria-hidden="true">%</span>
        <span class="mm-cat-nav__name">İndirimli Ürünler</span>
        <span class="mm-cat-nav__arrow" aria-hidden="true">›</span>
      </a>
    </nav>
  `;

  sidebar.querySelector('[data-nav-all]')?.addEventListener('click', e => {
    e.preventDefault();
    selectCategory('');
  });

  sidebar.querySelectorAll('[data-nav-category]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      selectCategory(link.dataset.navCategory);
    });
  });

  sidebar.querySelector('[data-nav-discounted]')?.addEventListener('click', e => {
    e.preventDefault();
    storefrontState.categorySlug = '';
    storefrontState.discountedOnly = true;
    storefrontState.query = '';
    storefrontState.selectedBrands.clear();
    pushStorefrontUrl();
    renderHome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

export function selectCategory(slug) {
  storefrontState.categorySlug = slug || '';
  storefrontState.discountedOnly = false;
  storefrontState.query = '';
  storefrontState.selectedBrands.clear();
  pushStorefrontUrl();
  renderHome();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderHomeShowcase(sidebar, content, categories, products) {
  renderSidebarCategoryList(sidebar, categories);

  const randomPool = (shuffledHomeProducts && shuffledHomeProducts.length === products.length)
    ? shuffledHomeProducts
    : shuffleArray(products);
  shuffledHomeProducts = randomPool;

  const discountedProducts = randomPool.filter(p => p.oldPriceKurus && p.discountPercent);
  const heroPool = (discountedProducts.length >= 2 ? discountedProducts : randomPool).slice(0, 5);

  const heroSlidesHtml = heroPool.length ? heroPool.map((p, idx) => `
    <div class="mm-hero-slide ${idx === 0 ? 'is-active' : ''}" data-hero-slide="${idx}">
      <div class="mm-hero-slide__card" data-product-modal="${escapeHtml(p.id)}" role="button" tabindex="0">
        <div class="mm-hero-slide__img">
          ${p.imageUrl || p.imageThumbUrl
            ? `<img src="${escapeHtml(p.imageUrl || p.imageThumbUrl)}" alt="${escapeHtml(p.name)}" onerror="this.style.display='none'">`
            : ''}
        </div>
        <div class="mm-hero-slide__info">
          <span class="mm-hero-slide__brand">${escapeHtml(p.brand || 'MARJİNAL SEÇİM')}</span>
          <h3>${escapeHtml(p.name)}</h3>
          <p>${escapeHtml(p.size || p.unitText || '')}</p>
          <div class="mm-hero-slide__price">
            ${p.oldPriceKurus ? `<s>${formatMoney(p.oldPriceKurus)}</s>` : ''}
            <strong>${formatMoney(p.priceKurus)}</strong>
          </div>
        </div>
      </div>
    </div>
  `).join('') : '';

  const spotlightCards = (discountedProducts.length >= 4 ? discountedProducts : randomPool).slice(0, 4);

  const firstBatch = randomPool.slice(0, 8);
  const remainingBatch = randomPool.slice(8);

  let showcaseHtml = '';
  if (firstBatch.length > 0) {
    showcaseHtml += `
      <section class="mm-random-section" aria-label="Sizin İçin Seçtiklerimiz">
        <div class="mm-random-section__head">
          <div>
            <h2>Sizin İçin Seçtiklerimiz</h2>
            <p>Market ve su ürünlerinde günlük taze fırsatlar</p>
          </div>
          <button type="button" class="mm-shuffle-btn" id="mm-refresh-random" aria-label="Ürünleri Karıştır">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
            <span>Karıştır</span>
          </button>
        </div>
        <div class="mm-category-grid">
          ${firstBatch.map(product => productCardHtml(product, { quantity: getQuantity(product.id) })).join('')}
        </div>
      </section>
    `;
  }

  if (spotlightCards.length > 0) {
    showcaseHtml += renderSpotlightStrip(spotlightCards);
  }

  if (remainingBatch.length > 0) {
    showcaseHtml += `
      <section class="mm-random-section" aria-label="Keşfetmeye Devam Et">
        <div class="mm-random-section__head">
          <div>
            <h2>Tüm Ürünlerden Seçmeler</h2>
            <p>İhtiyacınız olan tüm ürünler tek çatı altında</p>
          </div>
        </div>
        <div class="mm-category-grid">
          ${remainingBatch.map(product => productCardHtml(product, { quantity: getQuantity(product.id) })).join('')}
        </div>
      </section>
    `;
  }

  content.innerHTML = `
    <section class="mm-hero-banner" aria-label="Kampanya Vitrini">
      <div class="mm-hero-banner__header">
        <span class="mm-hero-badge">MARJİNAL FIRSAT GÜNLERİ</span>
        <div class="mm-hero-headline">
          <h1>BEREKETLİ <span>MARKET &amp; SU</span> İNDİRİMLERİ</h1>
        </div>
        <span class="mm-hero-seal">ÜSTÜN HİZMET<br>UYGUN FİYAT</span>
      </div>

      <div class="mm-hero-slider" id="mm-hero-slider">
        <button type="button" class="mm-hero-nav mm-hero-nav--prev" id="mm-hero-prev" aria-label="Önceki kampanya">‹</button>
        <div class="mm-hero-slides">
          ${heroSlidesHtml}
        </div>
        <button type="button" class="mm-hero-nav mm-hero-nav--next" id="mm-hero-next" aria-label="Sonraki kampanya">›</button>
      </div>
    </section>

    <section class="mm-trust-bar" aria-label="Alışveriş Güvencesi">
      <div class="mm-trust-bar__item">
        <div class="mm-trust-bar__svg" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
        </div>
        <div class="mm-trust-bar__copy">
          <strong>256Bit SSL ile</strong>
          <small class="mm-trust-bar__sub">%100 Güvenli Alışveriş</small>
        </div>
      </div>
      <div class="mm-trust-bar__item">
        <div class="mm-trust-bar__svg" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
        </div>
        <div class="mm-trust-bar__copy">
          <strong>200 ₺ ve Üzeri</strong>
          <small class="mm-trust-bar__sub">Ücretsiz Teslimat</small>
        </div>
      </div>
      <a href="tel:05550000000" class="mm-trust-bar__item" style="text-decoration:none; color:inherit;">
        <div class="mm-trust-bar__svg" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
        </div>
        <div class="mm-trust-bar__copy">
          <strong>Bize Ulaşın</strong>
          <strong class="mm-trust-bar__phone">0(555) 000 00 00</strong>
        </div>
      </a>
    </section>

    <div class="mm-showcase-list">
      ${showcaseHtml || '<p class="status">Henüz vitrinde gösterilecek ürün bulunmuyor.</p>'}
    </div>

    <section class="mm-wide-promo" aria-label="Süper Fiyatlar">
      <div class="mm-wide-promo__copy">
        <h2>BİRÇOK ÜRÜNDE SÜPER FİYATLAR</h2>
        <p>Marjinal Sanal Market'te tüm market ve su ihtiyaçlarınız tek sepette!</p>
        <a href="index.html?discounted=1" class="mm-wide-promo__btn" data-goto-discounted="1">Ürünlere Git ›</a>
      </div>
      <div class="mm-wide-promo__badges" aria-hidden="true">
        <span class="mm-float-pct mm-float-pct--1">%15</span>
        <span class="mm-float-pct mm-float-pct--2">%25</span>
        <span class="mm-float-pct mm-float-pct--3">%40</span>
        <span class="mm-float-pct mm-float-pct--4">%50</span>
      </div>
    </section>
  `;

  bindProductCardInteractions(content, products, () => renderHome());

  content.querySelector('#mm-refresh-random')?.addEventListener('click', () => {
    shuffledHomeProducts = shuffleArray(products);
    renderHome();
  });

  content.querySelectorAll('[data-goto-cat]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      selectCategory(btn.dataset.gotoCat);
    });
  });

  content.querySelector('[data-goto-discounted]')?.addEventListener('click', e => {
    e.preventDefault();
    storefrontState.categorySlug = '';
    storefrontState.discountedOnly = true;
    pushStorefrontUrl();
    renderHome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const slides = content.querySelectorAll('[data-hero-slide]');
  if (slides.length > 1) {
    const showSlide = index => {
      currentHeroIndex = (index + slides.length) % slides.length;
      slides.forEach((s, idx) => s.classList.toggle('is-active', idx === currentHeroIndex));
    };
    content.querySelector('#mm-hero-prev')?.addEventListener('click', () => showSlide(currentHeroIndex - 1));
    content.querySelector('#mm-hero-next')?.addEventListener('click', () => showSlide(currentHeroIndex + 1));
    clearInterval(heroSlideTimer);
    heroSlideTimer = setInterval(() => showSlide(currentHeroIndex + 1), 5000);
  }
}

function renderSpotlightStrip(spotlightCards) {
  return `
    <section class="mm-spotlight-grid" aria-label="Öne Çıkan Fırsat Kartları">
      ${spotlightCards.map((p, idx) => {
        const bg = promoCardThemes[idx % promoCardThemes.length];
        return `
          <article class="mm-spotlight-card" style="background: ${bg};">
            <div class="mm-spotlight-card__price-tag">${formatMoney(p.priceKurus)}</div>
            <div class="mm-spotlight-card__body">
              <div class="mm-spotlight-card__copy">
                <h3>${escapeHtml(p.name)}</h3>
                <p>${escapeHtml(p.size || p.unitText || '')}</p>
              </div>
              <div class="mm-spotlight-card__img">
                ${p.imageThumbUrl || p.imageUrl
                  ? `<img src="${escapeHtml(p.imageThumbUrl || p.imageUrl)}" alt="${escapeHtml(p.name)}" onerror="this.style.display='none'">`
                  : ''}
              </div>
            </div>
            <a href="index.html?category=${encodeURIComponent(p.category || '')}" class="mm-spotlight-card__btn" data-goto-cat="${escapeHtml(p.category || '')}">
              Ürünlere Git ›
            </a>
          </article>
        `;
      }).join('')}
    </section>
  `;
}

function renderCategoryView(sidebar, content, categories, products) {
  clearInterval(heroSlideTimer);
  const activeCat = categories.find(c => c.slug === storefrontState.categorySlug);

  let baseProducts = [...products];
  if (storefrontState.categorySlug) {
    baseProducts = baseProducts.filter(p => p.category === storefrontState.categorySlug);
  }
  if (storefrontState.discountedOnly) {
    baseProducts = baseProducts.filter(p => p.oldPriceKurus && p.discountPercent);
  }
  if (storefrontState.query) {
    const q = storefrontState.query.toLocaleLowerCase('tr-TR');
    baseProducts = baseProducts.filter(p =>
      p.name.toLocaleLowerCase('tr-TR').includes(q) ||
      (p.brand || '').toLocaleLowerCase('tr-TR').includes(q) ||
      (p.description || '').toLocaleLowerCase('tr-TR').includes(q)
    );
  }

  const brandCounts = new Map();
  baseProducts.forEach(p => {
    const b = (p.brand || 'Diğer').trim();
    if (!b) return;
    brandCounts.set(b, (brandCounts.get(b) || 0) + 1);
  });
  const sortedBrands = [...brandCounts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'tr-TR'));

  const pageTitle = activeCat
    ? activeCat.name
    : storefrontState.discountedOnly
      ? 'İndirimli Ürünler'
      : storefrontState.query
        ? `"${storefrontState.query}" Arama Sonuçları`
        : 'Tüm Ürünler';

  sidebar.innerHTML = `
    <div class="mm-cat-drilldown">
      <div class="mm-cat-drilldown__top">
        <button type="button" class="mm-cat-drilldown__back" id="mm-back-home">
          <span aria-hidden="true">←</span>
          <strong>${escapeHtml(pageTitle)}</strong>
        </button>
      </div>

      <ul class="mm-cat-drilldown__list">
        <li>
          <a href="index.html" class="${!storefrontState.categorySlug && !storefrontState.discountedOnly ? 'is-active' : ''}" data-drill-all="1">
            <span>Tümü</span>
            <small>(${products.length})</small>
          </a>
        </li>
        ${categories.map(cat => `
          <li>
            <a href="index.html?category=${encodeURIComponent(cat.slug)}" class="${cat.slug === storefrontState.categorySlug ? 'is-active' : ''}" data-drill-cat="${escapeHtml(cat.slug)}">
              <span>${escapeHtml(cat.name)}</span>
              <small>(${cat.productCount ?? products.filter(p => p.category === cat.slug).length})</small>
            </a>
          </li>
        `).join('')}
      </ul>

      ${sortedBrands.length ? `
        <div class="mm-brand-filter">
          <h3>Markalar</h3>
          <div class="mm-brand-filter__list">
            ${sortedBrands.map(([brandName, count]) => {
              const checked = storefrontState.selectedBrands.has(brandName);
              return `
                <label class="mm-brand-checkbox ${checked ? 'is-checked' : ''}">
                  <input type="checkbox" value="${escapeHtml(brandName)}" ${checked ? 'checked' : ''} data-brand-check>
                  <span class="mm-brand-checkbox__box"></span>
                  <span class="mm-brand-checkbox__label">${escapeHtml(brandName)} <small>(${count})</small></span>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;

  sidebar.querySelector('#mm-back-home')?.addEventListener('click', () => {
    selectCategory('');
  });

  sidebar.querySelector('[data-drill-all]')?.addEventListener('click', e => {
    e.preventDefault();
    selectCategory('');
  });

  sidebar.querySelectorAll('[data-drill-cat]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      selectCategory(link.dataset.drillCat);
    });
  });

  sidebar.querySelectorAll('[data-brand-check]').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) storefrontState.selectedBrands.add(input.value);
      else storefrontState.selectedBrands.delete(input.value);
      input.closest('.mm-brand-checkbox')?.classList.toggle('is-checked', input.checked);
      drawCategoryProducts();
    });
  });

  // Scroll the active category chip into view horizontally on mobile
  requestAnimationFrame(() => {
    const activeChip = sidebar.querySelector('.mm-cat-drilldown__list a.is-active');
    if (activeChip && window.innerWidth <= 900) {
      activeChip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  });

  const sortOptions = [
    { key: 'newest', label: 'En Yeniler' },
    { key: 'popular', label: 'Çok Satanlar' },
    { key: 'priceAsc', label: 'En Düşük Fiyat' },
    { key: 'priceDesc', label: 'En Yüksek Fiyat' },
    { key: 'discounted', label: 'İndirimdekiler' }
  ];

  content.innerHTML = `
    <div class="mm-category-page">
      <nav class="mm-breadcrumbs" aria-label="Sayfa konumu">
        <a href="index.html" id="mm-crumb-home">Ana Sayfa</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(pageTitle)}</span>
      </nav>

      <div class="mm-sort-bar" role="tablist" aria-label="Sıralama seçenekleri">
        ${sortOptions.map(opt => `
          <button type="button" class="mm-sort-tab ${storefrontState.sort === opt.key ? 'is-active' : ''}" data-sort-key="${opt.key}">
            ${opt.label}
          </button>
        `).join('')}
      </div>

      <div class="mm-category-grid" id="mm-category-products-grid"></div>
    </div>
  `;

  content.querySelector('#mm-crumb-home')?.addEventListener('click', e => {
    e.preventDefault();
    selectCategory('');
  });

  content.querySelectorAll('[data-sort-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      storefrontState.sort = btn.dataset.sortKey;
      content.querySelectorAll('[data-sort-key]').forEach(b => b.classList.toggle('is-active', b === btn));
      drawCategoryProducts();
    });
  });

  function drawCategoryProducts() {
    const grid = content.querySelector('#mm-category-products-grid');
    if (!grid) return;
    let visible = [...baseProducts];
    if (storefrontState.selectedBrands.size > 0) {
      visible = visible.filter(p => storefrontState.selectedBrands.has((p.brand || 'Diğer').trim()));
    }
    if (storefrontState.sort === 'discounted') {
      visible = visible.filter(p => p.oldPriceKurus && p.discountPercent);
    } else if (storefrontState.sort === 'priceAsc') {
      visible.sort((a, b) => a.priceKurus - b.priceKurus);
    } else if (storefrontState.sort === 'priceDesc') {
      visible.sort((a, b) => b.priceKurus - a.priceKurus);
    } else if (storefrontState.sort === 'popular') {
      visible.sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));
    } else if (storefrontState.sort === 'newest') {
      visible.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    grid.innerHTML = visible.length
      ? visible.map(product => productCardHtml(product, { quantity: getQuantity(product.id) })).join('')
      : `<div class="mm-empty-category"><h3>Bu kriterlere uygun ürün bulunamadı</h3><p>Farklı bir kategori veya filtre seçerek alışverişe devam edebilirsiniz.</p></div>`;

    bindProductCardInteractions(grid, visible, () => drawCategoryProducts());
  }

  drawCategoryProducts();
}

function updateHeaderAddress(address) {
  document.querySelectorAll('.app-address-trigger').forEach(trigger => {
    const text = trigger.querySelector('strong');
    if (text) text.textContent = address ? `${address.label} · ${address.district}` : 'Adres';
  });
}

async function openMobileCategorySheet() {
  const { categories, products } = await ensureStorefrontData();
  document.querySelector('#mm-cat-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'mm-cat-sheet';
  sheet.className = 'address-sheet-backdrop';
  sheet.innerHTML = `
    <section class="address-sheet mm-mobile-cat-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-cat-sheet-title">
      <button class="address-sheet__close" type="button" aria-label="Kategorileri kapat">×</button>
      <div class="address-sheet__handle" aria-hidden="true"></div>
      <div class="address-sheet__heading">
        <h2 id="mm-cat-sheet-title">Kategoriler</h2>
      </div>
      <div class="mm-cat-sheet__list">
        <button type="button" class="mm-cat-sheet__item ${!storefrontState.categorySlug && !storefrontState.discountedOnly ? 'is-active' : ''}" data-sheet-cat="">
          <span>Tüm Ürünler</span>
          <small>${products.length} ürün</small>
        </button>
        ${categories.map(cat => {
          const count = cat.productCount ?? products.filter(p => p.category === cat.slug).length;
          return `
            <button type="button" class="mm-cat-sheet__item ${storefrontState.categorySlug === cat.slug ? 'is-active' : ''}" data-sheet-cat="${escapeHtml(cat.slug)}">
              <span>${escapeHtml(cat.name)}</span>
              <small>${count} ürün</small>
            </button>
          `;
        }).join('')}
        <button type="button" class="mm-cat-sheet__item mm-cat-sheet__item--promo ${storefrontState.discountedOnly ? 'is-active' : ''}" data-sheet-discounted="1">
          <span>% İndirimli Ürünler</span>
          <small>Fırsat</small>
        </button>
      </div>
    </section>
  `;
  document.body.append(sheet);
  requestAnimationFrame(() => sheet.classList.add('is-open'));
  const close = () => {
    sheet.classList.remove('is-open');
    setTimeout(() => sheet.remove(), 180);
  };
  sheet.addEventListener('click', e => {
    if (e.target === sheet || e.target.closest('.address-sheet__close')) close();
  });
  sheet.querySelectorAll('[data-sheet-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      close();
      selectCategory(btn.dataset.sheetCat);
    });
  });
  sheet.querySelector('[data-sheet-discounted]')?.addEventListener('click', () => {
    close();
    storefrontState.categorySlug = '';
    storefrontState.discountedOnly = true;
    storefrontState.query = '';
    storefrontState.selectedBrands.clear();
    pushStorefrontUrl();
    renderHome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

let accountChecked = false;
async function updateAccountHeader() {
  if (accountChecked) return;
  accountChecked = true;
  try {
    const res = await fetch(`${API_BASE}/me`, { credentials: 'include', cache: 'no-store' });
    if (!res.ok) return;
    const { user } = await res.json();
    if (user && user.name) {
      document.querySelectorAll('[data-account-label]').forEach(el => {
        el.textContent = user.name.split(' ')[0];
      });
    }
  } catch {}
}

export async function openAddressSheet() {
  const state = getState();
  let addresses = [];
  try {
    const response = await fetch(`${API_BASE}/addresses`, { credentials: 'include', cache: 'no-store' });
    if (response.status === 401) throw new Error('LOGIN_REQUIRED');
    if (!response.ok) throw new Error('ADDRESS_LOAD_FAILED');
    addresses = (await response.json()).addresses || [];
  } catch (error) {
    document.querySelector('#address-sheet')?.remove();
    const message = error.message === 'LOGIN_REQUIRED' ? 'Kayıtlı adreslerini görmek için giriş yapmalısın.' : 'Adreslerin yüklenemedi.';
    const sheet = document.createElement('div');
    sheet.id = 'address-sheet';
    sheet.className = 'address-sheet-backdrop';
    sheet.innerHTML = `<section class="address-sheet" role="dialog" aria-modal="true" aria-labelledby="address-sheet-title"><button class="address-sheet__close" type="button" aria-label="Adres seçimini kapat">×</button><div class="address-sheet__handle" aria-hidden="true"></div><div class="address-sheet__heading"><h2 id="address-sheet-title">Teslimat adresini seç</h2></div><div class="status status--error" role="alert">${message}</div><a class="button" href="account.html">Giriş Yap / Hesaba Git</a></section>`;
    document.body.append(sheet);
    requestAnimationFrame(() => sheet.classList.add('is-open'));
    const close = () => { sheet.classList.remove('is-open'); setTimeout(() => sheet.remove(), 180); };
    sheet.addEventListener('click', event => { if (event.target === sheet || event.target.closest('.address-sheet__close')) close(); });
    return;
  }
  document.querySelector('#address-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'address-sheet';
  sheet.className = 'address-sheet-backdrop';
  sheet.innerHTML = `<section class="address-sheet" role="dialog" aria-modal="true" aria-labelledby="address-sheet-title"><button class="address-sheet__close" type="button" aria-label="Adres seçimini kapat">×</button><div class="address-sheet__handle" aria-hidden="true"></div><div class="address-sheet__heading"><h2 id="address-sheet-title">Teslimat adresini seç</h2><a href="account.html#adreslerim">⌖ Adreslerim</a></div><div class="address-sheet__list">${addresses.length ? addresses.map(address => `<button class="address-option ${address.id === state.address?.id ? 'is-selected' : ''}" type="button" data-address-id="${address.id}"><span class="address-option__radio" aria-hidden="true"></span><span class="address-option__icon" aria-hidden="true">⌂</span><span class="address-option__copy"><strong>${address.title}</strong><small>${address.district}, ${address.neighborhood}</small><em>Teslimat adresi</em></span><span class="address-option__edit" aria-hidden="true">✎</span></button>`).join('') : '<p class="status">Henüz kayıtlı adresin yok.</p>'}</div><button class="address-sheet__new" type="button" data-new-address>＋ <span>Yeni adres ekle</span></button></section>`;
  document.body.append(sheet);
  requestAnimationFrame(() => sheet.classList.add('is-open'));
  const close = () => { sheet.classList.remove('is-open'); setTimeout(() => sheet.remove(), 180); };
  sheet.addEventListener('click', event => { if (event.target === sheet || event.target.closest('.address-sheet__close')) close(); });
  sheet.querySelectorAll('[data-address-id]').forEach(button => button.addEventListener('click', () => { const address = addresses.find(item => String(item.id) === button.dataset.addressId); if (!address) return; setAddress({ ...address, label: address.title, district: `${address.district}, ${address.neighborhood}`, serviceable: true, services: ['market', 'water'] }); renderHome(); close(); }));
  sheet.querySelector('[data-new-address]')?.addEventListener('click', () => { window.location.href = 'account.html#yeni-adres'; });
}

export function bindHomeLinks() {
  syncUrlParamsToState();

  document.querySelectorAll('.app-address-trigger').forEach(btn => {
    btn.addEventListener('click', openAddressSheet);
  });

  document.querySelector('#mm-all-categories-btn')?.addEventListener('click', () => {
    selectCategory('');
  });

  document.querySelector('#mm-mobile-cat-toggle')?.addEventListener('click', () => {
    openMobileCategorySheet();
  });

  document.querySelector('#mm-mobile-search-toggle')?.addEventListener('click', () => {
    const header = document.querySelector('.mm-header');
    if (!header) return;
    const isOpen = header.classList.toggle('is-search-open');
    if (isOpen) {
      document.querySelector('.mm-search__input')?.focus();
    }
  });

  const searchForm = document.querySelector('#mm-global-search-form');
  if (searchForm && document.querySelector('#mm-content')) {
    searchForm.addEventListener('submit', e => {
      e.preventDefault();
      const q = document.querySelector('#mm-global-search-input')?.value.trim() || '';
      storefrontState.query = q;
      storefrontState.categorySlug = '';
      storefrontState.discountedOnly = false;
      storefrontState.selectedBrands.clear();
      pushStorefrontUrl();
      renderHome();
    });
  }

  window.addEventListener('popstate', () => {
    syncUrlParamsToState();
    renderHome();
  });
}

function renderActiveOrder(order, connectionState = 'connected') {
  const root = document.querySelector('#active-order');
  if (!root) return;
  if (!order) { root.innerHTML = ''; root.hidden = true; return; }
  if (order.status === 'cancelled' || order.status === 'rejected') {
    const terminalLabel = order.status === 'cancelled' ? 'İptal Edildi' : 'Reddedildi';
    root.hidden = false;
    root.innerHTML = `<article class="active-order__card"><div class="active-order__top"><div><span class="eyebrow">Sipariş durumu</span><h2>${terminalLabel}</h2><p>Sipariş #${order.publicOrderNumber || order.id}</p></div></div><div class="active-order__bottom"><span>Bu sipariş artık aktif değil.</span><a href="order.html?id=${encodeURIComponent(order.id)}">Detayları görüntüle <span aria-hidden="true">→</span></a></div></article>`;
    return;
  }
  root.hidden = false;
  const currentIndex = activeStatusSteps.indexOf(order.status);
  const steps = activeStatusSteps.map((status, index) => `<li class="active-order__step ${index <= currentIndex ? 'is-done' : ''} ${index === currentIndex ? 'is-current' : ''}"><span aria-hidden="true"></span><small>${activeStatusLabels[status]}</small></li>`).join('');
  root.innerHTML = `<article class="active-order__card"><div class="active-order__top"><div><span class="eyebrow">Aktif siparişin</span><h2>${activeStatusLabels[order.status] || 'Durum bilinmiyor'}</h2><p>Sipariş #${order.publicOrderNumber || order.id}</p></div><span class="active-order__live ${connectionState === 'connected' ? 'is-connected' : ''}" role="status">${connectionState === 'connected' ? 'Canlı' : 'Yeniden bağlanıyor'}</span></div><ol class="active-order__steps" aria-label="Sipariş durumu">${steps}</ol><div class="active-order__bottom"><span>${connectionState === 'connected' ? 'Durum anlık olarak güncelleniyor' : 'Bağlantı yeniden kuruluyor...'}</span><a href="order.html?id=${encodeURIComponent(order.id)}">Detayları görüntüle <span aria-hidden="true">→</span></a></div></article>`;
}

async function refreshActiveOrder(connectionState = 'connected') {
  try {
    const endpoint = activeOrderId ? `/orders/${encodeURIComponent(activeOrderId)}` : '/orders/active';
    const response = await fetch(`${API_BASE}${endpoint}`, { credentials: 'include', cache: 'no-store' });
    if (response.status === 401) { renderActiveOrder(null); return false; }
    if (response.status === 404 && activeOrderId) { renderActiveOrder(null); return false; }
    const body = await response.json();
    const order = body.order || null;
    if (order && order.statusVersion < activeOrderVersion) return;
    if (order && (order.status === 'cancelled' || order.status === 'rejected')) {
      activeOrderId = null;
      activeOrderVersion = order.statusVersion || 0;
      renderActiveOrder(order, connectionState);
      return true;
    }
    activeOrderId = order?.id || null;
    activeOrderVersion = order?.statusVersion || 0;
    renderActiveOrder(order, connectionState);
  } catch (_) {
    const root = document.querySelector('#active-order');
    if (root && activeOrderId) renderActiveOrder({ id: activeOrderId, publicOrderNumber: activeOrderId, status: 'received' }, 'reconnecting');
    return false;
  }
  return true;
}

export async function initActiveOrder() {
  if (activeOrderInitialized) return;
  activeOrderInitialized = true;
  if (!await refreshActiveOrder()) return;
  subscribeRealtime({
    onStatus: event => { if (!activeOrderId || event.orderId === activeOrderId) refreshActiveOrder(); },
    onConnection: state => { if (activeOrderId) refreshActiveOrder(state); }
  });
}
