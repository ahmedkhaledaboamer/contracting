import { hmacSha256Hex } from '../../lib/hmac';

/**
 * The mock's stand-in for the API's APP_KEY. The API derives the token the same way with its own key, so the two
 * never print the same token, only the same rule.
 */
const MOCK_APP_KEY = 'base64:mock-app-key-for-invoice-verification';

/**
 * The proof in an invoice's verify link, as the API's IssuedDocuments::verifyToken: HMAC-SHA256 of
 * "invoice-verify|<number>" with the app key, cut to 24 hex characters.
 */
export const invoiceVerifyToken = (code: string) => hmacSha256Hex(MOCK_APP_KEY, `invoice-verify|${code}`).slice(0, 24);

/** The public page a tax invoice's QR code opens. */
export const invoiceVerifyPath = (code: string) =>
  `/verify/invoice/${encodeURIComponent(code)}?t=${invoiceVerifyToken(code)}`;
