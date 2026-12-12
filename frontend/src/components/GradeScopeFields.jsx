import { grades, isGradeAdminRole } from '../data/grades';
import { useMeetingGroups } from '../hooks/useMeetingGroups';

const controlClass = 'mt-1.5 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white';
const readOnlyClass = 'mt-1.5 flex min-h-11 w-full items-center rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm font-medium text-slate-300';

export default function GradeScopeFields({ user, grade, meetingGroup, onChange, idPrefix = 'audience' }) {
  const selectedGrade = isGradeAdminRole(user?.role) ? user.grade : grade;
  const { groups: rawGroups, error } = useMeetingGroups(selectedGrade, {
    admin: false,
    enabled: Boolean(selectedGrade),
  });
  const groups = isGradeAdminRole(user?.role) && user.meetingGroup
    ? rawGroups.filter((item) => item.id === user.meetingGroup)
    : rawGroups;
  const groupErrorId = `${idPrefix}-group-error`;
  const groupHintId = `${idPrefix}-group-hint`;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {user?.role === 'admin' ? <label htmlFor={`${idPrefix}-grade`} className="block text-sm text-slate-300">
        المرحلة المستهدفة
        <select id={`${idPrefix}-grade`} value={grade} onChange={(event) => onChange('grade', event.target.value)} className={controlClass}>
          <option value="">كل المراحل (محتوى عام)</option>
          {grades.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label> : <div className="text-sm text-slate-300">
        المرحلة
        <p className={readOnlyClass}>{grades.find((item) => item.id === user?.grade)?.label || 'مرحلتك'}</p>
      </div>}
      {selectedGrade && isGradeAdminRole(user?.role) && user.meetingGroup ? <div className="text-sm text-slate-300">
        الاجتماع المعيّن لك
        <p className={readOnlyClass}>{groups[0]?.name || 'اجتماعك المعيّن'}</p>
      </div> : selectedGrade && <div className="text-sm text-slate-300">
        <label htmlFor={`${idPrefix}-group`} className="block">
          الاجتماع
        </label>
        <select
          id={`${idPrefix}-group`}
          value={meetingGroup}
          onChange={(event) => onChange('meetingGroup', event.target.value)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? groupErrorId : (!groups.length ? groupHintId : undefined)}
          className={controlClass}
        >
          <option value="">كل اجتماعات المرحلة</option>
          {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {error && <span id={groupErrorId} role="alert" className="mt-1 block text-xs text-rose-300">{error}</span>}
        {!groups.length && !error && <span id={groupHintId} className="mt-1 block text-xs text-slate-400">لم تُضف اجتماعات فرعية لهذه المرحلة بعد.</span>}
      </div>}
    </div>
  );
}
