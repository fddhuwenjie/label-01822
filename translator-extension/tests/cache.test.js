/**
 * 单元测试 - 缓存策略
 * 测试三级缓存的 get/set/clear 逻辑
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock chrome API
const mockStorage = {};
globalThis.chrome = {
  storage: {
    local: {
      get: vi.fn(async (key) => {
        if (key === null) return { ...mockStorage };
        if (typeof key === 'string') return { [key]: mockStorage[key] };
        return key.reduce((acc, k) => ({ ...acc, [k]: mockStorage[k] }), {});
      }),
      set: vi.fn(async (items) => Object.assign(mockStorage, items)),
      remove: vi.fn(async (keys) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        arr.forEach(k => delete mockStorage[k]);
      })
    },
    session: {
      get: vi.fn(async (key) => {
        if (key === null) {
          const result = {};
          for (const [k, v] of Object.entries(mockStorage)) {
            if (k.startsWith('session_')) result[k.slice(8)] = v;
          }
          return result;
        }
        if (typeof key === 'string') return { [key]: mockStorage[`session_${key}`] };
        return {};
      }),
      set: vi.fn(async (items) => {
        for (const [k, v] of Object.entries(items)) {
          mockStorage[`session_${k}`] = v;
        }
      }),
      remove: vi.fn(async (keys) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        arr.forEach(k => delete mockStorage[`session_${k}`]);
      })
    }
  }
};

// 动态导入被测模块
const { translationCache } = await import('../core/cache.js');

describe('TranslationCache', () => {
  beforeEach(async () => {
    // 清理
    for (const key of Object.keys(mockStorage)) {
      delete mockStorage[key];
    }
    await translationCache.clear();
  });

  it('L1 内存缓存：set 后 get 应返回结果', async () => {
    const data = { translatedText: 'Hello', sourceLang: 'zh-CN', targetLang: 'en' };
    await translationCache.set('你好', 'zh-CN', 'en', data);

    const result = await translationCache.get('你好', 'zh-CN', 'en');
    expect(result).toBeTruthy();
    expect(result.translatedText).toBe('Hello');
  });

  it('缓存未命中应返回 null', async () => {
    const result = await translationCache.get('不存在的文本', 'en', 'zh-CN');
    expect(result).toBeNull();
  });

  it('clear 后缓存应为空', async () => {
    const data = { translatedText: 'Test', sourceLang: 'en', targetLang: 'zh-CN' };
    await translationCache.set('test', 'en', 'zh-CN', data);
    await translationCache.clear();

    const result = await translationCache.get('test', 'en', 'zh-CN');
    expect(result).toBeNull();
  });

  it('getStats 应返回统计信息', () => {
    const stats = translationCache.getStats();
    expect(stats).toHaveProperty('totalHits');
    expect(stats).toHaveProperty('misses');
    expect(stats).toHaveProperty('memoryCacheSize');
  });
});
