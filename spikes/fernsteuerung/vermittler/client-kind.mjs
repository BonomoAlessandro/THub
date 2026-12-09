// Spike zu Ticket 59: Ein Rechner als eigener Prozess, damit vermittler-pruefen.mjs ihn hart beenden kann.
// Aufruf nur durch vermittler-pruefen.mjs: node client-kind.mjs <ws-adresse>, Schlüssel in RELAY_ZUGANG und RELAY_IDENT.

import { RelayClient, importIdentity, isType, loginHeaders } from './relay-client.mjs';

const url = process.argv[2];
const ident = importIdentity(process.env.RELAY_IDENT);
const c = new RelayClient(url, loginHeaders(url, process.env.RELAY_ZUGANG, ident), 'kind');
await c.opened;
await c.next(isType('hallo'));
process.stdout.write('verbunden\n');
setInterval(() => c.ws.send('ping'), 1000);
