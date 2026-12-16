import { Fragment } from 'react';
import type { TooltipRow, usageTooltip } from './usageItems';

/**
 * Der Tooltip zum Verbrauch (Tickets 38 und 54, seit Ticket 77 am Fuss der Seitenleiste): der Stand des Kontos des Tabs,
 * ab zwei Konten darunter der letzte Stand der anderen Konten, zuletzt der Hinweis, woher die Limits kommen.
 */
export function UsageTooltipContent({
  title,
  tooltip,
  others,
}: {
  title: string;
  tooltip: ReturnType<typeof usageTooltip>;
  others: TooltipRow[];
}) {
  return (
    <>
      <b>{title}</b>
      {tooltip.rows.length > 0 && <TipRows rows={tooltip.rows} />}
      {others.length > 0 && (
        <>
          <div className="tip-sub">Andere Konten</div>
          <TipRows rows={others} />
        </>
      )}
      <p className="tip-note">{tooltip.note}</p>
    </>
  );
}

function TipRows({ rows }: { rows: TooltipRow[] }) {
  return (
    <dl>
      {rows.map((row) => (
        <Fragment key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
