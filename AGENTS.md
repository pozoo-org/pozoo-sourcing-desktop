# Pozoo Desktop (`pozoo-sourcing-desktop`) — Repository Contract (`AGENTS.md`)

- **Role**: Cross-platform Electron desktop AI client for overseas B2B buyers — bundling BYOK / ChatGPT-login AI chat, local DuckDB knowledge base, pre-installed Pozoo Global Sourcing Remote MCP (`https://pozoo-sourcing.shanechang.workers.dev/mcp`), and an embedded persistent WhatsApp Web split-pane.
- **Open-Source Compliance**: Derived from `ThinkInAIXYZ/deepchat` under **Apache License 2.0**. Always keep `LICENSE` and `NOTICE` intact.
- **WhatsApp Compliance Boundary**: The built-in WhatsApp split-pane strictly loads official `https://web.whatsapp.com` inside an isolated persistent Electron `WebContentsView` (`partition: "persist:whatsapp"`) and routes clicked `https://wa.me/...` factory links directly into the split-pane with pre-filled messages for human review and manual send. NEVER implement headless protocol scraping, unofficial WhatsApp APIs, or automated bulk messaging.
- **Isolated Custom Code**: Keep Pozoo-specific modules cleanly separated (`src/main/desktop/whatsapp/`, `resources/skills/pozoo-sourcing/`, and minimal branded hooks) so upstream DeepChat merges stay low-friction.
- **Verification**: Always verify Electron main/preload/renderer build (`electron-vite build` or `electron-vite dev`) and live CDP / split-pane smoke before pushing.
