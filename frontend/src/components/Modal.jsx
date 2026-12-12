import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let openModalCount = 0;
const modalStack = [];
let savedBodyOverflow = '';

export default function Modal({
  open,
  onClose,
  title,
  triggerRef,
  returnFocusRef,
  maxWidthClass = 'max-w-md',
  alignClass = 'items-end sm:items-center sm:justify-center',
  children,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const triggerRefRef = useRef(triggerRef);
  const returnFocusRefRef = useRef(returnFocusRef);
  const pointerDownOnScrimRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
    triggerRefRef.current = triggerRef;
    returnFocusRefRef.current = returnFocusRef;
  }, [onClose, triggerRef, returnFocusRef]);

  useEffect(() => {
    if (!open) return undefined;

    const requestedReturnTarget = returnFocusRefRef.current?.current;
    const triggerTarget = triggerRefRef.current?.current;
    previousFocusRef.current = requestedReturnTarget || triggerTarget || document.activeElement;
    if (openModalCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    const modalId = Symbol('modal');
    modalStack.push(modalId);
    const isTopModal = () => modalStack[modalStack.length - 1] === modalId;

    const rootEl = document.getElementById('root');
    openModalCount += 1;
    if (rootEl && openModalCount === 1) {
      rootEl.setAttribute('inert', '');
    }

    const dialog = dialogRef.current;
    const autofocusTarget = dialog?.querySelector('[data-autofocus]:not([disabled])');
    (autofocusTarget || dialog)?.focus();

    const onKeyDown = (event) => {
      if (!isTopModal()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const items = [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)].filter((item) => {
        if (item.hasAttribute('disabled') || item.getAttribute('aria-hidden') === 'true') return false;
        const style = window.getComputedStyle(item);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const stackIndex = modalStack.lastIndexOf(modalId);
      if (stackIndex !== -1) modalStack.splice(stackIndex, 1);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) document.body.style.overflow = savedBodyOverflow;
      if (rootEl && openModalCount === 0) {
        rootEl.removeAttribute('inert');
      }
      const returnTarget = requestedReturnTarget || triggerTarget || previousFocusRef.current;
      if (returnTarget && returnTarget.isConnected && typeof returnTarget.focus === 'function') {
        returnTarget.focus();
      } else {
        document.getElementById('main-content')?.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const modalNode = (
    <div
      className={`modal-scrim fixed inset-0 z-50 flex p-3 backdrop-blur-sm animate-fade-in ${alignClass}`}
      onPointerDown={(event) => { pointerDownOnScrimRef.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (pointerDownOnScrimRef.current && event.target === event.currentTarget) {
          onCloseRef.current?.();
        }
        pointerDownOnScrimRef.current = false;
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`max-h-[90dvh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl animate-scale-in`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <h2 id={titleId} className="text-sm font-bold text-amber-300">
            {title}
          </h2>
          <button
            type="button"
            aria-label="إغلاق"
            disabled={!onClose}
            onClick={() => onCloseRef.current?.()}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 transition-colors hover:bg-slate-800/70 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
