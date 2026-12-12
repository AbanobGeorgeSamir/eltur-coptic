import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown } from 'lucide-react';
import { getCairoDateLabels, getUpcomingSynaxariumObservances, getVisibleSynaxariumObservances } from '../utils/synaxarium';

let cachedCalendar = null;

export default function UpcomingSynaxarium() {
  const titleId = useId();
  const [now, setNow] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [calendar, setCalendar] = useState(cachedCalendar);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setNow(new Date());
    if (!cachedCalendar) {
      setLoadError(false);
      import('../data/synaxarium_coptic_calendar.json')
        .then((mod) => {
          cachedCalendar = mod.default || mod;
          if (active) {
            setCalendar(cachedCalendar);
            setLoadError(false);
          }
        })
        .catch(() => {
          if (active) setLoadError(true);
        });
    }
    const timer = window.setInterval(() => {
      setNow((prev) => {
        const next = new Date();
        if (!prev) return next;
        return getCairoDateLabels(prev).gregorianDate === getCairoDateLabels(next).gregorianDate ? prev : next;
      });
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [reloadKey]);

  const dateLabels = useMemo(() => (now ? getCairoDateLabels(now) : null), [now]);
  const observances = useMemo(() => (now && calendar ? getUpcomingSynaxariumObservances(now, calendar) : []), [now, calendar]);
  const visibleObservances = getVisibleSynaxariumObservances(observances, expanded);
  const isLoading = !loadError && (!now || !calendar);

  return (
    <section aria-labelledby={titleId} className="synaxarium-card relative isolate overflow-hidden rounded-3xl border shadow-xl shadow-black/10" dir="rtl">
      <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-24 -z-10 h-64 w-64 rounded-full blur-3xl" style={{ backgroundColor: 'color-mix(in srgb, var(--synaxarium-accent) 7%, transparent)' }} />
      <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-8 lg:p-7">
        <header className="flex flex-col justify-between gap-5 border-b pb-5 synaxarium-rule lg:border-b-0 lg:border-e lg:pb-0 lg:pe-7">
          <div>
            <span className="synaxarium-badge inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold">
              السنكسار القبطي
            </span>
            <h2 id={titleId} className="synaxarium-heading mt-3 text-2xl font-extrabold sm:text-3xl">أعياد اليوم والأيام القادمة</h2>
            <p className="reading-muted mt-1 text-sm leading-6">تذكارات الكنيسة مرتبة حسب اليوم</p>
          </div>
          <div className="synaxarium-surface rounded-2xl border p-4">
            {dateLabels ? (
              <>
                <p className="synaxarium-accent text-sm font-bold leading-6">{dateLabels.copticDate}</p>
                <p className="reading-muted mt-1 text-xs font-medium">{dateLabels.gregorianDate}</p>
              </>
            ) : (
              <div className="space-y-2" aria-hidden="true">
                <div className="synaxarium-skeleton h-4 w-3/4 animate-pulse rounded" />
                <div className="synaxarium-skeleton h-3 w-1/2 animate-pulse rounded" />
              </div>
            )}
          </div>
        </header>

        <div>
          {loadError ? (
            <div role="alert" className="synaxarium-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5">
              <p className="reading-muted text-sm leading-6">تعذر تحميل تذكارات السنكسار. يرجى المحاولة مرة أخرى.</p>
              <button
                type="button"
                onClick={() => setReloadKey((value) => value + 1)}
                className="synaxarium-action inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-sm font-bold shadow-sm transition-colors"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : isLoading ? (
            <div className="space-y-3" aria-busy="true" aria-label="جارٍ تحميل تذكارات السنكسار">
              <div className="synaxarium-skeleton h-16 animate-pulse rounded-2xl" />
              <div className="synaxarium-skeleton h-16 animate-pulse rounded-2xl" />
              <div className="synaxarium-skeleton h-16 animate-pulse rounded-2xl" />
            </div>
          ) : visibleObservances.length > 0 ? (
            <ol className="synaxarium-divide divide-y">
              {visibleObservances.map((observance) => (
                <li key={observance.id} className="relative py-4 first:pt-1 last:pb-1">
                  <span aria-hidden="true" className="absolute start-0 top-[1.15rem] grid h-7 w-7 place-items-center rounded-full" style={{ backgroundColor: 'color-mix(in srgb, var(--synaxarium-button) 12%, transparent)', color: 'var(--synaxarium-button)' }}>
                    <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                  </span>
                  <div className="ps-10">
                    <h3 className="synaxarium-heading text-base font-bold leading-7 sm:text-lg">{observance.name}</h3>
                    <p className="reading-muted mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium sm:text-sm">
                      <span>{observance.copticDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{observance.gregorianDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="synaxarium-accent">{observance.relativeDate}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="synaxarium-surface reading-muted rounded-2xl border p-5 text-sm leading-6">لا توجد تذكارات مسجلة لهذا اليوم أو الأيام القادمة.</p>
          )}

          {observances.length > 3 && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              className="synaxarium-action mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold shadow-sm transition-colors"
            >
              {expanded ? 'عرض أقل' : 'المزيد'}
              {expanded ? <ChevronDown aria-hidden="true" className="h-4 w-4 rotate-180" /> : <ArrowLeft aria-hidden="true" className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
