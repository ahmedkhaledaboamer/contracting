import type { ReactElement } from 'react';
import { Card } from '../../../../components/ui/Card';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { Skeleton } from '../../../../components/ui/Skeleton';

export function FinanceGuard({
  isLoading,
  isError,
  retry,
  children
}: {
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  children: ReactElement;
}) {
  if (isError)
    return (
      <Card>
        <ErrorState onRetry={retry} />
      </Card>
    );
  if (isLoading) return <Skeleton className="h-[360px] rounded-xl" />;
  return children;
}
