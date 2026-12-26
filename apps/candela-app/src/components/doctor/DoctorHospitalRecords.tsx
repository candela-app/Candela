'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { PageHeading } from '@/components/admin/AdminUi';
import { letterRow } from '@/components/common/AlphabetList';
import { plural } from '@/components/patient/PatientUi';
import { Caseload, PatientName, SearchedPatients, patientPath, shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

export function DoctorHospitalRecords() {
  return (
    <>
      <PageHeading
        title="Hospital records"
        description="Results measured on hospital equipment. Choose a patient to add or read results."
      />
      <Caseload>
        {({ patients }) => (
          <SearchedPatients patients={patients} empty="You have no patients yet.">
            {(shown) => (
              <ul className={`${styles.card} divide-y divide-[var(--doc-border)] px-3 sm:px-4`}>
                {shown.map((patient) => (
                  <li key={patient.id} {...letterRow(patient.name)}>
                    <Link
                      href={patientPath(patient.id, 'devices')}
                      className={`${styles.rowLink} flex items-center justify-between gap-3 px-2 py-3`}
                    >
                      <PatientName
                        name={patient.name}
                        detail={
                          patient.lastHospitalResultOn
                            ? `${plural(patient.hospitalResults, 'result')} · last on ${shortDate(patient.lastHospitalResultOn)}`
                            : 'No results yet'
                        }
                      />
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-[var(--doc-muted-soft)]" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SearchedPatients>
        )}
      </Caseload>
    </>
  );
}
