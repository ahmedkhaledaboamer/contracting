import { useEffect, useState } from 'react';
import { loadLanguage } from '../lib/i18n';

/** Loads English and Arabic together, for a page that writes both (a printed document). Renders again once they are in. */
export function useBothLanguages() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    void Promise.all([loadLanguage('en'), loadLanguage('ar')]).then(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return ready;
}
