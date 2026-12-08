# LocalForge — Zero-Backend Developer & Vibe-Coder Super-App

A fast, privacy-first, **100% client-side** web application (static SPA) bringing together vibe-coding, LLM workflow, MCP/Agent routing, document conversion, and developer utilities — running entirely in browser RAM, Web Workers, and WebAssembly.

> **100% Local — Zero Data Leaves Your Browser.** No user files, logs, or secrets are ever uploaded to a backend server. Sensitive tool inputs stay strictly in volatile RAM; only UI preferences (theme, sidebar layout, pinned tool IDs) are stored in `localStorage`.

---

## Core Architecture Principles

- **Zero Backend Storage:** All parsing, scrubbing, diffing, tokenization, and conversions execute locally in the browser.
- **Lazy-Loaded Plugin Registry:** Every tool is registered in `src/registry/tools.ts` with dynamic `import()` so heavy dependencies and Web Workers load only when that tool is opened.
- **Non-Blocking UI:** CPU-intensive tasks (BPE tokenization, large code diffs, future DuckDB/PDF parsing) run in dedicated Web Workers (`src/workers/`).
- **Keyboard-First Navigation:** Global `Cmd+K` / `Ctrl+K` Command Palette with fuzzy search across tool names, categories, keywords, and quick actions.

---

## Current Tools & Roadmap Status

### Phase 0: App Shell, Tool Registry & Command Palette ✅
- Responsive collapsible categorized sidebar (desktop rail + mobile drawer) and dark/light theme toggle.
- Visible **"100% Local — Zero Data Leaves Your Browser"** privacy indicator with details popover.
- Global `Cmd+K` / `Ctrl+K` Command Palette with fuzzy matching and keyboard navigation.
- Reusable UI primitives (`Dropzone`, `SplitPane` / `SplitPaneEditor`, `CopyButton` with toast feedback, `DownloadButton`).
- Interactive **UI Primitives & Local Lab** sandbox tool.

### Phase 1: Vibe Coding & LLM Workflow Tools ✅
1. **Folder-to-Prompt Flattener** — Drop a local folder (`webkitdirectory` / File System Access API), auto-ignore `node_modules`/`.git`/lockfiles/binaries with editable `.gitignore`-style rules, and export XML or Markdown prompts with an ASCII tree and per-file token estimates.
2. **Pre-Prompt Secret & PII Scrubber** — Detect and redact API/cloud keys, JWTs, DB URIs, emails, IPv4s, and high-entropy secrets using regex + Shannon entropy scoring, with deterministic placeholders (`<AWS_KEY_1>`) and a 1-click **Re-hydrate** tab backed strictly by a volatile RAM vault.
3. **Token Counter & Context Visualizer** — Web Worker BPE tokenizer (`js-tiktoken/lite`, lazily loading `o200k_base` / `cl100k_base`) with a System Prompt vs. Tool Schemas vs. User Context stacked visualizer and cost estimates across Claude, Gemini, and OpenAI models.
4. **Structured Output Schema Studio** — Paste sample JSON to generate strict JSON Schema, TypeScript interfaces, Zod schemas, and Pydantic v2 models.
5. **AI Output & Code Diff Checker** — Web Worker side-by-side and unified line/word-level diff viewer with whitespace toggle and Git `.patch` export.
6. **Instruction File Builder** — Visual builder, stack presets, and live linter for `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, and `SKILL.md`.

### Upcoming Phases
- **Phase 2:** MCP & Agent Routing Tools (Universal MCP Config Generator, Router & Namespace Planner, Tool Schema Token Auditor, JSON-RPC Trace Inspector, Direct Localhost MCP Tester, Agent Workflow Visualizer)
- **Phase 3:** Document, File & Data Converters (PDF/DOCX/HTML to Markdown, DuckDB-WASM CSV/Parquet/JSONL SQL Explorer, Universal Config Converter, Markdown + Mermaid + KaTeX Studio, NDJSON Log Viewer)
- **Phase 4:** Core Developer & DevOps Utilities (JWT Decoder/Verifier, cURL to Code, Regex Lab, Cron Simulator, Crypto/ID Generator, CIDR Calculator)
- **Phase 5:** Frontend, UI & Quick Media Tools (UI Snippet Previewer, SVG Optimizer & JSX Converter, Image Compressor & Converter, Color & Contrast Checker)

See [zero_backend_developer_super_app_roadmap.md](./zero_backend_developer_super_app_roadmap.md) for the full master blueprint.

---

## Tech Stack

- **Framework:** React 19 + Vite 6 + TypeScript (strict)
- **Styling:** Tailwind CSS v4 + `lucide-react`
- **Routing & State:** React Router (`HashRouter` for static hosting) + Zustand
- **Lazy / Worker Engines:** `js-tiktoken/lite`, `diff`

---

## Getting Started

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Type-check and build static production bundle
npm run build

# Preview production build locally
npm run preview
```

---

## Project Structure

```text
src/
├── app/                # Layout, CommandPalette, ToolHost, HomeView
├── components/ui/      # Reusable primitives (Dropzone, SplitPane, CopyButton, Toast)
├── registry/           # ToolMetadata types & central lazy-loaded tool registry
├── store/              # Zustand UI preferences store (theme, sidebar, pins)
├── tools/
│   ├── foundation/     # Phase 0 UI Primitives & Local Lab
│   ├── vibe-coding/    # Phase 1 tools
│   ├── mcp-agents/     # Phase 2 tools (upcoming)
│   ├── data-docs/      # Phase 3 tools (upcoming)
│   ├── dev-utils/      # Phase 4 tools (upcoming)
│   └── frontend-media/ # Phase 5 tools (upcoming)
├── workers/            # Dedicated Web Workers (tokenizer, diff)
└── lib/                # Shared helpers (clipboard, download, entropy, fuzzy)
```

---

## License

MIT — see [LICENSE](./LICENSE).
