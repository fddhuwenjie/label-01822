/**
 * Smart Translator - Content Script
 * Handles text selection, translation popup display, and page translation
 */

// ============================================================================
// Constants
// ============================================================================

const POPUP_ID = 'smart-translator-popup';
const PAGE_TRANSLATION_CLASS = 'smart-translator-translated';
const ORIGINAL_TEXT_ATTR = 'data-original-text';

// ============================================================================
// State Management
// ============================================================================

let currentPopup = null;
let isPageTranslated = false;
let originalPageContent = new Map();
let isDragging = false;
let dragOffset = { x: 0, y: 0 };

// ============================================================================
// Popup Management
// ============================================================================

function createPopup(data, position) {
  removePopup();

  const popup = document.createElement('div');
  popup.id = POPUP_ID;
  popup.className = 'smart-translator-popup';
  
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  popup.setAttribute('data-theme', theme);

  // 语言名称映射
  const langNames = {
    'auto': '自动检测',
    'zh-CN': '简体中文',
    'zh-TW': '繁体中文',
    'en': '英语',
    'ja': '日语',
    'ko': '韩语',
    'fr': '法语',
    'de': '德语',
    'es': '西班牙语',
    'pt': '葡萄牙语',
    'ru': '俄语',
    'ar': '阿拉伯语',
    'it': '意大利语',
    'th': '泰语',
    'vi': '越南语'
  };

  const sourceLangName = langNames[data.sourceLang] || langNames[data.detectedLang] || data.sourceLang;
  const targetLangName = langNames[data.targetLang] || data.targetLang;

  popup.innerHTML = `
    <div class="stp-header">
      <div class="stp-title">
        <svg class="stp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"/>
        </svg>
        <span>智能翻译</span>
      </div>
      <div class="stp-controls">
        <button class="stp-btn stp-btn-minimize" title="最小化">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 12H4"/>
          </svg>
        </button>
        <button class="stp-btn stp-btn-close" title="关闭">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="stp-body">
      <div class="stp-section stp-source">
        <div class="stp-label">
          <span class="stp-lang-badge">${sourceLangName}</span>
          原文
        </div>
        <div class="stp-text">${escapeHtml(data.sourceText)}</div>
      </div>
      <div class="stp-divider">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 5v14M19 12l-7 7-7-7"/>
        </svg>
      </div>
      <div class="stp-section stp-result">
        <div class="stp-label">
          <span class="stp-lang-badge">${targetLangName}</span>
          译文
        </div>
        <div class="stp-text stp-translated">${escapeHtml(data.translatedText)}</div>
      </div>
    </div>
    <div class="stp-footer">
      <button class="stp-btn stp-btn-copy" title="复制译文">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
        </svg>
        <span>复制</span>
      </button>
      ${data.fromCache ? '<span class="stp-cache-badge">缓存</span>' : ''}
    </div>
  `;

  // Position popup - 使用视口坐标（fixed定位）
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const popupWidth = 360;
  const popupHeight = 300;

  // 将页面坐标转换为视口坐标
  let left = position.x - window.scrollX;
  let top = position.y - window.scrollY + 10;

  // Adjust if popup would go off screen
  if (left + popupWidth > viewportWidth) {
    left = viewportWidth - popupWidth - 20;
  }
  if (top + popupHeight > viewportHeight) {
    top = position.y - window.scrollY - popupHeight - 10;
  }
  if (left < 10) left = 10;
  if (top < 10) top = 10;

  popup.style.position = 'fixed';
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;

  document.body.appendChild(popup);
  currentPopup = popup;

  // Add event listeners
  setupPopupEvents(popup, data.translatedText);

  // Animate in
  requestAnimationFrame(() => {
    popup.classList.add('stp-visible');
  });

  return popup;
}

function setupPopupEvents(popup, translatedText) {
  const header = popup.querySelector('.stp-header');
  const closeBtn = popup.querySelector('.stp-btn-close');
  const minimizeBtn = popup.querySelector('.stp-btn-minimize');
  const copyBtn = popup.querySelector('.stp-btn-copy');

  // Dragging
  header.addEventListener('mousedown', (e) => {
    if (e.target.closest('.stp-btn')) return;
    isDragging = true;
    const rect = popup.getBoundingClientRect();
    dragOffset.x = e.clientX - rect.left;
    dragOffset.y = e.clientY - rect.top;
    popup.classList.add('stp-dragging');
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const left = e.clientX - dragOffset.x;
    const top = e.clientY - dragOffset.y;
    popup.style.left = `${Math.max(0, left)}px`;
    popup.style.top = `${Math.max(0, top)}px`;
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
    if (popup) popup.classList.remove('stp-dragging');
  });

  // Close button
  closeBtn.addEventListener('click', removePopup);

  // Minimize button
  minimizeBtn.addEventListener('click', () => {
    popup.classList.toggle('stp-minimized');
  });

  // Copy button
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(translatedText);
      const span = copyBtn.querySelector('span');
      const originalText = span.textContent;
      span.textContent = '已复制!';
      copyBtn.classList.add('stp-copied');
      setTimeout(() => {
        span.textContent = originalText;
        copyBtn.classList.remove('stp-copied');
      }, 2000);
    } catch (error) {
      console.error('Copy failed:', error);
    }
  });

  // Close on outside click
  document.addEventListener('mousedown', handleOutsideClick);
  
  // Close on Escape
  document.addEventListener('keydown', handleEscapeKey);
}

function handleOutsideClick(e) {
  if (currentPopup && !currentPopup.contains(e.target)) {
    removePopup();
  }
}

function handleEscapeKey(e) {
  if (e.key === 'Escape' && currentPopup) {
    removePopup();
  }
}

function removePopup() {
  document.removeEventListener('mousedown', handleOutsideClick);
  document.removeEventListener('keydown', handleEscapeKey);
  
  if (currentPopup) {
    currentPopup.classList.remove('stp-visible');
    const popupToRemove = currentPopup;
    currentPopup = null;
    setTimeout(() => {
      if (popupToRemove && popupToRemove.parentNode) {
        popupToRemove.parentNode.removeChild(popupToRemove);
      }
    }, 200);
  }
}

function showLoadingPopup(position) {
  removePopup();

  const popup = document.createElement('div');
  popup.id = POPUP_ID;
  popup.className = 'smart-translator-popup stp-loading';

  popup.innerHTML = `
    <div class="stp-header">
      <div class="stp-title">
        <svg class="stp-icon stp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12a9 9 0 11-6.219-8.56"/>
        </svg>
        <span>正在翻译...</span>
      </div>
    </div>
    <div class="stp-body stp-loading-body">
      <div class="stp-loader"></div>
      <p class="stp-loading-text">请稍候，正在获取翻译结果</p>
    </div>
  `;

  // 确保位置在可视区域内
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  let left = Math.min(position.x, viewportWidth - 280);
  let top = position.y + 10;
  
  if (left < 10) left = 10;
  if (top > viewportHeight - 150) top = position.y - 150;
  if (top < 10) top = 10;

  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
  popup.style.position = 'fixed';

  document.body.appendChild(popup);
  currentPopup = popup;

  requestAnimationFrame(() => {
    popup.classList.add('stp-visible');
  });
}

function showErrorPopup(message, position) {
  removePopup();

  const popup = document.createElement('div');
  popup.id = POPUP_ID;
  popup.className = 'smart-translator-popup stp-error';

  popup.innerHTML = `
    <div class="stp-header">
      <div class="stp-title">
        <svg class="stp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <path d="M12 8v4M12 16h.01"/>
        </svg>
        <span>翻译出错</span>
      </div>
      <div class="stp-controls">
        <button class="stp-btn stp-btn-close" title="关闭">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="stp-body">
      <div class="stp-error-message">${escapeHtml(message)}</div>
    </div>
  `;

  // 确保位置在可视区域内
  const viewportWidth = window.innerWidth;
  let left = Math.min(position.x, viewportWidth - 320);
  if (left < 10) left = 10;

  popup.style.left = `${left}px`;
  popup.style.top = `${position.y + 10}px`;
  popup.style.position = 'fixed';

  document.body.appendChild(popup);
  currentPopup = popup;

  popup.querySelector('.stp-btn-close').addEventListener('click', removePopup);

  requestAnimationFrame(() => {
    popup.classList.add('stp-visible');
  });

  // Auto close after 5 seconds
  setTimeout(removePopup, 5000);
}

// ============================================================================
// Translation API (直接在 content script 中调用，更快)
// ============================================================================

async function callTranslateAPI(text, targetLang) {
  const sourceLang = detectSourceLanguage(text);
  let tl = targetLang || 'zh-CN';
  
  // 如果源语言和目标语言相同，自动切换
  if (sourceLang === tl || sourceLang.split('-')[0] === tl.split('-')[0]) {
    tl = sourceLang.startsWith('zh') ? 'en' : 'zh-CN';
  }
  
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.substring(0, 500))}&langpair=${sourceLang}|${tl}`;
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  
  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    
    if (!response.ok) throw new Error('网络错误');
    
    const data = await response.json();
    if (data.responseStatus !== 200) {
      throw new Error(data.responseDetails || '翻译失败');
    }
    
    return {
      sourceText: text,
      translatedText: data.responseData.translatedText,
      sourceLang: sourceLang,
      targetLang: tl
    };
  } catch (e) {
    clearTimeout(timeoutId);
    if (e.name === 'AbortError') throw new Error('翻译超时');
    throw e;
  }
}

function detectSourceLanguage(text) {
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh-CN';
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  return 'en';
}

// ============================================================================
// Text Selection Translation
// ============================================================================

async function translateSelection() {
  const selection = window.getSelection();
  const selectedText = selection.toString().trim();

  if (!selectedText) return;

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  const position = {
    x: rect.left + window.scrollX,
    y: rect.bottom + window.scrollY
  };

  showLoadingPopup(position);

  try {
    const result = await callTranslateAPI(selectedText, 'zh-CN');
    createPopup(result, position);
  } catch (error) {
    showErrorPopup(error.message || '翻译失败', position);
  }
}

// ============================================================================
// Page Translation
// ============================================================================

async function translatePage() {
  if (isPageTranslated) {
    restoreOriginalPage();
    return;
  }

  const targetLang = await getTargetLanguage();
  const textNodes = getTextNodes(document.body);
  
  showPageTranslationIndicator(true);

  for (const node of textNodes) {
    const text = node.textContent.trim();
    if (text.length < 2) continue;

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'translate',
        text: text,
        sourceLang: 'auto',
        targetLang: targetLang
      });

      if (!response.error) {
        // Store original text
        originalPageContent.set(node, text);
        
        // Replace with translation
        node.textContent = response.translatedText;
        
        // Mark as translated
        if (node.parentElement) {
          node.parentElement.classList.add(PAGE_TRANSLATION_CLASS);
          node.parentElement.setAttribute(ORIGINAL_TEXT_ATTR, text);
        }
      }
    } catch (error) {
      console.error('Page translation error:', error);
    }
  }

  isPageTranslated = true;
  showPageTranslationIndicator(false);
}

function restoreOriginalPage() {
  for (const [node, originalText] of originalPageContent) {
    node.textContent = originalText;
    if (node.parentElement) {
      node.parentElement.classList.remove(PAGE_TRANSLATION_CLASS);
      node.parentElement.removeAttribute(ORIGINAL_TEXT_ATTR);
    }
  }
  
  originalPageContent.clear();
  isPageTranslated = false;
}

function getTextNodes(element) {
  const textNodes = [];
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        
        const tagName = parent.tagName.toLowerCase();
        const excludeTags = ['script', 'style', 'noscript', 'iframe', 'textarea', 'input'];
        
        if (excludeTags.includes(tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        
        if (node.textContent.trim().length < 2) {
          return NodeFilter.FILTER_REJECT;
        }
        
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  return textNodes;
}

function showPageTranslationIndicator(show) {
  let indicator = document.getElementById('stp-page-indicator');
  
  if (show) {
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'stp-page-indicator';
      indicator.innerHTML = `
        <div class="stp-indicator-content">
          <svg class="stp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 11-6.219-8.56"/>
          </svg>
          <span>Translating page...</span>
        </div>
      `;
      document.body.appendChild(indicator);
    }
  } else {
    if (indicator) {
      indicator.remove();
    }
  }
}

// ============================================================================
// Utility Functions
// ============================================================================

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ============================================================================
// Message Handling
// ============================================================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.action) {
    case 'showLoading':
      const sel = window.getSelection();
      let loadingPos = { x: window.innerWidth / 2 - 100, y: 100 };
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        loadingPos = {
          x: rect.left + window.scrollX,
          y: rect.bottom + window.scrollY
        };
      }
      showLoadingPopup(loadingPos);
      break;

    case 'translateText':
      // 从 background 收到翻译请求，直接在这里翻译
      (async () => {
        const selection = window.getSelection();
        let pos = { x: window.innerWidth / 2 - 150, y: 100 };
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          pos = { x: rect.left, y: rect.bottom + 10 };
        }
        
        showLoadingPopup(pos);
        
        try {
          const result = await callTranslateAPI(message.text, 'zh-CN');
          createPopup(result, pos);
        } catch (error) {
          showErrorPopup(error.message || '翻译失败', pos);
        }
      })();
      break;

    case 'showTranslation':
      const selection2 = window.getSelection();
      let position = { x: 100, y: 100 };
      
      if (selection2 && selection2.rangeCount > 0) {
        const range = selection2.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        position = {
          x: rect.left + window.scrollX,
          y: rect.bottom + window.scrollY
        };
      }
      
      createPopup(message.data, position);
      break;

    case 'showError':
      showErrorPopup(message.error, { x: window.innerWidth / 2 - 150, y: 100 });
      break;

    case 'translateSelection':
      translateSelection();
      break;

    case 'translatePage':
      translatePage();
      break;

    case 'getPageTranslationStatus':
      sendResponse({ isTranslated: isPageTranslated });
      break;
  }
  
  return true;
});

// ============================================================================
// Initialization
// ============================================================================

// Double-click to translate
document.addEventListener('dblclick', (e) => {
  const selection = window.getSelection();
  const selectedText = selection.toString().trim();
  
  if (selectedText && selectedText.length > 1) {
    setTimeout(translateSelection, 100);
  }
});

console.log('Smart Translator content script loaded');
