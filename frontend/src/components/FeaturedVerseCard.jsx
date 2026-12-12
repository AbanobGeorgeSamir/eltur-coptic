import { useEffect, useId, useState } from 'react';
import { Quote } from 'lucide-react';
import { api } from '../services/api';

export default function FeaturedVerseCard() {
  const headingId = useId();
  const [verse, setVerse] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    api.featuredVerse({ signal: controller.signal })
      .then((value) => {
        if (active) setVerse(value);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  if (loading) {
    return (
      <div aria-hidden="true" className="h-40 animate-pulse rounded-3xl border border-amber-400/20 bg-slate-900/70 p-5 md:p-7" />
    );
  }
  if (!verse?.text) return null;

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/60 p-5 shadow-xl shadow-black/10 md:p-7" dir="rtl">
      <div className="flex items-center gap-2 text-amber-300">
        <Quote aria-hidden="true" className="h-5 w-5" />
        <h2 id={headingId} className="text-sm font-bold">آية للجميع</h2>
      </div>
      <blockquote className="mt-3 text-xl font-semibold leading-10 text-white md:text-2xl">«{verse.text}»</blockquote>
      <p className="mt-3 text-sm font-semibold text-amber-300">{verse.reference}</p>
    </section>
  );
}
