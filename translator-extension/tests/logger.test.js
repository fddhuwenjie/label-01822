/**
 * 单元测试 - Logger（含错误率统计、性能埋点）
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock chrome API
const mockStorage = {};
globalThis.chrome = {
  storage: {
    local: {
      get: vi.fn(async (key) => {
        if (typeof key === 'string') return { [key]: mockStorage[key] };
        if (Array.isArray(key)) return key.reduce((acc, k) => ({ ...acc, [k]: mockStorage[k] }), {});
        return {};
      }),
      set: vi.fn(async (items) => Object.assign(mockStorage, items)),
      remove: vi.fn(async (key) => { delete mockStorage[key]; })
    }
  }
};

const { Logger } = await import('../core/logger.js');

describe('Logger', () => {
  let logger;

  beforeEach(() => {
    for (const key of Object.keys(mockStorage)) delete mockStorage[key];
    logger = new Logger('Test');
  });

  it('应正确记录不同级别的日志', () => {
    logger.debug('debug msg');
    logger.info('info msg');
    logger.warn('warn msg');
    logger.error('error msg');

    const logs = logger.getLogs();
    expect(logs.length).toBe(4);
    expect(logs[0].level).toBe('DEBUG');
    expect(logs[3].level).toBe('ERROR');
  });

  it('getLogs 按级别过滤', () => {
    logger.info('a');
    logger.error('b');
    logger.info('c');

    const errors = logger.getLogs('ERROR');
    expect(errors.length).toBe(1);
    expect(errors[0].message).toBe('b');
  });

  it('日志数量不超过 maxLogs', () => {
    logger.maxLogs = 5;
    for (let i = 0; i < 10; i++) {
      logger.info(`msg ${i}`);
    }
    expect(logger.getLogs().length).toBe(5);
  });
});

describe('Logger - API 错误率统计', () => {
  let logger;

  beforeEach(() => {
    for (const key of Object.keys(mockStorage)) delete mockStorage[key];
    logger = new Logger('StatsTest');
  });

  it('初始统计应为零', () => {
    const stats = logger.getApiStats();
    expect(stats.totalRequests).toBe(0);
    expect(stats.failedRequests).toBe(0);
    expect(stats.errorRate).toBe('0.000%');
  });

  it('记录成功请求后统计正确', async () => {
    await logger.recordApiCall(true);
    await logger.recordApiCall(true);
    await logger.recordApiCall(true);

    const stats = logger.getApiStats();
    expect(stats.totalRequests).toBe(3);
    expect(stats.failedRequests).toBe(0);
    expect(stats.errorRateNum).toBe(0);
  });

  it('记录失败请求后错误率正确', async () => {
    await logger.recordApiCall(true);
    await logger.recordApiCall(true);
    await logger.recordApiCall(false);

    const stats = logger.getApiStats();
    expect(stats.totalRequests).toBe(3);
    expect(stats.failedRequests).toBe(1);
    expect(stats.errorRateNum).toBeCloseTo(1 / 3, 5);
  });

  it('窗口过期后应重置统计', async () => {
    await logger.recordApiCall(false);
    // 模拟窗口过期
    logger._stats.windowStart = Date.now() - logger._STATS_WINDOW_MS - 1000;
    await logger.recordApiCall(true);

    const stats = logger.getApiStats();
    expect(stats.totalRequests).toBe(1);
    expect(stats.failedRequests).toBe(0);
  });
});

describe('Logger - 性能埋点', () => {
  let logger;

  beforeEach(() => {
    for (const key of Object.keys(mockStorage)) delete mockStorage[key];
    logger = new Logger('PerfTest');
  });

  it('recordPerf 应持久化指标', async () => {
    await logger.recordPerf('translateLatency', 150);
    await logger.recordPerf('translateLatency', 250);

    const metrics = await logger.getPerfMetrics();
    expect(metrics.translateLatency).toBeTruthy();
    expect(metrics.translateLatency.count).toBe(2);
    expect(metrics.translateLatency.avgMs).toBe(200);
    expect(metrics.translateLatency.minMs).toBe(150);
    expect(metrics.translateLatency.maxMs).toBe(250);
  });

  it('time/timeEnd 应返回耗时', () => {
    const start = logger.time('test');
    expect(typeof start).toBe('number');
    const elapsed = logger.timeEnd('test', start);
    expect(elapsed).toBeGreaterThanOrEqual(0);
  });
});
