import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CameraIcon, CameraOffIcon, SearchIcon, SearchXIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { scanKeys } from '../../../lib/api/queryKeys';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { workspaceRepository } from '../repository';

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
/** The browser's own barcode reader; not every browser has one, and those type the code instead. */
const BarcodeReader = (window as unknown as { BarcodeDetector?: new () => Detector }).BarcodeDetector;
const canScan = Boolean(BarcodeReader && navigator.mediaDevices);
const LOOK_EVERY_MS = 300;

/** The live camera: reports the first code it sees, and turns the camera off when it unmounts. */
function Camera({ onCode, onError }: { onCode: (code: string) => void; onError: () => void }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const handlers = useRef({ onCode, onError });
  useEffect(() => {
    handlers.current = { onCode, onError };
  });
  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let stream: MediaStream | undefined;
    const detector = BarcodeReader && new BarcodeReader();
    const look = async () => {
      if (stopped || !video.current) return;
      // A frame that is not ready yet is skipped.
      const found = await detector?.detect(video.current).catch(() => []);
      if (stopped) return;
      if (found?.[0]?.rawValue) handlers.current.onCode(found[0].rawValue);
      else timer = window.setTimeout(() => void look(), LOOK_EVERY_MS);
    };
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (media) => {
        stream = media;
        if (stopped || !video.current) return media.getTracks().forEach((track) => track.stop());
        video.current.srcObject = media;
        await video.current.play();
        await look();
      })
      .catch(() => {
        if (!stopped) handlers.current.onError();
      });
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  return (
    <video
      ref={video}
      muted
      playsInline
      aria-label={t('scan.video')}
      className="aspect-square w-full rounded-lg bg-black object-cover sm:aspect-video"
    />
  );
}

/** UX-01: opens a record from its label, with the camera or by typing the code. The code stays in the URL. */
export function ScanPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const [code, setCode] = useRecordParam('code');
  const [typed, setTyped] = useState(code ?? '');
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: scanKeys.detail(code ?? ''),
    queryFn: ({ signal }) => workspaceRepository.scan({ code: code ?? '' }, signal),
    enabled: Boolean(code)
  });

  const find = (e: FormEvent) => {
    e.preventDefault();
    const value = typed.trim();
    if (value) setCode(value);
  };

  return (
    <div className={page}>
      <PageHeader title={t('scan.title')} description={t('scan.subtitle')} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-4 p-4">
          {on && (
            <Camera
              onCode={(value) => {
                setOn(false);
                setTyped(value);
                setCode(value);
              }}
              onError={() => {
                setOn(false);
                setFailed(true);
              }}
            />
          )}
          {canScan ? (
            <Button
              className="w-full sm:w-auto"
              variant={on ? 'secondary' : 'primary'}
              icon={on ? <CameraOffIcon /> : <CameraIcon />}
              onClick={() => {
                setFailed(false);
                setOn(!on);
              }}
            >
              {on ? t('scan.stop') : t('scan.start')}
            </Button>
          ) : (
            <p className="text-sm text-fg-muted">{t('scan.noCamera')}</p>
          )}
          {failed && <p className="text-sm text-danger">{t('scan.cameraError')}</p>}
          <form onSubmit={find} className="flex items-end gap-2">
            <div className="flex-1">
              <Field label={t('scan.code')} htmlFor="scan-code">
                <Input
                  id="scan-code"
                  value={typed}
                  maxLength={60}
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder={t('scan.placeholder')}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" icon={<SearchIcon />}>
              {t('scan.find')}
            </Button>
          </form>
        </Card>
        {code && (
          <Card>
            {isLoading ? (
              <Skeleton className="m-4 h-16" />
            ) : isError ? (
              <ErrorState onRetry={() => void refetch()} />
            ) : data?.length ? (
              <ul className="divide-y divide-line">
                {data.map((r) => (
                  <li key={r.to}>
                    <Link to={r.to} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-fg">{f.l(r.title)}</p>
                        <p className="font-mono text-xs text-fg-subtle">{r.code}</p>
                      </div>
                      <Badge>{t(`scan.kind.${r.kind}`)}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={SearchXIcon} title={t('scan.notFound')} description={code} />
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
