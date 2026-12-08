import { useRef, useState, type DragEvent, type InputHTMLAttributes, type KeyboardEvent } from 'react';
import { FolderUp, ShieldCheck, UploadCloud } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface DropzoneProps {
  onFilesSelected: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  directory?: boolean;
  title?: string;
  description?: string;
  hint?: string;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: FileSystemEntryLike[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

async function readEntryRecursively(entry: FileSystemEntryLike): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => {
          // Preserve relative path when dragged from a folder
          if (entry.fullPath && !(file as File & { webkitRelativePath?: string }).webkitRelativePath) {
            const cleanPath = entry.fullPath.replace(/^\/+/, '');
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: cleanPath,
                configurable: true,
              });
            } catch {
              // Ignore if browser marks property non-configurable
            }
          }
          resolve([file]);
        },
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: FileSystemEntryLike[] = [];

    const readBatch = (): Promise<void> =>
      new Promise((resolve) => {
        reader.readEntries(
          (batch) => {
            if (batch.length === 0) {
              resolve();
            } else {
              allEntries.push(...batch);
              void readBatch().then(resolve);
            }
          },
          () => resolve()
        );
      });

    await readBatch();
    const nested = await Promise.all(allEntries.map(readEntryRecursively));
    return nested.flat();
  }

  return [];
}

export function Dropzone({
  onFilesSelected,
  accept,
  multiple = true,
  directory = false,
  title,
  description,
  hint,
  compact = false,
  disabled = false,
  className,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;

    const items = e.dataTransfer?.items;
    if (directory && items && items.length > 0) {
      const entries: FileSystemEntryLike[] = [];
      for (let i = 0; i < items.length; i++) {
        const entry = (
          items[i] as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntryLike | null }
        ).webkitGetAsEntry?.();
        if (entry) entries.push(entry);
      }
      if (entries.length > 0) {
        const collected = (await Promise.all(entries.map(readEntryRecursively))).flat();
        if (collected.length > 0) {
          onFilesSelected(collected);
          return;
        }
      }
    }

    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      onFilesSelected(multiple ? files : [files[0]]);
    }
  };

  const directoryAttrs: InputHTMLAttributes<HTMLInputElement> & {
    webkitdirectory?: string;
    directory?: string;
  } = directory ? { webkitdirectory: '', directory: '' } : {};

  const Icon = directory ? FolderUp : UploadCloud;

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60',
        compact ? 'px-4 py-5' : 'px-6 py-9',
        isDragging
          ? 'border-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/10'
          : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/70 dark:border-zinc-700/90 dark:bg-zinc-900/50 dark:hover:border-zinc-600 dark:hover:bg-zinc-900',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple || directory}
        disabled={disabled}
        className="hidden"
        {...directoryAttrs}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            onFilesSelected(multiple || directory ? files : [files[0]]);
          }
          // Reset value so re-selecting the same file triggers onChange
          e.target.value = '';
        }}
      />

      <div
        className={cn(
          'mb-3 flex h-11 w-11 items-center justify-center rounded-xl border transition-transform group-hover:scale-105',
          isDragging
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
            : 'border-slate-200 bg-white text-slate-600 shadow-xs dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
        )}
      >
        <Icon className="h-5 w-5" />
      </div>

      <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
        {title ?? (directory ? 'Drop a local folder or click to browse' : 'Drop files here or click to browse')}
      </p>

      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-zinc-400">
        {description ??
          (accept
            ? `Accepted formats: ${accept}`
            : directory
              ? 'Files are scanned strictly in local browser memory.'
              : 'Supports local files of any size within browser memory.')}
      </p>

      {hint && (
        <p className="mt-1.5 font-mono text-[11px] text-slate-400 dark:text-zinc-500">{hint}</p>
      )}

      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="h-3 w-3" />
        <span>100% Local — Never Uploaded</span>
      </div>
    </div>
  );
}
