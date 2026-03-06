/**
 * Logger - 系统化日志记录
 * 支持开发模式、错误追踪、性能埋点、错误率统计
 */

const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
};

class Logger {
  constructor(module = 'App') {
    this.module = module;
    this.debugMode = false;
    this.logs = [];
    this.maxLogs = 1000;

    // ---- 错误率窗口期统计 ----
    this._stats = {
      totalRequests: 0,
      failedRequests: 0,
      windowStart: Date.now()
    };
    this._STATS_WINDOW_MS = 60 * 60 * 1000; // 1 小时窗口
  }

  async init() {
    try {
      const result = await chrome.storage.local.get(['debugMode', 'apiStats']);
      this.debugMode = result.debugMode || false;
      if (result.apiStats) {
        this._stats = result.apiStats;
        // 如果窗口过期，重置
        if (Date.now() - this._stats.windowStart > this._STATS_WINDOW_MS) {
          this._resetStats();
        }
      }
    } catch {
      this.debugMode = false;
    }
  }

  setDebugMode(enabled) {
    this.debugMode = enabled;
    chrome.storage.local.set({ debugMode: enabled });
  }

  _log(level, message, data = null) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      module: this.module,
      message,
      data
    };

    // 存储日志
    this.logs.push(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }

    // 控制台输出
    const prefix = `[${entry.timestamp}] [${this.module}]`;
    
    if (level === 'ERROR') {
      console.error(prefix, message, data || '');
    } else if (level === 'WARN') {
      console.warn(prefix, message, data || '');
    } else if (this.debugMode) {
      if (level === 'DEBUG') {
        console.debug(prefix, message, data || '');
      } else {
        console.log(prefix, message, data || '');
      }
    }

    return entry;
  }

  debug(message, data) {
    return this._log('DEBUG', message, data);
  }

  info(message, data) {
    return this._log('INFO', message, data);
  }

  warn(message, data) {
    return this._log('WARN', message, data);
  }

  error(message, data) {
    const entry = this._log('ERROR', message, data);
    
    // 错误日志持久化
    this._persistError(entry);
    
    return entry;
  }

  async _persistError(entry) {
    try {
      const result = await chrome.storage.local.get('errorLogs');
      const errorLogs = result.errorLogs || [];
      errorLogs.push(entry);
      
      // 保留最近 100 条错误
      if (errorLogs.length > 100) {
        errorLogs.shift();
      }
      
      await chrome.storage.local.set({ errorLogs });
    } catch (e) {
      console.error('Failed to persist error log:', e);
    }
  }

  getLogs(level = null) {
    if (level) {
      return this.logs.filter(log => log.level === level);
    }
    return [...this.logs];
  }

  async getErrorLogs() {
    try {
      const result = await chrome.storage.local.get('errorLogs');
      return result.errorLogs || [];
    } catch {
      return [];
    }
  }

  async clearLogs() {
    this.logs = [];
    await chrome.storage.local.remove('errorLogs');
  }

  // ============================================================================
  // 性能计时
  // ============================================================================

  time(label) {
    if (this.debugMode) {
      console.time(`[${this.module}] ${label}`);
    }
    return Date.now();
  }

  timeEnd(label, startTime) {
    if (this.debugMode) {
      console.timeEnd(`[${this.module}] ${label}`);
    }
    return Date.now() - startTime;
  }

  /**
   * 性能埋点：记录一次操作的耗时并持久化
   * @param {string} metric 指标名称（如 'translateLatency', 'popupRender'）
   * @param {number} durationMs 耗时（毫秒）
   */
  async recordPerf(metric, durationMs) {
    try {
      const key = 'perfMetrics';
      const result = await chrome.storage.local.get(key);
      const metrics = result[key] || {};
      if (!metrics[metric]) {
        metrics[metric] = { count: 0, totalMs: 0, minMs: Infinity, maxMs: 0, lastMs: 0 };
      }
      const m = metrics[metric];
      m.count += 1;
      m.totalMs += durationMs;
      m.lastMs = durationMs;
      if (durationMs < m.minMs) m.minMs = durationMs;
      if (durationMs > m.maxMs) m.maxMs = durationMs;
      await chrome.storage.local.set({ [key]: metrics });
    } catch (e) {
      // 静默失败
    }
  }

  /**
   * 获取性能指标汇总
   */
  async getPerfMetrics() {
    try {
      const result = await chrome.storage.local.get('perfMetrics');
      const metrics = result.perfMetrics || {};
      // 计算平均值
      const summary = {};
      for (const [name, m] of Object.entries(metrics)) {
        summary[name] = {
          count: m.count,
          avgMs: m.count > 0 ? Math.round(m.totalMs / m.count) : 0,
          minMs: m.minMs === Infinity ? 0 : m.minMs,
          maxMs: m.maxMs,
          lastMs: m.lastMs
        };
      }
      return summary;
    } catch {
      return {};
    }
  }

  // ============================================================================
  // API 错误率统计（窗口期）
  // ============================================================================

  /**
   * 记录一次 API 请求（成功或失败）
   * @param {boolean} success 是否成功
   */
  async recordApiCall(success) {
    // 检查窗口是否过期
    if (Date.now() - this._stats.windowStart > this._STATS_WINDOW_MS) {
      this._resetStats();
    }
    this._stats.totalRequests += 1;
    if (!success) {
      this._stats.failedRequests += 1;
    }
    // 异步持久化，不阻塞
    chrome.storage.local.set({ apiStats: { ...this._stats } }).catch(() => {});
  }

  /**
   * 获取当前窗口期的错误率统计
   * @returns {{ totalRequests, failedRequests, errorRate, windowStartISO, windowDurationMin }}
   */
  getApiStats() {
    const total = this._stats.totalRequests;
    const failed = this._stats.failedRequests;
    return {
      totalRequests: total,
      failedRequests: failed,
      errorRate: total > 0 ? (failed / total * 100).toFixed(3) + '%' : '0.000%',
      errorRateNum: total > 0 ? failed / total : 0,
      windowStartISO: new Date(this._stats.windowStart).toISOString(),
      windowDurationMin: Math.round(this._STATS_WINDOW_MS / 60000)
    };
  }

  _resetStats() {
    this._stats = {
      totalRequests: 0,
      failedRequests: 0,
      windowStart: Date.now()
    };
  }
}

// 创建模块日志器
const createLogger = (module) => new Logger(module);

export { Logger, createLogger };
