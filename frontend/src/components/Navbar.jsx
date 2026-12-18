import { useState, useEffect, useRef } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import ThemeToggle from './ThemeToggle';
import kenesaIcon from '../images/kenesa-icon.png';
import kenesaIconWebp from '../images/kenesa-icon.webp';
import { isAdminRole } from '../data/grades';

export default function Navbar({ showToast, onRefresh }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const headerRef = useRef(null);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY;
      const hasFocusInside = Boolean(headerRef.current?.contains(document.activeElement));
      if (currentY < 60 || hasFocusInside) {
        setVisible(true);
      } else if (currentY > lastScrollY.current + 12) {
        setVisible(false);
      } else if (currentY < lastScrollY.current - 8) {
        setVisible(true);
      }
      lastScrollY.current = currentY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const updateOffset = () => {
      const height = headerRef.current?.offsetHeight || 88;
      document.documentElement.style.setProperty('--navbar-offset', visible ? `${height}px` : '0px');
    };
    updateOffset();
    window.addEventListener('resize', updateOffset, { passive: true });
    return () => {
      window.removeEventListener('resize', updateOffset);
    };
  }, [visible]);

  useEffect(() => () => {
    document.documentElement.style.removeProperty('--navbar-offset');
  }, []);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
      showToast('تم تسجيل الخروج بنجاح');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header
      ref={headerRef}
      onFocusCapture={() => setVisible(true)}
      className={`sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-amber-500/25 bg-slate-900/80 px-3 py-2.5 shadow-lg sm:px-4 sm:py-3 md:px-8 glass-header transition-[transform,opacity] duration-300 ease-out ${visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-full opacity-0'}`}
    >
      <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2 text-start sm:gap-3">
        <picture className="shrink-0"><source srcSet={kenesaIconWebp} type="image/webp" /><img src={kenesaIcon} alt="كنيسة موسى النبي ومارمرقس الرسول" width="40" height="40" loading="eager" fetchPriority="high" decoding="async" className="h-9 w-9 rounded-full border border-amber-500/40 bg-white object-cover sm:h-10 sm:w-10" /></picture>
        <span className="min-w-0 overflow-hidden">
          <span className="block truncate text-sm font-bold text-white sm:text-base">بوابة الكنيسة</span>
          <span className="block truncate text-xs text-amber-400 sm:max-w-[300px]">كنيسة موسى النبي ومارمرقس الرسول</span>
          <span className="block truncate text-xs font-bold text-amber-300">- طور سيناء</span>
          <span className="hidden sm:block text-xs text-slate-400">{user?.name || ''}</span>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="hidden sm:block text-xs text-slate-300">
          {isAdminRole(user?.role) ? (user?.role === 'admin' ? 'إدارة عامة' : 'إدارة المرحلة') : 'المخدوم'}
        </span>
        <ThemeToggle />
        <button type="button" aria-label="تحديث بيانات الصفحة" title="تحديث بيانات الصفحة" onClick={onRefresh} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-700 text-slate-200 transition-[color,border-color,transform] duration-200 ease-out hover:border-amber-400/50 hover:text-amber-300 hover:scale-105 active:scale-95">
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
        </button>
        <button type="button" disabled={loggingOut} aria-label="تسجيل الخروج" onClick={handleLogout} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-red-500/20 px-2.5 py-2 text-xs font-bold text-red-300 transition-[background-color,transform] duration-200 ease-out hover:bg-red-500/10 hover:scale-105 active:scale-95 disabled:opacity-60 sm:gap-2 sm:px-3">
          <LogOut aria-hidden="true" className="h-4 w-4" /><span>خروج</span>
        </button>
      </div>
    </header>
  );
}
