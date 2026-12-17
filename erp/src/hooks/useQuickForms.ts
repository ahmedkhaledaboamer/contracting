import { useNavigate } from '@tanstack/react-router';
import { useAppDispatch } from '../store';
import { openDialog, requestForm } from '../store/uiSlice';
import { usePermission } from './usePermission';
import { canUseQuickForm, quickForms, type QuickFormDef } from '../config/quickCreate';

/** Opens a quick form: the lead dialog is global; every other form opens on its own page. */
export function useOpenQuickForm() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { role } = usePermission();
  return (form: QuickFormDef) => {
    if (form.id === 'lead') {
      dispatch(openDialog('newLead'));
      return;
    }
    // Staff ask for their own leave without the HR screens; HR enters requests for anyone on the Leave page.
    if (form.id === 'leave' && role !== 'hrManager') {
      dispatch(openDialog('newLeave'));
      return;
    }
    dispatch(requestForm(form.id));
    void navigate({ to: form.to });
  };
}

/** The quick forms the current role may use, in menu order. */
export function useQuickForms() {
  const { role, can } = usePermission();
  return quickForms.filter((form) => canUseQuickForm(form, role, can));
}
