# Zero-Backend Developer & Vibe-Coder Super-App — Master Blueprint

## 1. Project Overview & Core Constraints
Build a fast, privacy-first, **100% client-side** web application (static SPA) containing a suite of developer, vibe-coding, document conversion, and MCP/Agent routing utilities.

### Non-Negotiable Rules for Implementation
1. **Zero Backend Storage:** All processing, parsing, and conversions must happen entirely in browser memory (RAM), Web Workers, or WebAssembly (WASM). No user files, logs, or secrets may ever be sent to a backend server.
2. **Lazy-Loaded Plugin Architecture:** Every tool must be a self-contained module registered in a central Tool Registry and loaded via dynamic `import()` so heavy WASM/PDF/SQL bundles are only downloaded when a user opens that specific tool.
3. **Non-Blocking UI:** Heavy operations (PDF parsing, large CSV/DuckDB queries, regex on large text, diffs) must run inside **Web Workers** to prevent freezing the main thread.
4. **Keyboard-First Navigation:** Include a global Command Palette (`Cmd+K` / `Ctrl+K`) for instant tool switching by name, category, or keyword.
5. **Volatile by Default:** Keep sensitive inputs in volatile RAM by default. Only persist user preferences (theme, pinned tools, saved MCP presets) in `localStorage` or `IndexedDB` when explicitly requested.

---

## 2. Recommended Tech Stack
- **Framework:** React + Vite + TypeScript (static build output)
- **Styling:** Tailwind CSS + `lucide-react` icons
- **State & Routing:** React Router (or hash/client routing) + lightweight state (Zustand or React Context)
- **Heavy Client-Side Libraries (Lazy-Loaded per Tool):**
  - Data & SQL: `@duckdb/duckdb-wasm`, `@tanstack/react-table`
  - Documents: `pdfjs-dist`, `mammoth`, `turndown`, `marked`, `mermaid`, `katex`
  - Code & Diff: `diff`, `@monaco-editor/react` (or CodeMirror 6)
  - Tokenization & Formats: `js-tiktoken`, `js-yaml`, `@iarna/toml`
  - Diagrams & Graphs: `@xyflow/react` (React Flow)

---

## 3. Core Architecture & Folder Structure
```text
src/
├── app/
│   ├── Layout.tsx              # Sidebar, top bar, "100% Local" badge
│   ├── CommandPalette.tsx      # Cmd+K instant search across all tools
│   └── ToolHost.tsx            # Suspense boundary + error boundary for active tool
├── registry/
│   ├── types.ts                # ToolMetadata interface (id, name, category, keywords, icon, loader)
│   └── tools.ts                # Central registry mapping tool IDs to lazy-loaded components
├── tools/
│   ├── vibe-coding/            # Phase 1 tools
│   ├── mcp-agents/             # Phase 2 tools
│   ├── data-docs/              # Phase 3 tools
│   ├── dev-utils/              # Phase 4 tools
│   └── frontend-media/         # Phase 5 tools
├── workers/                    # Dedicated Web Workers for heavy parsing
└── lib/                        # Shared utilities (copy-to-clipboard, file download, entropy calc)
```

---

## 4. Phased Implementation Roadmap

### Phase 0: App Shell, Tool Registry & Command Palette (Foundation)
**Goal:** Establish a clean, extensible foundation before building individual tools.
- [ ] Initialize Vite + React + TypeScript + Tailwind CSS project.
- [ ] Create the `ToolRegistry` pattern (`id`, `name`, `description`, `category`, `keywords`, `icon`, `component: () => import(...)`).
- [ ] Build the responsive App Shell: collapsible categorized sidebar, dark/light theme toggle, and a visible **"100% Local — Zero Data Leaves Your Browser"** privacy indicator.
- [ ] Implement the global `Cmd+K` / `Ctrl+K` Command Palette with fuzzy search across tool names and keywords.
- [ ] Add reusable UI primitives: Dropzone, Split-Pane Editor, Copy Button with toast feedback, and File Download helper.

---

### Phase 1: Vibe Coding & LLM Workflow Tools
**Goal:** Solve daily friction when preparing context, scrubbing secrets, and inspecting AI-generated code.
1. **Folder-to-Prompt Flattener**
   - Drag-and-drop a local directory (`webkitdirectory` / File System Access API).
   - Auto-ignore `node_modules`, `.git`, `dist`, lockfiles, and binary files (with editable `.gitignore`-style filter).
   - Export a single XML or Markdown prompt with a visual file tree and per-file token estimates.
2. **Pre-Prompt Secret & PII Scrubber**
   - Paste `.env` files, stack traces, or logs.
   - Detect and redact API keys, AWS/GCP credentials, JWTs, emails, and IPs using regex + Shannon entropy scoring.
   - Replace with deterministic placeholders (`<AWS_KEY_1>`) and provide a 1-click **Re-hydrate** tab (mapping stored strictly in RAM) to restore secrets in AI responses.
3. **Token Counter & Context Visualizer**
   - Live token count and cost estimation across Claude, Gemini, and OpenAI models (`js-tiktoken` / WASM).
   - Visual stacked bar breaking down System Prompt vs. Tool Schemas vs. User Context.
4. **Structured Output Schema Studio**
   - Paste sample JSON to generate strict JSON Schema, TypeScript interfaces, Zod schemas, and Pydantic models.
5. **AI Output & Code Diff Checker**
   - Side-by-side and unified line/word-level diff viewer for comparing LLM generations or refactors.
6. **Instruction File Builder**
   - Visual builder and linter for `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, and `SKILL.md` with stack presets.

---

### Phase 2: MCP (Model Context Protocol) & Agent Routing Tools
**Goal:** Eliminate friction when configuring MCP servers, auditing tool token bloat, and debugging JSON-RPC traces.
1. **Universal MCP Config Generator & Merger**
   - Visual form + JSON editor to build, validate, and merge `mcp.json` for Claude Desktop, Cursor, Windsurf, and CLI agents.
   - Support both `stdio` (`npx`/`uvx` args + env vars) and Streamable HTTP/SSE server configs.
2. **MCP Router & Namespace Planner**
   - Import multiple MCP server tool lists to detect tool-name collisions.
   - Assign prefixes/namespaces, tag tools as read-only vs. destructive, and export routing configs (e.g., for LiteLLM, FastMCP, or local MCP gateways).
3. **Tool Schema Token Auditor**
   - Paste an MCP `tools/list` JSON payload to calculate exact token cost per tool per turn.
   - Flag overly verbose descriptions/schemas and provide a compact-rewrite diff view.
4. **JSON-RPC 2.0 / MCP Trace Inspector**
   - Paste raw stdio or SSE logs to render a clean timeline of `initialize` -> `tools/list` -> `tools/call` steps, payload sizes, error codes, and latency.
5. **Direct Localhost MCP Tester**
   - Connect directly from the browser via `fetch` / `EventSource` to `http://localhost:...` or CORS-enabled remote MCP endpoints to list tools and fire test calls.
   - *Browser Constraint Note:* Since browsers cannot spawn local `stdio` processes directly, include a 1-click copyable local proxy snippet (e.g., `npx mcp-cors-proxy`) for testing local `stdio` servers.
6. **Agent Handoff & Workflow Visualizer**
   - Paste a multi-agent routing spec (YAML/JSON) to render an interactive node-and-edge graph using React Flow or Mermaid.js.

---

### Phase 3: Document, File & Data Converters
**Goal:** High-utility local file viewers and converters powered by WASM and Web Workers.
1. **PDF / DOCX / HTML to Clean Markdown**
   - Client-side conversion using `pdfjs-dist`, `mammoth`, and `turndown` to produce clean, LLM-ready Markdown with preserved headings and tables.
2. **CSV / TSV / Parquet / JSONL Explorer + SQL**
   - Powered by **DuckDB-WASM** + `@tanstack/react-table` (virtualized grid).
   - Support dropping 100MB+ files, running full SQL queries (`SELECT`, `GROUP BY`, `JOIN` across multiple dropped files), and exporting filtered CSV/JSON.
3. **Universal Config Converter & Query Tool**
   - Instant bidirectional conversion between JSON, YAML, TOML, XML, and `.env` with validation and JSONPath / JQ-style filtering.
4. **Markdown + Diagram Studio**
   - Split-pane editor with GitHub-Flavored Markdown, Mermaid diagrams, and KaTeX math rendering, plus 1-click PNG/SVG/PDF export.
5. **Structured Log / NDJSON Viewer**
   - Paste or drop CloudWatch, GCP, or Docker JSON logs to flatten nested fields, filter by severity/timestamp, and highlight stack traces in a virtualized list.

---

### Phase 4: Core Developer & DevOps Utilities
**Goal:** Fast, everyday Swiss Army knife tools.
1. **JWT Decoder & Verifier:** Decode headers/payloads, check `exp`/`iat` timestamps, and verify HMAC/RSA signatures locally via the Web Crypto API.
2. **cURL to Code Converter:** Convert raw `curl` commands into Python `requests`, JS `fetch`, Go `net/http`, and HTTPie.
3. **Regex Lab:** Live match highlighting, capture group inspector, and presets (IPv4/IPv6, SemVer, ISO dates, UUIDs).
4. **Cron Expression Simulator:** Plain-English translation + next 20 execution timestamps across selectable timezones (UTC, IST, EST, etc.).
5. **Crypto, Encoding & ID Generator:** Base64 (text & file), URL encode/decode, SHA-256/HMAC, and bulk UUIDv4/v7, ULID, NanoID generation.
6. **CIDR & Subnet Calculator:** IP range, netmask, usable host count, and subnet splitting.

---

### Phase 5: Frontend, UI & Quick Media Tools
**Goal:** Rapid prototyping utilities for vibe coders and frontend devs.
1. **Instant UI Snippet Previewer:** Paste AI-generated HTML/Tailwind or single-file React snippets into a sandboxed `iframe` with mobile/tablet/desktop viewport toggles.
2. **SVG Optimizer & JSX Converter:** Minify SVGs and convert them into clean React/Vue components.
3. **Image Compressor & Format Converter:** Client-side Canvas/WASM bulk conversion (PNG/JPG to WebP/AVIF), resizing, EXIF stripping, and favicon/OG pack generation.
4. **Color & Contrast Palette Checker:** HEX/RGB/HSL/OKLCH converter, Tailwind shade generator, and WCAG AA/AAA contrast checker.

---

## 5. Instructions for Antigravity (Execution Protocol)
When implementing this blueprint:
1. **Work strictly one phase at a time.** Do not scaffold Phase 2+ tools until the current phase is complete and verified.
2. **Register every new tool** in `src/registry/tools.ts` with appropriate search keywords so it automatically appears in the sidebar and `Cmd+K` palette.
3. **Verify zero network leakage:** Ensure no tool makes external API calls with user-provided data.
4. **Keep bundles lean:** Always lazy-load heavy dependencies (`duckdb-wasm`, `pdfjs-dist`, `monaco-editor`, `mermaid`) inside the specific tool module.
5. **At the end of each phase**, provide a brief summary of completed tools, any installed packages, and verify the production build (`npm run build`) succeeds cleanly.