'use client';

import { useState } from 'react';
import { REVIEW_REASONS, compareNames, type ReviewReason } from '@candela/shared';
import { EmptyCard, FIELD, FilterTabs, PageHeading } from '@/components/admin/AdminUi';
import { AlphabetList } from '@/components/common/AlphabetList';
import { Caseload, ReviewList, patientsToReview, type ReviewItem } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

export function DoctorReview() {
  return (
    <>
      <PageHeading
        title="Patients to review"
        description="People who may need a message, new games or a closer look. This is about practice, not a medical result."
      />
      <Caseload>{({ patients }) => <Review items={patientsToReview(patients)} />}</Caseload>
    </>
  );
}

type Order = 'name' | 'urgent';

function Review({ items }: { items: ReviewItem[] }) {
  const [filter, setFilter] = useState<ReviewReason | 'all'>('all');
  const [order, setOrder] = useState<Order>('name');
  if (items.length === 0) return <EmptyCard>Nobody needs a review right now.</EmptyCard>;
  const found = REVIEW_REASONS.filter(({ value }) => items.some((item) => item.reason === value));
  const chosen = found.find(({ value }) => value === filter);
  const matching = chosen ? items.filter((item) => item.reason === chosen.value) : items;
  const shown = order === 'name' ? matching.slice().sort((a, b) => compareNames(a.patient.name, b.patient.name)) : matching;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
      <FilterTabs
        label="Reason"
        value={chosen ? filter : 'all'}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All', count: items.length },
          ...found.map(({ value, label }) => ({
            value,
            label,
            count: items.filter((item) => item.reason === value).length,
          })),
        ]}
      />
      <select aria-label="Order" value={order} onChange={(event) => setOrder(event.target.value as Order)} className={FIELD}>
        <option value="name">Name, A to Z</option>
        <option value="urgent">Most urgent first</option>
      </select>
      </div>
      {chosen ? <p className="text-[13px] text-[var(--doc-muted)]">{chosen.help}</p> : null}
      <AlphabetList names={shown.map(({ patient }) => patient.name)} enabled={order === 'name'}>
        <section aria-label="Patients" className={`${styles.card} px-3 py-1 sm:px-4`}>
          <ReviewList items={shown} />
        </section>
      </AlphabetList>
    </>
  );
}
