/**
 * Generic column visibility — controls columns that appear regardless of which
 * dataset is selected.  These are the runtime-toggleable defaults; the actual
 * state lives in App.tsx and is passed down as props.
 *
 * Set a value to `false` to hide that column by default.
 */
export interface GenericColumnVisibility {
  showRegion: boolean;
  showCountry: boolean;
  showISO3: boolean;
  /** "Form Status" column (dataset completeness mark). */
  showFormStatus: boolean;
  /** "Completeness Score" column (calculated %). */
  showCompleteness: boolean;
  showLatestUpdate: boolean;
}

export const DEFAULT_GENERIC_COLUMNS: GenericColumnVisibility = {
  showRegion: true,
  showCountry: true,
  showISO3: false,
  showFormStatus: true,
  showCompleteness: true,
  showLatestUpdate: true,
};

/**
 * Legacy build-time column visibility flags (kept for reference; no longer
 * read at runtime — use GenericColumnVisibility / DatasetColumnConfig instead).
 */
export const COLUMN_VISIBILITY = {
  /** "National Policies" dataset completeness column. */
  showNationalPolicies: false,

  /** "Antimalarial Policy" dataset completeness column. */
  showAntimalarialPolicy: false,
} as const;

/**
 * Reporting cycle configuration.
 *
 * `openingDate` is the date from which country activity is considered part of
 * the current reporting cycle.  Any "latest update" recorded *before* this
 * date is treated as stale (i.e. from a previous cycle) and will be hidden
 * when `ignoreUpdatesBeforeOpeningDate` is true.
 *
 * Format for `openingDate`: ISO 8601 date string "YYYY-MM-DD".
 * Add one entry per reporting year as needed.
 */
export const REPORTING_CYCLE: Record<string, { openingDate: string }> = {
  '2025': { openingDate: '2026-03-02' }, // 02.03.2026
  '2026': { openingDate: '2025-03-02' }, // 02.03.2025
};

/**
 * When true, latest-update dates that fall before the configured opening date
 * for the selected reporting year are suppressed (shown as "–").
 * Controlled by VITE_IGNORE_UPDATES_BEFORE_OPENING_DATE in .env.
 * Defaults to true — set to "false" in .env to disable.
 */
export const IGNORE_UPDATES_BEFORE_OPENING_DATE =
  import.meta.env.VITE_IGNORE_UPDATES_BEFORE_OPENING_DATE !== 'false';

/**
 * Region overrides keyed by org unit ISO3 code (unit.code).
 *
 * Use this when a country's parent region in DHIS2 is incorrect or missing and
 * needs to be displayed under a different region in this app.
 *
 * The override value should match (or contain) one of the region abbreviations
 * used in regionOrder: 'AFR' | 'EMR' | 'AMR' | 'SEAR' | 'WPR'.
 */
export const REGION_OVERRIDES: Record<string, string> = {
  GUF: 'AMR',
  MYT: 'AFR',
  'TZA-4-1': 'AFR',
  'TZA-4-2': 'AFR',
};
