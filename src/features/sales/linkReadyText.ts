import type { TFunction } from 'i18next';
import type { PublicLinkSummary } from '../../types/portal';

/** The toast once a link is ready: sent by SMS or email, or (manual WhatsApp, FIN-10) waiting to be shared by hand. */
export const linkReadyText = (t: TFunction, link: PublicLinkSummary) =>
  link.channel === 'whatsapp'
    ? t('links.preparedToast', { recipient: link.recipient })
    : t('links.sentToast', { channel: t(`links.channel.${link.channel}`), recipient: link.recipient });
