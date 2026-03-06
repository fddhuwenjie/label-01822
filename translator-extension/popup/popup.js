/**
 * Smart Translator - Popup Script
 * MVVM 架构：ViewModel 层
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
    this.cacheElements();
    await this.loadData();
    this.bindEvents();
    this.applyTheme(this.state.settings.theme || 'system');
    await this.checkSelectedText();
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
          // 限制长度
          this.elements.sourceText.value = text.substring(0, 10000);
          this.updateCharCount();
        }
      }
    } catch (e) {
      // 忽略受限页面的错误
      console.log('无法获取选中文本:', e.message);
    }
  }

  // 事件绑定
  bindEvents() {
    // 导航
    this.elements.btnHistory.addEventListener('click', () => this.showView('history'));
    this.elements.btnSettings.addEventListener('click', () => this.showView('settings'));
    
    document.querySelectorAll('.back-btn').forEach(btn => {
      btn.addEventListener('click', () => this.showView('main'));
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

    // 历史记录
    this.elements.historySearch.addEventListener('input', this.debounce(() => this.searchHistory(), 300));
    this.elements.btnClearHistory.addEventListener('click', () => this.clearHistory());
    
    // 历史分类筛选
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        this.setState({ historyFilter: e.target.dataset.filter });
        this.loadHistory();
      });
    });

    // 设置
    this.elements.settingTheme.addEventListener('change', (e) => {
      this.updateSetting('theme', e.target.value);
      this.applyTheme(e.target.value);
    });
    this.elements.settingTargetLang.addEventListener('change', (e) => {
      this.updateSetting('targetLang', e.target.value);
      this.elements.targetLang.value = e.target.value;
    });
    this.elements.settingShortcuts.addEventListener('change', (e) => {
      this.updateSetting('enableShortcuts', e.target.checked);
    });
    this.elements.settingCache.addEventListener('change', (e) => {
      this.updateSetting('cacheEnabled', e.target.checked);
    });
    this.elements.settingDebug.addEventListener('change', (e) => {
      this.updateSetting('debugMode', e.target.checked);
      this.sendMessage({ action: 'setDebugMode', enabled: e.target.checked });
    });
    this.elements.settingOneClick.addEventListener('change', async (e) => {
      await this.updateSetting('oneClickPageTranslate', e.target.checked);
      // 动态切换 popup
      if (e.target.checked) {
        await chrome.action.setPopup({ popup: '' });
        this.showToast('已启用一键整页翻译，点击图标将直接翻译', 'success');
      } else {
        await chrome.action.setPopup({ popup: 'popup/popup.html' });
        this.showToast('已关闭一键整页翻译', 'success');
      }
    });
    this.elements.btnClearCache.addEventListener('click', () => this.clearCache());

    // 主题变化监听
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (this.state.settings.theme === 'system') {
        this.applyTheme('system');
      }
    });
  }

  // 视图管理
  showView(viewName) {
    document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));
    
    const view = document.getElementById(`${viewName}-view`);
    if (view) {
      view.classList.add('active');
      this.setState({ currentView: viewName });
      
      if (viewName === 'history') {
        this.loadHistory();
      }
    }
  }

  // 翻译功能
  async translate() {
    const text = this.elements.sourceText.value.trim();
    if (!text) {
      this.showToast('请输入要翻译的文本', 'error');
      return;
    }

    // 检查文本长度
    if (text.length > 10000) {
      this.showToast(`文本超出限制，最多 10000 字符，当前 ${text.length} 字符`, 'error');
      return;
    }

    const sourceLang = this.elements.sourceLang.value;
    const targetLang = this.elements.targetLang.value;

    // 立即显示加载状态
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

    // 等待 UI 渲染完成后再开始翻译
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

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

      this.displayResult(result);
      this.showToast('翻译完成', 'success');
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
    // 显示检测到的语言和实际翻译方向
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
        // 直接给 content script 发消息，不经过 service-worker 中转
        // 先确保 content script 已注入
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
          // 可能已经注入或页面不支持，忽略
        }
        await chrome.tabs.sendMessage(tab.id, {
          action: 'translatePage',
          targetLang
        });
        this.showToast('整页翻译已开始', 'success');
        // 关闭 popup 让用户看到页面翻译效果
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
    await this.updateSetting('sourceLang', this.elements.sourceLang.value);
    await this.updateSetting('targetLang', this.elements.targetLang.value);
  }

  // 历史记录
  async loadHistory() {
    try {
      const { historyFilter } = this.state;
      let history;
      
      if (historyFilter === 'all') {
        history = await this.sendMessage({ action: 'getHistory' });
      } else {
        history = await this.sendMessage({ action: 'getHistoryByCategory', category: historyFilter });
      }
      
      this.setState({ history });
      this.renderHistory(history);
    } catch (error) {
      console.error('加载历史记录失败:', error);
    }
  }

  renderHistory(history) {
    if (!history || history.length === 0) {
      this.elements.historyList.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 6 12 12 16 14"/>
          </svg>
          <p>暂无翻译历史</p>
        </div>
      `;
      return;
    }

    this.elements.historyList.innerHTML = history.map((item, index) => `
      <div class="history-item" data-index="${index}">
        <div class="history-source">${this.escapeHtml(item.sourceText)}</div>
        <div class="history-result">${this.escapeHtml(item.translatedText)}</div>
        <div class="history-meta">
          <span>${this.state.languages[item.sourceLang] || item.sourceLang} → ${this.state.languages[item.targetLang] || item.targetLang}</span>
          <span>${this.formatDate(item.timestamp)}</span>
        </div>
      </div>
    `).join('');

    this.elements.historyList.querySelectorAll('.history-item').forEach(item => {
      item.addEventListener('click', () => {
        const index = parseInt(item.dataset.index);
        const entry = history[index];
        if (entry) {
          this.elements.sourceText.value = entry.sourceText;
          this.elements.sourceLang.value = entry.sourceLang === 'auto' ? 'auto' : entry.sourceLang;
          this.elements.targetLang.value = entry.targetLang;
          this.updateCharCount();
          this.displayResult({
            translatedText: entry.translatedText,
            detectedLang: entry.sourceLang
          });
          this.showView('main');
        }
      });
    });
  }

  async searchHistory() {
    const query = this.elements.historySearch.value.trim();
    this.setState({ historySearch: query });

    try {
      let history;
      if (query) {
        history = await this.sendMessage({ action: 'searchHistory', query });
      } else {
        history = await this.sendMessage({ action: 'getHistory' });
      }
      this.renderHistory(history);
    } catch (error) {
      console.error('搜索历史记录失败:', error);
    }
  }

  async clearHistory() {
    if (!confirm('确定要清除所有历史记录吗？')) {
      return;
    }

    try {
      await this.sendMessage({ action: 'clearHistory' });
      this.loadHistory();
      this.showToast('历史记录已清除', 'success');
    } catch (error) {
      this.showToast('清除失败', 'error');
    }
  }

  // 设置
  async updateSetting(key, value) {
    try {
      const settings = { ...this.state.settings, [key]: value };
      this.setState({ settings });
      await this.sendMessage({ action: 'saveSettings', settings: { [key]: value } });
    } catch (error) {
      console.error('更新设置失败:', error);
    }
  }

  async clearCache() {
    try {
      await this.sendMessage({ action: 'clearCache' });
      this.showToast('缓存已清除', 'success');
    } catch (error) {
      this.showToast('清除失败', 'error');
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
