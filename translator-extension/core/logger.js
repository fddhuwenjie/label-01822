/**
 * Logger - 系统化日志记录
 * 支持开发模式和错误追踪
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
  }

  async init() {
    try {
      const result = await chrome.storage.local.get('debugMode');
      this.debugMode = result.debugMode || false;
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

  // 性能计时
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
}

// 创建模块日志器
const createLogger = (module) => new Logger(module);

export { Logger, createLogger };
