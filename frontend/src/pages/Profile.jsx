import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_URL, api } from '../services/api';
import { useAuth } from '../contexts/useAuth';
import { academicYears } from '../data/colleges';
import PhoneField from '../components/PhoneField';
import StudentStudyDetailsFields from '../components/StudentStudyDetailsFields';
import { isValidEmail, normalizeEmail } from '../utils/email';
import { grades, gradeLabel, isGradeAdminRole } from '../data/grades';
import { EGYPT_COUNTRY_NAME, isHigherEducationGrade } from '../data/residenceOptions';
import { collegeChoiceFor } from '../utils/studyDetails';
import { resolveDisplayMediaUrl } from '../utils/mediaUrl';

const initialForm = (user) => ({
  name: user?.name || '',
  email: user?.email || '',
  interests: user?.interests || '',
  phone: user?.phone || '',
  confessionFather: user?.confessionFather || '',
  fatherName: user?.fatherName || '',
  guardianPhone: user?.guardianPhone || '',
  whatsappNumber: user?.whatsappNumber || '',
  address: user?.address || '',
  birthDate: user?.birthDate ? String(user.birthDate).slice(0, 10) : '',
  gender: user?.gender === 'female' ? 'female' : user?.gender === 'male' ? 'male' : '',
  isDeacon: Boolean(user?.isDeacon),
  grade: user?.grade || '',
  academicYear: academicYears.includes(user?.academicYear) ? user.academicYear : '',
  college: user?.college || '',
  collegeChoice: collegeChoiceFor(user?.college || ''),
  governorate: user?.governorate || '',
  city: user?.city || '',
});

export default function Profile({ showToast }) {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(() => initialForm(user));
  const [contactPassword, setContactPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pictureFailed, setPictureFailed] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const savingRef = useRef(false);
  const safePictureUrl = resolveDisplayMediaUrl(user?.picture, API_URL)?.href || '';

  useEffect(() => {
    savingRef.current = saving;
  }, [saving]);

  useEffect(() => {
    if (!savingRef.current && user) {
      setForm(initialForm(user));
    }
  }, [user?.id, user?.updatedAt]);

  useEffect(() => {
    setPictureFailed(false);
  }, [safePictureUrl]);

  const update = (key, value) => setForm((old) => ({
    ...old,
    [key]: value,
    ...(key === 'grade' && !isHigherEducationGrade(value) ? { academicYear: '', college: '', collegeChoice: '', governorate: '', city: '' } : {}),
    ...(key === 'governorate' ? { city: '' } : {}),
  }));

  const hasStudyDetails = user?.role === 'student' && isHigherEducationGrade(form.grade);
  const contactChanged = normalizeEmail(form.email) !== normalizeEmail(user?.email || '') || (form.phone || '').trim() !== (user?.phone || '').trim();

  const save = async (event) => {
    event.preventDefault();
    setError('');
    const email = normalizeEmail(form.email);
    if (email && !isValidEmail(email)) {
      setError('أدخل بريدًا إلكترونيًا صحيحًا.');
      return;
    }
    if (hasStudyDetails && (!form.academicYear || !form.college.trim() || !form.governorate || !form.city)) {
      setError('يرجى استكمال بيانات الفرقة والكلية والمحافظة والمدينة داخل مصر.');
      return;
    }
    setSaving(true);
    try {
      if (contactChanged && !contactPassword) {
        setError('يرجى إدخال كلمة المرور الحالية لتأكيد تغيير البريد الإلكتروني أو رقم الهاتف.');
        return;
      }
      const profilePayload = {
        ...form,
        email,
        ...(contactChanged ? { currentPassword: contactPassword } : {}),
      };
      if (!profilePayload.birthDate) delete profilePayload.birthDate;
      if (!profilePayload.gender) delete profilePayload.gender;
      delete profilePayload.academicYear;
      delete profilePayload.college;
      delete profilePayload.collegeChoice;
      delete profilePayload.governorate;
      delete profilePayload.city;
      if (user?.role === 'student') {
        if (user.grade) delete profilePayload.grade;
        if (hasStudyDetails) {
          profilePayload.academicYear = form.academicYear;
          profilePayload.college = form.college.trim();
          profilePayload.country = EGYPT_COUNTRY_NAME;
          profilePayload.governorate = form.governorate;
          profilePayload.city = form.city;
        }
      } else {
        delete profilePayload.grade;
      }
      const result = await api.updateProfile(profilePayload);
      updateUser(result.user);
      setForm((old) => ({ ...old, ...initialForm(result.user) }));
      setContactPassword('');
      showToast?.('تم حفظ بيانات الملف الشخصي');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    if (newPassword.length < 8) {
      setPasswordError('يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('تأكيد كلمة المرور الجديدة غير متطابق.');
      return;
    }
    setChangingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast?.('تم تغيير كلمة المرور بنجاح.');
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setChangingPassword(false);
    }
  };

  const deleteAccount = async (event) => {
    event.preventDefault();
    setDeleteError('');
    setDeleting(true);
    try {
      await api.deleteAccount(deletePassword);
      await logout();
      navigate('/login', { replace: true });
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5" dir="rtl">
      <section className="flex flex-col items-start gap-3.5 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5 md:p-6">
        {safePictureUrl && !pictureFailed ? (
          <img
            src={safePictureUrl}
            alt="الصورة الشخصية"
            width={64}
            height={64}
            loading="lazy"
            decoding="async"
            onError={() => setPictureFailed(true)}
            className="h-16 w-16 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-amber-500/10 text-2xl text-amber-300">
            {user?.name?.slice(0, 1)}
          </div>
        )}
        <div className="min-w-0 w-full flex-1">
          <h1 className="break-words text-lg font-bold text-white sm:text-xl">{user?.name}</h1>
          <p className="text-sm text-amber-300">
            {user?.role === 'admin' ? 'الأدمن العام' : isGradeAdminRole(user?.role) ? `أدمن ${gradeLabel(user.grade)}` : user?.confessionFather || ''}
          </p>
          {user?.username && (
            <p className="mt-0.5 text-xs font-semibold text-slate-300" dir="ltr">@{user.username}</p>
          )}
          {isHigherEducationGrade(user?.grade) && (user?.college || user?.academicYear || user?.governorate || user?.city) && (
            <p className="mt-1.5 flex flex-wrap gap-1.5 text-xs sm:gap-2">
              {user.college && <span className="max-w-full break-words rounded-lg bg-amber-400/15 px-2 py-0.5 font-bold text-amber-300">{user.college}</span>}
              {user.academicYear && <span className="rounded-lg bg-amber-400/15 px-2 py-0.5 font-bold text-amber-300">{user.academicYear}</span>}
              {user.governorate && <span className="rounded-lg bg-cyan-400/15 px-2 py-0.5 font-bold text-cyan-200">المحافظة: {user.governorate}</span>}
              {user.city && <span className="rounded-lg bg-emerald-400/15 px-2 py-0.5 font-bold text-emerald-300">المدينة/المركز: {user.city}</span>}
            </p>
          )}
          <p className="mt-1 break-all text-xs text-slate-400" dir="ltr">
            {[user?.email, user?.phone].filter(Boolean).join(' · ')}
          </p>
        </div>
      </section>

      <form onSubmit={save} className="min-w-0 space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 md:p-6">
        <h2 className="font-bold text-amber-300">تعديل البيانات الشخصية</h2>
        <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          <label className="block min-w-0 text-sm text-slate-300">
            الاسم رباعي
            <input
              required
              type="text"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            البريد الإلكتروني (اختياري)
            <input
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              dir="ltr"
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-left text-white focus:border-amber-400"
            />
          </label>
          <PhoneField
            label="هاتف الحساب"
            required
            value={form.phone}
            onChange={(phone) => update('phone', phone)}
          />
          {user?.role === 'student' && !user.grade && (
            <label className="block min-w-0 text-sm text-slate-300">المرحلة الدراسية (تُحدد مرة واحدة)
              <select required value={form.grade} onChange={(event) => update('grade', event.target.value)} className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400">
                <option value="">اختر المرحلة</option>
                {grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.label}</option>)}
              </select>
            </label>
          )}

          {hasStudyDetails && (
            <div className="min-w-0 sm:col-span-2">
              <StudentStudyDetailsFields value={form} onChange={update} />
            </div>
          )}

          <label className="block min-w-0 text-sm text-slate-300">
            اسم الأب
            <input
              type="text"
              value={form.fatherName}
              onChange={(event) => update('fatherName', event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            أب الاعتراف
            <input
              type="text"
              value={form.confessionFather}
              onChange={(event) => update('confessionFather', event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            العنوان
            <input
              type="text"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            تاريخ الميلاد
            <input
              type="date"
              value={form.birthDate}
              onChange={(event) => update('birthDate', event.target.value)}
              className="mt-1.5 block min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            النوع
            <select
              value={form.gender}
              onChange={(event) => update('gender', event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            >
              <option value="">اختر النوع</option>
              <option value="male">ذكر</option>
              <option value="female">أنثى</option>
            </select>
          </label>
          <label className="block min-w-0 text-sm text-slate-300 sm:col-span-2">
            اهتماماتك
            <textarea
              maxLength={500}
              rows={3}
              value={form.interests}
              onChange={(event) => update('interests', event.target.value)}
              className="mt-1.5 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <PhoneField
            label="هاتف ولي الأمر"
            value={form.guardianPhone}
            onChange={(guardianPhone) => update('guardianPhone', guardianPhone)}
          />
          <PhoneField
            label="رقم واتساب"
            value={form.whatsappNumber}
            onChange={(whatsappNumber) => update('whatsappNumber', whatsappNumber)}
          />
        </div>

        {contactChanged && (
          <label className="block min-w-0 text-sm text-amber-200">
            كلمة المرور الحالية (مطلوبة عند تغيير البريد الإلكتروني أو رقم الهاتف)
            <input
              type="password"
              autoComplete="current-password"
              required
              value={contactPassword}
              onChange={(event) => setContactPassword(event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-amber-400/50 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
        )}

        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={form.isDeacon}
            onChange={(event) => update('isDeacon', event.target.checked)}
            className="h-5 w-5 shrink-0 accent-amber-400"
          />
          شماس
        </label>
        <p className="text-xs leading-5 text-slate-400">
          سيظهر البريد الإلكتروني إذا أُدخل، والهاتف المحفوظ في بطاقة الملف الشخصي بعد الحفظ.
        </p>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 w-full rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50 sm:w-auto"
        >
          {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
        </button>
      </form>

      <form onSubmit={changePassword} className="min-w-0 space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 md:p-6">
        <h2 className="font-bold text-amber-300">تغيير كلمة المرور</h2>
        <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          <label className="block min-w-0 text-sm text-slate-300 sm:col-span-2">
            كلمة المرور الحالية
            <input
              required
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            كلمة المرور الجديدة (8 أحرف على الأقل)
            <input
              required
              minLength={8}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
          <label className="block min-w-0 text-sm text-slate-300">
            تأكيد كلمة المرور الجديدة
            <input
              required
              minLength={8}
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="mt-1.5 min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white focus:border-amber-400"
            />
          </label>
        </div>
        {passwordError && <p role="alert" className="text-sm text-rose-300">{passwordError}</p>}
        <button
          type="submit"
          disabled={changingPassword}
          className="min-h-12 w-full rounded-xl border border-amber-400/50 bg-amber-400/10 px-5 py-3 text-sm font-bold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-50 sm:w-auto"
        >
          {changingPassword ? 'جارٍ التحديث...' : 'تحديث كلمة المرور'}
        </button>
      </form>

      {user?.role === 'student' && (
        <section className="rounded-2xl border border-rose-500/25 bg-rose-950/20 p-4 sm:p-5 md:p-6">
          <h2 className="font-bold text-rose-200">حذف الحساب</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">سيُحذف حسابك والسجلات الشخصية المرتبطة به. لا يمكن التراجع عن هذا الإجراء.</p>
          {!deleteOpen ? (
            <button type="button" onClick={() => setDeleteOpen(true)} className="mt-4 min-h-11 w-full rounded-xl border border-rose-400/40 px-4 py-2 text-sm font-bold text-rose-200 hover:bg-rose-500/10 sm:w-auto">حذف حسابي</button>
          ) : (
            <form onSubmit={deleteAccount} className="mt-4 space-y-3">
              <label className="block min-w-0 text-sm text-slate-300">أدخل كلمة المرور للتأكيد
                <input required type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} className="mt-2 min-h-11 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
              </label>
              {deleteError && <p role="alert" className="text-sm text-rose-300">{deleteError}</p>}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="submit" disabled={deleting} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-50">تأكيد حذف الحساب نهائيًا</button>
                <button type="button" onClick={() => { setDeleteOpen(false); setDeletePassword(''); setDeleteError(''); }} className="min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800">إلغاء</button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
