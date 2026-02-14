/**
 * Store - MVVM 状态管理核心
 * 实现响应式状态管理，分离数据层与视图层
 */

class Store {
  constructor(initialState = {}) {
    this._state = initialState;
    this._listeners = new Map();
    this._computed = new Map();
  }

  get state() {
    return this._state;
  }

  setState(updates) {
    const oldState = { ...this._state };
    this._state = { ...this._state, ...updates };
    
    // 通知变更的属性
    Object.keys(updates).forEach(key => {
      if (oldState[key] !== this._state[key]) {
        this._notify(key, this._state[key], oldState[key]);
      }
    });
  }

  subscribe(key, callback) {
    if (!this._listeners.has(key)) {
      this._listeners.set(key, new Set());
    }
    this._listeners.get(key).add(callback);
    
    // 返回取消订阅函数
    return () => {
      this._listeners.get(key)?.delete(callback);
    };
  }

  _notify(key, newValue, oldValue) {
    this._listeners.get(key)?.forEach(callback => {
      try {
        callback(newValue, oldValue);
      } catch (error) {
        console.error(`Store listener error for ${key}:`, error);
      }
    });
  }

  // 计算属性
  computed(key, getter) {
    this._computed.set(key, getter);
  }

  getComputed(key) {
    const getter = this._computed.get(key);
    return getter ? getter(this._state) : undefined;
  }
}

// 应用状态
const AppStore = new Store({
  // 翻译状态
  sourceText: '',
  translatedText: '',
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  isTranslating: false,
  translationError: null,
  
  // 页面翻译状态
  isPageTranslated: false,
  pageTranslationProgress: 0,
  
  // UI 状态
  currentView: 'main',
  theme: 'system',
  
  // 设置
  settings: {
    sourceLang: 'auto',
    targetLang: 'zh-CN',
    theme: 'system',
    enableShortcuts: true,
    cacheEnabled: true,
    debugMode: false,
    maxHistoryItems: 100,
    cacheDuration: 24 * 60 * 60 * 1000
  },
  
  // 历史记录
  history: [],
  historyFilter: 'all',
  historySearch: '',
  
  // 语言列表
  languages: {}
});

// 计算属性
AppStore.computed('filteredHistory', (state) => {
  let filtered = state.history;
  
  // 按分类过滤
  if (state.historyFilter !== 'all') {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    
    filtered = filtered.filter(item => {
      const age = now - item.timestamp;
      switch (state.historyFilter) {
        case 'today': return age < day;
        case 'week': return age < 7 * day;
        case 'month': return age < 30 * day;
        case 'older': return age >= 30 * day;
        default: return true;
      }
    });
  }
  
  // 按搜索词过滤
  if (state.historySearch) {
    const query = state.historySearch.toLowerCase();
    filtered = filtered.filter(item =>
      item.sourceText.toLowerCase().includes(query) ||
      item.translatedText.toLowerCase().includes(query)
    );
  }
  
  return filtered;
});

export { Store, AppStore };
