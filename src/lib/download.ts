/**
 * Triggers a 100% local client-side file download from an in-memory string,
 * Blob, or binary buffer, revoking the Object URL promptly to free RAM.
 */
export function downloadFile(
  content: string | Blob | ArrayBuffer | Uint8Array,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob =
    content instanceof Blob
      ? content
      : content instanceof Uint8Array
        ? new Blob([content.slice()], { type: mimeType })
        : new Blob([content], { type: mimeType });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Allow browser download dispatch to start before releasing memory
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Formats a byte count into a human-readable string (e.g., "1.42 MB").
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 B';
  if (bytes < 0) return `-${formatBytes(Math.abs(bytes), decimals)}`;
  const k = 1024;
  const dm = Math.max(0, decimals);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${i === 0 ? Math.round(value) : value.toFixed(dm)} ${units[i]}`;
}
