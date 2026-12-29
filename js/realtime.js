const API_BASE = window.location.port === '8000' ? 'http://localhost:3000/api' : '/api';

let source = null;
const listeners = new Set();
const latestVersions = new Map();
const seenEvents = new Set();
let connectionState = 'disconnected';

function setConnectionState(state) {
  connectionState = state;
  listeners.forEach(listener => listener.onConnection?.(state));
}

function dispatchEvent(event) {
  if (!event || !event.event) return;
  const orderId = event.orderId || event.order?.id;
  if (!orderId) return;
  const eventKey = `${event.event}:${orderId}:${event.version || event.order?.version || ''}`;
  if (seenEvents.has(eventKey)) return;
  seenEvents.add(eventKey);
  if (seenEvents.size > 500) seenEvents.delete(seenEvents.values().next().value);
  const version = Number(event.version || event.order?.version || 0);
  const previousVersion = latestVersions.get(orderId) || 0;
  if (version && version <= previousVersion) return;
  if (version) latestVersions.set(orderId, version);
  listeners.forEach(listener => listener.onEvent?.(event));
  if (event.event === 'order.status.updated') listeners.forEach(listener => listener.onStatus?.(event));
}

function connect() {
  if (source || !listeners.size) return;
  source = new EventSource(`${API_BASE}/realtime/events`, { withCredentials: true });
  source.onopen = () => setConnectionState('connected');
  source.onerror = () => setConnectionState('reconnecting');
  ['order.created', 'order.status.updated', 'order.updated', 'order.cancelled'].forEach(eventName => source.addEventListener(eventName, event => {
    try { dispatchEvent(JSON.parse(event.data)); } catch (_) {}
  }));
}

function disconnect() {
  if (!source) return;
  source.close();
  source = null;
  connectionState = 'disconnected';
}

export function subscribeRealtime(listener) {
  listeners.add(listener);
  if (connectionState !== 'disconnected') listener.onConnection?.(connectionState);
  connect();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) disconnect();
  };
}

export function clearRealtimeVersions() {
  latestVersions.clear();
}

export function getRealtimeConnectionState() {
  return connectionState;
}
