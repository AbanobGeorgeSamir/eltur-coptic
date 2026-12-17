import { grades, isGradeAdminRole } from '../data/grades';

const controlClass = 'mt-1.5 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white';
const readOnlyClass = 'mt-1.5 flex min-h-11 w-full items-center rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm font-medium text-slate-300';

export default function GradeScopeFields({ user, grade, onChange, idPrefix = 'audience' }) {
  return (
    <div className="grid gap-3 sm:grid-cols-1">
      {user?.role === 'admin' ? <label htmlFor={`${idPrefix}-grade`} className="block text-sm text-slate-300">
        المرحلة المستهدفة
        <select id={`${idPrefix}-grade`} value={grade} onChange={(event) => onChange('grade', event.target.value)} className={controlClass}>
          <option value="">كل المراحل (محتوى عام)</option>
          {grades.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label> : isGradeAdminRole(user?.role) ? <div className="text-sm text-slate-300">
        المرحلة
        <p className={readOnlyClass}>{grades.find((item) => item.id === user?.grade)?.label || 'مرحلتك'}</p>
      </div> : null}
    </div>
  );
}
