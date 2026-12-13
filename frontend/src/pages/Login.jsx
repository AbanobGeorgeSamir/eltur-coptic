import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import ThemeToggle from '../components/ThemeToggle';

export default function Login() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const usernameId = useId();
  const passwordId = useId();
  const errorId = useId();

  const submit = async (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !password.trim()) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await login(trimmedName, password);
      navigate('/', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-3 py-[max(1rem,env(safe-area-inset-top))] pb-8 sm:px-5 sm:py-12" dir="rtl">
      <div className="w-full max-w-md">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-amber-200 transition hover:bg-white/5 hover:text-white">
            <ArrowRight aria-hidden="true" className="h-4 w-4" /> الرئيسية
          </Link>
          <ThemeToggle />
        </div>
        <form onSubmit={submit} className="w-full rounded-3xl border border-white/10 bg-slate-900/95 p-6 shadow-2xl shadow-black/35 sm:p-8 animate-fade-in-up">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 grid h-16 w-16 place-items-center overflow-hidden rounded-[1.35rem] border border-amber-200/30 bg-amber-100 shadow-lg shadow-amber-950/20">
            <img src="/favicon.png" alt="" width="64" height="64" className="h-full w-full object-cover" />
          </span>
          <p className="text-xs font-bold text-amber-300">كنيسة موسى النبي ومارمرقس الرسول - طور سيناء</p>
          <h1 className="mt-2 text-2xl font-extrabold text-white">تسجيل الدخول</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">تابع قراءاتك وخدمتك من مكان واحد.</p>
        </div>
        <div className="mb-4">
          <label htmlFor={usernameId} className="block text-sm font-semibold text-slate-300">اسم المستخدم أو البريد الإلكتروني</label>
          <input
            id={usernameId}
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            dir="auto"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            className="mt-2 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white transition-all duration-200 ease-out focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/40 focus:shadow-[0_0_16px_rgba(251,191,36,0.12)]"
          />
        </div>
        <div className="mb-4">
          <label htmlFor={passwordId} className="block text-sm font-semibold text-slate-300">كلمة المرور</label>
          <div className="relative mt-2">
            <input
              id={passwordId}
              required
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 py-3 ps-3 pe-12 text-white transition-all duration-200 ease-out focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/40 focus:shadow-[0_0_16px_rgba(251,191,36,0.12)]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute end-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {showPassword ? <EyeOff aria-hidden="true" className="h-4.5 w-4.5" /> : <Eye aria-hidden="true" className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>
        {error && <p id={errorId} role="alert" className="mb-4 rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-sm leading-6 text-rose-200 animate-fade-in">{error}</p>}
        <button type="submit" aria-busy={loading} disabled={loading} className="relative min-h-12 w-full rounded-xl bg-amber-400 px-5 py-3 font-extrabold text-slate-950 transition-all duration-200 ease-out hover:bg-amber-300 hover:shadow-lg hover:shadow-amber-400/20 hover:-translate-y-0.5 active:translate-y-0 active:shadow-none disabled:cursor-wait disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-4.5 w-4.5 animate-spin rounded-full border-2 border-slate-950 border-t-transparent" />
              جارٍ تسجيل الدخول...
            </span>
          ) : 'تسجيل الدخول'}
        </button>
        <p className="mt-4 text-center text-sm text-slate-400">ليس لديك حساب؟ <Link to="/register" className="inline-flex min-h-11 items-center px-1 font-bold text-amber-300 underline-offset-4 hover:underline">إنشاء حساب</Link></p>
        <p className="mt-4 border-t border-white/[0.08] pt-2 text-center text-xs text-slate-400"><Link to="/privacy" className="inline-flex min-h-11 items-center px-2 underline decoration-white/20 underline-offset-4 hover:text-slate-300">سياسة الخصوصية</Link></p>
        </form>
      </div>
    </main>
  );
}
