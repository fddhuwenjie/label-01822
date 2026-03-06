/**
 * Smart Translator - Content Script
 * 处理文本选择、悬浮弹窗、整页翻译
 */

(() => {
  // 防止重复注入
  if (window.__smartTranslatorInjected) return;
  window.__smartTranslatorInjected = true;

  // ============================================================================
  // 常量
  // ============================================================================

  const POPUP_ID = 'smart-translator-popup';
  const PAGE_INDICATOR_ID = 'stp-page-indicator';
  const LANG_SWITCHER_ID = 'stp-lang-switcher';
  const TRANSLATED_CLASS = 'smart-translator-translated';
  const ORIGINAL_ATTR = 'data-stp-original';

  // ============================================================================
  // 状态
  // ============================================================================

  let currentPopup = null;
  let isPageTranslated = false;
  let originalContent = new Map();
  let currentTargetLang = 'zh-CN';
  let isDragging = false;
  let dragOffset = { x: 0, y: 0 };
  
  // 缓存语言列表
  let cachedLanguages = null;
  
  // 预加载语言列表
  (async () => {
    try {
      cachedLanguages = await chrome.runtime.sendMessage({ action: 'getLanguages' });
    } catch (e) {
      console.log('预加载语言列表失败');
    }
  })();

  // ============================================================================
  // 工具函数
  // ============================================================================

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  async function getSettings() {
    try {
      return await chrome.runtime.sendMessage({ action: 'getSettings' });
    } catch {
      return { targetLang: 'zh-CN' };
    }
  }

  async function getTargetLanguage() {
    const settings = await getSettings();
    return settings.targetLang || 'zh-CN';
  }

  async function translate(text, sourceLang = 'auto', targetLang = null) {
    // 检查文本长度
    if (text.length > 10000) {
      throw new Error(`文本超出限制，最多 10000 字符`);
    }
    
    // 如果没有指定目标语言，从设置获取
    if (!targetLang) {
      const settings = await getSettings();
      targetLang = settings.targetLang || 'zh-CN';
    }
    
    return chrome.runtime.sendMessage({
      action: 'translate',
      text,
      sourceLang,
      targetLang
    });
  }

  // ============================================================================
  // 弹窗管理（旧版 - 用于消息触发）
  // ============================================================================

  async function createPopup(data, position) {
    // 使用新的弹窗流程
    removePopup();
    const popup = createLoadingPopup(data.sourceText, position);
    updatePopupWithResult(data);
    return popup;
  }

  function removePopup() {
    if (currentPopup) {
      const popupToRemove = currentPopup;
      currentPopup = null;
      if (popupToRemove._cleanup) {
        popupToRemove._cleanup();
      }
      popupToRemove.remove();
    }
  }

  // ============================================================================
  // 选中文本翻译
  // ============================================================================

  function translateSelection() {
    const selection = window.getSelection();
    const selectedText = selection.toString().trim();

    if (!selectedText) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const position = {
      x: rect.left + window.scrollX,
      y: rect.bottom + window.scrollY
    };

    // 1. 先清除旧弹窗
    removePopup();
    
    // 2. 立即创建并显示新弹窗
    const popup = createLoadingPopup(selectedText, position);
    
    // 3. 异步执行翻译
    doTranslate(selectedText, popup);
  }
  
  // 创建带 loading 的弹窗
  function createLoadingPopup(sourceText, position) {
    const popup = document.createElement('div');
    popup.id = POPUP_ID;
    popup.className = 'stp-popup stp-visible';
    
    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    popup.setAttribute('data-theme', isDark ? 'dark' : 'light');

    const defaultLangs = {
      'zh-CN': '简体中文', 'zh-TW': '繁體中文', 'en': 'English',
      'ja': '日本語', 'ko': '한국어', 'fr': 'Français',
      'de': 'Deutsch', 'es': 'Español', 'pt': 'Português',
      'ru': 'Русский', 'ar': 'العربية', 'it': 'Italiano',
      'th': 'ไทย', 'vi': 'Tiếng Việt'
    };
    
    const languages = cachedLanguages || defaultLangs;
    const defaultTargetLang = currentTargetLang || 'zh-CN';
    
    const langOptions = Object.entries(languages)
      .filter(([code]) => code !== 'auto')
      .map(([code, name]) => `<option value="${code}" ${code === defaultTargetLang ? 'selected' : ''}>${name}</option>`)
      .join('');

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
          <button class="stp-btn stp-btn-maximize" title="最大化">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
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
            <span class="stp-lang-badge stp-detecting">检测中</span>
            原文
          </div>
          <div class="stp-text stp-source-text">${escapeHtml(sourceText)}</div>
        </div>
        <div class="stp-divider">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 5v14M19 12l-7 7-7-7"/>
          </svg>
        </div>
        <div class="stp-section stp-result">
          <div class="stp-label">
            <span class="stp-lang-select-wrapper">
              <select class="stp-lang-select" title="选择目标语言">${langOptions}</select>
            </span>
            译文
          </div>
          <div class="stp-text stp-translated stp-loading-text">
            <div class="stp-inline-loader"></div>
            <span>正在翻译...</span>
          </div>
        </div>
      </div>
      <div class="stp-footer">
        <button class="stp-btn stp-btn-copy" title="复制译文" disabled>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
          </svg>
          <span>复制</span>
        </button>
        <span class="stp-status-badge">翻译中...</span>
      </div>
    `;

    // 定位
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const popupWidth = 360;
    const popupHeight = 320;

    let left = position.x;
    let top = position.y + 10;

    if (left + popupWidth > viewportWidth) {
      left = viewportWidth - popupWidth - 20;
    }
    if (top + popupHeight > viewportHeight) {
      top = position.y - popupHeight - 10;
    }
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;

    // 立即添加到页面
    document.body.appendChild(popup);
    currentPopup = popup;

    // 存储原文
    popup._sourceText = sourceText;
    popup._translatedText = '';

    setupBasicPopupEvents(popup);

    return popup;
  }
  
  // 异步执行翻译
  async function doTranslate(text, popup) {
    try {
      const response = await translate(text);

      // 检查弹窗是否还存在
      if (!currentPopup || currentPopup !== popup) return;

      if (response.error) {
        updatePopupWithError(response.error);
      } else {
        updatePopupWithResult(response);
      }
    } catch (error) {
      if (currentPopup === popup) {
        updatePopupWithError(error.message || '翻译失败');
      }
    }
  }

  // 更新弹窗显示翻译结果
  function updatePopupWithResult(data) {
    if (!currentPopup) return;

    const sourceBadge = currentPopup.querySelector('.stp-lang-badge');
    const translatedDiv = currentPopup.querySelector('.stp-translated');
    const langSelect = currentPopup.querySelector('.stp-lang-select');
    const copyBtn = currentPopup.querySelector('.stp-btn-copy');
    const statusBadge = currentPopup.querySelector('.stp-status-badge');

    // 更新源语言标签
    if (sourceBadge) {
      sourceBadge.textContent = data.detectedLang || 'auto';
      sourceBadge.classList.remove('stp-detecting');
    }

    // 更新翻译结果
    if (translatedDiv) {
      translatedDiv.classList.remove('stp-loading-text');
      translatedDiv.textContent = data.translatedText;
    }

    // 更新语言选择器
    if (langSelect && data.targetLang) {
      langSelect.value = data.targetLang;
    }

    // 启用复制按钮
    if (copyBtn) {
      copyBtn.disabled = false;
    }

    // 更新状态
    if (statusBadge) {
      if (data.fromCache) {
        statusBadge.textContent = '来自缓存';
        statusBadge.classList.add('stp-cache-badge');
      } else {
        statusBadge.textContent = '翻译完成';
        statusBadge.classList.add('stp-success-badge');
        setTimeout(() => {
          if (statusBadge.parentNode) {
            statusBadge.remove();
          }
        }, 2000);
      }
    }

    // 存储翻译结果
    currentPopup._translatedText = data.translatedText;
    currentPopup._data = data;

    // 绑定语言切换事件
    setupLangSelectEvent(currentPopup);
  }

  // 更新弹窗显示错误
  function updatePopupWithError(errorMessage) {
    if (!currentPopup) return;

    const translatedDiv = currentPopup.querySelector('.stp-translated');
    const statusBadge = currentPopup.querySelector('.stp-status-badge');
    const sourceBadge = currentPopup.querySelector('.stp-lang-badge');

    // 友好的错误提示
    let friendlyMessage = errorMessage;
    if (errorMessage.includes('429')) {
      friendlyMessage = '请求太频繁，请稍后再试';
    } else if (errorMessage.includes('10000') || errorMessage.includes('限制')) {
      friendlyMessage = '文本过长，请选择较短的内容';
    } else if (errorMessage.includes('network') || errorMessage.includes('Network') || errorMessage.includes('Failed to fetch')) {
      friendlyMessage = '网络连接失败，请检查网络';
    }

    if (sourceBadge) {
      sourceBadge.textContent = '检测失败';
      sourceBadge.classList.remove('stp-detecting');
    }

    if (translatedDiv) {
      translatedDiv.classList.remove('stp-loading-text');
      translatedDiv.classList.add('stp-error-text');
      translatedDiv.textContent = friendlyMessage;
    }

    if (statusBadge) {
      statusBadge.textContent = '翻译失败';
      statusBadge.classList.add('stp-error-badge');
    }
  }

  // 基础弹窗事件（拖拽、关闭等）
  function setupBasicPopupEvents(popup) {
    const header = popup.querySelector('.stp-header');
    const closeBtn = popup.querySelector('.stp-btn-close');
    const minimizeBtn = popup.querySelector('.stp-btn-minimize');
    const maximizeBtn = popup.querySelector('.stp-btn-maximize');
    const copyBtn = popup.querySelector('.stp-btn-copy');

    // 拖拽
    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('.stp-btn')) return;
      isDragging = true;
      const rect = popup.getBoundingClientRect();
      dragOffset.x = e.clientX - rect.left;
      dragOffset.y = e.clientY - rect.top;
      popup.classList.add('stp-dragging');
    });

    const onMouseMove = (e) => {
      if (!isDragging) return;
      popup.style.left = `${Math.max(0, e.clientX - dragOffset.x)}px`;
      popup.style.top = `${Math.max(0, e.clientY - dragOffset.y)}px`;
    };

    const onMouseUp = () => {
      isDragging = false;
      popup.classList.remove('stp-dragging');
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);

    // 关闭
    closeBtn.addEventListener('click', removePopup);

    // 最小化
    minimizeBtn.addEventListener('click', () => {
      popup.classList.toggle('stp-minimized');
      popup.classList.remove('stp-maximized');
    });

    // 最大化
    maximizeBtn.addEventListener('click', () => {
      popup.classList.toggle('stp-maximized');
      popup.classList.remove('stp-minimized');
    });

    // 复制
    copyBtn.addEventListener('click', async () => {
      const text = popup._translatedText;
      if (!text) return;
      
      try {
        await navigator.clipboard.writeText(text);
        const span = copyBtn.querySelector('span');
        span.textContent = '已复制';
        copyBtn.classList.add('stp-copied');
        setTimeout(() => {
          span.textContent = '复制';
          copyBtn.classList.remove('stp-copied');
        }, 2000);
      } catch (error) {
        console.error('复制失败:', error);
      }
    });

    // 点击外部关闭
    const onOutsideClick = (e) => {
      if (currentPopup && !currentPopup.contains(e.target)) {
        removePopup();
        document.removeEventListener('click', onOutsideClick);
      }
    };
    setTimeout(() => document.addEventListener('click', onOutsideClick), 100);

    // ESC 关闭
    const onEscape = (e) => {
      if (e.key === 'Escape') {
        removePopup();
        document.removeEventListener('keydown', onEscape);
      }
    };
    document.addEventListener('keydown', onEscape);

    // 清理函数
    popup._cleanup = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
    };
  }

  // 语言选择事件
  function setupLangSelectEvent(popup) {
    const langSelect = popup.querySelector('.stp-lang-select');
    if (!langSelect || langSelect._bindedChange) return;
    
    langSelect._bindedChange = true;
    langSelect.addEventListener('change', async (e) => {
      const newTargetLang = e.target.value;
      const sourceText = popup._sourceText;
      const translatedDiv = popup.querySelector('.stp-translated');
      const copyBtn = popup.querySelector('.stp-btn-copy');
      
      // 显示加载状态
      translatedDiv.classList.add('stp-loading-text');
      translatedDiv.innerHTML = '<div class="stp-inline-loader"></div><span>正在翻译...</span>';
      copyBtn.disabled = true;
      
      try {
        const response = await translate(sourceText, 'auto', newTargetLang);
        if (response.error) {
          translatedDiv.classList.remove('stp-loading-text');
          translatedDiv.textContent = '翻译失败: ' + response.error;
        } else {
          translatedDiv.classList.remove('stp-loading-text');
          translatedDiv.textContent = response.translatedText;
          popup._translatedText = response.translatedText;
          copyBtn.disabled = false;
        }
      } catch (error) {
        translatedDiv.classList.remove('stp-loading-text');
        translatedDiv.textContent = '翻译失败: ' + error.message;
      }
    });
  }

  // ============================================================================
  // 整页翻译
  // ============================================================================

  // 批量翻译分隔符（使用管道符标记，翻译 API 通常会保留）
  const BATCH_SEPARATOR = '\n\n||||\n\n';

  async function translatePage(targetLang = null) {
    if (!targetLang) {
      targetLang = await getTargetLanguage();
    }
    currentTargetLang = targetLang;

    if (isPageTranslated) {
      restoreOriginalPage();
      return;
    }

    const textNodes = getTextNodes(document.body);
    
    showPageIndicator(true, 0, textNodes.length);
    // 语言切换器在翻译完成后再显示，避免和进度指示器重叠

    let translated = 0;
    // 将文本节点按批次合并，每批总字符数不超过 4500（留余量给分隔符）
    const maxBatchChars = 4500;
    let batchNodes = [];
    let batchTexts = [];
    let batchCharCount = 0;

    const flushBatch = async () => {
      if (batchNodes.length === 0) return;
      const nodesToTranslate = [...batchNodes];
      const textsToTranslate = [...batchTexts];
      batchNodes = [];
      batchTexts = [];
      batchCharCount = 0;

      const combinedText = textsToTranslate.join(BATCH_SEPARATOR);

      try {
        const response = await translate(combinedText, 'auto', targetLang);
        if (!response.error && response.translatedText) {
          const translatedParts = response.translatedText.split('||||');
          // 如果分隔符拆分数量匹配，批量赋值
          if (translatedParts.length >= nodesToTranslate.length) {
            for (let j = 0; j < nodesToTranslate.length; j++) {
              const node = nodesToTranslate[j];
              const originalText = textsToTranslate[j];
              const translatedText = (translatedParts[j] || '').trim();
              if (translatedText) {
                originalContent.set(node, originalText);
                node.textContent = translatedText;
                if (node.parentElement) {
                  node.parentElement.classList.add(TRANSLATED_CLASS);
                  node.parentElement.setAttribute(ORIGINAL_ATTR, originalText);
                }
              }
            }
          } else {
            // 分隔符被破坏，回退到逐个翻译
            for (let j = 0; j < nodesToTranslate.length; j++) {
              try {
                const singleResp = await translate(textsToTranslate[j], 'auto', targetLang);
                if (!singleResp.error && singleResp.translatedText) {
                  const node = nodesToTranslate[j];
                  originalContent.set(node, textsToTranslate[j]);
                  node.textContent = singleResp.translatedText;
                  if (node.parentElement) {
                    node.parentElement.classList.add(TRANSLATED_CLASS);
                    node.parentElement.setAttribute(ORIGINAL_ATTR, textsToTranslate[j]);
                  }
                }
              } catch (e) {
                console.error('单条翻译失败:', e);
              }
            }
          }
        }
      } catch (error) {
        console.error('批量翻译失败:', error);
      }

      translated += nodesToTranslate.length;
      showPageIndicator(true, translated, textNodes.length);
    };

    for (let i = 0; i < textNodes.length; i++) {
      const node = textNodes[i];
      const text = node.textContent.trim();
      if (text.length < 2 || text.length > 5000) continue;

      // 如果加入当前文本会超出批次限制，先刷新当前批次
      if (batchCharCount + text.length + BATCH_SEPARATOR.length > maxBatchChars && batchNodes.length > 0) {
        await flushBatch();
        // 批次间小延迟避免限流
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      batchNodes.push(node);
      batchTexts.push(text);
      batchCharCount += text.length + BATCH_SEPARATOR.length;
    }

    // 刷新最后一批
    await flushBatch();

    isPageTranslated = true;
    showPageIndicator(false);
    showLanguageSwitcher();
    showToast('页面已翻译');
  }

  function restoreOriginalPage() {
    for (const [node, originalText] of originalContent) {
      node.textContent = originalText;
      if (node.parentElement) {
        node.parentElement.classList.remove(TRANSLATED_CLASS);
        node.parentElement.removeAttribute(ORIGINAL_ATTR);
      }
    }
    
    originalContent.clear();
    isPageTranslated = false;
    hideLanguageSwitcher();
    showToast('已恢复原文');
  }

  async function retranslatePageWithLang(newTargetLang) {
    if (!isPageTranslated) return;
    
    currentTargetLang = newTargetLang;
    showToast('正在重新翻译...');
    
    const entries = Array.from(originalContent.entries());
    const maxBatchChars = 4500;
    let batchEntries = [];
    let batchTexts = [];
    let batchCharCount = 0;

    const flushBatch = async () => {
      if (batchEntries.length === 0) return;
      const entriesToProcess = [...batchEntries];
      const textsToProcess = [...batchTexts];
      batchEntries = [];
      batchTexts = [];
      batchCharCount = 0;

      const combinedText = textsToProcess.join(BATCH_SEPARATOR);
      try {
        const response = await translate(combinedText, 'auto', newTargetLang);
        if (!response.error && response.translatedText) {
          const parts = response.translatedText.split('||||');
          if (parts.length >= entriesToProcess.length) {
            for (let j = 0; j < entriesToProcess.length; j++) {
              const [node] = entriesToProcess[j];
              const translatedText = (parts[j] || '').trim();
              if (translatedText) {
                node.textContent = translatedText;
              }
            }
          } else {
            // 回退逐个翻译
            for (let j = 0; j < entriesToProcess.length; j++) {
              try {
                const singleResp = await translate(textsToProcess[j], 'auto', newTargetLang);
                if (!singleResp.error && singleResp.translatedText) {
                  const [node] = entriesToProcess[j];
                  node.textContent = singleResp.translatedText;
                }
              } catch (e) { /* ignore */ }
            }
          }
        }
      } catch (error) {
        console.error('重新翻译失败:', error);
      }
    };

    for (const entry of entries) {
      const [, originalText] = entry;
      if (originalText.length > 5000) continue;

      if (batchCharCount + originalText.length + BATCH_SEPARATOR.length > maxBatchChars && batchEntries.length > 0) {
        await flushBatch();
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      batchEntries.push(entry);
      batchTexts.push(originalText);
      batchCharCount += originalText.length + BATCH_SEPARATOR.length;
    }

    await flushBatch();
    showToast('页面已翻译');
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
          const excludeTags = ['script', 'style', 'noscript', 'iframe', 'textarea', 'input', 'code', 'pre'];
          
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

  // ============================================================================
  // 页面指示器
  // ============================================================================

  function showPageIndicator(show, current = 0, total = 0) {
    let indicator = document.getElementById(PAGE_INDICATOR_ID);
    
    if (show) {
      if (!indicator) {
        indicator = document.createElement('div');
        indicator.id = PAGE_INDICATOR_ID;
        document.body.appendChild(indicator);
      }
      
      const progress = total > 0 ? Math.round(current / total * 100) : 0;
      indicator.innerHTML = `
        <div class="stp-indicator-content">
          <svg class="stp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 11-6.219-8.56"/>
          </svg>
          <span>正在翻译页面... ${progress}%</span>
        </div>
        <div class="stp-progress-bar">
          <div class="stp-progress-fill" style="width: ${progress}%"></div>
        </div>
      `;
    } else {
      indicator?.remove();
    }
  }

  // ============================================================================
  // 语言切换器
  // ============================================================================

  async function showLanguageSwitcher() {
    let switcher = document.getElementById(LANG_SWITCHER_ID);
    
    if (!switcher) {
      const languages = await chrome.runtime.sendMessage({ action: 'getLanguages' });
      
      switcher = document.createElement('div');
      switcher.id = LANG_SWITCHER_ID;
      
      const options = Object.entries(languages)
        .filter(([code]) => code !== 'auto')
        .map(([code, name]) => `<option value="${code}" ${code === currentTargetLang ? 'selected' : ''}>${name}</option>`)
        .join('');
      
      switcher.innerHTML = `
        <div class="stp-switcher-content">
          <span class="stp-switcher-label">目标语言:</span>
          <select class="stp-switcher-select">${options}</select>
          <button class="stp-switcher-restore" title="恢复原文">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/>
              <path d="M3 3v5h5"/>
            </svg>
          </button>
        </div>
      `;
      
      document.body.appendChild(switcher);
      
      // 语言切换事件
      const select = switcher.querySelector('.stp-switcher-select');
      select.addEventListener('change', (e) => {
        retranslatePageWithLang(e.target.value);
      });
      
      // 恢复原文按钮
      const restoreBtn = switcher.querySelector('.stp-switcher-restore');
      restoreBtn.addEventListener('click', restoreOriginalPage);
    }
    
    switcher.classList.add('stp-visible');
  }

  function hideLanguageSwitcher() {
    const switcher = document.getElementById(LANG_SWITCHER_ID);
    switcher?.remove();
  }

  // ============================================================================
  // Toast 提示
  // ============================================================================

  function showToast(message) {
    let toast = document.getElementById('stp-toast');
    
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'stp-toast';
      document.body.appendChild(toast);
    }
    
    toast.textContent = message;
    toast.classList.add('stp-visible');
    
    setTimeout(() => {
      toast.classList.remove('stp-visible');
    }, 3000);
  }

  // ============================================================================
  // 消息处理
  // ============================================================================

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action) {
      case 'showTranslation': {
        const selection = window.getSelection();
        let position = { x: 100, y: 100 };
        
        if (selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          position = {
            x: rect.left + window.scrollX,
            y: rect.bottom + window.scrollY
          };
        }
        
        createPopup(message.data, position);
        sendResponse({ success: true });
        break;
      }

      case 'showError':
        showToast(message.error || '翻译失败');
        sendResponse({ success: true });
        break;

      case 'translateSelection':
        translateSelection();
        sendResponse({ success: true });
        break;

      case 'translatePage':
        // 立即响应确认收到，然后异步执行翻译
        sendResponse({ success: true });
        translatePage(message.targetLang);
        break;

      case 'getPageTranslationStatus':
        sendResponse({ 
          isTranslated: isPageTranslated,
          targetLang: currentTargetLang
        });
        break;

      default:
        sendResponse({ error: 'unknown action' });
    }
    
    return false; // 同步响应，不需要保持消息通道
  });

  // ============================================================================
  // 初始化
  // ============================================================================

  // 双击翻译
  document.addEventListener('dblclick', () => {
    const selection = window.getSelection();
    const selectedText = selection.toString().trim();
    
    if (selectedText && selectedText.length > 1 && selectedText.length < 100) {
      translateSelection();
    }
  });

  console.log('Smart Translator 内容脚本已加载');
})();
