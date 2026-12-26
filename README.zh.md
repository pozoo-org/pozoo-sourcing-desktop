<p align="center">
  <img src="./build/icon.png" width="96" height="96" alt="Pozoo Desktop" />
</p>

<h1 align="center">Pozoo Desktop</h1>

<p align="center">
  面向海外买家的 AI 全球找厂与内置 WhatsApp 直聊桌面工作台（支持 macOS 与 Windows）。
</p>

<p align="center">
  <a href="https://pozoo-sourcing.shanechang.workers.dev/zh-cn/download">下载安装包</a> ·
  <a href="https://pozoo-sourcing.shanechang.workers.dev/zh-cn">官网</a> ·
  <a href="https://pozoo-sourcing.shanechang.workers.dev/zh-cn/mcp-setup">远端 MCP</a> ·
  <a href="./README.md">English</a>
</p>

---

## 核心特性

- **自带常用模型**：支持 DeepSeek、OpenAI、Claude、Gemini，或免 Key 直接登录 ChatGPT 账号。
- **开箱自带全球寻源能力**：免折腾 JSON 与插件，底层自动连接 Pozoo Global Sourcing MCP，将需求、图纸或 BOM 表转化为带 MOQ、参考 FOB、认证、车间实拍、直连邮箱与 WhatsApp 的真实源头厂清单。
- **本地知识库上下文**：支持本地品牌手册、规格书 PDF 与表格检索，让 AI 自动带入上下文精准找厂。
- **内置 WhatsApp 分屏直聊**：点击匹配工厂卡片中的 WhatsApp 按钮，直接在对话右侧拉起预填好询盘的 WhatsApp 窗口。

## 安装包下载

前往 [Releases](https://github.com/pozoo-org/pozoo-sourcing-desktop/releases/latest) 或 [官网下载页](https://pozoo-sourcing.shanechang.workers.dev/zh-cn/download) 获取最新版本：

- **macOS（Apple Silicon）**：`pozoo-desktop-*-mac-arm64.dmg`（或 `.zip`）
- **Windows（64 位）**：`pozoo-desktop-*-windows-x64.exe`

> **内测无签名版本首次打开说明**：
> - **macOS**：拖入「应用程序」后若提示无法验证开发者，执行一次 `xattr -cr "/Applications/Pozoo Desktop.app"`（或在「隐私与安全性」点击仍要打开）。
> - **Windows**：首次运行如弹出 SmartScreen，点击「更多信息 → 仍要运行」即可。

## 本地开发

```bash
pnpm install
pnpm dev
```

## 开源协议与致谢

本项目采用 [Apache License 2.0](./LICENSE) 开源协议，基于开源项目 [DeepChat](https://github.com/ThinkInAIXYZ/deepchat)（Apache-2.0）派生定制，上游归属声明见 [NOTICE](./NOTICE)。
