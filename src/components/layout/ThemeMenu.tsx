import { useTranslation } from 'react-i18next';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { setTheme, type ThemePref } from '../../store/uiSlice';
import { Popover, MenuItem } from '../ui/Popover';

const icons = { light: SunIcon, dark: MoonIcon, system: MonitorIcon } as const;

export function ThemeMenu() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const theme = useAppSelector((s) => s.ui.theme);
  const Current = icons[theme];
  const options: ThemePref[] = ['light', 'dark', 'system'];

  return (
    <Popover
      className="w-44"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={t('theme.label')}
          className="flex size-9 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <Current className="size-[18px]" />
        </button>
      )}
    >
      {(close) =>
        options.map((o) => {
          const Icon = icons[o];
          return (
            <MenuItem
              key={o}
              icon={<Icon />}
              active={theme === o}
              onClick={() => {
                dispatch(setTheme(o));
                close();
              }}
            >
              {t(`theme.${o}`)}
            </MenuItem>
          );
        })
      }
    </Popover>
  );
}
