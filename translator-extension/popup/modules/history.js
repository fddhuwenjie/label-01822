/**
 * Smart Translator - 历史记录模块（懒加载）
 * 仅在用户首次进入历史视图时加载
 */

/**
 * 将历史记录功能混入 ViewModel
 * @param {object} vm - TranslatorViewModel 实例
 */
export function initHistoryModule(vm) {
  // 标记已加载
  vm._historyModuleLoaded = true;

  // 加载历史
  vm.loadHistory = async function () {
    try {
      const { historyFilter } = this.state;
      let history;

      if (historyFilter === 'all') {
        history = await this.sendMessage({ action: 'getHistory' });
      } else {
        history = await this.sendMessage({
          action: 'getHistoryByCategory',
          category: historyFilter
        });
      }

      this.setState({ history });
      this.renderHistory(history);
    } catch (error) {
      console.error('加载历史记录失败:', error);
    }
  };

  // 渲染历史列表
  vm.renderHistory = function (history) {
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

    this.elements.historyList.innerHTML = history
      .map(
        (item, index) => `
      <div class="history-item" data-index="${index}">
        <div class="history-source">${this.escapeHtml(item.sourceText)}</div>
        <div class="history-result">${this.escapeHtml(item.translatedText)}</div>
        <div class="history-meta">
          <span>${this.state.languages[item.sourceLang] || item.sourceLang} → ${this.state.languages[item.targetLang] || item.targetLang}</span>
          <span>${this.formatDate(item.timestamp)}</span>
        </div>
      </div>
    `
      )
      .join('');

    this.elements.historyList.querySelectorAll('.history-item').forEach((item) => {
      item.addEventListener('click', () => {
        const index = parseInt(item.dataset.index);
        const entry = history[index];
        if (entry) {
          this.elements.sourceText.value = entry.sourceText;
          this.elements.sourceLang.value =
            entry.sourceLang === 'auto' ? 'auto' : entry.sourceLang;
          this.elements.targetLang.value = entry.targetLang;
          this.updateCharCount();
          this.displayResult({
            translatedText: entry.translatedText,
            detectedLang: entry.sourceLang
          });
          this.closeAllModals();
        }
      });
    });
  };

  // 搜索历史
  vm.searchHistory = async function () {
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
  };

  // 清除历史
  vm.clearHistory = async function () {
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
  };

  // 绑定历史相关事件
  vm.elements.historySearch.addEventListener(
    'input',
    vm.debounce(() => vm.searchHistory(), 300)
  );
  vm.elements.btnClearHistory.addEventListener('click', () => vm.clearHistory());

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      e.target.classList.add('active');
      vm.setState({ historyFilter: e.target.dataset.filter });
      vm.loadHistory();
    });
  });
}
