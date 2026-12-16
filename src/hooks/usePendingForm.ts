import { useEffect, useEffectEvent } from 'react';
import { useAppDispatch, useAppSelector } from '../store';
import { clearPendingForm } from '../store/uiSlice';
import type { QuickFormId } from '../config/quickCreate';

/**
 * Opens a page's create form when Quick New (or the command palette) asked for it: call once on the page that owns
 * the form, with the function that opens it. The request is cleared as soon as it is handled.
 */
export function usePendingForm(id: QuickFormId, open: () => void): void {
  const pending = useAppSelector((s) => s.ui.pendingForm);
  const dispatch = useAppDispatch();
  const onRequested = useEffectEvent(open);
  useEffect(() => {
    if (pending !== id) return;
    dispatch(clearPendingForm());
    onRequested();
  }, [pending, id, dispatch]);
}
