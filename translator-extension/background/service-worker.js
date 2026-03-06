/**
 * Smart Translator - Background Service Worker
 * 处理翻译 API、缓存管理、右键菜单
 */

import { translationCache } from '../core/cache.js';
import { createLogger } from '../core/logger.js';

const logger = createLogger('ServiceWorker');

// 初始化 logger（加载持久化的统计数据）
logger.init();

// ============================================================================
// 常量配置
// ============================================================================

const SUPPORTED_LANGUAGES = {
  'auto': '自动互译',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'en': 'English',
  'ja': '日本語',
  'ko': '한국어',
  'fr': 'Français',
  'de': 'Deutsch',
  'es': 'Español',
  'pt': 'Português',
  'ru': 'Русский',
  'ar': 'العربية',
  'it': 'Italiano',
  'th': 'ไทย',
  'vi': 'Tiếng Việt'
};

// 文本长度限制
const MAX_TEXT_LENGTH = 10000;
const API_CHUNK_SIZE = 500; // API 单次请求限制

const DEFAULT_SETTINGS = {
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  theme: 'system',
  enableShortcuts: true,
  maxHistoryItems: 100,
  cacheEnabled: true,
  cacheDuration: 24 * 60 * 60 * 1000,
  debugMode: false,
  oneClickPageTranslate: false  // 点击图标是否直接翻译整页
};

const API_RETRY_COUNT = 3;
const API_RETRY_DELAY = 1000;

// 多个翻译 API 端点（按优先级）
const TRANSLATION_APIS = [
  {
    name: 'GoogleTranslate',
    translate: async (text, sourceLang, targetLang) => {
      // 转换语言代码
      const langMap = { 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es', 'pt': 'pt', 'ru': 'ru', 'ar': 'ar', 'it': 'it', 'th': 'th', 'vi': 'vi' };
      const src = langMap[sourceLang] || sourceLang;
      const tgt = langMap[targetLang] || targetLang;
      
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${tgt}&dt=t&q=${encodeURIComponent(text)}`;
      
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(response.status === 429 ? 'RATE_LIMIT' : `API_ERROR_${response.status}`);
      }
      
      const data = await response.json();
      
      // Google 返回格式: [[["translated text","original text",null,null,10]],null,"en"]
      // data[2] 是 API 检测到的源语言
      if (data && data[0]) {
        const translatedText = data[0].map(item => item[0]).join('');
        const detectedLang = data[2] || sourceLang;
        return { translatedText, detectedLang };
      }
      
      throw new Error('PARSE_ERROR');
    }
  },
  {
    name: 'MyMemory',
    translate: async (text, sourceLang, targetLang) => {
      const langPair = `${sourceLang}|${targetLang}`;
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langPair)}`;
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      });
      
      if (!response.ok) {
        throw new Error(response.status === 429 ? 'RATE_LIMIT' : `API_ERROR_${response.status}`);
      }
      
      const data = await response.json();
      if (data.responseStatus !== 200) {
        throw new Error(data.responseDetails || 'TRANSLATE_FAILED');
      }
      
      // MyMemory 也可能返回检测到的语言
      const detectedLang = data.responseData.detectedLanguage || sourceLang;
      return { translatedText: data.responseData.translatedText, detectedLang };
    }
  }
];

// 当前可用的 API 索引
let currentApiIndex = 0;

// ============================================================================
// 语言检测
// ============================================================================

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

// ============================================================================
// 翻译 API
// ============================================================================

async function translateText(text, sourceLang, targetLang) {
  if (!text || !text.trim()) {
    throw new Error('请输入要翻译的文本');
  }

  const trimmedText = text.trim();
  
  // 检查文本长度限制
  if (trimmedText.length > MAX_TEXT_LENGTH) {
    throw new Error(`文本超出限制，最多支持 ${MAX_TEXT_LENGTH} 个字符，当前 ${trimmedText.length} 个字符`);
  }
  
  // 使用正则做初步检测（仅用于 auto 模式下确定目标语言方向）
  const heuristicLang = detectLanguage(trimmedText);
  
  // 确定实际的源语言和目标语言
  let actualSourceLang = sourceLang === 'auto' ? 'auto' : sourceLang;
  let actualTargetLang = targetLang;
  
  // 只有当目标语言也是 auto 时才智能选择
  if (targetLang === 'auto') {
    if (heuristicLang === 'zh-CN' || heuristicLang === 'zh-TW') {
      actualTargetLang = 'en';
    } else {
      actualTargetLang = 'zh-CN';
    }
  }
  
  // 如果源语言和目标语言相同（非 auto 模式），智能切换
  if (actualSourceLang !== 'auto' && actualSourceLang === actualTargetLang) {
    if (actualSourceLang === 'zh-CN' || actualSourceLang === 'zh-TW') {
      actualTargetLang = 'en';
    } else {
      actualTargetLang = 'zh-CN';
    }
  }
  
  // 缓存使用启发式语言作为 key（auto 模式下）
  const cacheSourceLang = actualSourceLang === 'auto' ? heuristicLang : actualSourceLang;
  
  logger.debug('翻译请求', { 
    text: trimmedText.substring(0, 50), 
    heuristicLang,
    sourceLang: actualSourceLang, 
    targetLang: actualTargetLang 
  });

  // 检查缓存
  const settings = await getSettings();
  if (settings.cacheEnabled) {
    const cached = await translationCache.get(trimmedText, cacheSourceLang, actualTargetLang);
    if (cached) {
      logger.debug('缓存命中', { cacheLevel: cached.cacheLevel });
      return {
        ...cached,
        detectedLang: cached.sourceLang || cacheSourceLang,
        fromCache: true
      };
    }
  }

  // 分段翻译长文本
  let apiResult;
  if (trimmedText.length > API_CHUNK_SIZE) {
    // translateLongText 已经返回 { translatedText, detectedLang }
    apiResult = await translateLongText(trimmedText, actualSourceLang, actualTargetLang);
  } else {
    // 短文本直接翻译（带重试），API 返回 { translatedText, detectedLang }
    apiResult = await translateWithRetry(trimmedText, actualSourceLang, actualTargetLang);
  }

  // 使用 API 返回的检测语言（比正则更准确）
  const finalDetectedLang = apiResult.detectedLang || heuristicLang;

  const result = {
    sourceText: trimmedText,
    translatedText: apiResult.translatedText,
    sourceLang: finalDetectedLang,
    targetLang: actualTargetLang
  };

  // 缓存结果
  if (settings.cacheEnabled) {
    await translationCache.set(trimmedText, finalDetectedLang, actualTargetLang, result);
  }

  // 保存历史
  await saveToHistory({
    sourceText: trimmedText,
    translatedText: apiResult.translatedText,
    sourceLang: finalDetectedLang,
    targetLang: actualTargetLang,
    timestamp: Date.now()
  });

  return {
    ...result,
    detectedLang: finalDetectedLang,
    targetLang: actualTargetLang,
    fromCache: false
  };
}

// 分段翻译长文本
async function translateLongText(text, sourceLang, targetLang) {
  const chunks = splitTextIntoChunks(text, API_CHUNK_SIZE);
  logger.info('分段翻译', { totalChunks: chunks.length, textLength: text.length });
  
  const translatedChunks = [];
  let firstDetectedLang = null;
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    logger.debug(`翻译分段 ${i + 1}/${chunks.length}`, { chunkLength: chunk.length });
    
    const result = await translateWithRetry(chunk, sourceLang, targetLang);
    translatedChunks.push(result.translatedText);
    if (!firstDetectedLang && result.detectedLang) {
      firstDetectedLang = result.detectedLang;
    }
    
    // 避免 API 限流，添加小延迟
    if (i < chunks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  
  return { translatedText: translatedChunks.join(''), detectedLang: firstDetectedLang };
}

// 智能分割文本，尽量在句子边界分割
function splitTextIntoChunks(text, maxLength) {
  const chunks = [];
  let remaining = text;
  
  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      chunks.push(remaining);
      break;
    }
    
    // 尝试在句子边界分割
    let splitIndex = maxLength;
    const sentenceEnders = ['。', '！', '？', '.', '!', '?', '\n'];
    
    for (let i = maxLength - 1; i >= maxLength - 100 && i >= 0; i--) {
      if (sentenceEnders.includes(remaining[i])) {
        splitIndex = i + 1;
        break;
      }
    }
    
    // 如果找不到句子边界，尝试在逗号或空格分割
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

// 带重试和备用 API 的翻译
async function translateWithRetry(text, sourceLang, targetLang) {
  let lastError;
  const callStart = Date.now();
  
  // 尝试所有 API
  for (let apiIdx = 0; apiIdx < TRANSLATION_APIS.length; apiIdx++) {
    const actualIdx = (currentApiIndex + apiIdx) % TRANSLATION_APIS.length;
    const api = TRANSLATION_APIS[actualIdx];
    
    // 每个 API 重试多次
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        logger.debug(`使用 ${api.name} API (尝试 ${attempt + 1})`);
        const startTime = logger.time('API调用');
        const result = await api.translate(text, sourceLang, targetLang);
        const elapsed = logger.timeEnd('API调用', startTime);
        
        // 记录成功
        logger.recordApiCall(true);
        logger.recordPerf('translateLatency', elapsed);
        
        // 成功后记住这个 API
        currentApiIndex = actualIdx;
        return result;
      } catch (error) {
        lastError = error;
        logger.warn(`${api.name} API 失败: ${error.message}`);
        
        // 如果是频率限制，立即切换到下一个 API
        if (error.message === 'RATE_LIMIT') {
          logger.info(`${api.name} 频率限制，切换备用 API`);
          break;
        }
        
        // 其他错误等待后重试
        if (attempt < 1) {
          await new Promise(resolve => setTimeout(resolve, API_RETRY_DELAY));
        }
      }
    }
  }
  
  // 所有 API 都失败 — 记录失败
  logger.recordApiCall(false);
  logger.recordPerf('translateLatency', Date.now() - callStart);
  logger.error('所有翻译 API 都失败', lastError);
  
  // 返回友好的错误信息
  if (lastError?.message === 'RATE_LIMIT') {
    throw new Error('翻译服务繁忙，请稍后再试');
  }
  throw new Error('翻译失败，请检查网络连接');
}

// ============================================================================
// 历史记录管理
// ============================================================================

async function saveToHistory(entry) {
  try {
    const settings = await getSettings();
    const result = await chrome.storage.local.get('translationHistory');
    let history = result.translationHistory || [];

    // 去重
    history = history.filter(h => 
      h.sourceText !== entry.sourceText || 
      h.sourceLang !== entry.sourceLang || 
      h.targetLang !== entry.targetLang
    );

    history.unshift(entry);

    if (history.length > settings.maxHistoryItems) {
      history = history.slice(0, settings.maxHistoryItems);
    }

    await chrome.storage.local.set({ translationHistory: history });
    logger.debug('历史记录已保存');
  } catch (error) {
    logger.error('保存历史记录失败', error);
  }
}

async function getHistory() {
  try {
    const result = await chrome.storage.local.get('translationHistory');
    return result.translationHistory || [];
  } catch (error) {
    logger.error('获取历史记录失败', error);
    return [];
  }
}

async function clearHistory() {
  try {
    await chrome.storage.local.remove('translationHistory');
    logger.info('历史记录已清除');
    return true;
  } catch (error) {
    logger.error('清除历史记录失败', error);
    return false;
  }
}

async function searchHistory(query) {
  const history = await getHistory();
  const lowerQuery = query.toLowerCase();
  return history.filter(entry => 
    entry.sourceText.toLowerCase().includes(lowerQuery) ||
    entry.translatedText.toLowerCase().includes(lowerQuery)
  );
}

async function getHistoryByCategory(category) {
  const history = await getHistory();
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  
  return history.filter(item => {
    const age = now - item.timestamp;
    switch (category) {
      case 'today': return age < day;
      case 'week': return age >= day && age < 7 * day;
      case 'month': return age >= 7 * day && age < 30 * day;
      case 'older': return age >= 30 * day;
      default: return true;
    }
  });
}

// ============================================================================
// 设置管理
// ============================================================================

async function getSettings() {
  try {
    const result = await chrome.storage.sync.get('settings');
    return { ...DEFAULT_SETTINGS, ...result.settings };
  } catch (error) {
    logger.error('获取设置失败', error);
    return DEFAULT_SETTINGS;
  }
}

async function saveSettings(settings) {
  try {
    const currentSettings = await getSettings();
    const newSettings = { ...currentSettings, ...settings };
    await chrome.storage.sync.set({ settings: newSettings });
    logger.info('设置已保存', settings);
    return newSettings;
  } catch (error) {
    logger.error('保存设置失败', error);
    throw error;
  }
}

// ============================================================================
// 右键菜单
// ============================================================================

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'translate-selection',
      title: '翻译 "%s"',
      contexts: ['selection']
    });

    chrome.contextMenus.create({
      id: 'translate-page',
      title: '翻译整页',
      contexts: ['page']
    });

    chrome.contextMenus.create({
      id: 'open-popup',
      title: '打开翻译面板',
      contexts: ['page', 'action']
    });
    
    logger.info('右键菜单已创建');
  });
}

// ============================================================================
// 整页翻译
// ============================================================================

async function injectContentScript(tabId) {
  try {
    // 检查是否可以注入脚本
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      logger.warn('无法在此页面注入脚本', { url: tab.url });
      return false;
    }
    
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/content.js']
    });
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['content/content.css']
    });
    return true;
  } catch (error) {
    logger.error('注入内容脚本失败', error);
    return false;
  }
}

async function translatePageContent(tabId, targetLang) {
  try {
    // 检查页面是否可注入
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      logger.warn('无法在此页面翻译', { url: tab.url });
      return false;
    }
    
    // 尝试动态注入（如果静态注入未覆盖到的页面）
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ['content/content.css']
      });
    } catch (e) {
      // 可能已经通过 manifest 静态注入，忽略
    }
    
    // 发送翻译命令（不 await，因为翻译是长时间操作）
    chrome.tabs.sendMessage(tabId, {
      action: 'translatePage',
      targetLang
    });
    
    return true;
  } catch (error) {
    logger.error('整页翻译失败', error);
    return false;
  }
}

// ============================================================================
// 事件监听
// ============================================================================

// 扩展安装/更新
chrome.runtime.onInstalled.addListener((details) => {
  logger.info('扩展已安装', { reason: details.reason });
  setupContextMenu();
  
  // 初始化默认设置
  chrome.storage.sync.get('settings', (result) => {
    if (!result.settings) {
      chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
    } else {
      // 同步一键翻译模式的 popup 状态
      if (result.settings.oneClickPageTranslate) {
        chrome.action.setPopup({ popup: '' });
      } else {
        chrome.action.setPopup({ popup: 'popup/popup.html' });
      }
    }
  });
  
  // 预热缓存
  translationCache.warmup();
});

// 右键菜单点击
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'translate-selection' && info.selectionText) {
    try {
      const settings = await getSettings();
      const result = await translateText(info.selectionText, settings.sourceLang, settings.targetLang);
      
      await injectContentScript(tab.id);
      chrome.tabs.sendMessage(tab.id, {
        action: 'showTranslation',
        data: result
      });
    } catch (error) {
      await injectContentScript(tab.id);
      chrome.tabs.sendMessage(tab.id, {
        action: 'showError',
        error: error.message
      });
    }
  } else if (info.menuItemId === 'translate-page') {
    const settings = await getSettings();
    await translatePageContent(tab.id, settings.targetLang);
  } else if (info.menuItemId === 'open-popup') {
    // 恢复 popup 模式并关闭一键翻译
    await saveSettings({ oneClickPageTranslate: false });
    await chrome.action.setPopup({ popup: 'popup/popup.html' });
    // 用独立窗口打开面板作为临时入口
    chrome.windows.create({
      url: chrome.runtime.getURL('popup/popup.html'),
      type: 'popup',
      width: 400,
      height: 600
    });
  }
});

// 快捷键
chrome.commands.onCommand.addListener(async (command, tab) => {
  const settings = await getSettings();
  if (!settings.enableShortcuts) return;

  logger.debug('快捷键触发', { command });

  if (command === 'translate-page') {
    await translatePageContent(tab.id, settings.targetLang);
  } else if (command === 'translate-selection') {
    // 快捷键触发选中文本翻译 — 直接通知 content script
    try {
      await injectContentScript(tab.id);
      await chrome.tabs.sendMessage(tab.id, {
        action: 'translateSelection'
      });
    } catch (error) {
      logger.error('快捷键翻译选中文本失败', error);
    }
  }
});

// 工具栏图标点击 - 支持一键整页翻译模式
// 通过设置控制：点击图标是打开弹窗还是直接翻译整页
chrome.action.onClicked.addListener(async (tab) => {
  // 如果配置了 popup，这个事件不会触发
  // 但我们可以通过动态设置 popup 来实现切换
  const settings = await getSettings();
  if (settings.oneClickPageTranslate) {
    await translatePageContent(tab.id, settings.targetLang);
  }
});

// 消息处理
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch(error => {
    logger.error('消息处理错误', error);
    sendResponse({ error: error.message });
  });
  return true;
});

async function handleMessage(message, sender) {
  logger.debug('收到消息', { action: message.action });
  
  switch (message.action) {
    case 'translate':
      return await translateText(message.text, message.sourceLang, message.targetLang);
    
    case 'getSettings':
      return await getSettings();
    
    case 'saveSettings':
      return await saveSettings(message.settings);
    
    case 'getHistory':
      return await getHistory();
    
    case 'getHistoryByCategory':
      return await getHistoryByCategory(message.category);
    
    case 'clearHistory':
      return await clearHistory();
    
    case 'searchHistory':
      return await searchHistory(message.query);
    
    case 'clearCache':
      await translationCache.clear();
      return { success: true };
    
    case 'getCacheStats':
      return translationCache.getStats();
    
    case 'getLanguages':
      return SUPPORTED_LANGUAGES;
    
    case 'detectLanguage':
      return { language: detectLanguage(message.text) };
    
    case 'translatePage': {
      let tabId;
      if (sender.tab) {
        // 来自 content script
        tabId = sender.tab.id;
      } else {
        // 来自 popup，需要查询当前活动标签页
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        tabId = activeTab?.id;
      }
      if (tabId) {
        return await translatePageContent(tabId, message.targetLang);
      }
      return { error: '无法获取标签页' };
    }
    
    case 'setDebugMode':
      await chrome.storage.local.set({ debugMode: message.enabled });
      return { success: true };
    
    case 'getLogs':
      return logger.getLogs();
    
    case 'getErrorLogs':
      return await logger.getErrorLogs();
    
    case 'getApiStats':
      return logger.getApiStats();
    
    case 'getPerfMetrics':
      return await logger.getPerfMetrics();
    
    default:
      throw new Error('未知操作: ' + message.action);
  }
}

// Service Worker 激活
self.addEventListener('activate', () => {
  logger.info('Service Worker 已激活');
});

// Service Worker 启动时同步一键翻译模式的 popup 状态
(async () => {
  try {
    const settings = await getSettings();
    if (settings.oneClickPageTranslate) {
      await chrome.action.setPopup({ popup: '' });
    } else {
      await chrome.action.setPopup({ popup: 'popup/popup.html' });
    }
  } catch (e) {
    // 忽略启动时的错误
  }
})();

logger.info('Smart Translator Service Worker 已加载');
