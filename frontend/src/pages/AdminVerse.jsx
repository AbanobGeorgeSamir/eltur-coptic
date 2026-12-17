import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { grades } from '../data/grades';

export default function AdminVerse({ showToast }) {
  const [grade, setGrade] = useState('');
  const [form, setForm] = useState({ text: '', reference: '' });
  const [hasOverride, setHasOverride] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');

  const selectedGradeLabel = grade
    ? grades.find((item) => item.id === grade)?.label || grade
    : 'كل المراحل';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.featuredVerse({ grade }).then((verse) => {
      if (!active) return;
      setForm({ text: verse?.text || '', reference: verse?.reference || '' });
      setHasOverride(Boolean(grade && verse));
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [grade]);

  const save = async (event) => {
    event.preventDefault();
    const trimmedText = form.text.trim();
    const trimmedReference = form.reference.trim();
    if (!trimmedText || !trimmedReference) return;
    setError('');
    setSaving(true);
    try {
      const result = await api.saveFeaturedVerse({ text: trimmedText, reference: trimmedReference, grade });
      setForm({ text: result.data.text, reference: result.data.reference });
      if (grade) setHasOverride(true);
      showToast(grade ? `تم نشر الآية لـ ${selectedGradeLabel}.` : 'تم نشر الآية لجميع المراحل.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const resetToGlobal = async () => {
    if (!grade) return;
    setError('');
    setResetting(true);
    try {
      await api.deleteFeaturedVerse(grade);
      setForm({ text: '', reference: '' });
      setHasOverride(false);
      showToast(`تم إلغاء تخصيص ${selectedGradeLabel} والعودة لآية اليوم العامة.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold text-white">إدارة آية اليوم</h1>
        <p className="mt-1 text-sm text-slate-400">حدّث نص الآية ومرجعها، ويمكنك إرسالها لكل المراحل أو تخصيص آية لمرحلة محددة فقط.</p>
      </header>
      {loading && <p role="status" className="rounded-2xl bg-slate-900 p-5 text-sm text-slate-400">جارٍ تحميل الآية الحالية...</p>}
      <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 md:p-6">
        <label className="block text-sm font-semibold text-slate-300">المرحلة المستهدفة
          <select
            disabled={saving || resetting}
            value={grade}
            onChange={(event) => setGrade(event.target.value)}
            className="mt-2 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            <option value="">كل المراحل (للجميع)</option>
            {grades.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-300">نص الآية
          <textarea required maxLength={1200} rows={5} disabled={loading || saving || resetting} value={form.text} onChange={(event) => setForm((old) => ({ ...old, text: event.target.value }))} className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 leading-8 text-white disabled:opacity-50" placeholder="اكتب الآية هنا" />
          <span className="mt-1 block text-end text-xs text-slate-500">{form.text.length}/1200</span>
        </label>
        <label className="block text-sm font-semibold text-slate-300">المرجع
          <input required maxLength={160} disabled={loading || saving || resetting} value={form.reference} onChange={(event) => setForm((old) => ({ ...old, reference: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white disabled:opacity-50" placeholder="مثال: يوحنا 3:16" />
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={loading || saving || resetting || !form.text.trim() || !form.reference.trim()} className="min-h-11 rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950 disabled:opacity-50">{saving ? 'جارٍ النشر…' : `نشر الآية (${selectedGradeLabel})`}</button>
          {grade && hasOverride && (
            <button type="button" disabled={loading || saving || resetting} onClick={() => void resetToGlobal()} className="min-h-11 rounded-xl border border-rose-500/40 px-4 py-3 text-sm font-semibold text-rose-300 disabled:opacity-50">
              {resetting ? 'جارٍ الإلغاء…' : 'إلغاء تخصيص المرحلة والعودة للعام'}
            </button>
          )}
        </div>
      </form>
      {form.text && <section aria-label="معاينة الآية" className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-slate-900 to-amber-950/40 p-6">
        <p className="text-xs font-bold text-amber-300">معاينة ({selectedGradeLabel})</p>
        <blockquote className="mt-3 text-lg leading-9 text-white">«{form.text}»</blockquote>
        <p className="mt-3 text-sm font-semibold text-amber-300">{form.reference}</p>
      </section>}
    </div>
  );
}
