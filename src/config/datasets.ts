/**
 * Dataset column configuration.
 *
 * Each entry in CONFIGURED_DATASETS appears in the dataset selector dropdown.
 * The `columns` object controls which dataset-specific columns are rendered for
 * that dataset.  Generic columns (region, country, iso3, etc.) are controlled
 * separately via GenericColumnVisibility in columns.ts.
 */

export interface DatasetColumnConfig {
  /** "Subnational Data" column — only meaningful for the MAL-WMR Form. */
  showSubnationalData: boolean;
  /** "IR Discriminating Concentration" column — only meaningful for the MAL-WMR Form. */
  showIRDiscriminating: boolean;
}

export interface DatasetConfig {
  id: string;
  label: string;
  columns: DatasetColumnConfig;
}

/**
 * Add additional datasets here to make them selectable in the dropdown.
 * The first entry is pre-selected on page load.
 */
export const CONFIGURED_DATASETS: DatasetConfig[] = [
  {
    id: 'CWuqJ3dtQC4',
    label: 'MAL - WMR Form',
    columns: {
      showSubnationalData: true,
      showIRDiscriminating: true,
    },
  },
];

export const DEFAULT_DATASET_ID = CONFIGURED_DATASETS[0].id;

/** Returns the column config for a given dataset id, falling back to all-false defaults. */
export function getDatasetColumnConfig(datasetId: string): DatasetColumnConfig {
  return (
    CONFIGURED_DATASETS.find(d => d.id === datasetId)?.columns ?? {
      showSubnationalData: false,
      showIRDiscriminating: false,
    }
  );
}
