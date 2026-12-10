// Hinweise von allen Rechnern (Ticket 69, Spezifikation „Hinweise“ und „Was der Gast bekommt und darf“), rein und ohne
// Electron: was ein Gast von den Hinweisen des Gastgebers bekommt, als Aufzählung des Erlaubten, und wie die Gast-Seite
// sie liest.
//
// - Gastgeber: Welche Hinweise ein Gast bekommt, entscheidet der Kern (`guestToastKind`, nach Art, Tab und Einstellung
//   des Gasts). `toastsForGuest` übernimmt daraus Feld für Feld, was die Art zeigt; ein neues Feld erreicht einen Gast
//   erst, wenn es hier steht, und eine neue Art gar nicht. Den Countdown schickt er als Restzeit beim Senden: Die Uhren
//   der Rechner dürfen verschieden gehen.
// - Gast: `readGuestToasts` liest wie Daten von aussen: nur die erlaubten Arten, jedes Feld geprüft, Texte und Listen
//   begrenzt, jede Kennung einmal. Unbrauchbares fällt weg.
// - `remoteToasts` nennt jeden Hinweis mit Tab und Gruppe aus dem Stand des Rechners, für den Stapel der Oberfläche; einer
//   zu einem Tab, den der Stand (noch) nicht kennt, fehlt, bis der Stand ihn bringt.

import type { RemoteToast } from '../../shared/remoteComputers';
import type {
  AccountNotice,
  ClaudeError,
  ClaudeErrorKind,
  KeepAwakeFailure,
  KeepAwakeFailureReason,
  ToastCountdown,
  ToastSnapshot,
} from '../../shared/types';
import type { GuestState } from './guestState';

/** Höchstens so viele Hinweise nimmt die Gast-Seite von einem Rechner. */
const MAX_TOASTS = 100;
/** Höchstens so viele offene Punkte hat ein Hinweis. */
const MAX_POINTS = 50;
/** Höchstens so lang ist ein Text (Kennung, Name, Claudes Text, ein offener Punkt). */
const MAX_TEXT = 8192;
/** Höchstens so lang ist ein Countdown (eine Stunde); „fertig“ dauert 6 Sekunden. */
const MAX_COUNTDOWN_MS = 60 * 60 * 1000;

const CLAUDE_ERROR_KINDS: readonly ClaudeErrorKind[] = ['connection', 'overloaded', 'rateLimit', 'auth', 'other'];
const KEEP_AWAKE_REASONS: readonly KeepAwakeFailureReason[] = ['windows', 'load', 'unsupported', 'other'];

/**
 * Die Hinweise, wie ein Gast sie bekommt: aus denen, die der Kern ihm gibt, Feld für Feld. Eine Art, die hier fehlt, geht
 * nie hinaus, auch wenn der Kern sie durchliesse.
 * @param elapsedMs so viel Zeit ist vergangen, seit der Kern die Hinweise gemeldet hat: Ein laufender Countdown geht mit
 *   der Restzeit beim Senden.
 */
export function toastsForGuest(toasts: readonly ToastSnapshot[], elapsedMs = 0): ToastSnapshot[] {
  const out: ToastSnapshot[] = [];
  for (const toast of toasts) {
    const copy = copyToast(toast, elapsedMs);
    if (copy) out.push(copy);
  }
  return out;
}

/** Ein freier Text, höchstens so lang, wie der Gast ihn liest; ein halbes Surrogat-Paar am Ende fällt weg. */
function clip(value: string): string {
  if (value.length <= MAX_TEXT) return value;
  const cut = value.slice(0, MAX_TEXT);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

function copyToast(toast: ToastSnapshot, elapsedMs: number): ToastSnapshot | null {
  const { id } = toast;
  switch (toast.kind) {
    case 'waiting':
      return { id, kind: 'waiting', tabId: toast.tabId };
    case 'finished': {
      const { totalMs, remainingMs, running } = toast.countdown;
      const remaining = running ? Math.max(0, remainingMs - Math.max(0, elapsedMs)) : remainingMs;
      return { id, kind: 'finished', tabId: toast.tabId, countdown: { totalMs, remainingMs: remaining, running } };
    }
    // Freie Texte (Claudes Text, offene Punkte, Namen) kürzt schon der Gastgeber auf das, was der Gast liest; sonst
    // verwürfe der Gast den ganzen Hinweis.
    case 'claudeError': {
      const { kind, message } = toast.error;
      return { id, kind: 'claudeError', tabId: toast.tabId, error: { kind, message: clip(message) } };
    }
    case 'openPoints':
      return { id, kind: 'openPoints', tabId: toast.tabId, points: toast.points.slice(0, MAX_POINTS).map(clip) };
    case 'keepAwakeError': {
      const { action, reason, code } = toast.failure;
      return { id, kind: 'keepAwakeError', failure: { action, reason, ...(code !== undefined ? { code } : {}) } };
    }
    case 'accountNotice': {
      // Von den Hinweisen zu den Konten nur der gescheiterte Wechsel des Kontos eines Tabs.
      const notice = toast.notice;
      if (notice.kind !== 'switchFailed') return null;
      const { account, current, tab } = notice;
      return {
        id,
        kind: 'accountNotice',
        notice: { kind: 'switchFailed', account: clip(account), current: clip(current), tab: clip(tab) },
      };
    }
    case 'tasksLoadError':
    case 'taskDeleted':
    case 'reminder':
    case 'reminderBatch':
      return null;
  }
}

// ---------- Beim Gast lesen, wie Daten von aussen ----------

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT;
}

function id(value: unknown): value is string {
  return text(value) && value !== '';
}

function readCountdown(raw: unknown): ToastCountdown | null {
  const { totalMs, remainingMs, running } = (raw ?? {}) as Record<string, unknown>;
  if (typeof totalMs !== 'number' || !Number.isFinite(totalMs)) return null;
  if (totalMs <= 0 || totalMs > MAX_COUNTDOWN_MS) return null;
  if (typeof remainingMs !== 'number' || !Number.isFinite(remainingMs) || remainingMs < 0) return null;
  if (typeof running !== 'boolean') return null;
  return { totalMs, remainingMs: Math.min(remainingMs, totalMs), running };
}

function readClaudeError(raw: unknown): ClaudeError | null {
  const { kind, message } = (raw ?? {}) as Record<string, unknown>;
  if (!CLAUDE_ERROR_KINDS.includes(kind as ClaudeErrorKind) || !text(message)) return null;
  return { kind: kind as ClaudeErrorKind, message };
}

function readFailure(raw: unknown): KeepAwakeFailure | null {
  const { action, reason, code } = (raw ?? {}) as Record<string, unknown>;
  if (action !== 'on' && action !== 'off') return null;
  if (!KEEP_AWAKE_REASONS.includes(reason as KeepAwakeFailureReason)) return null;
  if (code !== undefined && (typeof code !== 'number' || !Number.isSafeInteger(code))) return null;
  return { action, reason: reason as KeepAwakeFailureReason, ...(code !== undefined ? { code } : {}) };
}

function readNotice(raw: unknown): AccountNotice | null {
  const { kind, account, current, tab } = (raw ?? {}) as Record<string, unknown>;
  if (kind !== 'switchFailed' || !text(account) || !text(current) || !text(tab)) return null;
  return { kind: 'switchFailed', account, current, tab };
}

function readPoints(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_POINTS || !raw.every(text)) return null;
  return [...(raw as string[])];
}

function readToast(raw: unknown): ToastSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const toast = raw as Record<string, unknown>;
  const toastId = toast.id;
  const tabId = toast.tabId;
  if (!id(toastId)) return null;
  switch (toast.kind) {
    case 'waiting':
      return id(tabId) ? { id: toastId, kind: 'waiting', tabId } : null;
    case 'finished': {
      const countdown = readCountdown(toast.countdown);
      return id(tabId) && countdown ? { id: toastId, kind: 'finished', tabId, countdown } : null;
    }
    case 'claudeError': {
      const error = readClaudeError(toast.error);
      return id(tabId) && error ? { id: toastId, kind: 'claudeError', tabId, error } : null;
    }
    case 'openPoints': {
      const points = readPoints(toast.points);
      return id(tabId) && points ? { id: toastId, kind: 'openPoints', tabId, points } : null;
    }
    case 'keepAwakeError': {
      const failure = readFailure(toast.failure);
      return failure ? { id: toastId, kind: 'keepAwakeError', failure } : null;
    }
    case 'accountNotice': {
      const notice = readNotice(toast.notice);
      return notice ? { id: toastId, kind: 'accountNotice', notice } : null;
    }
    default:
      return null;
  }
}

/**
 * Liest die Hinweise eines Gastgebers wie Daten von aussen: nur die Arten, die ein Gast bekommt, jedes Feld geprüft,
 * höchstens 100, jede Kennung einmal (die erste zählt). `null`, wenn es keine Liste ist.
 */
export function readGuestToasts(raw: unknown): ToastSnapshot[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ToastSnapshot[] = [];
  const seen = new Set<string>();
  for (const entry of raw.slice(0, MAX_TOASTS)) {
    const toast = readToast(entry);
    if (!toast || seen.has(toast.id)) continue;
    seen.add(toast.id);
    out.push(toast);
  }
  return out;
}

/**
 * Die Hinweise eines Rechners für den Stapel der Oberfläche, mit Name und Gruppe ihres Tabs aus seinem Stand. Ein Hinweis
 * zu einem Tab, den der Stand nicht kennt, fehlt.
 */
export function remoteToasts(toasts: readonly ToastSnapshot[], state: GuestState | null): RemoteToast[] {
  const out: RemoteToast[] = [];
  for (const toast of toasts) {
    if (toast.tabId === undefined) {
      out.push({ toast });
      continue;
    }
    const tab = state?.tabs.find((t) => t.id === toast.tabId);
    if (!tab) continue;
    const group = tab.groupId === undefined ? undefined : state?.groups.find((g) => g.id === tab.groupId);
    out.push({ toast, tab: { name: tab.name, ...(group ? { group: group.name } : {}) } });
  }
  return out;
}
