/**
 * i18n - 国际化工具
 */

const i18n = {
  /**
   * 获取本地化消息
   */
  get(key, substitutions = []) {
    try {
      const message = chrome.i18n.getMessage(key, substitutions);
      return message || key;
    } catch {
      return key;
    }
  },

  /**
   * 获取当前语言
   */
  getUILanguage() {
    try {
      return chrome.i18n.getUILanguage();
    } catch {
      return 'zh-CN';
    }
  },

  /**
   * 格式化相对时间
   */
  formatRelativeTime(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;
    
    if (diff < minute) {
      return this.get('justNow');
    } else if (diff < hour) {
      const minutes = Math.floor(diff / minute);
      return this.get('minutesAgo', [minutes.toString()]);
    } else if (diff < day) {
      const hours = Math.floor(diff / hour);
      return this.get('hoursAgo', [hours.toString()]);
    } else if (diff < 7 * day) {
      const days = Math.floor(diff / day);
      return this.get('daysAgo', [days.toString()]);
    } else {
      return new Date(timestamp).toLocaleDateString();
    }
  },

  /**
   * 获取历史分类
   */
  getHistoryCategory(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    const day = 24 * 60 * 60 * 1000;
    
    if (diff < day) return 'today';
    if (diff < 7 * day) return 'week';
    if (diff < 30 * day) return 'month';
    return 'older';
  }
};

export { i18n };
