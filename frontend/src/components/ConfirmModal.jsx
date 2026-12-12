import Modal from './Modal';

export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = 'تأكيد الإجراء',
  message,
  confirmLabel = 'تأكيد الحذف',
  cancelLabel = 'إلغاء',
  danger = true,
  busy = false,
  triggerRef,
  returnFocusRef,
}) {
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={title}
      triggerRef={triggerRef}
      returnFocusRef={returnFocusRef}
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-4" dir="rtl" aria-busy={busy}>
        <p className="text-sm leading-6 text-slate-200">{message}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-autofocus
            disabled={busy}
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800/70 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={onConfirm}
            className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-colors disabled:opacity-50 ${
              danger
                ? 'bg-rose-700 text-white hover:bg-rose-800'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            {busy ? 'جارٍ التنفيذ...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
