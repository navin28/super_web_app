import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as duckdb from '@duckdb/duckdb-wasm';
import duckdb_wasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import mvp_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import duckdb_wasm_eh from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import eh_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import { flexRender, type SortingState } from '@tanstack/react-table';
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowUpDown,
  Database,
  Loader2,
  Play,
  Search,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { CopyButton, DownloadButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { formatBytes } from '@/lib/download';

interface RegisteredTable {
  tableName: string;
  fileName: string;
  size: number;
  format: string;
  rowCount: number;
  columns: Array<{ name: string; type: string }>;
}

interface QueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  durationMs: number;
}

const SAMPLE_USERS_CSV = `user_id,name,plan,country,signup_date
1,Alice Chen,pro,US,2026-01-12
2,Bob Patel,enterprise,IN,2026-01-19
3,Clara Lindqvist,free,SE,2026-02-04
4,David Kim,pro,KR,2026-02-15
5,Elena Rossi,enterprise,IT,2026-03-01
6,Farid Al-Mansoor,pro,AE,2026-03-14`;

const SAMPLE_ORDERS_CSV = `order_id,user_id,amount_usd,status,created_at
101,1,49.00,paid,2026-03-02
102,2,299.00,paid,2026-03-05
103,1,49.00,paid,2026-04-02
104,4,49.00,refunded,2026-04-06
105,5,599.00,paid,2026-04-09
106,2,299.00,paid,2026-04-11
107,6,99.00,paid,2026-04-12`;

const DEFAULT_JOIN_SQL = `SELECT
  u.plan,
  COUNT(o.order_id) AS total_orders,
  ROUND(SUM(o.amount_usd), 2) AS revenue_usd,
  ROUND(AVG(o.amount_usd), 2) AS avg_order
FROM users u
JOIN orders o ON u.user_id = o.user_id
WHERE o.status = 'paid'
GROUP BY u.plan
ORDER BY revenue_usd DESC;`;

function sanitizeTableName(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '');
  const clean = base.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  const safe = clean || 'table_data';
  return /^[0-9]/.test(safe) ? `t_${safe}` : safe;
}

function serializeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'bigint') return val.toString();
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function rowsToCsv(columns: string[], rows: Array<Record<string, unknown>>): string {
  const escape = (v: string) =>
    /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const header = columns.map(escape).join(',');
  const body = rows.map((row) =>
    columns.map((col) => escape(serializeCell(row[col]))).join(',')
  );
  return [header, ...body].join('\n');
}

export default function DataSqlExplorer() {
  const { success, error, info } = useToast();
  const [engineState, setEngineState] = useState<'booting' | 'ready' | 'error'>('booting');
  const [engineError, setEngineError] = useState('');
  const [tables, setTables] = useState<RegisteredTable[]>([]);
  const [sql, setSql] = useState("SELECT 'Drop a CSV, TSV, Parquet, or JSONL file — or click Load Sample Datasets' AS hint;");
  const [isQuerying, setIsQuerying] = useState(false);
  const [queryError, setQueryError] = useState('');
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);

  const dbRef = useRef<duckdb.AsyncDuckDB | null>(null);
  const connRef = useRef<duckdb.AsyncDuckDBConnection | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);

  // Boot DuckDB-WASM strictly from local Vite static assets (zero external CDN)
  useEffect(() => {
    let cancelled = false;
    let workerInstance: Worker | null = null;
    let dbInstance: duckdb.AsyncDuckDB | null = null;
    let connInstance: duckdb.AsyncDuckDBConnection | null = null;

    async function bootDuckDb() {
      try {
        const MANUAL_BUNDLES: duckdb.DuckDBBundles = {
          mvp: {
            mainModule: duckdb_wasm,
            mainWorker: mvp_worker,
          },
          eh: {
            mainModule: duckdb_wasm_eh,
            mainWorker: eh_worker,
          },
        };
        const bundle = await duckdb.selectBundle(MANUAL_BUNDLES);
        workerInstance = new Worker(bundle.mainWorker!);
        const logger = new duckdb.VoidLogger();
        dbInstance = new duckdb.AsyncDuckDB(logger, workerInstance);
        await dbInstance.instantiate(bundle.mainModule, bundle.pthreadWorker);
        connInstance = await dbInstance.connect();

        if (cancelled) {
          await connInstance.close();
          await dbInstance.terminate();
          workerInstance.terminate();
          return;
        }

        dbRef.current = dbInstance;
        connRef.current = connInstance;
        setEngineState('ready');
      } catch (err) {
        if (!cancelled) {
          setEngineState('error');
          setEngineError(
            err instanceof Error ? err.message : 'Failed to initialize DuckDB-WASM.'
          );
        }
      }
    }

    void bootDuckDb();

    return () => {
      cancelled = true;
      void (async () => {
        try {
          await connInstance?.close();
          await dbInstance?.terminate();
          workerInstance?.terminate();
        } catch {
          // ignore cleanup errors
        }
      })();
    };
  }, []);

  const executeQuery = useCallback(
    async (sqlText: string) => {
      const conn = connRef.current;
      if (!conn || !sqlText.trim()) return;

      setIsQuerying(true);
      setQueryError('');
      const start = performance.now();
      try {
        const arrowTable = await conn.query(sqlText);
        const columns = arrowTable.schema.fields.map((f) => f.name);
        const rawRows = arrowTable.toArray();
        const rows: Array<Record<string, unknown>> = rawRows.map((rowObj) => {
          const plain: Record<string, unknown> = {};
          const jsonRow =
            typeof (rowObj as { toJSON?: () => Record<string, unknown> }).toJSON === 'function'
              ? (rowObj as { toJSON: () => Record<string, unknown> }).toJSON()
              : (rowObj as Record<string, unknown>);
          for (const col of columns) {
            const val = jsonRow[col];
            plain[col] = typeof val === 'bigint' ? val.toString() : val;
          }
          return plain;
        });

        setQueryResult({
          columns,
          rows,
          durationMs: Number((performance.now() - start).toFixed(1)),
        });
        setSorting([]);
      } catch (err) {
        setQueryError(err instanceof Error ? err.message : 'SQL execution failed.');
      } finally {
        setIsQuerying(false);
      }
    },
    []
  );

  const registerFileInDuckDb = useCallback(
    async (file: File, existingNames: Set<string>): Promise<RegisteredTable> => {
      const db = dbRef.current;
      const conn = connRef.current;
      if (!db || !conn) throw new Error('DuckDB-WASM is not ready yet.');

      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'csv';
      let tableName = sanitizeTableName(file.name);
      let suffix = 2;
      while (existingNames.has(tableName)) {
        tableName = `${sanitizeTableName(file.name)}_${suffix++}`;
      }
      existingNames.add(tableName);

      // Register directly as a streaming File handle (handles 100MB+ files without duplicating in JS heap)
      const registeredPath = `${tableName}.${ext}`;
      await db.registerFileHandle(
        registeredPath,
        file,
        duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
        true
      );

      let createViewSql = '';
      if (ext === 'parquet') {
        createViewSql = `CREATE OR REPLACE VIEW "${tableName}" AS SELECT * FROM read_parquet('${registeredPath}')`;
      } else if (ext === 'jsonl' || ext === 'ndjson' || ext === 'json') {
        createViewSql = `CREATE OR REPLACE VIEW "${tableName}" AS SELECT * FROM read_json_auto('${registeredPath}')`;
      } else if (ext === 'tsv') {
        createViewSql = `CREATE OR REPLACE VIEW "${tableName}" AS SELECT * FROM read_csv_auto('${registeredPath}', delim='\\t')`;
      } else {
        createViewSql = `CREATE OR REPLACE VIEW "${tableName}" AS SELECT * FROM read_csv_auto('${registeredPath}')`;
      }

      await conn.query(createViewSql);

      const [countRes, descRes] = await Promise.all([
        conn.query(`SELECT COUNT(*)::BIGINT AS cnt FROM "${tableName}"`),
        conn.query(`DESCRIBE "${tableName}"`),
      ]);

      const countArr = countRes.toArray();
      const rowCount = Number(countArr[0]?.cnt ?? 0);
      const columns = descRes.toArray().map((r) => ({
        name: String(r.column_name),
        type: String(r.column_type),
      }));

      return {
        tableName,
        fileName: file.name,
        size: file.size,
        format: ext.toUpperCase(),
        rowCount,
        columns,
      };
    },
    []
  );

  const handleFilesSelected = async (files: File[]) => {
    if (engineState !== 'ready') {
      info('DuckDB-WASM is still initializing', 'Please wait a moment and try again.');
      return;
    }

    setIsQuerying(true);
    setQueryError('');
    try {
      const existingNames = new Set(tables.map((t) => t.tableName));
      const newlyLoaded: RegisteredTable[] = [];
      for (const file of files) {
        const meta = await registerFileInDuckDb(file, existingNames);
        newlyLoaded.push(meta);
      }

      setTables((prev) => [...prev, ...newlyLoaded]);
      const first = newlyLoaded[0];
      if (first) {
        const previewSql = `SELECT * FROM "${first.tableName}" LIMIT 500;`;
        setSql(previewSql);
        await executeQuery(previewSql);
      }
      success(
        `Mounted ${newlyLoaded.length} dataset${newlyLoaded.length === 1 ? '' : 's'} in DuckDB-WASM`,
        newlyLoaded.map((t) => `${t.tableName} (${t.rowCount.toLocaleString()} rows)`).join(', ')
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load file into DuckDB.';
      setQueryError(msg);
      error('Failed to mount file', msg);
    } finally {
      setIsQuerying(false);
    }
  };

  const handleLoadSampleDatasets = async () => {
    const usersFile = new File([SAMPLE_USERS_CSV], 'users.csv', { type: 'text/csv' });
    const ordersFile = new File([SAMPLE_ORDERS_CSV], 'orders.csv', { type: 'text/csv' });
    await handleFilesSelected([usersFile, ordersFile]);
    setSql(DEFAULT_JOIN_SQL);
    await executeQuery(DEFAULT_JOIN_SQL);
  };

  const handleDropTable = async (tableName: string) => {
    try {
      await connRef.current?.query(`DROP VIEW IF EXISTS "${tableName}"`);
      setTables((prev) => prev.filter((t) => t.tableName !== tableName));
    } catch {
      // ignore
    }
  };

  // TanStack Table setup (use accessorFn so dotted column names like "id.name" resolve flat keys instead of nested paths)
  const tableColumns = useMemo<LegacyColumnDef<Record<string, unknown>, unknown>[]>(
    () =>
      (queryResult?.columns ?? []).map((col, idx) => ({
        id: `${idx}:${col}`,
        accessorFn: (row) => row[col],
        header: col,
        cell: (cellInfo) => {
          const v = cellInfo.getValue();
          if (v === null || v === undefined) {
            return <span className="italic text-slate-400 dark:text-zinc-600">NULL</span>;
          }
          return serializeCell(v);
        },
      })),
    [queryResult?.columns]
  );

  const table = useLegacyTable({
    data: queryResult?.rows ?? [],
    columns: tableColumns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const filteredRows = table.getRowModel().rows;

  const rowVirtualizer = useVirtualizer({
    count: filteredRows.length,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => 34,
    overscan: 14,
  });

  const exportCsvContent = useCallback(() => {
    if (!queryResult) return '';
    return rowsToCsv(
      queryResult.columns,
      filteredRows.map((r) => r.original)
    );
  }, [queryResult, filteredRows]);

  const exportJsonContent = useCallback(
    () =>
      JSON.stringify(
        filteredRows.map((r) => r.original),
        null,
        2
      ),
    [filteredRows]
  );

  return (
    <div className="space-y-4">
      {/* Engine Status & Sample Loader */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex items-center gap-2.5 text-xs">
          <Database className="h-4 w-4 text-emerald-500" />
          <span className="font-semibold text-slate-800 dark:text-zinc-100">
            DuckDB-WASM Local Engine
          </span>
          {engineState === 'booting' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading WASM…
            </span>
          )}
          {engineState === 'ready' && (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
              Ready ({tables.length} mounted)
            </span>
          )}
          {engineState === 'error' && (
            <span className="rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] text-rose-600 dark:text-rose-400">
              Error: {engineError}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={engineState !== 'ready' || isQuerying}
          onClick={handleLoadSampleDatasets}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/15 disabled:opacity-40 dark:text-emerald-400"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Load Sample Datasets (JOIN Demo)</span>
        </button>
      </div>

      {/* Dropzone */}
      <Dropzone
        multiple
        compact={tables.length > 0}
        accept=".csv,.tsv,.parquet,.jsonl,.ndjson,.json"
        disabled={engineState !== 'ready'}
        onFilesSelected={handleFilesSelected}
        title={
          tables.length > 0
            ? 'Drop additional CSV / TSV / Parquet / JSONL files to JOIN'
            : 'Drop CSV, TSV, Parquet, or JSONL files (supports 100MB+ local files)'
        }
        description="Files mount directly via DuckDB-WASM FileReader inside a Web Worker — zero uploads."
      />

      {/* Main Explorer Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Mounted Tables & Schemas */}
        <div className="lg:col-span-3">
          <PaneCard
            title="Mounted Tables"
            subtitle={`${tables.length}`}
            className="h-full min-h-[480px]"
          >
            {tables.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 dark:text-zinc-500">
                Drop one or more files above (or click &ldquo;Load Sample Datasets&rdquo;) to query
                them with full SQL.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {tables.map((t) => (
                  <div key={t.tableName} className="space-y-1.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const q = `SELECT * FROM "${t.tableName}" LIMIT 500;`;
                          setSql(q);
                          void executeQuery(q);
                        }}
                        className="flex min-w-0 items-center gap-1.5 font-mono text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        <Table2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.tableName}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDropTable(t.tableName)}
                        aria-label={`Unmount ${t.tableName}`}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                      {t.format} • {t.rowCount.toLocaleString()} rows • {formatBytes(t.size)}
                    </p>
                    <ul className="max-h-36 space-y-0.5 overflow-y-auto pt-1 font-mono text-[11px]">
                      {t.columns.map((c) => (
                        <li
                          key={c.name}
                          className="flex items-center justify-between gap-2 text-slate-600 dark:text-zinc-400"
                        >
                          <span className="truncate">{c.name}</span>
                          <span className="shrink-0 text-[10px] text-slate-400 dark:text-zinc-500">
                            {c.type}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </PaneCard>
        </div>

        {/* Right: SQL Editor + Virtualized Results Grid */}
        <div className="space-y-4 lg:col-span-9">
          <PaneCard
            title="DuckDB SQL Query"
            subtitle="⌘↵ / Ctrl+Enter to run"
            className="min-h-[165px]"
            actions={
              <button
                type="button"
                disabled={engineState !== 'ready' || isQuerying}
                onClick={() => void executeQuery(sql)}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                {isQuerying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Run SQL</span>
              </button>
            }
          >
            <textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void executeQuery(sql);
                }
              }}
              rows={5}
              spellCheck={false}
              className="w-full resize-y bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>

          {queryError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-700 dark:text-rose-300">
              {queryError}
            </div>
          )}

          {/* Virtualized Results Table */}
          <PaneCard
            title="Query Results"
            subtitle={
              queryResult
                ? `${filteredRows.length.toLocaleString()} rows • ${queryResult.columns.length} cols • ${queryResult.durationMs}ms`
                : 'no results yet'
            }
            className="min-h-[380px]"
            actions={
              queryResult && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950">
                    <Search className="h-3 w-3 text-slate-400" />
                    <input
                      type="text"
                      value={globalFilter}
                      onChange={(e) => setGlobalFilter(e.target.value)}
                      placeholder="Filter rows..."
                      className="w-28 bg-transparent text-xs focus:outline-none"
                    />
                  </div>
                  <CopyButton
                    value={exportCsvContent}
                    label="Copy CSV"
                    toastMessage="Copied filtered rows as CSV"
                  />
                  <DownloadButton
                    content={exportCsvContent}
                    filename="query-results.csv"
                    mimeType="text/csv;charset=utf-8"
                    label="CSV"
                  />
                  <DownloadButton
                    content={exportJsonContent}
                    filename="query-results.json"
                    mimeType="application/json;charset=utf-8"
                    label="JSON"
                  />
                </div>
              )
            }
          >
            {!queryResult || queryResult.columns.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400 dark:text-zinc-500">
                Execute a SQL query above to inspect results in the virtualized grid.
              </div>
            ) : (
              <div
                ref={tableScrollRef}
                className="h-[340px] w-full overflow-auto font-mono text-xs"
              >
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900">
                    {table.getHeaderGroups().map((headerGroup) => (
                      <tr key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <th
                            key={header.id}
                            onClick={header.column.getToggleSortingHandler()}
                            className="cursor-pointer select-none whitespace-nowrap border-r border-slate-200/70 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-200/60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <span className="inline-flex items-center gap-1">
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="h-3 w-3 opacity-45" />
                            </span>
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {rowVirtualizer.getVirtualItems().length > 0 && (
                      <tr
                        style={{
                          height: `${rowVirtualizer.getVirtualItems()[0].start}px`,
                        }}
                      />
                    )}
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const row = filteredRows[virtualRow.index];
                      return (
                        <tr
                          key={row.id}
                          style={{ height: `${virtualRow.size}px` }}
                          className="border-b border-slate-100 hover:bg-slate-50 dark:border-zinc-800/70 dark:hover:bg-zinc-800/40"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td
                              key={cell.id}
                              className="max-w-[280px] truncate whitespace-nowrap border-r border-slate-100 px-3 py-1.5 text-slate-700 dark:border-zinc-800/50 dark:text-zinc-300"
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    {rowVirtualizer.getVirtualItems().length > 0 && (
                      <tr
                        style={{
                          height: `${
                            rowVirtualizer.getTotalSize() -
                            rowVirtualizer.getVirtualItems()[
                              rowVirtualizer.getVirtualItems().length - 1
                            ].end
                          }px`,
                        }}
                      />
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
