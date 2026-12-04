import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { downloadExport, type ExportFormat } from '../api/export';
import { Button, ErrorText, Modal } from '../components/ui';
import { toast } from '../store/toastStore';

const FORMATS: { value: ExportFormat; label: string; hint: string }[] = [
  { value: 'md', label: 'Markdown', hint: 'Links, notes, relationships and experiments as a .md document.' },
  { value: 'pdf', label: 'PDF', hint: 'The same document, ready to print or send.' },
  { value: 'json', label: 'JSON', hint: 'Everything, including the text read from each page. For backups and scripts.' },
];

export default function ExportDialog({ wid, name, onClose }: { wid: string; name: string; onClose: () => void }) {
  const [format, setFormat] = useState<ExportFormat>('md');
  const download = useMutation({
    mutationFn: () => downloadExport(wid, format),
    onSuccess: (file) => toast.success(`Saved ${file}`),
  });

  return (
    <Modal title="Export workspace" description={name} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button loading={download.isPending} onClick={() => download.mutate()}>Download</Button>
      </>}>
      <fieldset className="space-y-2">
        <legend className="sr-only">Format</legend>
        {FORMATS.map((f) => (
          <label key={f.value}
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-surface-2 ${format === f.value ? 'border-accent bg-accent-soft/40' : 'border-border'}`}>
            <input type="radio" name="format" value={f.value} checked={format === f.value}
              onChange={() => { setFormat(f.value); download.reset(); }}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--rg-accent)]" />
            <span className="text-body">
              <span className="font-medium text-fg">{f.label}</span>
              <span className="mt-0.5 block text-body-sm text-fg-subtle">{f.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-3 space-y-2">
        <ErrorText error={download.error} />
      </div>
    </Modal>
  );
}
