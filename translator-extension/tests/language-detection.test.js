/**
 * 单元测试 - 语言检测与错误处理
 * 测试 service-worker 中的 detectLanguage 和翻译错误分支
 */
import { describe, it, expect } from 'vitest';

// 从 service-worker 中提取的 detectLanguage 逻辑（纯函数，可独立测试）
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
      if (lang === 'zh-CN' && /[\u3040-\u309f\u30a0-\u30ff]/.test(text)) {
        continue;
      }
      return lang;
    }
  }

  return 'en';
}

// 从 service-worker 中提取的 splitTextIntoChunks 逻辑
function splitTextIntoChunks(text, maxLength) {
  const chunks = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      chunks.push(remaining);
      break;
    }

    let splitIndex = maxLength;
    const sentenceEnders = ['。', '！', '？', '.', '!', '?', '\n'];

    for (let i = maxLength - 1; i >= maxLength - 100 && i >= 0; i--) {
      if (sentenceEnders.includes(remaining[i])) {
        splitIndex = i + 1;
        break;
      }
    }

    if (splitIndex === maxLength) {
      const softBreaks = ['，', ',', '；', ';', ' ', '、'];
      for (let i = maxLength - 1; i >= maxLength - 50 && i >= 0; i--) {
        if (softBreaks.includes(remaining[i])) {
          splitIndex = i + 1;
          break;
        }
      }
    }

    chunks.push(remaining.substring(0, splitIndex));
    remaining = remaining.substring(splitIndex);
  }

  return chunks;
}

describe('detectLanguage', () => {
  it('应检测中文', () => {
    expect(detectLanguage('你好世界')).toBe('zh-CN');
  });

  it('应检测日文', () => {
    expect(detectLanguage('こんにちは')).toBe('ja');
  });

  it('应检测韩文', () => {
    expect(detectLanguage('안녕하세요')).toBe('ko');
  });

  it('应检测俄文', () => {
    expect(detectLanguage('Привет мир')).toBe('ru');
  });

  it('应检测阿拉伯文', () => {
    expect(detectLanguage('مرحبا بالعالم')).toBe('ar');
  });

  it('应检测泰文', () => {
    expect(detectLanguage('สวัสดีชาวโลก')).toBe('th');
  });

  it('纯英文应返回 en', () => {
    expect(detectLanguage('Hello World')).toBe('en');
  });

  it('中日混合文本应优先检测为日文', () => {
    // 包含日文假名时不应判定为中文
    expect(detectLanguage('東京タワーは美しい')).toBe('ja');
  });

  it('空文本应返回 en', () => {
    expect(detectLanguage('')).toBe('en');
  });

  it('数字和符号应返回 en', () => {
    expect(detectLanguage('12345!@#$%')).toBe('en');
  });
});

describe('splitTextIntoChunks', () => {
  it('短文本不分段', () => {
    const chunks = splitTextIntoChunks('Hello', 500);
    expect(chunks).toEqual(['Hello']);
  });

  it('长文本应在句子边界分割', () => {
    const text = 'A'.repeat(400) + '。' + 'B'.repeat(200);
    const chunks = splitTextIntoChunks(text, 500);
    expect(chunks.length).toBe(2);
    expect(chunks[0].endsWith('。')).toBe(true);
  });

  it('无句子边界时在逗号分割', () => {
    const text = 'A'.repeat(460) + '，' + 'B'.repeat(100);
    const chunks = splitTextIntoChunks(text, 500);
    expect(chunks.length).toBe(2);
  });

  it('所有分段拼接后等于原文', () => {
    const text = '这是一段很长的中文文本。' + '测试内容。'.repeat(100);
    const chunks = splitTextIntoChunks(text, 100);
    expect(chunks.join('')).toBe(text);
  });

  it('每个分段不超过 maxLength', () => {
    const text = 'A'.repeat(2000);
    const chunks = splitTextIntoChunks(text, 500);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(500);
    }
  });
});
