'use client';

import { useState } from 'react';
import {
  formatPatientSummary,
  formatReportSeconds,
  formatSessionReport,
  type StoredGameSession,
} from '@candela/shared';
import { ChevronDownIcon } from '@/components/icons/VectorIcons';

export function SessionTimeline({ rows, timeZone }: { rows: StoredGameSession[]; timeZone: string }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <ol className="space-y-0" aria-label="Sessions for selected day">
      {rows.map((row, index) => {
        const report = formatSessionReport(row);
        const summary = formatPatientSummary(report);
        const expanded = expandedId === row.id;
        const time = new Date(row.recordedAt);
        const timeLabel = Number.isNaN(time.getTime())
          ? 'Time unavailable'
          : time.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });

        return (
          <li key={row.id} className="grid grid-cols-[48px_14px_minmax(0,1fr)] gap-2 sm:grid-cols-[64px_20px_minmax(0,1fr)] sm:gap-3">
            <time dateTime={row.recordedAt} className="pt-2.5 text-right text-[11px] font-medium tabular-nums text-shell-muted sm:text-[12px]">
              {timeLabel}
            </time>
            <div className="relative flex justify-center">
              {index < rows.length - 1 ? <span aria-hidden className="absolute bottom-0 top-3 w-px bg-shell-hover" /> : null}
              <span aria-hidden className="relative mt-3 size-2.5 rounded-full border-2 border-brand bg-white" />
            </div>
            <div className={`min-w-0 ${index < rows.length - 1 ? 'border-b border-shell-border' : ''} pb-3`}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpandedId(expanded ? null : row.id)}
                className="flex w-full cursor-pointer items-start justify-between gap-2 py-2 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-shell-text">{summary.moduleName}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-shell-muted">{summary.levelName}{report.earlierScoring ? ' · Earlier scoring' : ''}</span>
                  <span className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-shell-muted sm:text-[12px]">
                    {summary.scoreText ? <span>{summary.scoreText}</span> : null}
                    {summary.timeText ? <span>{summary.timeText}</span> : null}
                    {summary.durationText ? <span>{summary.durationText}</span> : null}
                  </span>
                </span>
                <ChevronDownIcon className={`mt-1 size-4 shrink-0 text-shell-muted transition-transform ${expanded ? 'rotate-180' : ''}`} />
              </button>
              {expanded ? (
                <div className="space-y-1 border-t border-shell-border pt-2.5 text-[11px] leading-5 text-shell-muted sm:text-[12px]">
                  {report.counts.map((line) => (
                    <p key={line.label}>{line.label}: {line.count}{line.rate == null ? '' : ` (${line.rate}%)`}</p>
                  ))}
                  <p>{report.time.label}: {report.time.meanSec == null ? 'Not stored' : formatReportSeconds(report.time.meanSec)}</p>
                  {report.duration.seconds == null ? null : <p>{report.duration.label}: {report.duration.seconds}s</p>}
                  {report.notices.map((notice) => <p key={notice}>{notice}</p>)}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
