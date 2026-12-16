import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CopyIcon, ExternalLinkIcon, MailIcon, MessageCircleIcon, MessageSquareTextIcon } from 'lucide-react';
import type { PublicLinkSummary } from '../../../types/portal';
import { whatsAppLink } from '../../portal/whatsapp';
import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';

/**
 * Confirms what was sent to the customer, by which channel, and lets staff copy the link if the client asks. A
 * manual-WhatsApp link (SMS off in Settings › Features) is not sent: "Open WhatsApp" opens the client's conversation
 * with the text ready, and staff press send.
 */
export function SentLinkDialog({
  link,
  onClose,
  onRevoke
}: {
  link: PublicLinkSummary | null;
  onClose: () => void;
  onRevoke?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const url = link ? `${window.location.origin}${link.path}` : '';
  /**
   * Opens the customer page in this tab. The demo's mock API keeps its data in this tab's memory, so a new tab
   * would not know the link; with a real backend the copied link works on any device.
   */
  const openAsCustomer = () => {
    if (!link) return;
    onClose();
    void navigate({ to: link.path });
  };
  const Icon =
    link?.channel === 'sms' ? MessageSquareTextIcon : link?.channel === 'whatsapp' ? MessageCircleIcon : MailIcon;
  const text = link ? f.l(link.message).replace(link.path, url) : '';
  const whatsApp = link?.channel === 'whatsapp' ? whatsAppLink(link.recipient, text) : null;

  return (
    <Dialog
      open={link !== null}
      onClose={onClose}
      title={link ? t(link.channel === 'whatsapp' ? `links.prepared.${link.kind}` : `links.sent.${link.kind}`) : ''}
      description={
        link
          ? link.channel === 'whatsapp'
            ? t('links.shareBy', { recipient: link.recipient })
            : t('links.sentTo', { channel: t(`links.channel.${link.channel}`), recipient: link.recipient })
          : undefined
      }
      footer={
        <>
          {onRevoke && (
            <Button size="sm" variant="ghost" onClick={onRevoke}>
              {t('links.revoke')}
            </Button>
          )}
          <Button
            size="sm"
            icon={<CopyIcon />}
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => toast.success(t('links.copied')),
                () => toast.error(t('common.errorTitle'))
              )
            }
          >
            {t('links.copy')}
          </Button>
          <Button
            size="sm"
            variant={whatsApp ? 'secondary' : 'primary'}
            icon={<ExternalLinkIcon />}
            onClick={openAsCustomer}
          >
            {t('links.open')}
          </Button>
          {whatsApp && (
            <Button
              size="sm"
              variant="primary"
              icon={<MessageCircleIcon />}
              onClick={() => window.open(whatsApp, '_blank', 'noopener,noreferrer')}
            >
              {t('links.openWhatsApp')}
            </Button>
          )}
        </>
      }
    >
      {link && (
        <div className="space-y-3 text-[13px]">
          <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
            <p className="min-w-0 whitespace-pre-line break-words">{text}</p>
          </div>
          <p className="text-xs text-fg-subtle">
            {t('links.expires', { date: f.date(link.expiresAt) })} · {t('links.resendNote')}
          </p>
        </div>
      )}
    </Dialog>
  );
}
