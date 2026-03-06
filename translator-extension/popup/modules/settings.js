/**
 * Smart Translator - 设置模块（懒加载）
 * 仅在用户首次进入设置视图时加载
 */

/**
 * 将设置功能混入 ViewModel
 * @param {object} vm - TranslatorViewModel 实例
 */
export function initSettingsModule(vm) {
  // 标记已加载
  vm._settingsModuleLoaded = true;

  // 更新单项设置
  vm.updateSetting = async function (key, value) {
    try {
      const settings = { ...this.state.settings, [key]: value };
      this.setState({ settings });
      await this.sendMessage({ action: 'saveSettings', settings: { [key]: value } });
    } catch (error) {
      console.error('更新设置失败:', error);
    }
  };

  // 清除缓存
  vm.clearCache = async function () {
    try {
      await this.sendMessage({ action: 'clearCache' });
      this.showToast('缓存已清除', 'success');
    } catch (error) {
      this.showToast('清除失败', 'error');
    }
  };

  // 加载并显示 API 统计（调试面板）
  vm.loadDebugStats = async function () {
    try {
      const [apiStats, perfMetrics] = await Promise.all([
        this.sendMessage({ action: 'getApiStats' }),
        this.sendMessage({ action: 'getPerfMetrics' })
      ]);

      const statsEl = document.getElementById('debug-stats');
      if (statsEl) {
        const translatePerf = perfMetrics.translateLatency || {};
        statsEl.innerHTML = `
          <div class="debug-stat-row">
            <span>API 请求总数</span><span>${apiStats.totalRequests}</span>
          </div>
          <div class="debug-stat-row">
            <span>失败次数</span><span>${apiStats.failedRequests}</span>
          </div>
          <div class="debug-stat-row">
            <span>错误率</span><span>${apiStats.errorRate}</span>
          </div>
          <div class="debug-stat-row">
            <span>统计窗口</span><span>${apiStats.windowDurationMin} 分钟</span>
          </div>
          ${translatePerf.count ? `
          <div class="debug-stat-row">
            <span>平均翻译耗时</span><span>${translatePerf.avgMs} ms</span>
          </div>
          <div class="debug-stat-row">
            <span>最小 / 最大耗时</span><span>${translatePerf.minMs} / ${translatePerf.maxMs} ms</span>
          </div>
          ` : ''}
        `;
      }
    } catch (e) {
      console.error('加载调试统计失败:', e);
    }
  };

  // 绑定设置相关事件
  vm.elements.settingTheme.addEventListener('change', (e) => {
    vm.updateSetting('theme', e.target.value);
    vm.applyTheme(e.target.value);
  });
  vm.elements.settingTargetLang.addEventListener('change', (e) => {
    vm.updateSetting('targetLang', e.target.value);
    vm.elements.targetLang.value = e.target.value;
  });
  vm.elements.settingShortcuts.addEventListener('change', (e) => {
    vm.updateSetting('enableShortcuts', e.target.checked);
  });
  vm.elements.settingCache.addEventListener('change', (e) => {
    vm.updateSetting('cacheEnabled', e.target.checked);
  });
  vm.elements.settingDebug.addEventListener('change', (e) => {
    vm.updateSetting('debugMode', e.target.checked);
    vm.sendMessage({ action: 'setDebugMode', enabled: e.target.checked });
  });
  vm.elements.settingOneClick.addEventListener('change', async (e) => {
    await vm.updateSetting('oneClickPageTranslate', e.target.checked);
    if (e.target.checked) {
      await chrome.action.setPopup({ popup: '' });
      vm.showToast('已启用一键整页翻译，点击图标将直接翻译', 'success');
    } else {
      await chrome.action.setPopup({ popup: 'popup/popup.html' });
      vm.showToast('已关闭一键整页翻译', 'success');
    }
  });
  vm.elements.btnClearCache.addEventListener('click', () => vm.clearCache());
}
