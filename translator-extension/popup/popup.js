/**
 * Smart Translator - Popup Script
 * MVVM 架构：ViewModel 层
 * 历史/设置模块按需懒加载（动态 import）
 */

// ============================================================================
// ViewModel - 视图模型
// ============================================================================

class TranslatorViewModel {
  constructor() {
    this.state = {
      sourceText: '',
      translatedText: '',
      sourceLang: 'auto',
      targetLang: 'zh-CN',
      isTranslating: false,
      currentView: 'main',
      theme: 'system',
      settings: {},
      languages: {},
      history: [],
      historyFilter: 'all',
      historySearch: ''
    };
    
    this.listeners = new Map();
    this.elements = {};
    // 懒加载标记
    this._historyModuleLoaded = false;
    this._settingsModuleLoaded = false;
  }

  // 状态管理
  setState(updates) {
    const oldState = { ...this.state };
    this.state = { ...this.state, ...updates };
    
    Object.keys(updates).forEach(key => {
      if (oldState[key] !== this.state[key]) {
        this.notify(key, this.state[key], oldState[key]);
      }
    });
  }

  subscribe(key, callback) {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key).add(callback);
    return () => this.listeners.get(key)?.delete(callback);
  }

  notify(key, newValue, oldValue) {
    this.listeners.get(key)?.forEach(cb => cb(newValue, oldValue));
  }

  // 初始化
  async init() {
    const initStart = performance.now();

    this.cacheElements();
    await this.loadData();
    this.bindEvents();
    this.applyTheme(this.state.settings.theme || 'system');
    await this.checkSelectedText();

    // 性能埋点：首屏渲染耗时
    const renderTime = Math.round(performance.now() - initStart);
    try {
      await chrome.runtime.sendMessage({
        action: 'translate', // 借用 translate 通道不合适，用独立通道
      }).catch(() => {});
    } catch {}
    // 记录到 console 供手动验证
    console.log(`[Perf] Popup 首屏渲染: ${renderTime}ms`);
  }

  cacheElements() {
    this.elements = {
      mainView: document.getElementById('main-view'),
      historyView: document.getElementById('history-view'),
      settingsView: document.getElementById('settings-view'),
      btnHistory: document.getElementById('btn-history'),
      btnSettings: document.getElementById('btn-settings'),
      sourceLang: document.getElementById('source-lang'),
      targetLang: document.getElementById('target-lang'),
      btnSwap: document.getElementById('btn-swap'),
      sourceText: document.getElementById('source-text'),
      charCount: document.getElementById('char-count'),
      btnClear: document.getElementById('btn-clear'),
      btnTranslate: document.getElementById('btn-translate'),
      resultSection: document.getElementById('result-section'),
      resultText: document.getElementById('result-text'),
      resultMeta: document.getElementById('result-meta'),
      btnCopy: document.getElementById('btn-copy'),
      btnSpeak: document.getElementById('btn-speak'),
      btnTranslatePage: document.getElementById('btn-translate-page'),
      historySearch: document.getElementById('history-search'),
      historyList: document.getElementById('history-list'),
      btnClearHistory: document.getElementById('btn-clear-history'),
      settingTheme: document.getElementById('setting-theme'),
      settingTargetLang: document.getElementById('setting-target-lang'),
      settingShortcuts: document.getElementById('setting-shortcuts'),
      settingCache: document.getElementById('setting-cache'),
      settingDebug: document.getElementById('setting-debug'),
      settingOneClick: document.getElementById('setting-one-click'),
      btnClearCache: document.getElementById('btn-clear-cache'),
      loadingOverlay: document.getElementById('loading-overlay'),
      toast: document.getElementById('toast')
    };
  }

  async loadData() {
    try {
      const [languages, settings] = await Promise.all([
        this.sendMessage({ action: 'getLanguages' }),
        this.sendMessage({ action: 'getSettings' })
      ]);
      
      this.setState({ languages, settings });
      this.populateLanguageSelects();
      this.applySettings(settings);
      
      // 同步一键翻译设置
      if (settings.oneClickPageTranslate) {
        await chrome.action.setPopup({ popup: '' });
      } else {
        await chrome.action.setPopup({ popup: 'popup/popup.html' });
      }
    } catch (error) {
      console.error('加载数据失败:', error);
      this.showToast('加载失败，请重试', 'error');
    }
  }

  populateLanguageSelects() {
    const { languages } = this.state;
    
    const sourceOptions = Object.entries(languages)
      .map(([code, name]) => `<option value="${code}">${name}</option>`)
      .join('');
    
    const targetOptions = Object.entries(languages)
      .filter(([code]) => code !== 'auto')
      .map(([code, name]) => `<option value="${code}">${name}</option>`)
      .join('');
    
    this.elements.sourceLang.innerHTML = sourceOptions;
    this.elements.targetLang.innerHTML = targetOptions;
    this.elements.settingTargetLang.innerHTML = targetOptions;
  }

  applySettings(settings) {
    this.elements.sourceLang.value = settings.sourceLang || 'auto';
    this.elements.targetLang.value = settings.targetLang || 'zh-CN';
    this.elements.settingTheme.value = settings.theme || 'system';
    this.elements.settingTargetLang.value = settings.targetLang || 'zh-CN';
    this.elements.settingShortcuts.checked = settings.enableShortcuts !== false;
    this.elements.settingCache.checked = settings.cacheEnabled !== false;
    this.elements.settingDebug.checked = settings.debugMode || false;
    this.elements.settingOneClick.checked = settings.oneClickPageTranslate || false;
    
    this.setState({
      sourceLang: settings.sourceLang || 'auto',
      targetLang: settings.targetLang || 'zh-CN',
      theme: settings.theme || 'system'
    });
  }

  applyTheme(theme) {
    let actualTheme = theme;
    if (theme === 'system') {
      actualTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', actualTheme);
  }

  async checkSelectedText() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
        const result = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => window.getSelection().toString()
        });
        if (result[0]?.result) {
          const text = result[0].result.trim();
          this.elements.sourceText.value = text.substring(0, 10000);
          this.updateCharCount();
        }
      }
    } catch (e) {
      console.log('无法获取选中文本:', e.message);
    }
  }

  // ============================================================================
  // 懒加载模块
  // ============================================================================

  async _ensureHistoryModule() {
    if (!this._historyModuleLoaded) {
      const { initHistoryModule } = await import('./modules/history.js');
      initHistoryModule(this);
    }
  }

  async _ensureSettingsModule() {
    if (!this._settingsModuleLoaded) {
      const { initSettingsModule } = await import('./modules/settings.js');
      initSettingsModule(this);
    }
  }

  // 事件绑定（仅绑定核心事件，历史/设置事件在模块加载时绑定）
  bindEvents() {
    // 导航 - 打开弹窗
    this.elements.btnHistory.addEventListener('click', () => this.openModal('history'));
    this.elements.btnSettings.addEventListener('click', () => this.openModal('settings'));
    
    // 关闭弹窗
    document.querySelectorAll('.modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => this.closeAllModals());
    });

    // 点击遮罩关闭弹窗
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) this.closeAllModals();
      });
    });

    // ESC 关闭弹窗
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeAllModals();
    });

    // 语言选择
    this.elements.btnSwap.addEventListener('click', () => this.swapLanguages());
    this.elements.sourceLang.addEventListener('change', () => this.saveLanguagePreference());
    this.elements.targetLang.addEventListener('change', () => this.saveLanguagePreference());

    // 输入
    this.elements.sourceText.addEventListener('input', () => this.updateCharCount());
    this.elements.btnClear.addEventListener('click', () => this.clearInput());
    this.elements.btnTranslate.addEventListener('click', () => this.translate());
    this.elements.sourceText.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        this.translate();
      }
    });

    // 结果
    this.elements.btnCopy.addEventListener('click', () => this.copyResult());
    this.elements.btnSpeak.addEventListener('click', () => this.speakResult());

    // 整页翻译
    this.elements.btnTranslatePage.addEventListener('click', () => this.translatePage());

    // 主题变化监听
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (this.state.settings.theme === 'system') {
        this.applyTheme('system');
      }
    });
  }

  // 弹窗管理
  async openModal(name) {
    const modal = document.getElementById(`${name}-modal`);
    if (modal) {
      modal.classList.add('active');
      this.setState({ currentView: name });

      if (name === 'history') {
        await this._ensureHistoryModule();
        this.loadHistory();
      } else if (name === 'settings') {
        await this._ensureSettingsModule();
        if (this.loadDebugStats) {
          this.loadDebugStats();
        }
      }
    }
  }

  closeAllModals() {
    document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
    this.setState({ currentView: 'main' });
  }

  // 翻译功能
  async translate() {
    const text = this.elements.sourceText.value.trim();
    if (!text) {
      this.showToast('请输入要翻译的文本', 'error');
      return;
    }

    if (text.length > 10000) {
      this.showToast(`文本超出限制，最多 10000 字符，当前 ${text.length} 字符`, 'error');
      return;
    }

    const sourceLang = this.elements.sourceLang.value;
    const targetLang = this.elements.targetLang.value;

    this.elements.btnTranslate.disabled = true;
    this.elements.resultSection.classList.remove('hidden');
    this.elements.resultText.innerHTML = `
      <div class="loading-result">
        <div class="loader-small"></div>
        <span>正在翻译${text.length > 500 ? '（长文本分段处理中...）' : '...'}</span>
      </div>
    `;
    this.elements.resultMeta.textContent = text.length > 500 ? `共 ${text.length} 字符，预计需要 ${Math.ceil(text.length / 500) * 2} 秒` : '';
    
    this.elements.btnTranslate.innerHTML = `
      <svg class="spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 12a9 9 0 11-6.219-8.56"/>
      </svg>
      <span>翻译中...</span>
    `;

    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const translateStart = performance.now();

    try {
      const result = await this.sendMessage({
        action: 'translate',
        text,
        sourceLang,
        targetLang
      });

      if (result.error) {
        throw new Error(result.error);
      }

      const elapsed = Math.round(performance.now() - translateStart);
      this.displayResult(result);
      this.showToast(`翻译完成 (${elapsed}ms)`, 'success');
    } catch (error) {
      this.showToast(error.message || '翻译失败', 'error');
      this.elements.resultText.innerHTML = `<span class="error-text">${this.escapeHtml(error.message || '翻译失败')}</span>`;
      this.elements.resultMeta.textContent = '';
    } finally {
      this.elements.btnTranslate.disabled = false;
      this.elements.btnTranslate.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"/>
        </svg>
        <span>翻译</span>
      `;
    }
  }

  displayResult(result) {
    this.elements.resultText.textContent = result.translatedText;
    this.setState({ translatedText: result.translatedText });

    const meta = [];
    if (result.detectedLang) {
      const sourceLangName = this.state.languages[result.detectedLang] || result.detectedLang;
      const targetLangName = this.state.languages[result.targetLang] || result.targetLang;
      meta.push(`${sourceLangName} → ${targetLangName}`);
    }
    if (result.fromCache) {
      meta.push('来自缓存');
    }
    this.elements.resultMeta.textContent = meta.join(' • ');

    this.elements.resultSection.classList.remove('hidden');
  }

  async translatePage() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        const targetLang = this.elements.targetLang.value;
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content/content.js']
          });
          await chrome.scripting.insertCSS({
            target: { tabId: tab.id },
            files: ['content/content.css']
          });
        } catch (e) {
          // 可能已经注入或页面不支持
        }
        await chrome.tabs.sendMessage(tab.id, {
          action: 'translatePage',
          targetLang
        });
        this.showToast('整页翻译已开始', 'success');
        setTimeout(() => window.close(), 500);
      }
    } catch (error) {
      this.showToast('无法翻译此页面', 'error');
    }
  }

  // 语言管理
  swapLanguages() {
    const source = this.elements.sourceLang.value;
    const target = this.elements.targetLang.value;

    if (source === 'auto') {
      this.showToast('源语言为自动检测时无法交换', 'error');
      return;
    }

    this.elements.sourceLang.value = target;
    this.elements.targetLang.value = source;

    if (!this.elements.resultSection.classList.contains('hidden')) {
      const sourceText = this.elements.sourceText.value;
      this.elements.sourceText.value = this.elements.resultText.textContent;
      this.elements.resultText.textContent = sourceText;
      this.updateCharCount();
    }

    this.saveLanguagePreference();
  }

  async saveLanguagePreference() {
    // 设置模块可能未加载，直接发消息
    try {
      await this.sendMessage({ action: 'saveSettings', settings: {
        sourceLang: this.elements.sourceLang.value,
        targetLang: this.elements.targetLang.value
      }});
    } catch (e) {
      console.error('保存语言偏好失败:', e);
    }
  }

  // UI 辅助
  updateCharCount() {
    const count = this.elements.sourceText.value.length;
    const maxLength = 10000;
    
    if (count > maxLength) {
      this.elements.charCount.style.color = 'var(--error)';
      this.elements.charCount.textContent = `${count} / ${maxLength} (超出限制)`;
      this.elements.btnTranslate.disabled = true;
    } else if (count > maxLength * 0.8) {
      this.elements.charCount.style.color = 'var(--warning)';
      this.elements.charCount.textContent = `${count} / ${maxLength}`;
      this.elements.btnTranslate.disabled = false;
    } else {
      this.elements.charCount.style.color = '';
      this.elements.charCount.textContent = `${count} / ${maxLength}`;
      this.elements.btnTranslate.disabled = false;
    }
  }

  clearInput() {
    this.elements.sourceText.value = '';
    this.elements.resultSection.classList.add('hidden');
    this.updateCharCount();
    this.elements.sourceText.focus();
  }

  async copyResult() {
    const text = this.elements.resultText.textContent;
    try {
      await navigator.clipboard.writeText(text);
      this.showToast('已复制到剪贴板', 'success');
    } catch (error) {
      this.showToast('复制失败', 'error');
    }
  }

  speakResult() {
    const text = this.elements.resultText.textContent;
    const lang = this.elements.targetLang.value;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    speechSynthesis.speak(utterance);
  }

  showLoading(show) {
    if (show) {
      this.elements.loadingOverlay.classList.remove('hidden');
    } else {
      this.elements.loadingOverlay.classList.add('hidden');
    }
  }

  showToast(message, type = 'info') {
    this.elements.toast.textContent = message;
    this.elements.toast.className = `toast ${type}`;
    this.elements.toast.classList.remove('hidden');

    requestAnimationFrame(() => {
      this.elements.toast.classList.add('visible');
    });

    setTimeout(() => {
      this.elements.toast.classList.remove('visible');
      setTimeout(() => {
        this.elements.toast.classList.add('hidden');
      }, 300);
    }, 3000);
  }

  // 工具方法
  sendMessage(message) {
    return chrome.runtime.sendMessage(message);
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  formatDate(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;

    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;

    if (diff < minute) return '刚刚';
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
    if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
    if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;

    return new Date(timestamp).toLocaleDateString('zh-CN');
  }

  debounce(func, wait) {
    let timeout;
    return (...args) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }
}

// ============================================================================
// 初始化
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  const vm = new TranslatorViewModel();
  vm.init();
});
