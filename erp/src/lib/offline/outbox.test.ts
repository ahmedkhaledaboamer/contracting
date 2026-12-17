import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { createOutbox, memoryStorage, replay, type OutboxEntry } from './outbox';

const network = () => new ApiError({ kind: 'network', status: 0, message: 'errors.network', requestId: 'r' });
const refused = () => new ApiError({ kind: 'conflict', status: 409, message: 'tech.err.taskClosed', requestId: 'r' });
const QUEUED_AT = new Date().toISOString();
const entry = (id: string, error?: string): OutboxEntry => ({
  id,
  op: 'moveTask',
  input: { id },
  label: 'offline.op.taskDone',
  // Queued just now, so the age limit never holds it whatever day the suite runs.
  queuedAt: QUEUED_AT,
  error
});

describe('offline outbox (NFR-06)', () => {
  it('replays in order, keeps refused updates with the reason and stops when the signal drops', async () => {
    const sent: string[] = [];
    const result = await replay([entry('a'), entry('b'), entry('c'), entry('d'), entry('old', 'x')], async (e) => {
      sent.push(e.id);
      if (e.id === 'b') throw refused();
      if (e.id === 'c') throw network();
    });
    expect(sent).toEqual(['a', 'b', 'c']);
    expect(result.synced.map((e) => e.id)).toEqual(['a']);
    expect(result.failed).toEqual([{ ...entry('b'), error: 'tech.err.taskClosed' }]);
    // The update the server never got, those after it and an earlier refused one wait for the technician.
    expect(result.remaining.map((e) => [e.id, e.error])).toEqual([
      ['b', 'tech.err.taskClosed'],
      ['c', undefined],
      ['d', undefined],
      ['old', 'x']
    ]);
  });

  it('keeps the updates on the device across restarts, per user, until they are sent', async () => {
    const storage = memoryStorage();
    const outbox = createOutbox(storage, 'field:u-1');
    await outbox.ready();
    await outbox.add({ op: 'moveTask', input: { id: 't1', status: 'done' }, label: 'offline.op.taskDone' });
    await outbox.add({ op: 'addReport', input: { photos: ['data:'] }, label: 'offline.op.photos' });

    // The app was closed: a new outbox reads what was saved; another user's is empty.
    const reopened = createOutbox(storage, 'field:u-1');
    await reopened.ready();
    expect(reopened.entries().map((e) => e.op)).toEqual(['moveTask', 'addReport']);
    const other = createOutbox(storage, 'field:u-2');
    await other.ready();
    expect(other.entries()).toEqual([]);

    // Still no signal: nothing is lost.
    await reopened.sync(async () => {
      throw network();
    });
    expect(reopened.entries()).toHaveLength(2);

    const sent: unknown[] = [];
    const result = await reopened.sync(async (e) => sent.push(e.input));
    expect(result?.synced).toHaveLength(2);
    expect(sent).toEqual([{ id: 't1', status: 'done' }, { photos: ['data:'] }]);
    expect(reopened.entries()).toEqual([]);
    expect(await storage.load('field:u-1')).toEqual([]);
    // Nothing to send: no request.
    expect(await reopened.sync(async () => sent.push('again'))).toBeNull();
  });

  it('a refused update stays until discarded', async () => {
    const outbox = createOutbox(memoryStorage(), 'field:u-1');
    const added = await outbox.add({ op: 'setCheckItem', input: {}, label: 'offline.op.checkItem' });
    await outbox.sync(async () => {
      throw refused();
    });
    expect(outbox.entries()[0].error).toBe('tech.err.taskClosed');
    // Refused updates are not sent again.
    expect(await outbox.sync(async () => undefined)).toBeNull();
    await outbox.discard(added.id);
    expect(outbox.entries()).toEqual([]);
  });
});

describe('offline outbox safeguards (S-10)', () => {
  it('stamps the maker and when the record was read, and sends only as that person', async () => {
    const storage = memoryStorage();
    const mine = createOutbox(storage, 'field:u-1', 'u-1');
    const added = await mine.add({ op: 'moveTask', input: { id: 't-1' }, label: 'x' });
    expect(added.userId).toBe('u-1');
    expect(typeof added.seenAt).toBe('number');
    // The same saved list opened for someone else on a shared phone: nothing is sent as them.
    const other = createOutbox(storage, 'field:u-1', 'u-2');
    const sent: unknown[] = [];
    const result = await other.sync(async (e) => sent.push(e));
    expect(sent).toEqual([]);
    expect(result?.failed[0].error).toBe('offline.otherUser');
  });

  it('does not send an update that waited too long, and is emptied at sign-out', async () => {
    const old = {
      id: 'o',
      op: 'moveTask',
      input: {},
      label: 'x',
      queuedAt: new Date(Date.now() - 4 * 86_400_000).toISOString()
    };
    const result = await replay([old], async () => undefined, { userId: 'u-1' });
    expect(result.synced).toEqual([]);
    expect(result.remaining[0].error).toBe('offline.expired');
    const outbox = createOutbox(memoryStorage(), 'field:u-1', 'u-1');
    await outbox.add({ op: 'moveTask', input: {}, label: 'x' });
    await outbox.clear();
    expect(outbox.entries()).toEqual([]);
  });
});
