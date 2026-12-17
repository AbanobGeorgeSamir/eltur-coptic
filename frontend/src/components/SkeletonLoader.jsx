export function CardListSkeleton({ count = 3 }) {
  return (
    <div role="status" aria-busy="true" aria-label="جارٍ التحميل" className="space-y-3">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-2xl border border-slate-800/80 bg-slate-900/90 p-5"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-800" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/5 rounded bg-slate-800" />
              <div className="h-3 w-1/4 rounded bg-slate-800/80" />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            <div className="h-3 w-full rounded bg-slate-800/80" />
            <div className="h-3 w-4/5 rounded bg-slate-800/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="جارٍ تحميل لوحة التحكم" className="space-y-5">
      <div className="animate-pulse rounded-2xl border border-amber-500/20 bg-slate-900 p-6">
        <div className="h-6 w-1/3 rounded bg-slate-800" />
        <div className="mt-3 h-4 w-2/3 rounded bg-slate-800/80" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="animate-pulse rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="h-4 w-1/3 rounded bg-slate-800" />
          <div className="mt-4 h-16 rounded-xl bg-slate-800/70" />
        </div>
        <div className="animate-pulse rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="h-4 w-1/3 rounded bg-slate-800" />
          <div className="mt-4 h-16 rounded-xl bg-slate-800/70" />
        </div>
      </div>
      <CardListSkeleton count={2} />
    </div>
  );
}
