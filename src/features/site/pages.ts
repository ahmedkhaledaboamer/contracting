import { lazyRouteComponent, type RouteComponent } from '@tanstack/react-router';

/**
 * The Site Operations screens, as [path, lazily loaded page]. src/lib/router.tsx mounts each one inside the app frame;
 * load a page with `lazyRouteComponent(() => import('./routes/XPage'), 'XPage')`.
 */
export const sitePages: [path: string, component: RouteComponent][] = [
  ['/site/equipment', lazyRouteComponent(() => import('./routes/EquipmentPage'), 'EquipmentPage')],
  ['/site/daily-reports', lazyRouteComponent(() => import('./routes/DailyReportsPage'), 'DailyReportsPage')],
  ['/site/hse', lazyRouteComponent(() => import('./routes/HsePage'), 'HsePage')],
  ['/site/inspections', lazyRouteComponent(() => import('./routes/InspectionsPage'), 'InspectionsPage')]
];
