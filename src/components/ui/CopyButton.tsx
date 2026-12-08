import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '@/lib/clipboard';
import { cn } from '@/lib/cn';
import { useToast } from './ToastProvider';

export interface CopyButtonProps {
  value: string | (() => string);
  label?: string;
  copiedLabel?: string;
  toastMessage?: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'ghost' | 'primary';
  disabled?: boolean;
  className?: string;
}

export function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  toastMessage = 'Copied to clipboard',
  size = 'sm',
  variant = 'default',
  disabled = false,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const { success, error } = useToast();

  const handleCopy = async () => {
    const text = typeof value === 'function' ? value() : value;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      success(toastMessage);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      error('Failed to copy', 'Clipboard permission was denied by the browser.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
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
      {copied ? (
        <Check className={cn(size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4', 'text-emerald-500')} />
      ) : (
        <Copy className={cn(size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
