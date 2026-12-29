import { getState, setState } from './state.js';

const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

export function getQuantity(productId) {
  return getState().cart.find(item => item.productId === productId)?.quantity ?? 0;
}

export function addToCart(productId, product) {
  if (!product?.available) return;
  const cart = [...getState().cart];
  const item = cart.find(entry => entry.productId === productId);
  if (item) item.quantity += 1;
  else cart.push({ productId, quantity: 1, service: product.service, name: product.name, brand: product.brand, unitText: product.unitText, priceKurus: product.priceKurus, exchangeEligible: Boolean(product.exchangeEligible), addedAt: Date.now() });
  setState({ cart });
}

export function updateCartQuantity(productId, quantity) {
  if (quantity <= 0) {
    if (!window.confirm("Ürünü sepetinizden tamamen çıkartmak istiyor musunuz?")) {
      return;
    }
  }
  const cart = getState().cart.map(item => item.productId === productId ? { ...item, quantity } : item).filter(item => item.quantity > 0);
  setState({ cart });
}

export function clearLocalCart() { setState({ cart: [] }); }

export function getCartCount() { return getState().cart.reduce((sum, item) => sum + item.quantity, 0); }

export function getCartSubtotal() {
  return getState().cart.reduce((total, item) => {
    return total + (Number(item.priceKurus) || 0) * item.quantity;
  }, 0);
}

export async function syncCartToServer() {
  const response = await fetch(`${API_BASE}/cart`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: getState().cart.map(item => ({ productId: item.productId, quantity: item.quantity })) }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Sepet sunucuya kaydedilemedi.');
  return body.cart;
}

export async function getServerCart() {
  const response = await fetch(`${API_BASE}/cart`, { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Giriş yapmanız gerekiyor.');
  return body.cart;
}

export async function clearServerCart() {
  const response = await fetch(`${API_BASE}/cart`, { method: 'DELETE', credentials: 'include' });
  if (!response.ok) throw new Error('Sepet temizlenemedi.');
}

export function getCartItems() {
  return getState().cart;
}
