'use client';

import { Badge, EmptyCard } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { PatientPageFrame, longDate } from './PatientUi';
import type { PatientAnnouncements } from './PatientShell';

export function PatientAnnouncementsPage({
  feed: { announcements, unreadCount, markRead, markAllRead },
}: {
  feed: PatientAnnouncements;
}) {
  return (
    <PatientPageFrame
      title="Announcements"
      description="Messages for you from Kandela."
      action={
        unreadCount > 0 ? (
          <button type="button" onClick={() => void markAllRead()} className={styles.secondaryBtn}>
            Mark all as read
          </button>
        ) : null
      }
    >
      {announcements.length === 0 ? (
        <EmptyCard>There are no announcements right now.</EmptyCard>
      ) : (
        <ul className="space-y-3">
          {announcements.map((item) => (
            <li key={item.id} className={`${styles.card} p-5`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold">{item.title}</h2>
                {item.priority === 'critical' ? <Badge tone="error">Urgent</Badge> : null}
                {item.priority === 'warning' ? <Badge tone="warning">Important</Badge> : null}
                {item.isRead ? null : <Badge tone="primary">New</Badge>}
              </div>
              <p className="mt-2 whitespace-pre-line text-pretty text-[14px] leading-[22px]">{item.content}</p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-[12px] text-[var(--doc-muted)]">{longDate(item.createdAt)}</p>
                {item.isRead ? null : (
                  <button type="button" onClick={() => void markRead(item.id)} className={styles.secondaryBtn}>
                    Mark as read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </PatientPageFrame>
  );
}
