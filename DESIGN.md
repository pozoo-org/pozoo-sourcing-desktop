---
name: Pozoo Desktop
description: Global AI sourcing and direct WhatsApp factory workspace for overseas B2B buyers.
archetype: calm-editorial + high-density-workbench
colors:
  light:
    canvas: "#FAFBF9"
    sidebar: "#F2F5F3"
    surface: "#FFFFFF"
    elevated: "#E7EFEA"
    ink: "#151E1A"
    ink-secondary: "#43534C"
    ink-muted: "#5E7068"
    rule: "#DAE3DE"
    accent: "#0E4430"
    accent-hover: "#0A3324"
    brand-emerald: "#26BA83"
    whatsapp: "#128C4A"
  dark:
    canvas: "#0E1412"
    sidebar: "#0B110F"
    surface: "#151D1A"
    elevated: "#1A2520"
    ink: "#EFF5F2"
    ink-secondary: "#B4C4BC"
    ink-muted: "#899E94"
    rule: "#26362F"
    accent: "#26BA83"
    accent-hover: "#32CC92"
    brand-emerald: "#26BA83"
    whatsapp: "#25D366"
---

# Pozoo Desktop Design System (`DESIGN.md`)

Mirrors the Pozoo Global Sourcing web visual language (`pozoo-sourcing`): warm editorial paper ground (`#FAFBF9`), calm sage-ivory navigation rail (`#F2F5F3`), deep forest emerald primary accents (`#0E4430` light / `#26BA83` dark), crisp `1px` structural borders (`#DAE3DE` / `#26362F`), and zero developer/plugin chrome.

## Product Surface Guardrails
- Hide internal MCP/plugin/ACP/runtime plumbing from the buyer UI; `pozoo-sourcing` and local knowledge search run silently out of the box.
- Focus AI model onboarding on DeepSeek, OpenAI, Claude, Gemini, and ChatGPT sign-in; fold secondary providers under a collapsible disclosure.
- Present the right-hand factory messenger strictly as **WhatsApp** (never "WhatsApp Web" or "网页版"), backed by an isolated persistent official session with manual human send.
