import { LoaderCircle, TriangleAlert, X } from "lucide-react";

export function ConfirmDialog({ title, message, confirmLabel = "确定", danger = false, busy = false, onConfirm, onClose }: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop confirm-layer">
      <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <header className="settings-header">
          <div className="confirm-title"><TriangleAlert size={19} /><h2>{title}</h2></div>
          <button className="icon-button" onClick={onClose} disabled={busy}><X size={17} /></button>
        </header>
        <div className="confirm-message">{message}</div>
        <footer className="settings-footer">
          <button className="secondary-button" onClick={onClose} disabled={busy}>取消</button>
          <button className={danger ? "danger-button" : "primary-button"} onClick={onConfirm} disabled={busy}>
            {busy && <LoaderCircle size={15} className="spin" />}{confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}

