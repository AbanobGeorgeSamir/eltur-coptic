import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../contexts/useTheme';
import { BookOpen, Download, ExternalLink, Moon, Sun } from 'lucide-react';
import MinistryPosts from '../components/MinistryPosts';

const agpeyaPdfUrl = '/agpeya.pdf';
const agpeyaReaderUrl = '/agpeya-reader.html';

const prayers = [
  { id: 'morning', name: 'صلاة باكر', page: 16, Icon: Sun },
  { id: 'third', name: 'صلاة الساعة الثالثة', page: 59, Icon: BookOpen },
  { id: 'sixth', name: 'صلاة الساعة السادسة', page: 90, Icon: BookOpen },
  { id: 'ninth', name: 'صلاة الساعة التاسعة', page: 120, Icon: BookOpen },
  { id: 'vespers', name: 'صلاة الغروب', page: 148, Icon: Sun },
  { id: 'compline', name: 'صلاة النوم', page: 172, Icon: Moon },
  { id: 'veil', name: 'صلاة الستار', page: 198, Icon: Moon },
  { id: 'midnight', name: 'صلاة نصف الليل', page: 246, Icon: Moon },
];

export default function Agpeya() {
  const { theme } = useTheme();
  const [selectedPrayer, setSelectedPrayer] = useState(null);
  const [readerReady, setReaderReady] = useState(false);
  const [readerSlow, setReaderSlow] = useState(false);
  const iframeRef = useRef(null);
  const selected = prayers.find((prayer) => prayer.id === selectedPrayer);
  const standaloneReaderUrl = selected ? `${agpeyaReaderUrl}#page=${selected.page}` : agpeyaReaderUrl;

  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin === window.location.origin && event.source === iframeRef.current?.contentWindow && event.data?.type === 'readerReady') {
        setReaderReady(true);
        setReaderSlow(false);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (readerReady) return undefined;
    const timer = window.setTimeout(() => setReaderSlow(true), 10000);
    return () => window.clearTimeout(timer);
  }, [readerReady]);

  useEffect(() => {
    if (!readerReady) return;
    const targetPage = selected ? selected.page : 1;
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'goToPage', page: targetPage },
      window.location.origin,
    );
  }, [selected, readerReady]);

  useEffect(() => {
    if (!readerReady) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'setTheme', theme },
      window.location.origin,
    );
  }, [theme, readerReady]);

  const handleIframeLoad = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'setTheme', theme },
      window.location.origin,
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6" dir="rtl">
      <header className="overflow-hidden rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-950/60 via-slate-900 to-slate-900 p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300"><BookOpen aria-hidden="true" className="h-4 w-4" /> مكتبة الصلاة اليومية</span>
            <h1 className="mt-4 text-2xl font-extrabold text-white md:text-3xl">الأجبية</h1>
            <p className="mt-2 text-sm leading-7 text-slate-300">اختر الصلاة لفتح موضعها مباشرة في كتاب الأجبية.</p>
          </div>
          <a href={agpeyaPdfUrl} download="agpeya.pdf" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"><Download aria-hidden="true" className="h-4 w-4" /> تنزيل كتاب الأجبية</a>
        </div>
      </header>

      <section aria-labelledby="agpeya-filter-heading" className="space-y-4">
        <div>
          <h2 id="agpeya-filter-heading" className="text-lg font-bold text-white">اختر الصلاة</h2>
          <p className="mt-1 text-sm text-slate-400">تفتح كل بطاقة صفحة بداية الصلاة المختارة في الكتاب.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {prayers.map(({ id, name, Icon }) => <button
            key={id}
            type="button"
            aria-pressed={selectedPrayer === id}
            onClick={() => setSelectedPrayer(id)}
            className={`min-h-32 rounded-2xl border p-4 text-start transition hover:-translate-y-0.5 hover:border-amber-400/60 ${selectedPrayer === id ? 'border-amber-400 bg-amber-400/10 shadow-lg shadow-amber-950/30' : 'border-slate-800 bg-slate-900'}`}
          >
            <Icon aria-hidden="true" className="mb-4 h-5 w-5 text-amber-300" />
            <span className="block text-sm font-bold text-white">{name}</span>
          </button>)}
        </div>
      </section>

      <section className="rounded-3xl border border-slate-800 bg-slate-900 p-4 md:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-white">{selected ? selected.name : 'كتاب الأجبية'}</h2>
            <p className="mt-1 text-xs text-slate-400">{selected ? `صفحة ${selected.page}` : 'اختر صلاة أو تصفح الكتاب كاملاً.'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selected && <button type="button" onClick={() => setSelectedPrayer(null)} className="inline-flex min-h-11 items-center rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-amber-400">عرض الكتاب كاملاً</button>}
            <a href={standaloneReaderUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-amber-400">
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
              فتح في صفحة مستقلة
            </a>
          </div>
        </div>
        <div className="relative">
          {!readerReady && (
            <div role="status" aria-live="polite" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-700 bg-slate-950/90 p-6 text-center text-sm text-slate-300">
              <p>{readerSlow ? 'يستغرق تحميل العارض وقتاً أطول من المعتاد. يمكنك فتح الكتاب في صفحة مستقلة أو تنزيله مباشرة.' : 'جارٍ تحميل كتاب الأجبية...'}</p>
              {readerSlow && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <a href={standaloneReaderUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400">
                    <ExternalLink aria-hidden="true" className="h-4 w-4" />
                    فتح العارض في صفحة مستقلة
                  </a>
                  <a href={agpeyaPdfUrl} download="agpeya.pdf" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400">
                    <Download aria-hidden="true" className="h-4 w-4" />
                    تنزيل PDF
                  </a>
                </div>
              )}
            </div>
          )}
          <iframe
            ref={iframeRef}
            title={selected ? `${selected.name} في الأجبية` : 'كتاب الأجبية'}
            src={agpeyaReaderUrl}
            onLoad={handleIframeLoad}
            loading="lazy"
            className="h-[72dvh] min-h-[520px] w-full rounded-2xl border border-slate-700 bg-slate-950"
          />
        </div>
      </section>

      <MinistryPosts as="h2" types={['agpeya', 'psalm']} title="قراءات وصلوات منشورة" description="محتوى الأجبية والمزامير الذي تنشره إدارة الكنيسة." />
    </div>
  );
}
