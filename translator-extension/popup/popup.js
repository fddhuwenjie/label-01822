/**
 * Smart Translator - Popup Script
 * Handles popup UI interactions and communication with background service
 */

// ============================================================================
// DOM Elements
// ============================================================================

const elements = {
  // Views
  mainView: document.getElementById('main-view'),
  historyView: document.getElementById('history-view'),
  settingsView: document.getElementById('settings-view'),
  
  // Header
  btnHistory: document.getElementById('btn-history'),
  btnSettings: document.getElementById('btn-settings'),
  
  // Language selector
  sourceLang: document.getElementById('source-lang'),
  targetLang: document.getElementById('target-lang'),
  btnSwap: document.getElementById('btn-swap'),
  
  // Input
  sourceText: document.getElementById('source-text'),
  charCount: document.getElementById('char-count'),
  btnClear: document.getElementById('btn-clear'),
  btnTranslate: document.getElementById('btn-translate'),
  
  // Result
  resultSection: document.getElementById('result-section'),
  resultText: document.getElementById('result-text'),
  resultMeta: document.getElementById('result-meta'),
  btnCopy: document.getElementById('btn-copy'),
  btnSpeak: document.getElementById('btn-speak'),
  
  // Page translation
  btnTranslatePage: document.getElementById('btn-translate-page'),
  
  // History
  historySearch: document.getElementById('history-search'),
  historyList: document.getElementById('history-list'),
  btnClearHistory: document.getElementById('btn-clear-history'),
  
  // Settings
  settingTheme: document.getElementById('setting-theme'),
  settingTargetLang: document.getElementById('setting-target-lang'),
  settingShortcuts: document.getElementById('setting-shortcuts'),
  settingCache: document.getElementById('setting-cache'),
  btnClearCache: document.getElementById('btn-clear-cache'),
  
  // UI
  loadingOverlay: document.getElementById('loading-overlay'),
  toast: document.getElementById('toast')
};

// ============================================================================
// State
// ============================================================================

let currentSettings = {};
let languages = {};

// ============================================================================
// Initialization
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  await initialize();
  setupEventListeners();
});

async function initialize() {
  try {
    // Load languages
    languages = await sendMessage({ action: 'getLanguages' });
    populateLanguageSelects();
    
    // Load settings
    currentSettings = await sendMessage({ action: 'getSettings' });
    applySettings(currentSettings);
    
    // Apply theme
    applyTheme(currentSettings.theme);
    
    // Check for selected text from page
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      try {
        const result = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => window.getSelection().toString()
        });
        if (result[0]?.result) {
          elements.sourceText.value = result[0].result.trim();
          updateCharCount();
        }
      } catch (e) {
        // Ignore errors for restricted pages
      }
    }
  } catch (error) {
    console.error('Initialization error:', error);
    showToast('Failed to initialize', 'error');
  }
}

function populateLanguageSelects() {
  const sourceOptions = Object.entries(languages)
    .map(([code, name]) => `<option value="${code}">${name}</option>`)
    .join('');
  
  const targetOptions = Object.entries(languages)
    .filter(([code]) => code !== 'auto')
    .map(([code, name]) => `<option value="${code}">${name}</option>`)
    .join('');
  
  elements.sourceLang.innerHTML = sourceOptions;
  elements.targetLang.innerHTML = targetOptions;
  elements.settingTargetLang.innerHTML = targetOptions;
}

function applySettings(settings) {
  elements.sourceLang.value = settings.sourceLang || 'auto';
  elements.targetLang.value = settings.targetLang || 'zh-CN';
  elements.settingTheme.value = settings.theme || 'system';
  elements.settingTargetLang.value = settings.targetLang || 'zh-CN';
  elements.settingShortcuts.checked = settings.enableShortcuts !== false;
  elements.settingCache.checked = settings.cacheEnabled !== false;
}

function applyTheme(theme) {
  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

// ============================================================================
// Event Listeners
// ============================================================================

function setupEventListeners() {
  // Navigation
  elements.btnHistory.addEventListener('click', () => showView('history'));
  elements.btnSettings.addEventListener('click', () => showView('settings'));
  
  document.querySelectorAll('.back-btn').forEach(btn => {
    btn.addEventListener('click', () => showView('main'));
  });
  
  // Language selector
  elements.btnSwap.addEventListener('click', swapLanguages);
  elements.sourceLang.addEventListener('change', saveLanguagePreference);
  elements.targetLang.addEventListener('change', saveLanguagePreference);
  
  // Input
  elements.sourceText.addEventListener('input', updateCharCount);
  elements.btnClear.addEventListener('click', clearInput);
  elements.btnTranslate.addEventListener('click', translate);
  elements.sourceText.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      translate();
    }
  });
  
  // Result
  elements.btnCopy.addEventListener('click', copyResult);
  elements.btnSpeak.addEventListener('click', speakResult);
  
  // Page translation
  elements.btnTranslatePage.addEventListener('click', translatePage);
  
  // History
  elements.historySearch.addEventListener('input', debounce(searchHistory, 300));
  elements.btnClearHistory.addEventListener('click', clearHistory);
  
  // Settings
  elements.settingTheme.addEventListener('change', (e) => {
    updateSetting('theme', e.target.value);
    applyTheme(e.target.value);
  });
  elements.settingTargetLang.addEventListener('change', (e) => {
    updateSetting('targetLang', e.target.value);
    elements.targetLang.value = e.target.value;
  });
  elements.settingShortcuts.addEventListener('change', (e) => {
    updateSetting('enableShortcuts', e.target.checked);
  });
  elements.settingCache.addEventListener('change', (e) => {
    updateSetting('cacheEnabled', e.target.checked);
  });
  elements.btnClearCache.addEventListener('click', clearCache);
  
  // Theme change listener
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentSettings.theme === 'system') {
      applyTheme('system');
    }
  });
}

// ============================================================================
// View Management
// ============================================================================

function showView(viewName) {
  document.querySelectorAll('.view').forEach(view => {
    view.classList.remove('active');
  });
  
  const view = document.getElementById(`${viewName}-view`);
  if (view) {
    view.classList.add('active');
    
    if (viewName === 'history') {
      loadHistory();
    }
  }
}

// ============================================================================
// Translation
// ============================================================================

async function translate() {
  const text = elements.sourceText.value.trim();
  if (!text) {
    showToast('Please enter text to translate', 'error');
    return;
  }
  
  const sourceLang = elements.sourceLang.value;
  const targetLang = elements.targetLang.value;
  
  showLoading(true);
  elements.btnTranslate.disabled = true;
  
  try {
    const result = await sendMessage({
      action: 'translate',
      text,
      sourceLang,
      targetLang
    });
    
    if (result.error) {
      throw new Error(result.error);
    }
    
    displayResult(result);
  } catch (error) {
    showToast(error.message || 'Translation failed', 'error');
    elements.resultSection.classList.add('hidden');
  } finally {
    showLoading(false);
    elements.btnTranslate.disabled = false;
  }
}

function displayResult(result) {
  elements.resultText.textContent = result.translatedText;
  
  const meta = [];
  if (result.detectedLang && result.detectedLang !== 'auto') {
    meta.push(`Detected: ${languages[result.detectedLang] || result.detectedLang}`);
  }
  if (result.fromCache) {
    meta.push('From cache');
  }
  elements.resultMeta.textContent = meta.join(' • ');
  
  elements.resultSection.classList.remove('hidden');
}

async function translatePage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await chrome.tabs.sendMessage(tab.id, { action: 'translatePage' });
      showToast('Page translation started', 'success');
    }
  } catch (error) {
    showToast('Cannot translate this page', 'error');
  }
}

// ============================================================================
// Language Management
// ============================================================================

function swapLanguages() {
  const source = elements.sourceLang.value;
  const target = elements.targetLang.value;
  
  if (source === 'auto') {
    showToast('Cannot swap when source is Auto Detect', 'error');
    return;
  }
  
  elements.sourceLang.value = target;
  elements.targetLang.value = source;
  
  // Also swap text if there's a result
  if (!elements.resultSection.classList.contains('hidden')) {
    const sourceText = elements.sourceText.value;
    elements.sourceText.value = elements.resultText.textContent;
    elements.resultText.textContent = sourceText;
    updateCharCount();
  }
  
  saveLanguagePreference();
}

async function saveLanguagePreference() {
  await updateSetting('sourceLang', elements.sourceLang.value);
  await updateSetting('targetLang', elements.targetLang.value);
}

// ============================================================================
// History
// ============================================================================

async function loadHistory() {
  try {
    const history = await sendMessage({ action: 'getHistory' });
    renderHistory(history);
  } catch (error) {
    console.error('Load history error:', error);
  }
}

function renderHistory(history) {
  if (!history || history.length === 0) {
    elements.historyList.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
        <p>No translation history yet</p>
      </div>
    `;
    return;
  }
  
  elements.historyList.innerHTML = history.map((item, index) => `
    <div class="history-item" data-index="${index}">
      <div class="history-source">${escapeHtml(item.sourceText)}</div>
      <div class="history-result">${escapeHtml(item.translatedText)}</div>
      <div class="history-meta">
        <span>${languages[item.sourceLang] || item.sourceLang} → ${languages[item.targetLang] || item.targetLang}</span>
        <span>${formatDate(item.timestamp)}</span>
      </div>
    </div>
  `).join('');
  
  // Add click handlers
  elements.historyList.querySelectorAll('.history-item').forEach(item => {
    item.addEventListener('click', () => {
      const index = parseInt(item.dataset.index);
      const entry = history[index];
      if (entry) {
        elements.sourceText.value = entry.sourceText;
        elements.sourceLang.value = entry.sourceLang === 'auto' ? 'auto' : entry.sourceLang;
        elements.targetLang.value = entry.targetLang;
        updateCharCount();
        displayResult({
          translatedText: entry.translatedText,
          detectedLang: entry.sourceLang
        });
        showView('main');
      }
    });
  });
}

async function searchHistory() {
  const query = elements.historySearch.value.trim();
  
  try {
    let history;
    if (query) {
      history = await sendMessage({ action: 'searchHistory', query });
    } else {
      history = await sendMessage({ action: 'getHistory' });
    }
    renderHistory(history);
  } catch (error) {
    console.error('Search history error:', error);
  }
}

async function clearHistory() {
  if (!confirm('Are you sure you want to clear all history?')) {
    return;
  }
  
  try {
    await sendMessage({ action: 'clearHistory' });
    loadHistory();
    showToast('History cleared', 'success');
  } catch (error) {
    showToast('Failed to clear history', 'error');
  }
}

// ============================================================================
// Settings
// ============================================================================

async function updateSetting(key, value) {
  try {
    currentSettings[key] = value;
    await sendMessage({ action: 'saveSettings', settings: { [key]: value } });
  } catch (error) {
    console.error('Update setting error:', error);
  }
}

async function clearCache() {
  try {
    await sendMessage({ action: 'clearCache' });
    showToast('Cache cleared', 'success');
  } catch (error) {
    showToast('Failed to clear cache', 'error');
  }
}

// ============================================================================
// UI Helpers
// ============================================================================

function updateCharCount() {
  const count = elements.sourceText.value.length;
  elements.charCount.textContent = `${count} / 5000`;
  
  if (count > 5000) {
    elements.charCount.style.color = 'var(--error)';
    elements.btnTranslate.disabled = true;
  } else {
    elements.charCount.style.color = '';
    elements.btnTranslate.disabled = false;
  }
}

function clearInput() {
  elements.sourceText.value = '';
  elements.resultSection.classList.add('hidden');
  updateCharCount();
  elements.sourceText.focus();
}

async function copyResult() {
  const text = elements.resultText.textContent;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied to clipboard', 'success');
  } catch (error) {
    showToast('Failed to copy', 'error');
  }
}

function speakResult() {
  const text = elements.resultText.textContent;
  const lang = elements.targetLang.value;
  
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  speechSynthesis.speak(utterance);
}

function showLoading(show) {
  if (show) {
    elements.loadingOverlay.classList.remove('hidden');
  } else {
    elements.loadingOverlay.classList.add('hidden');
  }
}

function showToast(message, type = 'info') {
  elements.toast.textContent = message;
  elements.toast.className = `toast ${type}`;
  elements.toast.classList.remove('hidden');
  
  requestAnimationFrame(() => {
    elements.toast.classList.add('visible');
  });
  
  setTimeout(() => {
    elements.toast.classList.remove('visible');
    setTimeout(() => {
      elements.toast.classList.add('hidden');
    }, 300);
  }, 3000);
}

// ============================================================================
// Utility Functions
// ============================================================================

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  
  return date.toLocaleDateString();
}

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}
