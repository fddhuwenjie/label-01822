# 智能翻译 Chrome 扩展

## 简介

智能翻译是一款 Chrome 浏览器翻译扩展，支持选中文本翻译、整页翻译，覆盖中英日韩等 15+ 语言。

## 安装

1. 打开 `chrome://extensions/`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本文件夹

## 使用方法

### 选中翻译
- 选中文本 → 右键 → 「🌐 翻译选中文本」
- 或使用快捷键 `Ctrl+Shift+T` (Mac: `Cmd+Shift+T`)
- 或双击单词

### 整页翻译
- 点击工具栏图标 → 「翻译整页」
- 或使用快捷键 `Ctrl+Shift+P` (Mac: `Cmd+Shift+P`)

### 弹窗操作
- 拖拽标题栏移动位置
- 点击「-」最小化
- 点击「×」关闭
- 点击「复制」复制译文
- 点击弹窗外部关闭
- 按 ESC 键关闭

## 支持语言

简体中文、繁体中文、英语、日语、韩语、法语、德语、西班牙语、葡萄牙语、俄语、阿拉伯语、意大利语、泰语、越南语

## 文件结构

```
├── manifest.json        # 扩展配置
├── background/
│   └── service-worker.js # 后台服务
├── content/
│   ├── content.js       # 页面脚本
│   └── content.css      # 弹窗样式
├── popup/
│   ├── popup.html       # 主界面
│   ├── popup.css        # 界面样式
│   └── popup.js         # 界面逻辑
└── assets/icons/        # 图标文件
```

## 技术栈

- Chrome Extension Manifest V3
- 原生 JavaScript
- MyMemory Translation API

## 权限说明

| 权限 | 用途 |
|------|------|
| storage | 存储设置和历史记录 |
| contextMenus | 右键菜单 |
| activeTab | 访问当前标签页 |
| scripting | 注入内容脚本 |

## API 说明

使用 MyMemory Translation API（免费）：
- 端点：`https://api.mymemory.translated.net/get`
- 每日限额：1000 次
- 单次限制：500 字符

## 开发调试

```bash
# 生成图标
node assets/icons/generate-icons.js

# 查看日志
# 1. chrome://extensions/ → Service Worker
# 2. 网页 F12 → Console
```

## License

MIT
