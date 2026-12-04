import { http } from './client';

export type ExportFormat = 'md' | 'pdf' | 'json';

/** Fetches the export with the user's token and hands it to the browser as a file download. */
export async function downloadExport(wid: string, format: ExportFormat): Promise<string> {
  const response = await http.get<Blob>(`/workspaces/${wid}/export`, { params: { format }, responseType: 'blob' });
  const name = fileName(response.headers['content-disposition']) ?? `workspace.${format}`;
  saveBlob(response.data, name);
  return name;
}

export function fileName(disposition: unknown): string | null {
  if (typeof disposition !== 'string') {
    return null;
  }
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match ? match[1] : null;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // the click starts the download straight away, but some browsers read the URL a moment later
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
