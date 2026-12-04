import { useTelegram, useTelegramLink, useTelegramUnlink } from '../api/notify';
import { ExternalIcon } from '../components/icons';
import { Badge, Button, ErrorText, Modal, Skeleton } from '../components/ui';

export default function TelegramDialog({ onClose }: { onClose: () => void }) {
  const link = useTelegramLink();
  const pending = link.isSuccess;
  const status = useTelegram(pending);
  const unlink = useTelegramUnlink();
  const linked = status.data?.linked === true;

  return (
    <Modal title="Telegram" description="Get approval requests on your phone and answer them there." onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      {status.isPending ? <Skeleton className="h-20" /> : !status.data?.enabled ? (
        <p className="text-body text-fg-muted">
          Telegram is not set up on this server. The person running it has to add a bot token from BotFather as
          TELEGRAM_BOT_TOKEN in .env and restart the backend.
        </p>
      ) : linked ? (
        <div className="space-y-3 text-body">
          <p className="flex items-center gap-2 text-fg">
            <Badge tone="success" dot>Linked</Badge>
            {status.data.botUsername && <span className="text-fg-subtle">@{status.data.botUsername}</span>}
          </p>
          <p className="text-fg-muted">
            When an agent waits for approval in a workspace where you are an owner or editor, the bot sends it with
            Approve and Reject buttons. Send /help to the bot for the other commands.
          </p>
          <Button variant="secondary" loading={unlink.isPending}
            onClick={() => unlink.mutate(undefined, { onSuccess: () => link.reset() })}>Unlink Telegram</Button>
        </div>
      ) : (
        <div className="space-y-3 text-body">
          <p className="text-fg-muted">
            Press the button, open the link in Telegram and press Start. The link works once and for 10 minutes.
          </p>
          {pending ? (
            <div className="space-y-2">
              <a href={link.data.url} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-accent-text hover:underline">
                Open @{status.data.botUsername} in Telegram <ExternalIcon size={14} />
              </a>
              <p role="status" className="text-body-sm text-fg-subtle">Waiting for you to press Start in Telegram…</p>
            </div>
          ) : (
            <Button loading={link.isPending} onClick={() => link.mutate(undefined, {
              onSuccess: (code) => window.open(code.url, '_blank', 'noopener'),
            })}>Link Telegram</Button>
          )}
        </div>
      )}
      <div className="mt-3"><ErrorText error={link.error ?? unlink.error ?? status.error} /></div>
    </Modal>
  );
}
