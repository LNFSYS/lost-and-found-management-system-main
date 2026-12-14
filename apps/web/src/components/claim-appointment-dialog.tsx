import { CalendarDays, CheckCircle2, X, XCircle } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { createPortal } from "react-dom";
import type { AppointmentHeaderActionsState } from "../pages/appointments-page";
import { AccessibleDialog } from "./accessible-dialog";

const AppointmentWorkspace = lazy(() => import("../pages/appointments-page").then(module => ({ default: module.AppointmentWorkspace })));

export function ClaimAppointmentDialog({ claimId, canPropose, onDismiss }: { claimId: string; canPropose: boolean; onDismiss: () => void }) {
  const [appointmentId, setAppointmentId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [headerActions, setHeaderActions] = useState<AppointmentHeaderActionsState | null>(null);
  function dismiss() { if (!busy) onDismiss(); }
  return createPortal(<div className="custody-modal-overlay" onMouseDown={event => {
    if (event.target === event.currentTarget) dismiss();
  }}>
    <AccessibleDialog className="custody-modal claim-appointment-dialog" aria-labelledby="claim-appointment-title" busy={busy} onDismiss={dismiss}>
      <header className="claim-appointment-dialog__header">
        <h2 id="claim-appointment-title"><CalendarDays size={20}/> Lịch hẹn trả đồ</h2>
        <div className="claim-appointment-dialog__header-actions">
          {headerActions?.canAcceptReject && (
            <>
              <button
                type="button"
                className="claim-appointment-accept-btn"
                disabled={headerActions.busy}
                onClick={headerActions.onAccept}
              >
                <CheckCircle2 size={16} />
                <span>Chấp nhận lịch</span>
              </button>
              <button
                type="button"
                className="claim-appointment-cancel-btn"
                disabled={headerActions.busy}
                onClick={headerActions.onReject}
              >
                <XCircle size={16} />
                <span>Từ chối lịch</span>
              </button>
            </>
          )}
          {headerActions?.canCancel && (
            <button
              type="button"
              className="claim-appointment-cancel-btn"
              disabled={headerActions.busy}
              onClick={headerActions.onCancel}
            >
              <XCircle size={16} />
              <span>Hủy cuộc hẹn</span>
            </button>
          )}
          <button
            type="button"
            className="claim-appointment-dialog__close"
            title="Đóng lịch hẹn"
            aria-label="Đóng lịch hẹn"
            disabled={busy}
            onClick={dismiss}
          >
            <X size={20}/>
          </button>
        </div>
      </header>
      <Suspense fallback={<p role="status">Đang tải lịch hẹn...</p>}>
        <AppointmentWorkspace
          key={claimId}
          claimId={claimId}
          appointmentId={appointmentId}
          embedded
          canPropose={canPropose}
          onSelect={setAppointmentId}
          onBusyChange={setBusy}
          onHeaderActionsChange={setHeaderActions}
        />
      </Suspense>
    </AccessibleDialog>
  </div>, document.body);
}
