import { Link, useNavigate } from 'react-router-dom';
import Seo from '../components/Seo';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8" dir="rtl">
      <Seo
        title="الصفحة غير موجودة | كنيسة موسى النبي ومارمرقس الرسول"
        description="الصفحة المطلوبة غير موجودة في بوابة كنيسة موسى النبي ومارمرقس الرسول."
        indexable={false}
      />
      <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-900 p-6 text-center shadow-2xl sm:p-8">
        <p className="text-sm font-bold tracking-wider text-amber-300">404</p>
        <h1 className="mt-2 text-2xl font-extrabold text-white">الصفحة غير موجودة</h1>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          الرابط الذي حاولت فتحه غير متاح أو تم نقله. يمكنك العودة إلى الصفحة السابقة أو الانتقال إلى الرئيسية.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition-transform duration-200 hover:bg-amber-300 active:scale-95"
          >
            العودة للرئيسية
          </Link>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors duration-200 hover:bg-slate-800/80"
          >
            الرجوع للخلف
          </button>
        </div>
      </section>
    </main>
  );
}
