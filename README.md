# LocalForge — Zero-Backend Developer & Vibe-Coder Super-App

**Live App:** https://localforge.cc

A fast, privacy-first, **100% client-side** web application (static PWA) bringing together vibe-coding, LLM workflow, MCP/Agent routing, document conversion, and developer utilities — running entirely in browser RAM, Web Workers, and WebAssembly.

> **100% Local — Zero Data Leaves Your Browser.** No user files, logs, or secrets are ever uploaded to a backend server. Sensitive tool inputs stay strictly in volatile RAM; only UI preferences (theme, sidebar layout, pinned tool IDs) are stored in `localStorage`.

---

## Core Architecture Principles

- **Zero Backend Storage:** All parsing, scrubbing, diffing, tokenization, and conversions execute locally in the browser.
- **Lazy-Loaded Plugin Registry:** Every tool is registered in `src/registry/tools.ts` with dynamic `import()` so heavy dependencies and Web Workers load only when that tool is opened.
- **Non-Blocking UI:** CPU-intensive tasks (BPE tokenization, large code diffs, future DuckDB/PDF parsing) run in dedicated Web Workers (`src/workers/`).
- **Keyboard-First Navigation:** Global `Cmd+K` / `Ctrl+K` Command Palette with fuzzy search across tool names, categories, keywords, and quick actions.
- **PWA Offline Support:** Installable standalone desktop/mobile app (`vite-plugin-pwa` + Workbox) that precaches the lean app shell and caches lazy-loaded tool & WASM modules on first use for offline operation.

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

### Phase 2: MCP & Agent Routing Tools ✅
1. **Universal MCP Config Generator & Merger** — Visual builder, validator, optional local presets, and JSON merger for `mcp.json` across Claude Desktop, Cursor, Windsurf, CLI agents, and VS Code (`stdio`, Streamable HTTP, and SSE).
2. **MCP Router & Namespace Planner** — Import multiple MCP server `tools/list` payloads to detect tool-name collisions, assign namespace prefixes, classify read-only/write/destructive tools, and export LiteLLM YAML, FastMCP Python, or Gateway JSON routes.
3. **Tool Schema Token Auditor** — Dedicated Web Worker BPE auditor (`o200k_base`) calculating per-tool token cost per turn, flagging verbose schemas, and generating a compact-rewrite diff view.
4. **JSON-RPC 2.0 / MCP Trace Inspector** — Parse raw stdio NDJSON or SSE frames into a searchable timeline of `initialize` → `tools/list` → `tools/call` steps with latency bars, wire sizes, and error inspection.
5. **Direct Localhost MCP Tester** — Connect directly from the browser via `fetch` to `http://localhost:...` or CORS-enabled HTTP MCP endpoints to initialize, list tools, and run live `tools/call` tests, complete with 1-click `supergateway` / `mcp-cors-proxy` snippets.
6. **Agent Handoff & Workflow Visualizer** — Parse YAML/JSON multi-agent routing specs into an interactive React Flow node-and-edge graph with role styling, node inspector, and Mermaid flowchart export.

### Phase 3: Document, File & Data Converters ✅
1. **PDF / DOCX / HTML to Markdown** — Client-side conversion via `pdfjs-dist` (local worker), `mammoth/mammoth.browser`, and `turndown` with GFM table preservation for clean LLM-ready Markdown.
2. **CSV / Parquet / JSONL SQL Explorer** — Local **DuckDB-WASM** (bundled static WASM + Worker, zero CDN calls) + virtualized `@tanstack/react-table` grid supporting 100MB+ dropped files, multi-table SQL `JOIN` / `GROUP BY`, and filtered CSV/JSON exports.
3. **Universal Config Converter & Query Tool** — Bidirectional JSON, YAML, TOML, XML, and `.env` converter with live validation and JSONPath / JQ-style path queries.
4. **Markdown + Diagram Studio** — Split-pane GitHub-Flavored Markdown editor with live Mermaid diagram rendering, KaTeX math typesetting, DOMPurify sanitization, and 1-click SVG / PNG / PDF export.
5. **Structured Log / NDJSON Viewer** — Dedicated Web Worker parser for CloudWatch, GCP, Docker, and Pino JSON logs with severity filtering, dot-notation field flattening, stack trace highlighting, and a virtualized log list.

### Phase 4: Core Developer & DevOps Utilities ✅
1. **JWT Decoder & Verifier** — Decode JOSE headers and payloads, inspect `exp`/`iat`/`nbf` timestamps, and verify HMAC (`HS256`/`HS384`/`HS512`), RSA (`RS*`/`PS*`), and ECDSA (`ES256`/`ES384`) signatures locally via the Web Crypto API.
2. **cURL to Code Converter** — Convert raw `curl` commands into Python `requests`, JavaScript `fetch`, Go `net/http`, and HTTPie snippets.
3. **Regex Lab** — Web Worker regex tester with catastrophic-backtracking timeout guard, live match highlighting, capture group inspector, replace preview, and built-in presets (SemVer, IPv4/IPv6, ISO-8601, UUID, Email).
4. **Cron Expression Simulator** — Plain-English translation + next 20 timezone-aware execution timestamps (UTC, IST, EST/EDT, PST/PDT, London, Berlin, Singapore, Tokyo, Sydney).
5. **Crypto, Encoding & ID Generator** — Base64 (UTF-8, Base64URL & File Data URI), URL encode/decode, Web Crypto SHA-1/256/384/512, HMAC, file SHA-256 checksums, and bulk UUIDv4, UUIDv7, ULID, and NanoID generation.
6. **CIDR & Subnet Calculator** — IPv4 range, subnet/wildcard masks, usable host count, 32-bit network/host bit map, IP membership check, and subnet splitting with CSV export.

### Phase 5: Frontend, UI & Quick Media Tools ✅
1. **Instant UI Snippet Previewer** — Paste AI-generated HTML/Tailwind or single-file React (JSX/TSX compiled locally with `sucrase`) snippets into a sandboxed `<iframe sandbox="allow-scripts">` with Mobile (375px), Tablet (768px), and Desktop viewports.
2. **SVG Optimizer & JSX Converter** — Minifies SVGs locally (stripping comments/metadata, rounding coordinates, optional `currentColor`) with live dark/light/checker preview and 1-click React TSX, React JSX, and Vue 3 SFC conversion.
3. **Image Compressor & Favicon/OG Pack Generator** — Client-side Canvas bulk conversion (WebP/AVIF/JPEG/PNG), resizing, automatic EXIF/GPS stripping, ZIP download, plus a complete Favicon (`.ico`, 16/32/180/192/512px PNGs, `site.webmanifest`) & 1200×630 OG card pack generator.
4. **Color & Contrast Palette Checker** — Exact HEX/RGB/HSL/OKLCH converter, perceptual OKLCH 50–950 Tailwind `@theme` shade generator, and live WCAG 2.1 AA/AAA contrast checker.

See [zero_backend_developer_super_app_roadmap.md](./zero_backend_developer_super_app_roadmap.md) for the full master blueprint.

---

## Tech Stack

- **Framework:** React 19 + Vite 6 + TypeScript (strict)
- **Styling:** Tailwind CSS v4 + `lucide-react`
- **Routing & State:** React Router (`BrowserRouter` with pre-rendered per-tool static HTML + legacy `/#/` redirect) + Zustand
- **SEO & AI Discovery:** Build-time pre-rendered tool pages (`/tool/<id>`), JSON-LD (`SoftwareApplication` + `FAQPage` + `BreadcrumbList`), `sitemap.xml`, `robots.txt`, `/llms.txt`, `/llms-full.txt`, and `/tools.json`
- **Lazy / Worker / WASM Engines:** `js-tiktoken/lite`, `diff`, `@xyflow/react`, `js-yaml`, `@duckdb/duckdb-wasm`, `@tanstack/react-table`, `@tanstack/react-virtual`, `pdfjs-dist`, `mammoth`, `turndown`, `smol-toml`, `marked`, `mermaid`, `katex`, `dompurify`, `sucrase`, `jszip`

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
│   ├── mcp-agents/     # Phase 2 tools
│   ├── data-docs/      # Phase 3 tools
│   ├── dev-utils/      # Phase 4 tools
│   └── frontend-media/ # Phase 5 tools
├── workers/            # Dedicated Web Workers (tokenizer, schemaAudit, diff, logParser, regex)
└── lib/                # Shared helpers (clipboard, download, entropy, fuzzy)
```

---

## License

MIT — see [LICENSE](./LICENSE).
