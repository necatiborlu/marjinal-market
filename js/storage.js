const STORAGE_KEY = 'ibo-express-state-v1';

export function loadState(fallback) {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Uygulama kalıcı kayıt olmadan da çalışır.
  }
}
