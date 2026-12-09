import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { GripVertical } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SplitPaneProps {
  left: ReactNode;
  right: ReactNode;
  initialRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  className?: string;
}

export function SplitPane({
  left,
  right,
  initialRatio = 50,
  minRatio = 22,
  maxRatio = 78,
  className,
}: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(initialRatio);
  const [isDragging, setIsDragging] = useState(false);

  const clamp = useCallback(
    (val: number) => Math.min(maxRatio, Math.max(minRatio, val)),
    [minRatio, maxRatio]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setRatio(clamp(pct));
    };

    const handlePointerUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isDragging, clamp]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setRatio((r) => clamp(r - 4));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setRatio((r) => clamp(r + 4));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setRatio(initialRatio);
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'flex w-full flex-col gap-3 lg:flex-row lg:gap-0',
        className
      )}
    >
      <div
        style={{ flexBasis: `${ratio}%` }}
        className="flex min-w-0 flex-1 flex-col lg:shrink-0 lg:grow-0"
      >
        {left}
      </div>

      {/* Desktop interactive resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={Math.round(ratio)}
        aria-valuemin={minRatio}
        aria-valuemax={maxRatio}
        tabIndex={0}
        title="Drag to resize panes (double-click to reset)"
        onPointerDown={() => setIsDragging(true)}
        onDoubleClick={() => setRatio(initialRatio)}
        onKeyDown={handleKeyDown}
        className={cn(
          'hidden w-3 shrink-0 cursor-col-resize items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 lg:flex',
          isDragging
            ? 'bg-emerald-500/15 text-emerald-500'
            : 'text-slate-300 hover:bg-slate-200/70 hover:text-slate-500 dark:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-400'
        )}
      >
        <GripVertical className="h-4 w-4" />
      </div>

      <div
        style={{ flexBasis: `${100 - ratio}%` }}
        className="flex min-w-0 flex-1 flex-col lg:shrink-0 lg:grow-0"
      >
        {right}
      </div>
    </div>
  );
}

export interface PaneCardProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function PaneCard({
  title,
  subtitle,
  actions,
  footer,
  children,
  className,
}: PaneCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex min-w-0 items-baseline gap-2">
          <h3 className="truncate text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
            {title}
          </h3>
          {subtitle && (
            <span className="truncate font-mono text-[11px] text-slate-400 dark:text-zinc-500">
              {subtitle}
            </span>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>

      <div className="relative flex-1 overflow-auto">{children}</div>

      {footer && (
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-3.5 py-1.5 font-mono text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-400">
          {footer}
        </div>
      )}
    </div>
  );
}

export interface SplitPaneEditorProps {
  leftTitle: string;
  leftSubtitle?: string;
  leftValue: string;
  onLeftChange: (value: string) => void;
  leftPlaceholder?: string;
  leftActions?: ReactNode;
  rightTitle: string;
  rightSubtitle?: string;
  rightValue?: string;
  onRightChange?: (value: string) => void;
  rightPlaceholder?: string;
  rightReadOnly?: boolean;
  rightActions?: ReactNode;
  rightCustomContent?: ReactNode;
  minHeightClass?: string;
  initialRatio?: number;
  className?: string;
}

export function SplitPaneEditor({
  leftTitle,
  leftSubtitle,
  leftValue,
  onLeftChange,
  leftPlaceholder = 'Paste or type input here...',
  leftActions,
  rightTitle,
  rightSubtitle,
  rightValue = '',
  onRightChange,
  rightPlaceholder = 'Output will appear here...',
  rightReadOnly = true,
  rightActions,
  rightCustomContent,
  minHeightClass = 'min-h-[380px]',
  initialRatio = 50,
  className,
}: SplitPaneEditorProps) {
  const leftLines = leftValue ? leftValue.split('\n').length : 0;
  const rightLines = rightValue ? rightValue.split('\n').length : 0;

  return (
    <SplitPane
      initialRatio={initialRatio}
      className={className}
      left={
        <PaneCard
          title={leftTitle}
          subtitle={leftSubtitle}
          actions={leftActions}
          className={cn('h-full', minHeightClass)}
          footer={
            <>
              <span>{leftLines} lines</span>
              <span>{leftValue.length.toLocaleString()} chars</span>
            </>
          }
        >
          <textarea
            value={leftValue}
            onChange={(e) => onLeftChange(e.target.value)}
            placeholder={leftPlaceholder}
            spellCheck={false}
            className="h-full min-h-[260px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-600"
          />
        </PaneCard>
      }
      right={
        <PaneCard
          title={rightTitle}
          subtitle={rightSubtitle}
          actions={rightActions}
          className={cn('h-full', minHeightClass)}
          footer={
            rightCustomContent ? undefined : (
              <>
                <span>{rightLines} lines</span>
                <span>{rightValue.length.toLocaleString()} chars</span>
              </>
            )
          }
        >
          {rightCustomContent ? (
            rightCustomContent
          ) : (
            <textarea
              value={rightValue}
              onChange={(e) => onRightChange?.(e.target.value)}
              readOnly={rightReadOnly}
              placeholder={rightPlaceholder}
              spellCheck={false}
              className="h-full min-h-[260px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-600"
            />
          )}
        </PaneCard>
      }
    />
  );
}
