/**
 * 性能基准测试
 * 验证关键操作的耗时是否在可接受范围内
 */
import { describe, it, expect, vi } from 'vitest';

// Mock chrome API
const mockStorage = {};
globalThis.chrome = {
  storage: {
    local: {
      get: vi.fn(async (key) => {
        if (key === null) return { ...mockStorage };
        if (typeof key === 'string') return { [key]: mockStorage[key] };
        if (Array.isArray(key)) return key.reduce((acc, k) => ({ ...acc, [k]: mockStorage[k] }), {});
        return {};
      }),
      set: vi.fn(async (items) => Object.assign(mockStorage, items)),
      remove: vi.fn(async (keys) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        arr.forEach(k => delete mockStorage[k]);
      })
    },
    session: {
      get: vi.fn(async (key) => {
        if (key === null) return {};
        return {};
      }),
      set: vi.fn(async () => {}),
      remove: vi.fn(async () => {})
    }
  }
};

const { translationCache } = await import('../core/cache.js');

describe('性能基准', () => {
  it('缓存写入应 < 5ms', async () => {
    const data = { translatedText: 'Hello', sourceLang: 'zh-CN', targetLang: 'en' };
    const start = performance.now();
    for (let i = 0; i < 100; i++) {
      await translationCache.set(`text_${i}`, 'zh-CN', 'en', data);
    }
    const elapsed = performance.now() - start;
    const avgMs = elapsed / 100;
    console.log(`缓存写入平均耗时: ${avgMs.toFixed(2)}ms`);
    expect(avgMs).toBeLessThan(5);
  });

  it('L1 缓存读取应 < 1ms', async () => {
    const data = { translatedText: 'Hello', sourceLang: 'zh-CN', targetLang: 'en' };
    await translationCache.set('perf_test', 'zh-CN', 'en', data);

    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      await translationCache.get('perf_test', 'zh-CN', 'en');
    }
    const elapsed = performance.now() - start;
    const avgMs = elapsed / 1000;
    console.log(`L1 缓存读取平均耗时: ${avgMs.toFixed(4)}ms`);
    expect(avgMs).toBeLessThan(1);
  });

  it('语言检测应 < 0.1ms', () => {
    // 内联 detectLanguage
    function detectLanguage(text) {
      const patterns = {
        'zh-CN': /[\u4e00-\u9fff]/,
        'ja': /[\u3040-\u309f\u30a0-\u30ff]/,
        'ko': /[\uac00-\ud7af\u1100-\u11ff]/,
        'ar': /[\u0600-\u06ff]/,
        'ru': /[\u0400-\u04ff]/,
        'th': /[\u0e00-\u0e7f]/
      };
      for (const [lang, pattern] of Object.entries(patterns)) {
        if (pattern.test(text)) {
          if (lang === 'zh-CN' && /[\u3040-\u309f\u30a0-\u30ff]/.test(text)) continue;
          return lang;
        }
      }
      return 'en';
    }

    const texts = ['你好世界', 'Hello World', 'こんにちは', '안녕하세요', 'Привет'];
    const start = performance.now();
    for (let i = 0; i < 10000; i++) {
      detectLanguage(texts[i % texts.length]);
    }
    const elapsed = performance.now() - start;
    const avgMs = elapsed / 10000;
    console.log(`语言检测平均耗时: ${(avgMs * 1000).toFixed(2)}μs`);
    expect(avgMs).toBeLessThan(0.1);
  });
});
