import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import { apiConfig } from '../lib/api/config';
import type { Endpoint, MockImplementation } from '../lib/api/contract';
import type { FieldErrors } from '../lib/api/errors';
import { mockUserFor, recentlySignedIn } from './authMock';
import { needsRecentSignIn, REAUTH_MESSAGE, REAUTH_STATUS } from '../features/auth/reauth';
import { roleMayCall } from '../lib/accessPolicy';
import { actingAs } from '../lib/permissions';
import { auditSensitive } from '../features/security/audit';
import {
  actingFor,
  decisionOf,
  delegationCovers,
  openRead,
  guardApproval,
  recordChains,
  withoutHeld,
  type ChainPlan
} from './approvalGuard';
import { describeChain } from '../features/security/approvalPolicy';
import { recordDelegatedDecision } from '../features/security/delegationEngine';
import { scopeRows, targetsInScope, type Viewer } from './rowScope';
import { logDeniedAccess } from './deniedAccess';
import { accountOf } from '../features/security/accounts';
import { guardAuditor, narrowAuditorRows } from '../features/security/externalAuditor';
import { recordDataAccess } from '../features/security/dataAccess';
import { watchChanges } from './auditDiff';
import {
  activeGrantFor,
  grantCovers,
  NEVER_OPERATIONS,
  recordBreakGlassAction
} from '../features/security/breakGlassEngine';

/** Thrown by a mock implementation to answer with a specific status. */
export class MockHttpError extends Error {
  readonly status: number;
  readonly fieldErrors?: FieldErrors;

  constructor(status: number, message: string, fieldErrors?: FieldErrors) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

function fail(request: Request, status: number, message: string, fieldErrors?: FieldErrors) {
  return HttpResponse.json(
    { message, fieldErrors },
    { status, headers: { 'X-Request-Id': request.headers.get('X-Request-Id') ?? '' } }
  );
}

/** Dev-only switch to preview list states: localStorage `hh.mock` = 'error' | 'empty'. */
function previewMode(): string | null {
  if (!(import.meta.env.DEV || import.meta.env.MODE === 'e2e') || typeof localStorage === 'undefined') return null;
  return localStorage.getItem('hh.mock');
}

function latency(isRead: boolean): number {
  if (import.meta.env.MODE === 'test') return 0;
  return (isRead ? 420 : 380) + Math.random() * 280;
}

async function inputOf(request: Request, params: Record<string, unknown>, isRead: boolean) {
  if (isRead) return { ...Object.fromEntries(new URL(request.url).searchParams), ...params };
  const text = await request.text();
  return { ...(text ? (JSON.parse(text) as object) : {}), ...params };
}

/**
 * The permission middleware: the endpoint rule (src/lib/accessPolicy.ts), then the row scope of every record the
 * request names (src/mocks/rowScope.ts). List results are narrowed to the caller's scope after the call.
 */
export function mayAccess(
  domain: string,
  operation: string,
  isRead: boolean,
  viewer: Viewer | null,
  input: unknown
): boolean {
  if (!viewer || !roleMayCall(viewer.role, domain, operation, isRead)) return false;
  return targetsInScope(domain, operation, viewer, input, viewer.userId);
}

const paramCount = (path: string) => path.split(':').length;

/** The record a call names, for the break-glass log. */
function subjectOf(input: unknown): string | undefined {
  const { id, ids } = (input ?? {}) as { id?: unknown; ids?: unknown };
  if (typeof id === 'string') return id;
  return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string').join(', ') || undefined : undefined;
}

/**
 * Turns a contract plus its in-memory implementation into MSW handlers. Literal paths match before `:params`.
 * `access: 'public'` is for the customer portal: no staff session is required, the token in the path is the access.
 */
export function createHandlers<C extends object>(
  contract: C,
  implementation: MockImplementation<C>,
  { access = 'staff', domain }: { access?: 'staff' | 'public'; domain?: string } = {}
): HttpHandler[] {
  const operations = implementation as Record<string, (input: unknown, context: { actorId: string }) => unknown>;
  return Object.entries(contract)
    .sort(
      ([, a], [, b]) =>
        paramCount((a as Endpoint<unknown, unknown>).path) - paramCount((b as Endpoint<unknown, unknown>).path)
    )
    .map(([name, value]) => {
      const { method, path } = value as Endpoint<unknown, unknown>;
      const isRead = method === 'GET';
      const register = http[method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'];

      return register(`${apiConfig.baseUrl}${path}`, async ({ request, params }) => {
        await delay(latency(isRead));
        const actor = access === 'staff' ? mockUserFor(request) : null;
        if (access === 'staff' && !actor) return fail(request, 401, 'Not signed in');
        let input: unknown;
        try {
          input = await inputOf(request, params, isRead);
        } catch {
          return fail(request, 400, 'Invalid request body');
        }
        // ROL-02: the external auditor calls only the reads of the books their grant covers, in their own role, within
        // its period (features/security/externalAuditor.ts).
        const account = actor ? accountOf(actor.id) : undefined;
        const auditor = account?.role === 'externalAuditor';
        if (auditor && actor && access === 'staff' && domain) {
          const verdict = guardAuditor(
            `${domain}.${name}`,
            isRead,
            (input ?? {}) as Record<string, unknown>,
            account?.auditGrant,
            request.headers.get('X-Acting-As')
          );
          if ('error' in verdict) {
            logDeniedAccess(actor.id, `${domain}.${name}`, request);
            return fail(request, 403, verdict.error);
          }
          input = verdict.input;
        }
        // One permission middleware for every staff endpoint: the central map in src/lib/accessPolicy.ts.
        // ROL-01, ROL-04: in the main role, or the role or delegation the request names.
        const acting = actor ? actingFor(request.headers.get('X-Acting-As'), actor.id) : null;
        if (actor && typeof acting === 'string') {
          logDeniedAccess(actor.id, `${domain}.${name}`, request);
          return fail(request, 403, acting);
        }
        let hat = acting && typeof acting !== 'string' ? acting : null;
        // Audit S-1: a read open to all staff, outside the delegated areas, is made as the person themselves, never
        // in the grantor's role: a delegation lends decisions, not what the grantor may see.
        if (
          hat?.delegation &&
          actor &&
          domain &&
          !delegationCovers(hat.delegation, domain, name, isRead) &&
          openRead(domain, name, isRead)
        ) {
          const own = actingFor(null, actor.id);
          hat = typeof own === 'string' ? null : own;
        }
        const delegation = hat?.delegation;
        const viewer = hat && actor ? { role: hat.role, userId: actor.id } : null;
        const covered = !delegation || !domain || delegationCovers(delegation, domain, name, isRead);
        const operation = `${domain}.${name}`;
        // Break-glass: the grant the person holds now. A call made with it (a lent role, or an operation outside the
        // person's own role) is elevated: recorded whatever its outcome. Their other writes meanwhile are recorded too.
        const grant = actor && access === 'staff' && domain ? activeGrantFor(actor.id) : undefined;
        let elevated = hat?.breakGlass;
        const track = (response: Response) => {
          const held = elevated ?? (grant && !isRead && response.status < 400 ? grant : undefined);
          if (held && actor)
            recordBreakGlassAction(held, actor.id, {
              operation,
              method,
              subject: subjectOf(input),
              status: response.status,
              elevated: Boolean(elevated)
            });
          return response;
        };
        if (access === 'staff' && domain && (!covered || !mayAccess(domain, name, isRead, viewer, input))) {
          if (!delegation && !elevated && grant && grantCovers(grant, operation)) elevated = grant;
          else {
            if (actor) logDeniedAccess(actor.id, operation, request);
            return track(fail(request, 403, 'common.forbiddenAction'));
          }
        }
        if (elevated && NEVER_OPERATIONS.includes(operation)) {
          if (actor) logDeniedAccess(actor.id, operation, request);
          return track(fail(request, 403, 'common.forbiddenAction'));
        }
        // SEC-04: a sensitive call needs a recent password check (the client asks for it and retries).
        if (access === 'staff' && domain && needsRecentSignIn(operation) && !recentlySignedIn())
          return track(fail(request, REAUTH_STATUS, REAUTH_MESSAGE));
        const mode = isRead ? previewMode() : null;
        if (mode === 'error') return track(fail(request, 500, 'Simulated server error'));
        try {
          const plan: ChainPlan =
            hat && actor ? guardApproval(`${domain}.${name}`, input, actor.id, hat) : { held: [], final: [] };
          // ROL-04: read before the call, as a decision changes what the guard would find afterwards.
          const decided = delegation && !isRead ? decisionOf(`${domain}.${name}`, input) : null;
          // ROL-06: a step that leaves its approval chain unfinished is recorded now; the engine decides the record
          // only once the last step is approved (202 with the chains when nothing is left for it to decide).
          let callInput = input;
          if (plan.held.length) {
            recordChains(plan.held);
            const left = withoutHeld(input, plan.held);
            if (left === undefined) {
              if (delegation && actor && decided)
                recordDelegatedDecision(delegation, actor.id, `${domain}.${name}`, decided.targets, decided.approve);
              return track(
                HttpResponse.json(
                  { held: plan.held.map((c) => ({ kind: c.kind, id: c.recordId, ...describeChain(c) })) } as never,
                  { status: 202 }
                )
              );
            }
            callInput = left as typeof input;
          }
          const run = () => operations[name](callInput, { actorId: actor?.id ?? 'public' });
          const logChanges = actor && !isRead ? watchChanges(actor.id, input) : null;
          const raw = await (hat && actor ? actingAs(actor.id, hat.role, run) : run());
          logChanges?.();
          recordChains(plan.final);
          if (delegation && actor && !isRead)
            auditSensitive(
              actor.id,
              'security',
              `${domain}.${name} on behalf of ${delegation.grantorId}`,
              delegation.id
            );
          if (delegation && actor && decided)
            recordDelegatedDecision(delegation, actor.id, `${domain}.${name}`, decided.targets, decided.approve);
          const scoped = domain && viewer ? scopeRows(domain, name, viewer, raw) : raw;
          const result = auditor ? narrowAuditorRows(operation, scoped, account?.auditGrant) : scoped;
          // Event integrity: sensitive reads, and every read of the external auditor, are recorded as data access.
          if (isRead && actor && viewer && account)
            recordDataAccess(
              actor.id,
              viewer.role,
              account.role,
              operation,
              subjectOf(input),
              input as Record<string, unknown>
            );
          if (mode === 'empty' && Array.isArray(result)) return track(HttpResponse.json([]));
          return track(HttpResponse.json((result ?? null) as never));
        } catch (error) {
          if (error instanceof MockHttpError) {
            if (error.status === 403 && actor && domain) logDeniedAccess(actor.id, `${domain}.${name}`, request);
            return track(fail(request, error.status, error.message, error.fieldErrors));
          }
          const message = error instanceof Error ? error.message : 'Request failed';
          return track(fail(request, /not found$/i.test(message) ? 404 : 409, message));
        }
      });
    });
}
