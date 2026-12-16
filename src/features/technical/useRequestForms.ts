import type { SystemId } from '../../types/domain';
import type { SrfForm } from '../../types/operations';
import { usePermission } from '../../hooks/usePermission';
import { mayCall } from '../../lib/accessPolicy';
import { useSrfForms } from '../operations/api';

/** SRF-03: the forms (with questions) of the systems a request is for; none when the role does not read them. */
export function useRequestForms(systems: SystemId[]): SrfForm[] {
  const { role } = usePermission();
  const forms = useSrfForms({ enabled: mayCall(role, 'technical', 'listSrfForms', true) }).data ?? [];
  return forms.filter((f) => systems.includes(f.system) && f.fields.length > 0);
}
