<p align="center">
  <img src="./build/icon.png" width="96" height="96" alt="Pozoo Desktop" />
</p>

<h1 align="center">Pozoo Desktop</h1>

<p align="center">
  AI-native global factory sourcing workspace with built-in WhatsApp supplier chat for macOS and Windows.
</p>

<p align="center">
  <a href="https://pozoo-sourcing.shanechang.workers.dev/download">Download</a> ·
  <a href="https://pozoo-sourcing.shanechang.workers.dev">Website</a> ·
  <a href="https://pozoo-sourcing.shanechang.workers.dev/mcp-setup">Remote MCP</a> ·
  <a href="./README.zh.md">简体中文</a>
</p>

---

## What It Does

Pozoo Desktop lets international B2B buyers connect directly with audited OEM/ODM manufacturers worldwide — without configuring JSON files, plugins, or separate accounts:

- **Bring Your Own AI Model**: Connect DeepSeek, OpenAI, Claude, Gemini, or sign in with your ChatGPT plan.
- **Built-In Global Sourcing MCP**: Pre-connected to the Pozoo Global Sourcing Network so your AI turns product specs, PDFs, and BOM spreadsheets into live verified factory dossiers (MOQ, FOB pricing, certifications, workshop photos, direct emails, and WhatsApp links).
- **Local Knowledge Base**: Index local brand manuals, technical drawings, and Excel BOMs so your AI reuses full context automatically.
- **Integrated WhatsApp Split-Pane**: Click any matched factory's WhatsApp button to open WhatsApp right beside your AI chat with a pre-filled inquiry ready to send.

## Download

Grab the latest installer from [Releases](https://github.com/pozoo-org/pozoo-sourcing-desktop/releases/latest) or via [pozoo-sourcing.shanechang.workers.dev/download](https://pozoo-sourcing.shanechang.workers.dev/download):

- **macOS (Apple Silicon)**: `pozoo-desktop-*-mac-arm64.dmg` (or `.zip`)
- **Windows (64-bit)**: `pozoo-desktop-*-windows-x64.exe`

> **First-launch preview build note**: Preview installers are currently unsigned.
> - **macOS**: After dragging `Pozoo Desktop.app` to Applications, run `xattr -cr "/Applications/Pozoo Desktop.app"` once (or allow it in *System Settings → Privacy & Security*).
> - **Windows**: If SmartScreen appears on first launch, click *More info → Run anyway*.

## Development

```bash
pnpm install
pnpm dev
```

Build installers locally:

```bash
pnpm run build:win    # Windows x64
pnpm run build:mac    # macOS Apple Silicon
```

## License & Attribution

Licensed under the [Apache License 2.0](./LICENSE).

Built on the open-source foundation of [DeepChat](https://github.com/ThinkInAIXYZ/deepchat) (`ThinkInAIXYZ/deepchat`, Apache-2.0). See [NOTICE](./NOTICE) for upstream attribution details.
