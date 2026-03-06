/**
 * TranslationCache - 三级缓存策略
 * L1: 内存缓存 (最快，Service Worker 生命周期内有效)
 * L2: chrome.storage.session (会话级，浏览器关闭前有效)
 * L3: chrome.storage.local (持久化，跨会话有效)
 */

import { createLogger } from './logger.js';

const logger = createLogger('Cache');

class TranslationCache {
  constructor(options = {}) {
    this.maxMemorySize = options.maxMemorySize || 500;
    this.maxSessionSize = options.maxSessionSize || 1000;
    this.maxStorageSize = options.maxStorageSize || 2000;
    this.defaultTTL = options.defaultTTL || 24 * 60 * 60 * 1000; // 24小时
    
    // L1: 内存缓存 (Map，最快但 Service Worker 重启后丢失)
    this.memoryCache = new Map();
    
    // 缓存统计
    this.stats = {
      hits: { l1: 0, l2: 0, l3: 0 },
      misses: 0,
      writes: 0
    };
  }

  /**
   * 生成缓存键
   */
  generateKey(text, sourceLang, targetLang) {
    const hash = this._hashText(text);
    return `trans_${sourceLang}_${targetLang}_${hash}`;
  }

  _hashText(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * 获取缓存
   */
  async get(text, sourceLang, targetLang) {
    const key = this.generateKey(text, sourceLang, targetLang);
    const now = Date.now();

    // L1: 检查内存缓存
    if (this.memoryCache.has(key)) {
      const entry = this.memoryCache.get(key);
      if (now - entry.timestamp < this.defaultTTL) {
        this.stats.hits.l1++;
        logger.debug('L1 cache hit', { key });
        return { ...entry.data, cacheLevel: 'L1' };
      }
      this.memoryCache.delete(key);
    }

    // L2: 检查 chrome.storage.session（真正的会话级缓存）
    try {
      const result = await chrome.storage.session.get(key);
      if (result[key]) {
        const entry = result[key];
        if (now - entry.timestamp < this.defaultTTL) {
          this.stats.hits.l2++;
          // 提升到 L1
          this.memoryCache.set(key, entry);
          this._evictMemoryCache();
          logger.debug('L2 session cache hit', { key });
          return { ...entry.data, cacheLevel: 'L2' };
        }
        // 过期，删除
        await chrome.storage.session.remove(key);
      }
    } catch (error) {
      logger.error('L2 session cache read error', error);
    }

    // L3: 检查持久化存储
    try {
      const result = await chrome.storage.local.get(key);
      if (result[key]) {
        const entry = result[key];
        if (now - entry.timestamp < this.defaultTTL) {
          this.stats.hits.l3++;
          // 提升到 L1 和 L2
          this.memoryCache.set(key, entry);
          this._evictMemoryCache();
          try {
            await chrome.storage.session.set({ [key]: entry });
          } catch (e) {
            // session storage 可能有配额限制，忽略
          }
          logger.debug('L3 cache hit', { key });
          return { ...entry.data, cacheLevel: 'L3' };
        }
        // 过期，删除
        await chrome.storage.local.remove(key);
      }
    } catch (error) {
      logger.error('L3 cache read error', error);
    }

    this.stats.misses++;
    logger.debug('Cache miss', { key });
    return null;
  }

  /**
   * 设置缓存
   */
  async set(text, sourceLang, targetLang, translation) {
    const key = this.generateKey(text, sourceLang, targetLang);
    const entry = {
      data: translation,
      timestamp: Date.now()
    };

    // L1: 写入内存缓存
    this.memoryCache.set(key, entry);
    this._evictMemoryCache();

    // L2: 写入 chrome.storage.session（会话级）
    try {
      await chrome.storage.session.set({ [key]: entry });
    } catch (error) {
      logger.error('L2 session cache write error', error);
    }

    // L3: 写入持久化存储
    try {
      await chrome.storage.local.set({ [key]: entry });
      this.stats.writes++;
      logger.debug('Cache write', { key });
    } catch (error) {
      logger.error('L3 cache write error', error);
    }
  }

  /**
   * 内存缓存淘汰 (LRU)
   */
  _evictMemoryCache() {
    if (this.memoryCache.size > this.maxMemorySize) {
      const firstKey = this.memoryCache.keys().next().value;
      this.memoryCache.delete(firstKey);
    }
  }

  /**
   * 清除所有缓存
   */
  async clear() {
    // 清除内存缓存
    this.memoryCache.clear();

    // 清除 session 缓存
    try {
      const sessionItems = await chrome.storage.session.get(null);
      const sessionCacheKeys = Object.keys(sessionItems).filter(key => key.startsWith('trans_'));
      if (sessionCacheKeys.length > 0) {
        await chrome.storage.session.remove(sessionCacheKeys);
      }
    } catch (error) {
      logger.error('Session cache clear error', error);
    }

    // 清除持久化缓存
    try {
      const items = await chrome.storage.local.get(null);
      const cacheKeys = Object.keys(items).filter(key => key.startsWith('trans_'));
      if (cacheKeys.length > 0) {
        await chrome.storage.local.remove(cacheKeys);
      }
      logger.info('Cache cleared', { count: cacheKeys.length });
    } catch (error) {
      logger.error('Cache clear error', error);
    }

    // 重置统计
    this.stats = {
      hits: { l1: 0, l2: 0, l3: 0 },
      misses: 0,
      writes: 0
    };
  }

  /**
   * 获取缓存统计
   */
  getStats() {
    const totalHits = this.stats.hits.l1 + this.stats.hits.l2 + this.stats.hits.l3;
    const total = totalHits + this.stats.misses;
    
    return {
      ...this.stats,
      totalHits,
      total,
      hitRate: total > 0 ? (totalHits / total * 100).toFixed(2) + '%' : '0%',
      memoryCacheSize: this.memoryCache.size
    };
  }

  /**
   * 预热缓存 - 加载常用翻译
   */
  async warmup() {
    try {
      const result = await chrome.storage.local.get('translationHistory');
      const history = result.translationHistory || [];
      
      // 预加载最近 50 条历史到内存和 session
      const recent = history.slice(0, 50);
      for (const item of recent) {
        const key = this.generateKey(item.sourceText, item.sourceLang, item.targetLang);
        const entry = {
          data: {
            sourceText: item.sourceText,
            translatedText: item.translatedText,
            sourceLang: item.sourceLang,
            targetLang: item.targetLang
          },
          timestamp: item.timestamp
        };
        this.memoryCache.set(key, entry);
        try {
          await chrome.storage.session.set({ [key]: entry });
        } catch (e) {
          // 忽略 session 写入错误
        }
      }
      
      logger.info('Cache warmup complete', { count: recent.length });
    } catch (error) {
      logger.error('Cache warmup error', error);
    }
  }
}

// 单例
const translationCache = new TranslationCache();

export { TranslationCache, translationCache };
