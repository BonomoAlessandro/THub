import { useCallback, useRef, useState, type ReactNode } from 'react';
import { TRANSFER_AREAS, type ImportPreview, type TransferArea } from '../../shared/dataTransfer';
import type { SidebarTransfer } from '../../shared/sidebar';
import { ownApi } from '../ownComputer';
import { Dialog } from '../popup/Dialog';
import type { CapturedNotice } from '../toasts/taskCaptured';
import {
  AREA_NAMES,
  areaDetail,
  exportedNotice,
  fileNameOf,
  IMPORT_CONFIRM,
  IMPORT_RESTARTING,
  IMPORT_WARNING,
  importSourceText,
} from './dataTransferText';

/** Was gerade offen ist: die Rückfrage beim Import oder eine Meldung, dass etwas nicht ging. */
type TransferDialog =
  | { kind: 'confirm'; token: string; preview: ImportPreview; chosen: TransferArea[]; busy: boolean }
  | { kind: 'problem'; title: string; message: string; path?: string };

interface DataTransferOptions {
  /** Zeigt eine Kurzmeldung oben rechts. */
  notify(notice: CapturedNotice): void;
  /** Der Zustand der Seitenleiste des eigenen Rechners, für Export und Sicherung. */
  sidebar(): SidebarTransfer;
  /** Nach dem Schliessen eines Dialogs, wenn das Element davor nicht mehr da ist: etwa den Fokus ins Terminal. */
  onDone(): void;
}

/** „Exportieren …“, „Importieren …“ und was danach im Fenster steht. */
export interface DataTransferState {
  exportData(): void;
  importData(): void;
  /** Die Rückfrage oder Meldung; `null`, solange keine offen ist. */
  dialog: ReactNode;
}

/**
 * Export und Import aus den Einstellungen und der Befehlspalette (Ticket 82). Den Datei-Dialog von Windows öffnet der
 * Hauptprozess; hier stehen danach die Kurzmeldung „Exportiert“, die Rückfrage mit den Bereichen und die Meldungen, wenn
 * etwas nicht ging. Nach dem Bestätigen startet THub neu; bis dahin bleibt die Rückfrage mit „THub startet neu …“.
 */
export function useDataTransfer({ notify, sidebar, onDone }: DataTransferOptions): DataTransferState {
  const [dialog, setDialog] = useState<TransferDialog | null>(null);
  /** Läuft schon ein Export oder Import bis zu seinem Dialog, zählt ein zweiter Klick nicht. */
  const running = useRef(false);
  /** Wo der Fokus vorher war (etwa auf „Importieren …“ in den Einstellungen); dorthin kehrt er zurück. */
  const returnFocus = useRef<HTMLElement | null>(null);
  const options = useRef({ notify, sidebar, onDone });
  options.current = { notify, sidebar, onDone };

  const close = useCallback(() => {
    setDialog(null);
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back?.isConnected) back.focus();
    else options.current.onDone();
  }, []);

  /** Öffnet einen Dialog; der Fokus kehrt danach dorthin zurück, wo er beim Klick war. */
  const open = (next: TransferDialog, focused: HTMLElement | null) => {
    returnFocus.current = focused;
    setDialog(next);
  };

  const exportData = useCallback(() => {
    if (running.current) return;
    running.current = true;
    const focused = focusedElement();
    void ownApi
      .exportData(options.current.sidebar())
      .then((result) => {
        if (result.kind === 'saved') options.current.notify(exportedNotice(result.path));
        else if (result.kind === 'failed') {
          open({ kind: 'problem', title: 'Export nicht möglich', message: result.message }, focused);
        }
      })
      .finally(() => {
        running.current = false;
      });
  }, []);

  const importData = useCallback(() => {
    if (running.current) return;
    running.current = true;
    const focused = focusedElement();
    void ownApi
      .pickImport()
      .then((pick) => {
        if (pick.kind === 'invalid') {
          const path = pick.path || undefined;
          open({ kind: 'problem', title: 'Import nicht möglich', message: pick.message, path }, focused);
        } else if (pick.kind === 'ready') {
          const chosen = TRANSFER_AREAS.filter((area) => pick.preview.areas[area] !== undefined);
          open({ kind: 'confirm', token: pick.token, preview: pick.preview, chosen, busy: false }, focused);
        }
      })
      .finally(() => {
        running.current = false;
      });
  }, []);

  const confirm = useCallback((token: string, chosen: TransferArea[]) => {
    setDialog((d) => (d?.kind === 'confirm' ? { ...d, busy: true } : d));
    void ownApi.applyImport(token, chosen, options.current.sidebar()).then((result) => {
      // Nach „restarting“ beendet sich THub; die Rückfrage bleibt mit „THub startet neu …“ stehen.
      if (result.kind === 'failed') setDialog({ kind: 'problem', title: 'Import nicht möglich', message: result.message });
    });
  }, []);

  let element: ReactNode = null;
  if (dialog?.kind === 'problem') {
    element = <TransferProblemDialog title={dialog.title} message={dialog.message} path={dialog.path} onClose={close} />;
  } else if (dialog?.kind === 'confirm') {
    element = (
      <ImportDialog
        preview={dialog.preview}
        chosen={dialog.chosen}
        busy={dialog.busy}
        onToggle={(area) =>
          setDialog((d) =>
            d?.kind === 'confirm' && !d.busy
              ? { ...d, chosen: TRANSFER_AREAS.filter((a) => (a === area ? !d.chosen.includes(a) : d.chosen.includes(a))) }
              : d,
          )
        }
        onConfirm={() => confirm(dialog.token, dialog.chosen)}
        onCancel={() => {
          if (!dialog.busy) close();
        }}
      />
    );
  }
  return { exportData, importData, dialog: element };
}

/** Das Element mit dem Fokus, ausser `body`; ohne Fenster (Tests) keines. */
function focusedElement(): HTMLElement | null {
  if (typeof document === 'undefined' || typeof HTMLElement === 'undefined') return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

interface ImportDialogProps {
  preview: ImportPreview;
  /** Die angehakten Bereiche. */
  chosen: TransferArea[];
  /** Bestätigt: THub schreibt die Sicherung und startet neu. */
  busy: boolean;
  onToggle(area: TransferArea): void;
  onConfirm(): void;
  onCancel(): void;
}

/**
 * Die Rückfrage beim Import (Ticket 82): woher der Export stammt (Zeitpunkt, Version, Datei), je Bereich ein Häkchen, alle
 * enthaltenen an, ein fehlender ausgegraut, und der Hinweis auf Sicherung und Neustart. Den Fokus bekommt „Abbrechen“,
 * damit Enter nichts ersetzt.
 */
export function ImportDialog({ preview, chosen, busy, onToggle, onConfirm, onCancel }: ImportDialogProps) {
  return (
    <Dialog
      title="Importieren"
      className="import-dialog"
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="btn" data-autofocus="" disabled={busy} onClick={onCancel}>
            Abbrechen
          </button>
          <button type="button" className="btn primary" disabled={busy || chosen.length === 0} onClick={onConfirm}>
            {busy ? IMPORT_RESTARTING : IMPORT_CONFIRM}
          </button>
        </>
      }
    >
      <p className="import-source">{importSourceText(preview)}</p>
      <p className="import-file" title={preview.path}>
        {fileNameOf(preview.path)}
      </p>
      <div className="import-areas" role="group" aria-label="Bereiche">
        {TRANSFER_AREAS.map((area) => {
          const detail = areaDetail(area, preview);
          return (
            <label key={area} className={detail ? 'import-area' : 'import-area missing'} data-area={area}>
              <input
                type="checkbox"
                checked={detail !== null && chosen.includes(area)}
                disabled={detail === null || busy}
                onChange={() => onToggle(area)}
              />
              <span>
                <span className="import-area-name">{AREA_NAMES[area]}</span>
                <span className="import-area-detail">{detail ?? 'nicht in der Datei'}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="import-warning">{IMPORT_WARNING}</p>
    </Dialog>
  );
}

/** Eine Meldung, dass Export oder Import nicht ging; geändert ist dann nichts. */
export function TransferProblemDialog({
  title,
  message,
  path,
  onClose,
}: {
  title: string;
  message: string;
  path?: string;
  onClose(): void;
}) {
  return (
    <Dialog
      title={title}
      className="import-problem"
      onClose={onClose}
      actions={
        <button type="button" className="btn primary" onClick={onClose}>
          OK
        </button>
      }
    >
      <p>{message}</p>
      {path && (
        <p className="import-file" title={path}>
          {path}
        </p>
      )}
    </Dialog>
  );
}
