import { Download } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadFile } from '@/lib/download';
import { useToast } from './ToastProvider';

export interface DownloadButtonProps {
  content:
    | string
    | Blob
    | ArrayBuffer
    | Uint8Array
    | (() => string | Blob | ArrayBuffer | Uint8Array);
  filename: string;
  mimeType?: string;
  label?: string;
  toastMessage?: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'ghost' | 'primary';
  disabled?: boolean;
  className?: string;
}

export function DownloadButton({
  content,
  filename,
  mimeType = 'text/plain;charset=utf-8',
  label = 'Download',
  toastMessage,
  size = 'sm',
  variant = 'default',
  disabled = false,
  className,
}: DownloadButtonProps) {
  const { success, error } = useToast();

  const handleDownload = () => {
    try {
      const payload = typeof content === 'function' ? content() : content;
      downloadFile(payload, filename, mimeType);
      success(toastMessage ?? `Downloaded ${filename}`, 'Generated 100% locally in your browser.');
    } catch {
      error('Download failed', 'Could not generate the local file.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        variant === 'default' &&
          'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800',
        variant === 'ghost' &&
          'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
        variant === 'primary' &&
          'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400',
        className
      )}
    >
      <Download className={cn(size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
      <span>{label}</span>
    </button>
  );
}
