export interface OrganisationUnit {
  id: string;
  name: string;
  displayName: string;
  shortName?: string;
  code?: string;
  level: number;
  path: string;
  parent?: {
    id: string;
    name: string;
    displayName: string;
    shortName?: string;
  };
  children?: OrganisationUnit[];
  geometry?: {
    type: string;
    coordinates: number[];
  };
}

export interface DataSet {
  id: string;
  name: string;
  displayName: string;
  code?: string;
  description?: string;
  periodType?: string;
  organisationUnits: OrganisationUnit[];
  created?: string;
  lastUpdated?: string;
}

export interface User {
  id: string;
  name: string;
  displayName: string;
  email?: string;
  organisationUnits?: OrganisationUnit[];
}

export interface DHIS2Response<T> {
  pager?: {
    page: number;
    pageCount: number;
    pageSize: number;
    total: number;
  };
  [key: string]: T[] | any;
}

export interface DHIS2Error {
  httpStatus: string;
  httpStatusCode: number;
  status: string;
  message: string;
  details?: string;
}

export interface CompleteDataSetRegistration {
  dataSet: string;
  organisationUnit: string;
  period: string;
  date: string;
  storedBy: string;
}

export interface CompletenessResponse {
  completeDataSetRegistrations: CompleteDataSetRegistration[];
}

export interface SQLViewRow {
  [key: string]: any;
}

export interface SQLViewResponse {
  listGrid: {
    headers: Array<{
      name: string;
      column: string;
      type: string;
      hidden: boolean;
      meta: boolean;
    }>;
    rows: any[][];
  };
}

export interface DataApprovalStatus {
  ou: string;
  pe: string;
  level: string;
  state: string;
  mayApprove: boolean;
  mayUnapprove: boolean;
  mayAccept: boolean;
  mayUnaccept: boolean;
}

export interface DataApprovalResponse {
  dataApprovals: DataApprovalStatus[];
}

export interface LatestUpdateData {
  orgUnitCode: string;
  latestDate: string;
}

export interface DatasetCompleteness {
  [orgUnitId: string]: {
    [datasetId: string]: CompleteDataSetRegistration;
  };
}

export interface DataElement {
  id: string;
  name: string;
  displayName: string;
  code?: string;
  section?: string;
  categoryCombo?: {
    id: string;
    name: string;
  };
}

export interface DataSetElement {
  dataElement: DataElement;
  section?: {
    id: string;
    name: string;
    displayName: string;
  };
}

export interface DataValue {
  dataElement: string;
  period: string;
  orgUnit: string;
  categoryOptionCombo?: string;
  value?: string;
  storedBy?: string;
  lastUpdated?: string;
}

export interface DataValueResponse {
  dataValues: DataValue[];
}

export type CompletenessCategory = '0-20%' | '20-40%' | '40-60%' | '60-80%' | '80-100%';

/** Per-group breakdown of completeness for one org unit and one period. */
export interface GroupScore {
  groupName: string;
  /** Total number of data element slots in the group for this period. */
  totalQuestions: number;
  /** Number of those slots that have a non-empty value this period. */
  currentAnswered: number;
  /** (currentAnswered / totalQuestions) × 100, rounded. */
  roughScore: number;
  /** How many slots the same country answered in the previous reporting year. */
  prevYearAnswered: number;
  /** (currentAnswered / prevYearAnswered) × 100, rounded. 0 when hasPriorData is false. */
  nuancedScore: number;
  /** False when prevYearAnswered is 0 (no prior-year data exists). */
  hasPriorData: boolean;
}

export interface CompletenessScore {
  /** Scores broken down by configured section group. */
  groupScores: GroupScore[];
  /** sum(currentAnswered) / sum(totalQuestions) × 100 across all groups. */
  overallRoughScore: number;
  /** sum(currentAnswered) / sum(prevYearAnswered) × 100 across all groups. */
  overallNuancedScore: number;
  /** False when no prior-year data exists (overallNuancedScore is meaningless). */
  hasPriorData: boolean;
  /** Category bucket derived from overallNuancedScore (green score). */
  category: CompletenessCategory;
  /** Human-readable summary, e.g. "72% / 89%". */
  display: string;
}

export interface CompletenessScores {
  [orgUnitId: string]: {
    [period: string]: CompletenessScore;
  };
}