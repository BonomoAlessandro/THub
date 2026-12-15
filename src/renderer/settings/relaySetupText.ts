// Wortlaut des Einrichtens bei Cloudflare im Bereich „Fernsteuerung“ (Ticket 63): Schritte, Fehler, Auswahl, fremder
// Vermittler und „eingerichtet“; seit dem Probelauf (Ticket 72) das Warten auf die erste Antwort mit seinem Grund. Reine
// Funktionen ohne DOM, damit sie sich prüfen lassen.

import type { RelaySetupFailure, RelaySetupStep, RelayWaitReason } from '../../shared/relaySetup';

/** Ein Schritt in Worten: während er läuft, wenn er gelungen ist, und als Name, wenn er scheiterte. */
const STEPS: Record<RelaySetupStep, { running: string; done: string; name: string }> = {
  verify: { running: 'Schlüssel wird geprüft …', done: 'Schlüssel geprüft', name: 'Schlüssel prüfen' },
  subdomain: {
    running: 'workers.dev-Adresse wird gelesen …',
    done: 'workers.dev-Adresse gefunden',
    name: 'workers.dev-Adresse lesen',
  },
  createSubdomain: {
    running: 'workers.dev-Adresse wird angelegt …',
    done: 'workers.dev-Adresse angelegt',
    name: 'workers.dev-Adresse anlegen',
  },
  inspect: { running: 'Vorhandener Vermittler wird gesucht …', done: 'Konto durchsucht', name: 'Vermittler suchen' },
  upload: { running: 'Vermittler wird hochgeladen …', done: 'Vermittler hochgeladen', name: 'Hochladen' },
  enable: {
    running: 'Vermittler wird auf workers.dev freigeschaltet …',
    done: 'Auf workers.dev freigeschaltet',
    name: 'Freischalten',
  },
  wait: {
    running: 'Warten auf die erste Antwort des Vermittlers …',
    done: 'Vermittler antwortet',
    name: 'Warten auf den Vermittler',
  },
  save: { running: 'Vermittler wird gespeichert …', done: 'Vermittler gespeichert', name: 'Speichern' },
};

export function stepText(step: RelaySetupStep, state: 'running' | 'done' | 'failed'): string {
  const text = STEPS[step];
  return state === 'running' ? text.running : state === 'done' ? text.done : text.name;
}

/** Ein Fehler: kurzer Titel, was zu tun ist und, wo es eine gibt, die Meldung (von Cloudflare oder THub). */
export function failureText(failure: RelaySetupFailure): { title: string; text: string; message: string | null } {
  switch (failure.kind) {
    case 'invalidKey':
      return {
        title: 'Schlüssel ungültig',
        text: 'Cloudflare nimmt den Schlüssel nicht an. Prüfe, ob er vollständig eingefügt ist und zum gewählten Konto gehört. Cloudflare zeigt einen Schlüssel nur einmal an; ein neuer ist über „Schlüssel bei Cloudflare erstellen“ schnell gemacht.',
        message: null,
      };
    case 'permission':
      return {
        title: 'Berechtigung fehlt',
        text: 'Dem Schlüssel fehlt eine Berechtigung. Erstelle einen neuen über „Schlüssel bei Cloudflare erstellen“; das Formular wählt die nötigen Berechtigungen aus.',
        message: failure.message ? `Cloudflare meldet: ${failure.message}` : null,
      };
    case 'unreachable':
      return {
        title: 'Cloudflare nicht erreichbar',
        text: 'THub erreicht Cloudflare nicht. Prüfe die Verbindung ins Internet und versuche es erneut.',
        message: null,
      };
    case 'unknownAccount':
      return {
        title: 'Konto unbekannt',
        text: 'Cloudflare kennt kein Konto mit dieser Kennung, auf das der Schlüssel Zugriff hat. Prüfe die Kontokennung.',
        message: failure.message ? `Cloudflare meldet: ${failure.message}` : null,
      };
    case 'relayNotResponding':
      return {
        title: 'Vermittler antwortet nicht',
        text: 'Der Vermittler ist hochgeladen, antwortet aber nach 45 Minuten noch nicht. „Weiter warten“ fragt ihn weiter, ohne Schlüssel von Cloudflare; hilft das nicht, lade ihn mit einem neuen Schlüssel erneut hoch.',
        message: failure.reason ? `Zuletzt: ${waitReasonText(failure.reason)}` : null,
      };
    case 'relayAccessDenied':
      return {
        title: 'Zugang abgelehnt',
        text: 'Der Vermittler ist hochgeladen, nimmt den Zugangsschlüssel aber auch nach einer Minute nicht an. Versuche es mit „Weiter warten“; hilft das nicht, lade ihn mit einem Schlüssel erneut hoch.',
        message: null,
      };
    case 'dailyLimit':
      return {
        title: 'Tageslimit erreicht',
        text: 'Der Vermittler ist hochgeladen, aber das Tageslimit von Cloudflare ist für heute aufgebraucht. Versuche es nach Mitternacht (UTC) mit „Weiter warten“; einen Schlüssel braucht es dafür nicht.',
        message: null,
      };
    case 'unexpected':
      return {
        title: 'Unerwartete Antwort',
        text: 'Das Einrichten scheiterte an einer unerwarteten Antwort. Versuche es erneut; hilft das nicht, nennt diese Meldung den Grund:',
        message: failure.message,
      };
  }
}

/**
 * Ticket 72: Während THub auf die erste Antwort wartet. `stored`: Adresse und Zugangsschlüssel sind gespeichert, das
 * Warten übersteht einen Neustart.
 */
export function waitText(stored: boolean): string {
  return stored
    ? 'Cloudflare stellt die neue Adresse bereit. Bei einem neuen Konto kann das bis zu einer halben Stunde dauern. Den Schlüssel von Cloudflare braucht THub dafür nicht mehr: Du kannst die Einstellungen schliessen, THub wartet weiter, auch nach einem Neustart.'
    : 'Cloudflare stellt den Vermittler bereit. Den Schlüssel von Cloudflare braucht THub dafür nicht mehr: Du kannst die Einstellungen schliessen, THub wartet weiter.';
}

/** Ticket 72: Das Warten ist abgebrochen; der Vermittler ist hochgeladen und wartet. */
export const WAIT_PAUSED_TEXT =
  'Der Vermittler ist hochgeladen und freigeschaltet, hat aber noch nicht geantwortet. „Weiter warten“ fragt ihn weiter; den Schlüssel von Cloudflare braucht THub dafür nicht.';

/** Ticket 72: warum der Vermittler noch nicht antwortet, in einem Satz für den Nutzer. */
export function waitReasonText(reason: RelayWaitReason): string {
  switch (reason.kind) {
    case 'dnsUnknown':
      return 'Die Adresse ist im DNS noch nicht bekannt.';
    case 'dnsSettling':
      return 'Die Adresse taucht im DNS auf; THub wartet, bis sie mehrmals hintereinander bekannt ist.';
    case 'dnsUnchecked':
      return 'THub erreicht DNS über HTTPS bei Cloudflare nicht und fragt den Vermittler deshalb in grossen Abständen direkt.';
    case 'localDns':
      return 'Das DNS dieses Netzes kennt die Adresse noch nicht und merkt sich das eine Weile; THub fragt deshalb nur jede Minute.';
    case 'connection':
      return 'THub bekommt noch keine Verbindung zum Vermittler.';
    case 'tls':
      return 'Die sichere Verbindung (TLS) zum Vermittler gelingt noch nicht.';
    case 'http':
      return `Cloudflare antwortet mit HTTP ${reason.status}, der Vermittler noch nicht.`;
    case 'otherVersion':
      return `Es antwortet noch eine andere Version des Vermittlers (${reason.version}).`;
    case 'access':
      return 'Der Vermittler lehnt den Zugang noch ab.';
    case 'clock':
      return 'Die Uhr dieses Rechners weicht ab; THub rechnet das ein.';
    case 'relayError':
      return 'Der Vermittler meldet einen Fehler.';
  }
}

/** Erklärung zu den beiden Schritten des Formulars, je nach Anlass. */
export function keyFormIntro(kind: 'setup' | 'again' | 'tooOld'): string {
  switch (kind) {
    case 'setup':
      return 'THub richtet den Vermittler mit einem Schlüssel von Cloudflare selbst ein und vergisst den Schlüssel danach.';
    case 'again':
      return 'THub lädt den Vermittler mit derselben Adresse und demselben Zugangsschlüssel neu hoch; alle Kopplungen bleiben gültig.';
    case 'tooOld':
      return 'Diese THub braucht eine neuere Version des Vermittlers. THub lädt sie mit derselben Adresse und demselben Zugangsschlüssel hoch; alle Kopplungen bleiben gültig.';
  }
}

/** Warum der Nutzer die Kontokennung eingibt, und wo sie steht. */
export function accountIdText(reason: 'refused' | 'none'): { intro: string; hint: string } {
  return {
    intro:
      reason === 'refused'
        ? 'Cloudflare lässt diesen Schlüssel die Konten nicht auflisten. Gib die Kennung des Kontos ein, in das der Vermittler kommt.'
        : 'Cloudflare nennt zu diesem Schlüssel kein Konto. Gib die Kennung des Kontos ein, in das der Vermittler kommt.',
    hint: 'Sie steht bei Cloudflare unter „Workers & Pages“ rechts bei „Account ID“, oder über die Suche im Dashboard mit „Copy account ID“.',
  };
}

export const ACCOUNT_ID_INVALID = 'Das ist keine Kontokennung: Sie hat 32 Zeichen aus 0 bis 9 und a bis f.';

export const CHOOSE_ACCOUNT_TEXT = 'Dieser Schlüssel gilt für mehrere Konten. In welches kommt der Vermittler?';

export const SUBDOMAIN_TEXT =
  'Dieses Konto hat noch keine workers.dev-Adresse. THub legt sie mit diesem Namen an; sie gilt für alle Worker des Kontos und lässt sich bei Cloudflare ändern.';

export const SUBDOMAIN_INVALID =
  'Nur Kleinbuchstaben, Ziffern und Bindestriche, höchstens 63 Zeichen, ohne Bindestrich am Anfang oder Ende.';

/** Cloudflare lässt THub die `workers.dev`-Adresse nicht anlegen. */
export function subdomainByHandText(stillMissing: boolean): string {
  return stillMissing
    ? 'Das Konto hat noch keine workers.dev-Adresse. Lege sie bei Cloudflare unter „Workers & Pages“ an und klicke dann „Weiter“.'
    : 'Cloudflare lässt THub die workers.dev-Adresse nicht anlegen. Lege sie bei Cloudflare unter „Workers & Pages“ an und klicke dann „Weiter“.';
}

/** Im Konto ist schon ein Vermittler von THub, dessen Zugangsschlüssel dieser Rechner nicht kennt. */
export function foreignRelayText(name: string): string[] {
  return [
    `Im Konto gibt es schon einen Vermittler von THub (${name}), dessen Zugangsschlüssel dieser Rechner nicht kennt.`,
    'Hat ihn ein anderer deiner Rechner eingerichtet, koppelst du diesen Rechner besser mit jenem („Mit Code koppeln“), statt den Vermittler zu ersetzen. Ersetzen trennt alle Rechner, die mit ihm gekoppelt sind.',
  ];
}

/** Der eigene Vermittler steht im Konto, aber sein Zugangsschlüssel lässt sich mit diesem Windows-Konto nicht lesen. */
export function ownUnreadableText(name: string): string[] {
  return [
    `Im Konto steht der Vermittler dieses Rechners (${name}), aber sein Zugangsschlüssel lässt sich mit diesem Windows-Konto nicht lesen, etwa nach einem Wechsel des Kontos. Aktualisieren geht deshalb nicht.`,
    'Neu einrichten lädt ihn mit einem neuen Zugangsschlüssel hoch. Alle Rechner, die mit ihm gekoppelt sind, müssen danach neu gekoppelt werden.',
  ];
}

/** Die Rückfrage vor dem Neueinrichten des eigenen Vermittlers mit unlesbarem Zugangsschlüssel. */
export function renewQuestion(name: string): { title: string; text: string[] } {
  return {
    title: 'Vermittler neu einrichten?',
    text: [
      `THub lädt den Vermittler ${name} mit einem neuen Zugangsschlüssel hoch. Alle Rechner, die mit ihm gekoppelt sind, verlieren die Verbindung und müssen neu gekoppelt werden.`,
      'Was dieser Rechner bisher eingerichtet hatte, vergisst er dabei wie mit „Vermittler vergessen“, sobald der neue Vermittler antwortet.',
    ],
  };
}

/** Die Rückfrage vor dem Ersetzen eines fremden Vermittlers. */
export function replaceQuestion(name: string): { title: string; text: string[] } {
  return {
    title: 'Vermittler ersetzen?',
    text: [
      `THub lädt den Vermittler ${name} mit einem neuen Zugangsschlüssel hoch. Alle Rechner, die mit ihm gekoppelt sind, verlieren die Verbindung und müssen neu gekoppelt werden.`,
      'Was dieser Rechner bisher eingerichtet hatte, vergisst er dabei wie mit „Vermittler vergessen“, sobald der neue Vermittler antwortet. Scheitert das Ersetzen vorher, bleibt alles, wie es war.',
    ],
  };
}

/** Nach dem Einrichten bzw. Aktualisieren. */
export function doneText(mode: 'setup' | 'update'): { title: string; text: string } {
  return {
    title: mode === 'update' ? 'Vermittler aktualisiert' : 'Vermittler eingerichtet',
    text: 'Den Schlüssel von Cloudflare braucht THub nicht mehr und hat ihn nicht gespeichert. Lösche ihn am besten bei Cloudflare.',
  };
}
