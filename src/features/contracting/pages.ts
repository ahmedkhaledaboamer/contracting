import { lazyRouteComponent, type RouteComponent } from '@tanstack/react-router';

/**
 * The Contracting screens, as [path, lazily loaded page]. src/lib/router.tsx mounts each one inside the app frame;
 * load a page with `lazyRouteComponent(() => import('./routes/XPage'), 'XPage')`.
 */
export const contractingPages: [path: string, component: RouteComponent][] = [
  ['/contracting/certificates', lazyRouteComponent(() => import('./routes/CertificatesPage'), 'CertificatesPage')],
  [
    '/contracting/subcontractors',
    lazyRouteComponent(() => import('./routes/SubcontractorsPage'), 'SubcontractorsPage')
  ],
  ['/contracting/guarantees', lazyRouteComponent(() => import('./routes/GuaranteesPage'), 'GuaranteesPage')]
];
