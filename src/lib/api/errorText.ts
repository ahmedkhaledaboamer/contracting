import type { TFunction } from 'i18next';
import { i18n } from '../i18n';
import { isApiError } from './errors';

/**
 * The text to show for a failed write. Refusals carry a translation key as the message (for example
 * 'contracts.blocked.payment'), so the user sees the actual reason; anything else gets `fallback`.
 * The mock answers a business rule with 409; the Laravel backend answers most of them with 422 and no field errors,
 * and uses 410 (expired link), 429 (too many attempts), 501 / 503 (provider not connected or failed) with keys too.
 */
export function errorText(t: TFunction, error: unknown, fallback = 'common.errorTitle'): string {
  if (!isApiError(error)) return t(fallback);
  if (error.status === 403) return t(i18n.exists(error.message) ? error.message : 'common.forbiddenAction');
  if (error.kind === 'network' || error.status === 401) return t(fallback);
  const fieldsOnly = error.kind === 'validation' && Object.keys(error.fieldErrors ?? {}).length > 0;
  if (!fieldsOnly && i18n.exists(error.message)) return t(error.message);
  return t(fallback);
}
