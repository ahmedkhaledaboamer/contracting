import { useQuery } from '@tanstack/react-query';
import { isApiError } from '../../lib/api';
import { portalKeys } from '../../lib/api/queryKeys';
import { portalRepository } from './repository';

/** Link problems (404, 410) and a missing code (401) are answers, not failures: never retry them. */
const retry = (count: number, error: unknown) =>
  !(isApiError(error) && [401, 404, 410, 422, 429].includes(error.status)) && count < 2;

/** Proof of a verified SMS code, kept for this browser tab so a reload does not ask again. */
const sessionKey = (token: string) => `hh.portal.${token}`;
export const readPortalSession = (token: string) => {
  try {
    return sessionStorage.getItem(sessionKey(token)) ?? undefined;
  } catch {
    return undefined;
  }
};
export const savePortalSession = (token: string, session: string | undefined) => {
  try {
    if (session) sessionStorage.setItem(sessionKey(token), session);
    else sessionStorage.removeItem(sessionKey(token));
  } catch {
    /* storage unavailable: the customer will be asked for a code again */
  }
};

/**
 * The signing view. A stored code session the server no longer accepts (401) is dropped here and the view is
 * fetched again without it, which brings the customer back to the SMS code step.
 */
export const useSignView = (token: string, session: string | undefined) =>
  useQuery({
    queryKey: portalKeys.detail(`sign:${token}:${session ?? '-'}`),
    queryFn: async ({ signal }) => {
      try {
        return await portalRepository.getSign({ token, session }, signal);
      } catch (error) {
        if (!session || !(isApiError(error) && error.status === 401)) throw error;
        savePortalSession(token, undefined);
        return portalRepository.getSign({ token }, signal);
      }
    },
    retry
  });

/** Polls while a checkout is processing, until the gateway's webhook settles it. */
export const usePaySession = (token: string) =>
  useQuery({
    queryKey: portalKeys.detail(`pay:${token}`),
    queryFn: ({ signal }) => portalRepository.getPay({ token }, signal),
    retry,
    refetchInterval: (query) => (query.state.data?.checkout?.status === 'processing' ? 700 : false)
  });

export const useHandoverSession = (token: string) =>
  useQuery({
    queryKey: portalKeys.detail(`handover:${token}`),
    queryFn: ({ signal }) => portalRepository.getHandover({ token }, signal),
    retry
  });

export const useSharedInvoice = (token: string) =>
  useQuery({
    queryKey: portalKeys.detail(`invoice:${token}`),
    queryFn: ({ signal }) => portalRepository.getInvoice({ token }, signal),
    retry
  });

/** The invoice QR check; no token means nothing to ask the server. */
export const useInvoiceVerification = (code: string, token: string) =>
  useQuery({
    queryKey: portalKeys.detail(`verify:${code}:${token}`),
    queryFn: ({ signal }) => portalRepository.verifyInvoice({ code, token }, signal),
    enabled: token.length >= 8,
    retry
  });

export type LinkProblem = 'invalid' | 'expired' | 'revoked' | 'error';

/** What went wrong opening a link, in the customer's terms. */
export function linkProblem(error: unknown): LinkProblem {
  if (isApiError(error) && error.status === 404) return 'invalid';
  if (isApiError(error) && error.status === 410) return error.message === 'portal.revoked' ? 'revoked' : 'expired';
  return 'error';
}

/** The portal Terms of Use and Privacy Policy in force; each only once the company set it (empty: nothing shows). */
export const usePortalLegal = () =>
  useQuery({
    queryKey: portalKeys.detail('legal'),
    queryFn: ({ signal }) => portalRepository.getLegal(undefined, signal),
    staleTime: 5 * 60_000,
    retry: false
  });
