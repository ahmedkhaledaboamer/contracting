import { useTranslation } from 'react-i18next';
import { PlusIcon } from 'lucide-react';
import { useOpenQuickForm, useQuickForms } from '../../hooks/useQuickForms';
import type { QuickFormDef } from '../../config/quickCreate';
import { Popover, MenuItem, MenuLabel } from '../ui/Popover';
import { Button } from '../ui/Button';
import { quickFormIcons } from './quickFormIcons';

const groups: QuickFormDef['group'][] = ['sales', 'presales', 'operations', 'service', 'finance', 'hr'];

export function QuickCreateMenu() {
  const { t } = useTranslation();
  const open = useOpenQuickForm();
  const allowed = useQuickForms();

  return (
    <Popover
      className="max-h-[70vh] w-64 overflow-y-auto"
      trigger={({ toggle, open: isOpen }) => (
        <Button
          variant="primary"
          size="sm"
          icon={<PlusIcon />}
          onClick={toggle}
          aria-expanded={isOpen}
          aria-haspopup="menu"
          aria-label={t('quick.create')}
        >
          <span className="hidden sm:inline">{t('quick.new')}</span>
        </Button>
      )}
    >
      {(close) =>
        groups.map((group) => {
          const items = allowed.filter((form) => form.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group}>
              <MenuLabel>{t(`quick.group.${group}`)}</MenuLabel>
              {items.map((form) => {
                const Icon = quickFormIcons[form.id];
                return (
                  <MenuItem
                    key={form.id}
                    icon={<Icon />}
                    onClick={() => {
                      close();
                      open(form);
                    }}
                  >
                    {t(form.label)}
                  </MenuItem>
                );
              })}
            </div>
          );
        })
      }
    </Popover>
  );
}
