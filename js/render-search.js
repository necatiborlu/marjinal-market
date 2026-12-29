import { getQuantity } from './cart.js';
import { productCardHtml } from './product-card.js';
import { bindProductCardInteractions } from './render-catalog.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export async function initSearch() {
  const root = document.querySelector('#main-content');
  if (!root) return;
  const params = new URLSearchParams(window.location.search);
  const query = params.get('q') || '';
  root.innerHTML = `
    <div class="page-heading">
      <div>
        <span class="eyebrow">Arama</span>
        <h1>Ürün Ara</h1>
        <p>Tüm ürün ve kategorilerde hızlı arama yapın.</p>
      </div>
      <a href="index.html" class="button button--light">&larr; Ana Sayfaya Dön</a>
    </div>
    <form id="search-form" class="catalog-toolbar" style="margin-bottom:24px;">
      <label class="form-field" style="flex:1; max-width:540px;">
        <span class="live-region sr-only">Arama</span>
        <input class="search-input" style="width:100%;" name="q" value="${query}" placeholder="Ürün, marka veya açıklama yazın..." aria-label="Ürün ara">
      </label>
      <button class="button" type="submit">Ara</button>
    </form>
    <div id="search-results" class="mm-category-grid"></div>
  `;
  const search = async value => {
    try {
      const response = await fetch(`${API_BASE}/products?query=${encodeURIComponent(value)}`);
      if (!response.ok) throw new Error('Ürünler yüklenemedi.');
      const body = await response.json();
      const products = body.products || [];
      const results = root.querySelector('#search-results');
      const draw = () => {
        results.innerHTML = products.length
          ? products.map(product => productCardHtml(product, { quantity: getQuantity(product.id) })).join('')
          : '<p class="status">Aramanızla eşleşen ürün bulunamadı.</p>';
        bindProductCardInteractions(results, products, draw);
      };
      draw();
    } catch (_) {
      root.querySelector('#search-results').innerHTML = '<div class="status status--error" role="alert">Veriler yüklenemedi. <button class="button button--light" type="button" data-retry-search>Tekrar dene</button></div>';
      root.querySelector('[data-retry-search]')?.addEventListener('click', () => search(value));
    }
  };
  root.querySelector('#search-form').addEventListener('submit', event => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    const nextParams = new URLSearchParams();
    if (value) nextParams.set('q', value);
    history.replaceState({}, '', `search.html?${nextParams}`);
    search(value);
  });
  search(query);
}
