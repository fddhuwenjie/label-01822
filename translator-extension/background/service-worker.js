/**
 * Smart Translator - Background Service Worker
 * Handles translation API calls, caching, and context menu management
 */

// ============================================================================
// Constants & Configuration
// ============================================================================

const SUPPORTED_LANGUAGES = {
  'auto': 'Auto Detect',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'en': 'English',
  'ja': '日本語',
  'ko': '한국어',
  'fr': 'Français',
  'de': 'Deutsch',
  'es': 'Español',
  'pt': 'Português',
  'ru': 'Русский',
  'ar': 'العربية',
  'it': 'Italiano',
  'th': 'ไทย',
  'vi': 'Tiếng Việt'
};

const DEFAULT_SETTINGS = {
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  theme: 'system',
  enableShortcuts: true,
  maxHistoryItems: 100,
  cacheEnabled: true,
  cacheDuration: 24 * 60 * 60 * 1000 // 24 hours
};

const CACHE_PREFIX = 'trans_cache_';
const MAX_CACHE_SIZE = 500;
const API_RETRY_COUNT = 2;
const API_RETRY_DELAY = 300;
const API_TIMEOUT = 8000; // 8秒超时

// ============================================================================
// Cache Management
// ============================================================================

class TranslationCache {
  constructor() {
    this.memoryCache = new Map();
  }

  generateKey(text, sourceLang, targetLang) {
    return `${CACHE_PREFIX}${sourceLang}_${targetLang}_${this.hashText(text)}`;
  }

  hashText(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }

  async get(text, sourceLang, targetLang) {
    const key = this.generateKey(text, sourceLang, targetLang);
    
    // Check memory cache first
    if (this.memoryCache.has(key)) {
      const cached = this.memoryCache.get(key);
      if (Date.now() - cached.timestamp < DEFAULT_SETTINGS.cacheDuration) {
        return cached.data;
      }
      this.memoryCache.delete(key);
    }

    // Check storage cache
    try {
      const result = await chrome.storage.local.get(key);
      if (result[key]) {
        const cached = result[key];
        if (Date.now() - cached.timestamp < DEFAULT_SETTINGS.cacheDuration) {
          this.memoryCache.set(key, cached);
          return cached.data;
        }
        await chrome.storage.local.remove(key);
      }
    } catch (error) {
      console.error('Cache read error:', error);
    }

    return null;
  }

  async set(text, sourceLang, targetLang, translation) {
    const key = this.generateKey(text, sourceLang, targetLang);
    const cacheEntry = {
      data: translation,
      timestamp: Date.now()
    };

    this.memoryCache.set(key, cacheEntry);

    // Limit memory cache size
    if (this.memoryCache.size > MAX_CACHE_SIZE) {
      const firstKey = this.memoryCache.keys().next().value;
      this.memoryCache.delete(firstKey);
    }

    try {
      await chrome.storage.local.set({ [key]: cacheEntry });
    } catch (error) {
      console.error('Cache write error:', error);
    }
  }

  async clear() {
    this.memoryCache.clear();
    try {
      const items = await chrome.storage.local.get(null);
      const cacheKeys = Object.keys(items).filter(key => key.startsWith(CACHE_PREFIX));
      if (cacheKeys.length > 0) {
        await chrome.storage.local.remove(cacheKeys);
      }
    } catch (error) {
      console.error('Cache clear error:', error);
    }
  }
}

const translationCache = new TranslationCache();

// ============================================================================
// Language Detection
// ============================================================================

function detectLanguage(text) {
  const patterns = {
    'zh-CN': /[\u4e00-\u9fff]/,
    'zh-TW': /[\u4e00-\u9fff]/,
    'ja': /[\u3040-\u309f\u30a0-\u30ff]/,
    'ko': /[\uac00-\ud7af\u1100-\u11ff]/,
    'ar': /[\u0600-\u06ff]/,
    'ru': /[\u0400-\u04ff]/,
    'th': /[\u0e00-\u0e7f]/
  };

  for (const [lang, pattern] of Object.entries(patterns)) {
    if (pattern.test(text)) {
      // Distinguish between Chinese and Japanese
      if (lang === 'zh-CN' || lang === 'zh-TW') {
        if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) {
          continue; // Has Japanese characters, skip Chinese
        }
      }
      return lang;
    }
  }

  // Default to English for Latin scripts
  return 'en';
}

// ============================================================================
// Translation API
// ============================================================================

async function translateText(text, sourceLang, targetLang) {
  if (!text || !text.trim()) {
    throw new Error('请输入要翻译的文本');
  }

  const trimmedText = text.trim().substring(0, 5000); // 限制长度
  
  // Auto-detect source language if needed
  let actualSourceLang = sourceLang === 'auto' ? detectLanguage(trimmedText) : sourceLang;
  
  // 如果检测到的源语言和目标语言相同，智能切换目标语言
  if (actualSourceLang === targetLang || 
      actualSourceLang.split('-')[0] === targetLang.split('-')[0]) {
    targetLang = actualSourceLang.startsWith('zh') ? 'en' : 'zh-CN';
  }
  
  // Check cache first
  const settings = await getSettings();
  if (settings.cacheEnabled) {
    const cached = await translationCache.get(trimmedText, actualSourceLang, targetLang);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  // Perform translation
  let lastError;
  for (let attempt = 0; attempt < API_RETRY_COUNT; attempt++) {
    try {
      const result = await callTranslationAPI(trimmedText, actualSourceLang, targetLang);
      
      // Cache and save to history (don't await)
      if (settings.cacheEnabled) {
        translationCache.set(trimmedText, actualSourceLang, targetLang, result);
      }
      saveToHistory({
        sourceText: trimmedText,
        translatedText: result.translatedText,
        sourceLang: actualSourceLang,
        targetLang: targetLang,
        timestamp: Date.now()
      });

      return { ...result, detectedLang: actualSourceLang, fromCache: false };
    } catch (error) {
      lastError = error;
      if (attempt < API_RETRY_COUNT - 1) {
        await new Promise(r => setTimeout(r, API_RETRY_DELAY));
      }
    }
  }

  throw lastError;
}

async function callTranslationAPI(text, sourceLang, targetLang) {
  // 语言代码映射
  const langMap = {
    'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', 'zh': 'zh-CN',
    'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr',
    'de': 'de', 'es': 'es', 'pt': 'pt', 'ru': 'ru',
    'ar': 'ar', 'it': 'it', 'th': 'th', 'vi': 'vi'
  };
  
  const sl = langMap[sourceLang] || sourceLang.split('-')[0];
  const tl = langMap[targetLang] || targetLang.split('-')[0];
  
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`网络错误: ${response.status}`);
    }

    const data = await response.json();
    
    if (data.responseStatus !== 200) {
      throw new Error(data.responseDetails || '翻译失败');
    }

    return {
      sourceText: text,
      translatedText: data.responseData.translatedText,
      sourceLang: sl,
      targetLang: tl
    };
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('翻译超时，请重试');
    }
    throw error;
  }
}

// ============================================================================
// History Management
// ============================================================================

async function saveToHistory(entry) {
  try {
    const settings = await getSettings();
    const result = await chrome.storage.local.get('translationHistory');
    let history = result.translationHistory || [];

    // Add new entry at the beginning
    history.unshift(entry);

    // Limit history size
    if (history.length > settings.maxHistoryItems) {
      history = history.slice(0, settings.maxHistoryItems);
    }

    await chrome.storage.local.set({ translationHistory: history });
  } catch (error) {
    console.error('Save history error:', error);
  }
}

async function getHistory() {
  try {
    const result = await chrome.storage.local.get('translationHistory');
    return result.translationHistory || [];
  } catch (error) {
    console.error('Get history error:', error);
    return [];
  }
}

async function clearHistory() {
  try {
    await chrome.storage.local.remove('translationHistory');
    return true;
  } catch (error) {
    console.error('Clear history error:', error);
    return false;
  }
}

async function searchHistory(query) {
  const history = await getHistory();
  const lowerQuery = query.toLowerCase();
  return history.filter(entry => 
    entry.sourceText.toLowerCase().includes(lowerQuery) ||
    entry.translatedText.toLowerCase().includes(lowerQuery)
  );
}

// ============================================================================
// Settings Management
// ============================================================================

async function getSettings() {
  try {
    const result = await chrome.storage.sync.get('settings');
    return { ...DEFAULT_SETTINGS, ...result.settings };
  } catch (error) {
    console.error('Get settings error:', error);
    return DEFAULT_SETTINGS;
  }
}

async function saveSettings(settings) {
  try {
    const currentSettings = await getSettings();
    const newSettings = { ...currentSettings, ...settings };
    await chrome.storage.sync.set({ settings: newSettings });
    return newSettings;
  } catch (error) {
    console.error('Save settings error:', error);
    throw error;
  }
}

// ============================================================================
// Context Menu Setup
// ============================================================================

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'translate-selection',
      title: '🌐 翻译选中文本',
      contexts: ['selection']
    });

    chrome.contextMenus.create({
      id: 'translate-page',
      title: '🌐 翻译整个页面',
      contexts: ['page']
    });
  });
}

// ============================================================================
// Event Listeners
// ============================================================================

// Extension installed/updated
chrome.runtime.onInstalled.addListener((details) => {
  console.log('Extension installed:', details.reason);
  setupContextMenu();
  
  // Initialize default settings
  chrome.storage.sync.get('settings', (result) => {
    if (!result.settings) {
      chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
    }
  });
});

// Context menu clicked
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'translate-selection' && info.selectionText) {
    try {
      // 先尝试发送消息
      await chrome.tabs.sendMessage(tab.id, { 
        action: 'translateText', 
        text: info.selectionText 
      });
    } catch (e) {
      // Content script 未加载，先注入
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content/content.css']
      });
      // 重试
      await chrome.tabs.sendMessage(tab.id, { 
        action: 'translateText', 
        text: info.selectionText 
      });
    }
  } else if (info.menuItemId === 'translate-page') {
    try {
      await chrome.tabs.sendMessage(tab.id, { action: 'translatePage' });
    } catch (e) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content/content.css']
      });
      await chrome.tabs.sendMessage(tab.id, { action: 'translatePage' });
    }
  }
});

// Keyboard shortcuts
chrome.commands.onCommand.addListener(async (command, tab) => {
  const settings = await getSettings();
  if (!settings.enableShortcuts) return;

  if (command === 'translate-selection') {
    chrome.tabs.sendMessage(tab.id, {
      action: 'translateSelection'
    });
  } else if (command === 'translate-page') {
    chrome.tabs.sendMessage(tab.id, {
      action: 'translatePage'
    });
  }
});

// Message handling from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch(error => {
    sendResponse({ error: error.message });
  });
  return true; // Keep channel open for async response
});

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'translate':
      return await translateText(message.text, message.sourceLang, message.targetLang);
    
    case 'getSettings':
      return await getSettings();
    
    case 'saveSettings':
      return await saveSettings(message.settings);
    
    case 'getHistory':
      return await getHistory();
    
    case 'clearHistory':
      return await clearHistory();
    
    case 'searchHistory':
      return await searchHistory(message.query);
    
    case 'clearCache':
      await translationCache.clear();
      return { success: true };
    
    case 'getLanguages':
      return SUPPORTED_LANGUAGES;
    
    case 'detectLanguage':
      return { language: detectLanguage(message.text) };
    
    default:
      throw new Error('Unknown action: ' + message.action);
  }
}

// Service worker activation
self.addEventListener('activate', () => {
  console.log('Service worker activated');
});

console.log('Smart Translator service worker loaded');
