import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Home,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Award,
  Users,
  UserRound,
  Image,
  Shield,
  Layers,
  Sparkles,
  MapPin,
  Heart,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import Modal from './Modal';
import { isGradeAdminRole } from '../data/grades';

function LinkItem({ item, compact = false, onClick }) {
  const [path, label, Icon] = item;
  return (
    <NavLink
      to={path}
      end={path === '/'}
      onClick={onClick}
      className={({ isActive }) =>
        `group flex items-center gap-2.5 rounded-xl text-xs font-bold transition-colors duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
          compact ? 'min-h-11 px-3 py-2' : 'min-h-11 px-3 py-2.5'
        } ${
          isActive
            ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-950/20'
            : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 ${
              isActive ? 'text-slate-950' : 'text-amber-400/90'
            }`}
          />
          <span className="truncate">{label}</span>
        </>
      )}
    </NavLink>
  );
}

export default function Sidebar() {
  const { user } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTriggerRef = useRef(null);

  const isGlobalAdmin = user?.role === 'admin';
  const isStageAdmin = isGradeAdminRole(user?.role);
  const isStudent = user?.role === 'student';
  const isParent = user?.role === 'parent';

  // Section title based on role
  const sectionLabel = isGlobalAdmin
    ? 'الإدارة العامة'
    : isStageAdmin
    ? 'إدارة المرحلة'
    : isParent
    ? 'بوابة ولي الأمر'
    : 'خدمات الكنيسة';

  const studentLinks = [
    ['/', 'الرئيسية', Home],
    ['/bible', 'الإنجيل', BookOpen],
    ['/agpeya', 'الأجبية', BookOpen],
    ['/liturgy', 'القداسات', Calendar],
    ['/tasks', 'الواجبات', CheckSquare],
    ['/quizzes', 'المسابقات', Award],
    ['/trips', 'الرحلات', MapPin],
    ['/newsletters', 'الرحلات والإعلانات', Layers],
    ['/confession', 'الاعتراف', Heart],
    ['/sunday-school', 'مدارس الأحد', Sparkles],
    ['/prayers', 'متابعة الصلاة', CheckSquare],
    ['/gallery', 'معرض الصور', Image],
    ['/notifications', 'الإشعارات', Bell],
    ['/profile', 'الملف الشخصي', UserRound],
  ];

  const parentLinks = [
    ['/', 'الرئيسية', Home],
    ['/bible', 'الإنجيل', BookOpen],
    ['/agpeya', 'الأجبية', BookOpen],
    ['/liturgy', 'القداسات', Calendar],
    ['/tasks', 'واجبات الأبناء', CheckSquare],
    ['/quizzes', 'مسابقات الأبناء', Award],
    ['/trips', 'الرحلات والتسجيل', MapPin],
    ['/newsletters', 'الرحلات والإعلانات', Layers],
    ['/confession', 'الاعتراف', Heart],
    ['/sunday-school', 'مدارس الأحد', Sparkles],
    ['/prayers', 'متابعة الصلاة', CheckSquare],
    ['/gallery', 'معرض الصور', Image],
    ['/notifications', 'الإشعارات', Bell],
    ['/father-dashboard', 'متابعة الأبناء', Users],
    ['/profile', 'الملف الشخصي', UserRound],
  ];

  const adminLinks = isGlobalAdmin
    ? [
        ['/', 'الرئيسية', Home],
        ['/admin-students', 'إدارة الطلاب', Users],
        ['/admin-attendance', 'تسجيل الحضور', Calendar],
        ['/admin-access', 'المراحل والخدام', Shield],
        ['/admin-tasks', 'تكليف الواجبات', CheckSquare],
        ['/quizzes', 'المسابقات والنتائج', Award],
        ['/trips', 'الرحلات والتسجيل', MapPin],
        ['/newsletters', 'عرض الإعلانات', Layers],
        ['/admin-verse', 'آية اليوم', Sparkles],
        ['/admin-daily-reading', 'القراءة اليومية', BookOpen],
        ['/admin-newsletter', 'الرحلات والإعلانات', Layers],
        ['/admin-gallery', 'إدارة المعرض', Image],
        ['/admin-liturgy', 'إدارة القداسات', Calendar],
        ['/confession', 'سجلات الاعتراف', Heart],
        ['/prayers', 'متابعة الصلاة', CheckSquare],
        ['/notifications', 'الإشعارات', Bell],
        ['/bible', 'الإنجيل', BookOpen],
        ['/agpeya', 'الأجبية', BookOpen],
        ['/profile', 'الملف الشخصي', UserRound],
      ]
    : isStageAdmin
    ? [
        ['/', 'الرئيسية', Home],
        ['/admin-students', 'طلاب المرحلة', Users],
        ['/admin-attendance', 'حضور المرحلة', Calendar],
        ['/admin-tasks', 'واجبات المرحلة', CheckSquare],
        ['/quizzes', 'المسابقات', Award],
        ['/trips', 'الرحلات والتسجيل', MapPin],
        ['/newsletters', 'عرض الإعلانات', Layers],
        ['/admin-access', 'مجموعات المرحلة', Shield],
        ['/admin-newsletter', 'الرحلات والإعلانات', Layers],
        ['/admin-gallery', 'إدارة المعرض', Image],
        ['/admin-liturgy', 'إدارة القداسات', Calendar],
        ['/confession', 'سجلات الاعتراف', Heart],
        ['/prayers', 'متابعة الصلاة', CheckSquare],
        ['/notifications', 'الإشعارات', Bell],
        ['/bible', 'الإنجيل', BookOpen],
        ['/agpeya', 'الأجبية', BookOpen],
        ['/profile', 'الملف الشخصي', UserRound],
      ]
    : studentLinks;

  const links = isParent ? parentLinks : isStudent ? studentLinks : adminLinks;

  // Split links for compact horizontal subnav: first 4 visible, rest under "المزيد"
  const primaryLinks = links.slice(0, 4);
  const secondaryLinks = links.slice(4);

  const closeMore = useCallback(() => setMoreOpen(false), []);

  // Close "more" popover on navigation
  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  const openMore = (event) => {
    moreTriggerRef.current = event.currentTarget;
    setMoreOpen(true);
  };

  return (
    <>
      <aside className="sticky top-[var(--navbar-offset,88px)] hidden h-[calc(100dvh-var(--navbar-offset,88px))] w-64 shrink-0 flex-col border-e border-white/[0.07] bg-slate-950/70 p-4 transition-[top,height] duration-200 lg:flex">
        <div className="mb-4 px-3 pt-2">
          <p className="text-xs font-bold text-amber-300/70">كنيسة موسى النبي ومارمرقس الرسول - طور سيناء</p>
          <h2 className="mt-1 text-sm font-bold text-white">{sectionLabel}</h2>
        </div>
        <nav aria-label="التنقل الرئيسي" className="flex flex-1 flex-col gap-1 overflow-y-auto scrollbar-none">
          {links.map((item) => <LinkItem key={item[0]} item={item} />)}
        </nav>
        <p className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5 text-xs leading-5 text-slate-400">
          معاً في حياة روحية وخدمة يومية.
        </p>
      </aside>

      <nav aria-label="التنقل السريع" className="scrollbar-none sticky top-[var(--navbar-offset,88px)] z-30 hidden overflow-x-auto overscroll-x-contain border-b border-white/[0.07] bg-slate-950/90 px-4 py-2.5 backdrop-blur-xl transition-[top] duration-200 sm:flex sm:items-center sm:gap-1 lg:hidden">
        <span className="me-2 shrink-0 text-xs font-bold text-amber-300/75">{sectionLabel}</span>
        {primaryLinks.map((item) => <LinkItem key={item[0]} item={item} compact />)}
        {secondaryLinks.length > 0 && (
          <button
            type="button"
            onClick={openMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className="ms-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-bold text-slate-200 transition-all duration-200 ease-out hover:border-amber-400/40 hover:text-amber-200 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <span>المزيد</span>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
      </nav>

      <nav
        aria-label="التنقل السفلي"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center gap-1 border-t border-white/10 bg-slate-950/95 px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden"
      >
        {primaryLinks.map(([path, label, Icon]) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) =>
              `flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                isActive ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-slate-950' : 'text-amber-400/90'}`} />
                <span className="max-w-full truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}
        {secondaryLinks.length > 0 && (
          <button
            type="button"
            onClick={openMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs font-bold text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <MoreHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-400/90" />
            <span>المزيد</span>
          </button>
        )}
      </nav>

      <Modal
        open={moreOpen}
        onClose={closeMore}
        title={`${sectionLabel} - المزيد`}
        triggerRef={moreTriggerRef}
        maxWidthClass="max-w-sm"
      >
        <div className="grid max-h-[60vh] grid-cols-2 gap-1.5 overflow-y-auto">
          {secondaryLinks.map((item) => (
            <LinkItem key={item[0]} item={item} compact onClick={closeMore} />
          ))}
        </div>
      </Modal>
    </>
  );
}
