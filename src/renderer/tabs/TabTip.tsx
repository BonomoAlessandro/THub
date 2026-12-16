import { Fragment } from 'react';
import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../shared/accounts';
import type { TabSnapshot } from '../../shared/types';
import type { TipRow } from './groupLabels';
import { projectTipRow } from './projectColor';
import { tabStatusText } from './TabIcon';

/**
 * Die Zeile „Konto“ im Tooltip eines Claude-Tabs (Ticket 53): sein Konto, sobald es mehr als ein Konto gibt; sonst
 * keine, damit sich mit einem Konto nichts ändert.
 */
export function accountTipRow(tab: TabSnapshot, accounts: ClaudeAccountSettings | undefined): TipRow | null {
  if (tab.kind !== 'claude' || tab.accountId === undefined || !accounts || !hasSeveralAccounts(accounts)) return null;
  return { label: 'Konto', value: accountName(accounts, tab.accountId) };
}

/**
 * Tooltip eines Tabs: Ordner, mit Projekt sein Name (Ticket 75), Shell, bei einem Claude-Tab ab zwei Konten sein Konto
 * (Ticket 53), als letzte Zeile der Status.
 */
export function tabTipRows(tab: TabSnapshot, accounts?: ClaudeAccountSettings): TipRow[] {
  const account = accountTipRow(tab, accounts);
  const project = projectTipRow(tab);
  return [
    { label: 'Ordner', value: tab.cwd, mono: true },
    ...(project ? [project] : []),
    { label: 'Shell', value: tab.shellName },
    ...(account ? [account] : []),
    { label: 'Status', value: tabStatusText(tab) },
  ];
}

/** Inhalt des Tooltips eines Tabs: Name, darunter die Zeilen. */
export function TabTipContent({ tab, accounts }: { tab: TabSnapshot; accounts?: ClaudeAccountSettings }) {
  return (
    <>
      <b>{tab.name}</b>
      <TipRows rows={tabTipRows(tab, accounts)} />
    </>
  );
}

/** Die Zeilen eines Tooltips zu einem Tab oder einer Gruppe (`GroupTipContent`): Bezeichnung links, Wert rechts. */
export function TipRows({ rows }: { rows: readonly TipRow[] }) {
  return (
    <dl>
      {rows.map((row, i) => (
        <Fragment key={i}>
          <dt>{row.label}</dt>
          <dd className={row.mono ? 'mono' : undefined}>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
