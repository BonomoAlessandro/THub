// Port Geheimnisse im Betrieb (Ticket 62, Spezifikation „Datenmodell“ → „Geheimnisse“): `safeStorage` von Electron.
// Unter Windows verschlüsselt es mit der Windows-Anmeldung (DPAPI); lesen kann es nur dasselbe Windows-Konto. Der
// Schlüssel dafür liegt im Datenordner, die Entwicklungs-THub und Test-Apps haben also ihre eigenen. Benutzt die
// asynchronen Aufrufe; die synchronen sind veraltet.
//
// Lädt Electron nicht selbst; main.ts reicht `safeStorage` herein.

import type { Secrets } from './remote/ports';

/** Der Teil von Electrons `safeStorage`, den der Port braucht. */
export interface SafeStorageApi {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export function createSecrets(safeStorage: SafeStorageApi): Secrets {
  return {
    async seal(text) {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) {
        throw new Error('Die Verschlüsselung von Windows ist nicht verfügbar.');
      }
      return (await safeStorage.encryptStringAsync(text)).toString('base64');
    },
    async open(sealed) {
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(sealed)) throw new Error('Kein verschlüsseltes Geheimnis.');
      return (await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'))).result;
    },
  };
}
