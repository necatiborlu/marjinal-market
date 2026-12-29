import { loadState, saveState } from './storage.js';

const defaultState = {
  address: null,
  delivery: { mode: 'now', slotId: null, note: '' },
  waterExchange: { enabled: false, emptyCarboyCount: 0, eligibility: 'unknown' },
  cart: [],
  payment: { method: null },
  ui: { activeService: 'home', searchQuery: '', filters: {} }
};

let state = loadState(defaultState);
const validCart = Array.isArray(state.cart) ? state.cart.filter(item => item && item.productId && Number.isInteger(item.quantity) && item.quantity > 0 && item.name && item.service && Number.isFinite(Number(item.priceKurus))) : [];
if (validCart.length !== (Array.isArray(state.cart) ? state.cart.length : 0)) {
  state = { ...state, cart: validCart };
  saveState(state);
}
const listeners = new Set();

export function getState() { return state; }

export function setState(updater) {
  const nextState = typeof updater === 'function' ? updater(state) : updater;
  state = { ...state, ...nextState };
  saveState(state);
  listeners.forEach(listener => listener(state));
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setAddress(address) {
  return setState({ address });
}

export function setWaterExchange(exchange) {
  return setState({ waterExchange: { ...state.waterExchange, ...exchange } });
}
