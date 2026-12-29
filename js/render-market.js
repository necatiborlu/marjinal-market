import { renderCatalog } from './render-catalog.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export function initMarket() {
  const root = document.querySelector('.market-page');
  if (!root) return;
  
  let filters = {};
  
  const update = () => renderCatalog({ 
    root: document.querySelector('#market-products'), 
    service: 'market', 
    filters, 
    onChange: update 
  });
  
  const tabs = root.querySelectorAll('.m-toolbar-tabs .m-tab');
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      
      // Reset special filters
      filters.discounted = false;
      filters.sort = null;
      
      if (index === 0) {
        // Öne Çıkanlar (all)
      } else if (index === 1) {
        // İndirimliler
        filters.discounted = true;
      } else if (index === 2) {
        // Fiyata Göre Artan
        filters.sort = 'priceAsc';
      }
      update();
    });
  });
  
  fetch(`${API_BASE}/categories?service=market`).then(response => response.json()).then(({ categories }) => { 
    const filterRoot = root.querySelector('#market-category-filters');
    const countLabel = root.querySelector('.m-sidebar-header small');
    if (countLabel) countLabel.textContent = `${categories.length} KATEGORİ`;
    filterRoot.innerHTML = `<button class="is-active" data-category="" type="button">🛒 Tüm Ürünler</button>` +
      categories.map(category => `<button data-category="${category.slug}" type="button">🏷️ ${category.name}</button>`).join('');
      
    root.querySelectorAll('#market-category-filters button').forEach(button => {
      button.addEventListener('click', () => { 
        filters.category = button.dataset.category; 
        root.querySelectorAll('#market-category-filters button').forEach(item => item.classList.remove('is-active'));
        button.classList.add('is-active');
        update(); 
      });
    });
  }).catch(() => {});
  
  update();
}