import { LockIcon } from 'lucide-react';

/** Shown at the top of a settings section the current role can see but not change, with the reason. */
export function ReadOnlyNotice({ reason }: { reason: string }) {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-fg-muted"
    >
      <LockIcon className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
      {reason}
    </p>
  );
}
