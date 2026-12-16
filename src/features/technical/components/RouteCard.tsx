import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LocateFixedIcon, NavigationIcon, RouteIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useClientById, useProjectCode } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import type { Project } from '../../../types/operations';
import type { Ticket } from '../../../types/backoffice';
import { directionsLink, mapLink, planRoute, type GeoPoint } from '../../maps/geo';
import { clientSite } from '../../maps/sites';

interface Stop {
  key: string;
  label: string;
  detail: string;
  point: GeoPoint | null;
  approximate: boolean;
}

/**
 * INT-04: the technician's route for the day — the sites of today's tasks and of the service tickets assigned to them,
 * in the order that keeps the driving shortest, with the estimated distance and travel time of each leg, and the whole
 * route opened in the maps app for live directions.
 */
export function RouteCard({
  projects,
  tickets,
  start
}: {
  projects: Project[];
  tickets: Ticket[];
  /** Where the technician is now (the site of the open visit), when known. */
  start: GeoPoint | null;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const codeOf = useProjectCode();
  const [here, setHere] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const site = (clientId: string) => clientSite(clientById(clientId));
  const stops: Stop[] = [
    ...projects.map((p) => {
      const s = site(p.clientId);
      return {
        key: `p:${p.id}`,
        label: p.code,
        detail: f.l(p.title),
        point: s?.point ?? null,
        approximate: s?.approximate ?? false
      };
    }),
    ...tickets.map((x) => {
      const s = site(x.clientId);
      return {
        key: `t:${x.id}`,
        label: x.code,
        detail: `${x.projectId ? `${codeOf(x.projectId)} · ` : ''}${f.l(x.subject)}`,
        point: s?.point ?? null,
        approximate: s?.approximate ?? false
      };
    })
  ];
  if (stops.length === 0) return null;
  const from = here ?? start;
  const legs = planRoute(from, stops, (s) => s.point);
  const minutes = legs.reduce((sum, l) => sum + l.minutes, 0);
  const km = legs.reduce((sum, l) => sum + l.km, 0);
  const route = directionsLink(
    legs.map((l) => l.stop.point).filter((p): p is GeoPoint => p !== null),
    from
  );

  const locate = () => {
    if (!('geolocation' in navigator)) return toast.error(t('maps.noGps'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        toast.error(t('maps.noGps'));
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  };

  return (
    <Card>
      <CardHeader
        title={t('maps.route.title')}
        subtitle={
          from
            ? t('maps.route.total', { n: f.number(stops.length), km: f.number(km), min: f.number(minutes) })
            : t('maps.route.count', { n: f.number(stops.length) })
        }
        icon={<RouteIcon className="size-4 text-accent" />}
      />
      <ol className="space-y-2 px-4 pb-3 text-[13px]">
        {legs.map(({ stop, km: legKm, minutes: legMin }, i) => (
          <li key={stop.key} className="flex items-center gap-3 rounded-lg border border-line p-2.5">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {stop.label} · {stop.detail}
              </span>
              <span className="block text-[11px] text-fg-subtle">
                {!stop.point
                  ? t('maps.route.noLocation')
                  : (i > 0 || from) && legMin > 0
                    ? t('maps.route.leg', { km: f.number(legKm), min: f.number(legMin) })
                    : i === 0 && from
                      ? t('maps.route.here')
                      : t('maps.route.first')}
                {stop.approximate ? ` · ${t('maps.approximate')}` : ''}
              </span>
            </span>
            {stop.point && (
              <a
                href={mapLink(stop.point)}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-xs font-medium text-accent hover:underline"
              >
                {t('maps.open')}
              </a>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2 px-4 pb-4">
        <Button size="sm" variant="ghost" icon={<LocateFixedIcon />} loading={locating} onClick={locate}>
          {t('maps.route.fromHere')}
        </Button>
        {route && (
          <a
            href={route}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-fg shadow-sm hover:bg-primary-hover"
          >
            <NavigationIcon className="size-4" />
            {t('maps.route.directions')}
          </a>
        )}
      </div>
      <p className="border-t border-line px-4 py-2 text-[11px] text-fg-subtle">{t('maps.estimate')}</p>
    </Card>
  );
}
