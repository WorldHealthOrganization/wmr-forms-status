export interface SectionGroup {
  name: string;
  /** Exact displayName values as they appear in DHIS2 for this dataset. */
  sections: string[];
}

/**
 * Defines how DHIS2 form sections are grouped for completeness scoring.
 *
 * To customise:
 *  - Add/remove/rename groups by editing this array.
 *  - Move a section to a different group by changing which group's `sections`
 *    array contains it.
 *  - Section names are matched case-insensitively against the DHIS2
 *    section displayName.
 *  - Sections that don't match any group land in the "Other" catch-all group.
 */
export const SECTION_GROUPS: SectionGroup[] = [
  {
    name: 'Contact Information',
    sections: ['Contact Information'],
  },
  {
    name: 'Sub-national data',
    sections: ['Sub-national data file'],
  },
  {
    name: 'Cases and lab',
    sections: [
      'Total malaria cases',
      'Reporting by health sector',
      'Total malaria cases by health sector',
      'Total malaria cases by age and sex',
      'Confirmed malaria cases by health sector',
      'Confirmed malaria cases by age and sex',
      'Presumed malaria cases by health sector',
      'Presumed malaria cases by age and sex',
      'Malaria inpatients by health sector',
      'Malaria inpatients by age and sex',
      'Malaria diagnosis',
      'Initial diagnosis',
      'Double counting of microscopy and RDT',
      'Double counted figures',
      'Diagnosis by RDT/Microscopy by health sector',
      'Case Investigation and Classification',
      'Case Classification',
    ],
  },
  {
    name: 'Malaria Deaths',
    sections: [
      'Malaria Deaths',
      'Malaria death classification',
      'P. knowlesi deaths',
    ],
  },
  {
    name: 'Reporting completeness',
    sections: [
      'Completeness of outpatient reporting',
      'Estimated reporting completeness',
      'Information on missing health facility reports',
      'Completeness of private sector participation rate',
    ],
  },
  {
    name: 'Treatment',
    sections: [
      'Treatment',
      'RDTs and distribution',
      'Treatment and Distribution',
      'Rapid Diagnostic Test (RDTs)',
      'RDT product type',
    ],
  },
  {
    name: 'Vector Control',
    sections: [
      'Vector Control Interventions',
      'Insecticide Treated Nets (ITNs)',
      'Mass Campaigns',
      'Routine ITNs distribution',
      'ITNs distribution summary (mass campaigns + routine)',
      'Indoor Residual Spraying (IRS)',
      'Insecticides (by product name)',
    ],
  },
  {
    name: 'IPT',
    sections: ['IPTp', 'IPT'],
  },
  {
    name: 'PAR',
    sections: ['Population at risk'],
  },
  {
    name: 'Fundings',
    sections: ['Malaria financing by year (USD)'],
  },
];

/** Group name used for sections that don't match any configured group. */
export const UNGROUPED_GROUP_NAME = 'Other';

/**
 * Data elements belonging to the "Contact Information" section.
 *
 * Filling in these elements is administrative metadata, not real reporting
 * data. They are therefore EXCLUDED when computing the Form Status column
 * (Not Started / Started / In Progress / …).  They are still INCLUDED in
 * the per-section completeness percentage and the overall completeness
 * score, since those metrics measure raw form-fill progress.
 *
 * Source of truth: keep this list in sync with the data elements that live
 * in the DHIS2 "Contact Information" section.
 */
export const CONTACT_DATA_ELEMENT_IDS: ReadonlySet<string> = new Set([
  'KslQ9RWWUb3',
  'AS9dprWpRl8',
  'S9OusFNTHk1',
  'DBqJCB6betB',
  'ktUGd1NtMnP',
]);
