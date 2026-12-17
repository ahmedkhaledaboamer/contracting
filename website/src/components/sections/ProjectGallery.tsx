'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, MapPin, Ruler, Sparkles, Timer, X } from 'lucide-react';
import { buttonClass, ForwardArrow } from '@/components/ui/Button';
import { projects, projectTypes, type Project, type ProjectType } from '@/content/projects';
import { tr, type Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionary';
import { cn } from '@/lib/cn';

type Filter = 'all' | ProjectType;

const typeLabel = (type: ProjectType, lang: Locale) => tr(projectTypes.find((t) => t.id === type)!.label, lang);

function Status({ project, labels }: { project: Project; labels: Dictionary['projects'] }) {
  const done = project.progress >= 100;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur-md',
        // Always over a photo: a dark pill keeps the text readable on bright skies.
        done ? 'bg-black/55 text-emerald-300 ring-1 ring-emerald-400/40' : 'bg-black/55 text-[#f2d08f] ring-1 ring-[#e9bc68]/50'
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', done ? 'bg-emerald-400' : 'animate-pulse-dot bg-[#f2d08f]')} />
      {done ? labels.completed : `${labels.inProgress} · ${project.progress}%`}
    </span>
  );
}

/** The project grid: a filter by type, cards, and a details dialog. */
export function ProjectGallery({ lang, labels }: { lang: Locale; labels: Dictionary['projects'] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const shown = filter === 'all' ? projects : projects.filter((p) => p.type === filter);
  const open = projects.find((p) => p.id === openId);
  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: labels.all },
    ...projectTypes.map((t) => ({ id: t.id, label: tr(t.label, lang) }))
  ];

  const show = (id: string) => {
    setOpenId(id);
    dialog.current?.showModal();
  };

  return (
    <>
      <div role="group" aria-label={labels.filterLabel} className="mt-12 flex justify-center">
        <div className="glass inline-flex max-w-full gap-1 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none]">
          {filters.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'relative isolate rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:px-5',
                  active ? 'text-white' : 'text-fg-muted hover:text-fg'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="project-filter"
                    className="absolute inset-0 -z-10 rounded-full bg-linear-to-r from-[#7e22ce] to-[#2563eb] shadow-[0_8px_24px_-10px_rgb(147_51_234/0.9)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                  />
                )}
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      <motion.ul layout className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((project) => (
            <motion.li
              key={project.id}
              layout
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <article className="group glass relative h-full overflow-hidden rounded-3xl transition-[border-color,box-shadow] duration-500 focus-within:border-line-strong hover:border-line-strong hover:shadow-[0_30px_60px_-30px_rgb(76_29_149/0.7)]">
                <div className="relative aspect-[4/3] overflow-hidden">
                  <Image
                    src={project.photo.src}
                    alt={tr(project.photo.alt, lang)}
                    placeholder="blur"
                    sizes="(min-width: 1024px) 26rem, (min-width: 640px) 46vw, 92vw"
                    className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]"
                    style={{ objectPosition: project.photo.position }}
                  />
                  <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent" />
                  <div className="absolute top-4 start-4">
                    <Status project={project} labels={labels} />
                  </div>
                  {project.progress < 100 && (
                    <div aria-hidden className="absolute inset-x-4 bottom-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-[#e9bc68] to-[#f6dfa8] rtl:bg-linear-to-l"
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                  )}
                </div>
                <div className="p-6">
                  <p className="text-xs font-semibold tracking-wide text-gold uppercase rtl:tracking-normal">
                    {typeLabel(project.type, lang)}
                  </p>
                  <h3 className="mt-2 font-display text-xl font-semibold">
                    <button
                      type="button"
                      onClick={() => show(project.id)}
                      aria-haspopup="dialog"
                      className="text-start after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                    >
                      {tr(project.name, lang)}
                    </button>
                  </h3>
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-fg-muted">
                    <MapPin aria-hidden className="size-4 shrink-0 text-fg-subtle" />
                    {tr(project.location, lang)} · {project.year}
                  </p>
                  <p className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink">
                    {labels.view}
                    <ForwardArrow />
                  </p>
                </div>
              </article>
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>

      <dialog
        ref={dialog}
        data-lenis-prevent
        aria-labelledby="project-dialog-title"
        onClose={() => setOpenId(null)}
        onClick={(e) => {
          // A click on the backdrop lands on the dialog element itself.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(60rem,calc(100%-2rem))] overflow-hidden rounded-3xl border border-line bg-bg-elevated p-0 text-fg shadow-[0_40px_120px_-30px_rgb(0_0_0/0.8)] backdrop:bg-black/70 backdrop:backdrop-blur-sm open:animate-[dialog-in_0.4s_cubic-bezier(0.22,1,0.36,1)]"
      >
        {open && (
          <div className="grid grid-cols-1 max-h-[calc(100dvh-2rem)] overflow-y-auto md:grid-cols-[1.05fr_1fr] md:overflow-hidden">
            <div className="relative aspect-[4/3] md:aspect-auto">
              <Image
                key={open.id}
                src={open.photo.src}
                alt={tr(open.photo.alt, lang)}
                placeholder="blur"
                fill
                sizes="(min-width: 768px) 31rem, 100vw"
                className="object-cover"
                style={{ objectPosition: open.photo.position }}
              />
              <div className="absolute top-5 start-5">
                <Status project={open} labels={labels} />
              </div>
            </div>
            <div className="relative p-7 sm:p-9 md:overflow-y-auto">
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                aria-label={labels.close}
                className="absolute top-4 end-4 grid size-10 place-items-center rounded-full bg-surface-strong text-fg-muted transition hover:text-fg"
              >
                <X aria-hidden className="size-5" />
              </button>
              <p className="text-xs font-semibold tracking-wide text-gold uppercase rtl:tracking-normal">
                {typeLabel(open.type, lang)}
              </p>
              <h3 id="project-dialog-title" className="mt-2 pe-10 font-display text-2xl font-semibold sm:text-3xl">
                {tr(open.name, lang)}
              </h3>
              <p className="mt-4 leading-relaxed text-fg-muted">{tr(open.summary, lang)}</p>

              <dl className="mt-6 grid grid-cols-2 gap-3">
                {[
                  { Icon: MapPin, label: labels.location, value: tr(open.location, lang) },
                  { Icon: CalendarDays, label: labels.year, value: String(open.year) },
                  { Icon: Ruler, label: labels.size, value: tr(open.size, lang) },
                  { Icon: Timer, label: labels.duration, value: tr(open.duration, lang) }
                ].map(({ Icon, label, value }) => (
                  <div key={label} className="rounded-2xl border border-line bg-surface p-3.5">
                    <dt className="flex items-center gap-1.5 text-xs text-fg-subtle">
                      <Icon aria-hidden className="size-3.5" />
                      {label}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>

              {open.progress < 100 && (
                <div className="mt-6">
                  <p className="flex justify-between text-sm">
                    <span className="text-fg-muted">{labels.progress}</span>
                    <span className="font-semibold">{open.progress}%</span>
                  </p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-line-strong">
                    <div
                      className="h-full rounded-full bg-linear-to-r from-[#9333ea] to-[#3b82f6] rtl:bg-linear-to-l"
                      style={{ width: `${open.progress}%` }}
                    />
                  </div>
                </div>
              )}

              <h4 className="mt-7 text-sm font-semibold">{labels.scope}</h4>
              <ul className="mt-3 space-y-2 text-sm text-fg-muted">
                {open.scope.map((item) => (
                  <li key={item.en} className="flex gap-2.5">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                    {tr(item, lang)}
                  </li>
                ))}
              </ul>

              <h4 className="mt-6 text-sm font-semibold">{labels.highlights}</h4>
              <ul className="mt-3 space-y-2 text-sm text-fg-muted">
                {open.highlights.map((item) => (
                  <li key={item.en} className="flex gap-2.5">
                    <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-gold" />
                    {tr(item, lang)}
                  </li>
                ))}
              </ul>

              <a
                href="#contact"
                onClick={() => dialog.current?.close()}
                className={buttonClass('primary', 'mt-8 w-full sm:w-auto')}
              >
                {labels.cta}
                <ForwardArrow />
              </a>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
