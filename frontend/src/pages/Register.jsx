import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/useAuth';
import PhoneField from '../components/PhoneField';
import ThemeToggle from '../components/ThemeToggle';
import StudentStudyDetailsFields from '../components/StudentStudyDetailsFields';
import { isValidEmail, normalizeEmail } from '../utils/email';
import { grades } from '../data/grades';
import { isHigherEducationGrade, EGYPT_COUNTRY_NAME } from '../data/residenceOptions';
import { getBirthDateFromNationalId, isValidEgyptianNationalId } from '../utils/egyptianNationalId';

const fields = [
  ['name', 'الاسم رباعي', 'text'], ['username', 'اسم المستخدم', 'text'],
  ['email', 'البريد الإلكتروني (اختياري)', 'email'],
  ['password', 'كلمة المرور (8 أحرف على الأقل)', 'password'], ['fatherName', 'اسم الأب', 'text'],
  ['confessionFather', 'أب الاعتراف', 'text'],
  ['address', 'العنوان', 'text'], ['birthDate', 'تاريخ الميلاد', 'date'], ['nationalId', 'الرقم القومي (14 رقم)', 'text'],
];

const todayIsoDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

export default function Register() {
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    fatherName: '',
    confessionFather: '',
    guardianPhone: '',
    address: '',
    interests: '',
    birthDate: '',
    nationalId: '',
    gender: 'male',
    grade: '',
    academicYear: '',
    college: '',
    collegeChoice: '',
    governorate: '',
    city: '',
    privacyAccepted: false,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const fatherNameManuallyEdited = useRef(false);
  const usernameManuallyEdited = useRef(false);
  const errorRef = useRef(null);
  const passwordId = useId();
  const navigate = useNavigate();
  const { saveSession } = useAuth();

  useEffect(() => {
    if (error && errorRef.current) {
      const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      errorRef.current.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
      errorRef.current.focus();
    }
  }, [error]);

  const updateField = (key, value) => {
    if (key === 'fatherName') fatherNameManuallyEdited.current = true;
    if (key === 'username') usernameManuallyEdited.current = true;
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'grade' && !isHigherEducationGrade(value)) {
        next.academicYear = '';
        next.college = '';
        next.collegeChoice = '';
        next.governorate = '';
        next.city = '';
      }
      if (key === 'governorate') next.city = '';
      if (key === 'nationalId') {
        const birthDate = getBirthDateFromNationalId(value);
        if (birthDate) next.birthDate = birthDate;
      }
      if (key === 'name' && !fatherNameManuallyEdited.current) {
        next.fatherName = value.trim().split(/\s+/)[1] || '';
      }
      if (key === 'name' && !usernameManuallyEdited.current) {
        const parts = value.trim().split(/\s+/).filter(Boolean);
        next.username = parts.slice(0, 2).join('_');
      }
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.name.trim().split(/\s+/).length < 4) {
      setError('يرجى إدخال الاسم رباعياً.');
      return;
    }
    const trimmedUsername = form.username.trim();
    if (!trimmedUsername || /\s/.test(trimmedUsername)) {
      setError('يجب أن يكون اسم المستخدم بدون مسافات.');
      return;
    }
    if (
      form.password.length < 8
      || form.password.length > 256
      || /^(.)\1+$/.test(form.password)
      || !/\p{L}/u.test(form.password)
      || !/\d/.test(form.password)
    ) {
      setError('كلمة المرور يجب أن تكون بين 8 و256 حرفاً وتحتوي على حرف ورقم على الأقل.');
      return;
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      setError('أدخل بريداً إلكترونياً صحيحاً بلا مسافات.');
      return;
    }
    if (!form.interests.trim()) {
      setError('يرجى كتابة اهتمام واحد على الأقل.');
      return;
    }
    if (!isValidEgyptianNationalId(form.nationalId)) {
      setError('أدخل رقماً قومياً مصرياً صحيحاً مكوّناً من 14 رقماً.');
      return;
    }
    if (!form.grade) {
      setError('يرجى اختيار المرحلة الدراسية أو الاجتماع.');
      return;
    }
    if (isHigherEducationGrade(form.grade)) {
      const stageLabel = form.grade === 'university' ? 'المرحلة الجامعية' : 'مرحلة المغتربين';
      if (!form.academicYear) {
        setError(`يرجى اختيار الفرقة الدراسية ل${stageLabel}.`);
        return;
      }
      if (!form.college.trim()) {
        setError(`يرجى اختيار الكلية ل${stageLabel}.`);
        return;
      }
      if (!form.governorate || !form.city) {
        setError('يرجى اختيار المحافظة والمدينة داخل مصر.');
        return;
      }
    }
    if (!form.privacyAccepted) {
      setError('يرجى قراءة سياسة الخصوصية والموافقة عليها للمتابعة.');
      return;
    }
    setLoading(true);
    try {
      const registration = {
        ...form,
        name: form.name.trim().replace(/\s+/g, ' '),
        username: trimmedUsername.toLowerCase(),
        email: normalizeEmail(form.email),
        interests: form.interests.trim(),
        academicYear: isHigherEducationGrade(form.grade) ? form.academicYear : undefined,
        college: isHigherEducationGrade(form.grade) ? form.college.trim() : undefined,
        country: isHigherEducationGrade(form.grade) ? EGYPT_COUNTRY_NAME : undefined,
        governorate: isHigherEducationGrade(form.grade) ? form.governorate : undefined,
        city: isHigherEducationGrade(form.grade) ? form.city : undefined,
      };
      delete registration.collegeChoice;
      const session = await api.register(registration);
      saveSession(session);
      navigate('/', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-3 py-[max(1rem,env(safe-area-inset-top))] pb-8 sm:px-5 sm:py-12" dir="rtl">
      <div className="w-full max-w-3xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-amber-200 transition hover:bg-white/5 hover:text-white">
            <ArrowRight aria-hidden="true" className="h-4 w-4" /> الرئيسية
          </Link>
          <ThemeToggle />
        </div>
        <form onSubmit={submit} className="w-full rounded-3xl border border-white/10 bg-slate-900/95 p-5 shadow-2xl shadow-black/35 sm:p-7 md:p-9">
        <div className="mb-7 flex items-center gap-3 sm:gap-4">
          <img src="/favicon.png" alt="" width="56" height="56" className="h-12 w-12 shrink-0 rounded-2xl border border-amber-300/25 bg-amber-100 object-cover sm:h-14 sm:w-14" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-amber-300">بوابة كنيسة موسى النبي ومارمرقس الرسول - طور سيناء</p>
            <h1 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">استمارة تسجيل بيانات الخادم/المخدوم</h1>
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="min-w-0 text-sm text-slate-300">المرحلة الدراسية
            <select
              required
              value={form.grade}
              onChange={(event) => updateField('grade', event.target.value)}
              className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/30"
            >
              <option value="">اختر المرحلة</option>
              {grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.label}</option>)}
            </select>
            <span className="mt-1 block text-xs leading-5 text-slate-400">سيظهر طلب التسجيل لمسؤول المرحلة للقبول أو الرفض.</span>
          </label>

          {isHigherEducationGrade(form.grade) && (
            <div className="sm:col-span-2">
              <StudentStudyDetailsFields value={form} onChange={updateField} />
            </div>
          )}

          {fields.map(([key, label, type]) => (
            key === 'password' ? (
              <div key={key} className="text-sm text-slate-300">
                <label htmlFor={passwordId} className="block">{label}</label>
                <div className="relative mt-1.5">
                  <input
                    id={passwordId}
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    value={form.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 py-3 ps-3 pe-12 text-white placeholder:text-slate-400 focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/30"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute end-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                  >
                    {showPassword ? <EyeOff aria-hidden="true" className="h-4.5 w-4.5" /> : <Eye aria-hidden="true" className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>
            ) : (
              <label key={key} className="text-sm text-slate-300">{label}
                <input
                  required={key !== 'email'}
                  type={type}
                  dir={key === 'email' || key === 'username' || key === 'nationalId' ? 'ltr' : undefined}
                  autoCapitalize={key === 'email' || key === 'username' ? 'none' : undefined}
                  autoComplete={key === 'nationalId' ? 'off' : key === 'username' ? 'username' : key === 'email' ? 'email' : key === 'name' ? 'name' : undefined}
                  spellCheck={key === 'nationalId' ? false : undefined}
                  inputMode={key === 'nationalId' ? 'numeric' : undefined}
                  pattern={key === 'nationalId' ? '[0-9]{14}' : undefined}
                  minLength={key === 'nationalId' ? 14 : undefined}
                  maxLength={key === 'nationalId' ? 14 : key === 'username' ? 64 : undefined}
                  max={key === 'birthDate' ? todayIsoDate() : undefined}
                  value={form[key]}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white placeholder:text-slate-400 focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/30"
                />
              </label>
            )
          ))}
          <PhoneField label="رقم الهاتف" required value={form.phone} onChange={(phone) => setForm((old) => ({ ...old, phone }))} />
          <PhoneField label="هاتف ولي الأمر" required value={form.guardianPhone} onChange={(guardianPhone) => setForm((old) => ({ ...old, guardianPhone }))} />
          <label className="text-sm text-slate-300">النوع
            <select value={form.gender} onChange={(e) => setForm((old) => ({ ...old, gender: e.target.value }))} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/30">
              <option value="male">ذكر</option><option value="female">أنثى</option>
            </select>
          </label>
          <div className="sm:col-span-2">
            <label htmlFor="register-interests" className="block text-sm font-semibold text-slate-300">اهتماماتك *</label>
            <p id="register-interests-hint" className="mt-1 text-xs leading-5 text-slate-400">اكتب اهتمامًا أو أكثر بحرية. تُحفظ مع ملفك الشخصي.</p>
            <textarea id="register-interests" aria-describedby="register-interests-hint" required maxLength={500} rows={3} value={form.interests} onChange={(e) => setForm((old) => ({ ...old, interests: e.target.value }))} placeholder="اكتب اهتماماتك هنا..." className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white placeholder:text-slate-400 focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 focus:ring-2 focus:ring-amber-400/30" />
            <p className="mt-1 text-end text-xs text-slate-400">{form.interests.length}/500</p>
          </div>
        </div>
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-slate-950/60 p-4 text-sm leading-6 text-slate-300">
          <input id="register-privacy" required type="checkbox" checked={form.privacyAccepted} onChange={(event) => setForm((old) => ({ ...old, privacyAccepted: event.target.checked }))} className="mt-0.5 h-5 w-5 shrink-0 accent-amber-400" />
          <span>
            <label htmlFor="register-privacy" className="cursor-pointer">قرأت ووافقت على </label>
            <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="font-bold text-amber-300 underline decoration-amber-300/40 underline-offset-4">سياسة الخصوصية واستخدام البيانات</Link>.
          </span>
        </div>
        {error && <p ref={errorRef} tabIndex={-1} role="alert" aria-live="assertive" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-sm leading-6 text-rose-200 focus-visible:outline-2 focus-visible:outline-amber-400">{error}</p>}
        <button disabled={loading} className="mt-5 min-h-12 w-full rounded-xl bg-amber-400 px-5 py-3 font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:cursor-wait disabled:opacity-60">
          {loading ? 'جارٍ إنشاء الحساب...' : 'إنشاء الحساب'}
        </button>
        <p className="mt-4 text-center text-sm text-slate-400">لديك حساب؟ <Link to="/login" className="inline-flex min-h-11 items-center px-1 font-bold text-amber-300 underline-offset-4 hover:underline">تسجيل الدخول</Link></p>
        </form>
      </div>
    </main>
  );
}
