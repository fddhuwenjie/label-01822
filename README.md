# 智能翻译 - Chrome 扩展

## How to Run

### 安装步骤

1. 打开 Chrome 浏览器，访问 `chrome://extensions/`
2. 开启右上角的「开发者模式」开关
3. 点击「加载已解压的扩展程序」按钮
4. 选择项目中的 `translator-extension` 文件夹
5. 扩展安装成功后，工具栏会出现翻译图标

### 生成高质量图标（可选）

```bash
# 方法1: 使用浏览器生成
# 在 Chrome 中打开 translator-extension/assets/icons/create-icons.html
# 点击 "Generate All Icons" 按钮下载图标

# 方法2: 使用 ImageMagick
brew install imagemagick
cd translator-extension/assets/icons
convert -background none icon.svg -resize 16x16 icon16.png
convert -background none icon.svg -resize 32x32 icon32.png
convert -background none icon.svg -resize 48x48 icon48.png
convert -background none icon.svg -resize 128x128 icon128.png
```

## Services

| 组件 | 文件 | 功能说明 |
|------|------|----------|
| Background Service | `background/service-worker.js` | 翻译 API 调用、三级缓存管理、右键菜单、快捷键处理 |
| Content Script | `content/content.js` | 页面内文本选择、悬浮弹窗、整页翻译、语言切换器 |
| Popup UI | `popup/popup.html` | 主界面、设置面板、历史记录（含分类筛选） |
| Core Modules | `core/*.js` | MVVM 状态管理、日志系统、缓存策略 |
| Localization | `_locales/` | 中文国际化支持 |

## 测试账号

本扩展使用免费的 MyMemory Translation API，无需注册账号即可使用。

## 题目内容

开发一个功能完善的谷歌浏览器翻译插件，该插件应满足以下详细的功能需求、技术规范和质量标准：

### 1. 文本翻译核心功能
- ✅ 选中文本翻译：支持右键菜单和可自定义快捷键
- ✅ 翻译结果展示：非侵入式悬浮弹窗
- ✅ 弹窗交互：支持拖拽、最小化/最大化、复制翻译结果

### 2. 多语言翻译系统
- ✅ 语言覆盖：中文（简/繁）、英语、日语、韩语等 15+ 语言
- ✅ 语言检测：自动检测源语言
- ✅ 自由选择目标语言：可翻译成任意支持的语言
- ✅ 智能互译：源语言和目标语言相同时自动切换
- ✅ 语言选择器：直观的源/目标语言切换界面

### 3. 用户界面设计
- ✅ 主界面组件：翻译区、语言选择、历史记录、设置入口
- ✅ 历史记录：本地存储、搜索、分类筛选（今天/本周/本月/更早）、清除功能
- ✅ 主题支持：浅色/深色/跟随系统

### 4. 技术架构
- ✅ Chrome Extension Manifest V3 规范
- ✅ Service Worker + Content Scripts
- ✅ MVVM 架构模式，业务逻辑与 UI 分离
- ✅ 模块化设计（core/store.js, core/logger.js, core/cache.js）

### 5. 性能优化
- ✅ 三级缓存策略（L1 内存 + L2 会话 + L3 持久化）
- ✅ 缓存预热机制
- ✅ 统一缓存路径（所有翻译请求经过 background）

### 6. 用户体验增强
- ✅ 翻译加载进度指示器
- ✅ 成功/失败状态提示（中文 Toast）
- ✅ 完善的错误处理和友好提示
- ✅ 快捷键支持

### 7. 整页翻译功能
- ✅ 工具栏按钮一键触发（可在设置中开启）
- ✅ 右键菜单触发
- ✅ 快捷键触发（Ctrl+Shift+P）
- ✅ 保持原页面布局
- ✅ 目标语言快速切换与实时更新
- ✅ 恢复原文功能

### 8. 兼容性与稳定性
- ✅ Chrome 100+ 支持
- ✅ API 调用失败自动重试（最多 3 次）

### 9. 安全与隐私
- ✅ 数据仅存储在本地
- ✅ HTTPS API 请求
- ✅ 最小权限原则

### 10. 调试与日志
- ✅ 独立调试模式开关
- ✅ 系统化错误日志记录
- ✅ 日志持久化存储

---

## 功能使用说明

### 核心特性：多语言自由翻译

本扩展支持 15+ 种语言的自由互译：
- **自动检测**：源语言选择"自动检测"时，系统会自动识别输入文本的语言
- **自由选择目标语言**：可以将任意语言翻译成你想要的目标语言
- **智能防重复**：当源语言和目标语言相同时，自动切换到合适的目标语言

支持的语言：
- 简体中文、繁體中文、English、日本語、한국어
- Français、Deutsch、Español、Português、Italiano
- Русский、العربية、ไทย、Tiếng Việt

### ⚠️ 使用限制

| 限制项 | 说明 |
|--------|------|
| 单次翻译字符数 | **最多 10000 字符**，超出将无法翻译 |
| 每日请求次数 | 约 1000 次（免费 API 限制） |
| 整页翻译 | 自动跳过超过 10000 字符的段落 |

> 提示：输入框会实时显示字符数，超过 8000 字符时显示黄色警告，超过 10000 字符时显示红色错误并禁用翻译按钮。

### 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Ctrl+Shift+T` (Mac: `Cmd+Shift+T`) | 打开翻译弹窗 |
| `Ctrl+Shift+P` (Mac: `Cmd+Shift+P`) | 翻译整页 |
| 双击单词 | 快速翻译 |

> 快捷键可在 Chrome 设置中自定义：`chrome://extensions/shortcuts`

### 右键菜单

1. 选中网页上的文本（不超过 10000 字符）
2. 右键点击
3. 选择「翻译 "..."」

### 整页翻译

1. 右键点击页面空白处
2. 选择「翻译整页」
3. 页面右上角会出现语言切换器
4. 可随时切换目标语言或恢复原文

> 注意：整页翻译时，超过 10000 字符的段落会被自动跳过。

### 历史记录分类

- 全部：显示所有历史记录
- 今天：24 小时内的记录
- 本周：7 天内的记录
- 本月：30 天内的记录
- 更早：30 天前的记录

### 设置选项

- **主题**：浅色 / 深色 / 跟随系统
- **默认目标语言**：设置翻译的默认目标语言
- **快捷键**：启用/禁用键盘快捷键
- **缓存**：启用/禁用翻译缓存
- **调试模式**：启用详细日志记录
- **一键整页翻译**：开启后点击工具栏图标直接翻译整页

## 项目结构

```
translator-extension/
├── manifest.json              # 扩展配置（Manifest V3）
├── README.md                  # 项目文档
├── _locales/                  # 国际化
│   ├── en/messages.json
│   └── zh_CN/messages.json
├── assets/
│   └── icons/                 # 扩展图标
├── background/
│   └── service-worker.js      # 后台服务
├── content/
│   ├── content.js             # 内容脚本
│   └── content.css            # 内容样式
├── core/                      # 核心模块
│   ├── cache.js               # 三级缓存
│   ├── logger.js              # 日志系统
│   ├── store.js               # 状态管理
│   └── i18n.js                # 国际化工具
├── popup/
│   ├── popup.html             # 弹窗页面
│   ├── popup.css              # 弹窗样式
│   └── popup.js               # 弹窗逻辑（MVVM）
└── scripts/
    └── generate-icons.sh      # 图标生成脚本
```

## 技术架构

### MVVM 架构

```
┌─────────────────────────────────────────┐
│                  View                    │
│         (popup.html, content.js)         │
└─────────────────┬───────────────────────┘
                  │ 数据绑定
┌─────────────────▼───────────────────────┐
│              ViewModel                   │
│    (TranslatorViewModel, AppStore)       │
└─────────────────┬───────────────────────┘
                  │ 消息通信
┌─────────────────▼───────────────────────┐
│                Model                     │
│         (service-worker.js)              │
│    ┌─────────────────────────────┐      │
│    │      TranslationCache       │      │
│    │  L1: Memory  L2: Session    │      │
│    │       L3: LocalStorage      │      │
│    └─────────────────────────────┘      │
└─────────────────────────────────────────┘
```

### 三级缓存策略

| 级别 | 存储位置 | 特点 | 命中优先级 |
|------|----------|------|------------|
| L1 | 内存 Map | 最快，容量 500 条 | 最高 |
| L2 | 会话缓存 | 会话级持久 | 中 |
| L3 | chrome.storage.local | 持久化，24h 过期 | 最低 |

### API 说明

使用 MyMemory Translation API（免费公共 API）：
- 端点：`https://api.mymemory.translated.net/get`
- 单次请求限制：**500 字符**
- 每日免费额度：约 1000 次请求
- 无需 API Key

### 权限说明

```json
{
  "permissions": [
    "storage",      // 存储设置和历史
    "contextMenus", // 右键菜单
    "activeTab",    // 当前标签页访问
    "scripting"     // 脚本注入
  ],
  "host_permissions": [
    "https://api.mymemory.translated.net/*"  // 翻译 API
  ]
}
```

## 开发调试

### 启用调试模式

1. 打开扩展弹窗
2. 进入「设置」
3. 开启「调试模式」

### 查看日志

1. 打开 `chrome://extensions/`
2. 找到「智能翻译」扩展
3. 点击「Service Worker」查看后台日志
4. 右键扩展图标 → 检查弹出内容

### 错误日志

调试模式下，错误日志会持久化存储，可通过以下方式查看：

```javascript
// 在 Service Worker 控制台执行
chrome.storage.local.get('errorLogs', console.log);
```

## 常见问题

### Q: 为什么翻译失败提示"文本超出限制"？
A: 单次翻译最多 10000 字符，请选择较短的文本。

### Q: 长文本是如何翻译的？
A: 超过 500 字符的文本会自动分段翻译，在句子边界智能分割后逐段翻译再合并结果。

### Q: 整页翻译时为什么有些段落没有翻译？
A: 超过 10000 字符的段落会被自动跳过。

### Q: 如何翻译长文本？
A: 直接输入即可，系统会自动分段处理，最多支持 10000 字符。

### Q: 翻译结果不准确怎么办？
A: 本扩展使用免费公共 API，翻译质量有限。如需更高质量翻译，建议使用专业翻译服务。

## 版本历史

### v1.0.0 (2024)
- 初始版本发布
- 智能中英互译功能
- 完整的文本翻译功能（限制 10000 字符）
- 整页翻译支持（含语言切换）
- 多主题支持
- 历史记录功能（含分类筛选）
- MVVM 架构重构
- 三级缓存策略
- 调试模式与日志系统

## License

MIT License
