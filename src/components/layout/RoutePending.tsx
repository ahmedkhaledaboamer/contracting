import { Skeleton } from '../ui/Skeleton';

export function RoutePending() {
  return (
    <div className="page space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
