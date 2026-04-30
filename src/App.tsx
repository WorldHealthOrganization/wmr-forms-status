import { useState, useEffect, useRef } from 'react';
import { Activity, ExternalLink, Columns, ChevronDown } from 'lucide-react';
import { ConnectionStatus } from './components/ConnectionStatus';
import { OrganisationUnitList } from './components/OrganisationUnitList';
import { DataSet } from './types/dhis2';
import { DHIS2Api } from './services/dhis2Api';
import { devLog } from './utils/dev';
import { CONFIGURED_DATASETS, DEFAULT_DATASET_ID, getDatasetColumnConfig, DatasetColumnConfig } from './config/datasets';
import { DEFAULT_GENERIC_COLUMNS, GenericColumnVisibility } from './config/columns';
import { getRuntimeWebBase } from './utils/runtime';

function App() {
  const [selectedDataSetId, setSelectedDataSetId] = useState<string>(DEFAULT_DATASET_ID);
  const [selectedDataSet, setSelectedDataSet] = useState<DataSet | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState('2025');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  const [genericColumns, setGenericColumns] = useState<GenericColumnVisibility>(DEFAULT_GENERIC_COLUMNS);
  const [datasetColumns, setDatasetColumns] = useState<DatasetColumnConfig>(
    getDatasetColumnConfig(DEFAULT_DATASET_ID)
  );
  const [columnsOpen, setColumnsOpen] = useState(false);
  const columnsRef = useRef<HTMLDivElement>(null);

  const baseURL = getRuntimeWebBase();
  const homepageURL = `${baseURL}/dhis-web-dataentry/index.action`;

  useEffect(() => {
    initializeApp();
  }, []);

  // Close the column panel when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (columnsRef.current && !columnsRef.current.contains(e.target as Node)) {
        setColumnsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const initializeApp = async () => {
    try {
      setLoading(true);
      setError('');
      devLog.log('Initializing app and executing SQL views...');
      await DHIS2Api.initializeSQLViews();

      // Try configured datasets in order and pick the first accessible one.
      let resolvedDataSet = false;
      for (const ds of CONFIGURED_DATASETS) {
        const ok = await loadDataSet(ds.id);
        if (ok) {
          setSelectedDataSetId(ds.id);
          setDatasetColumns(getDatasetColumnConfig(ds.id));
          resolvedDataSet = true;
          break;
        }
      }

      if (!resolvedDataSet) {
        throw new Error(
          `None of the configured datasets are accessible for this user/instance. ` +
          `Configured IDs: ${CONFIGURED_DATASETS.map(ds => ds.id).join(', ')}. ` +
          `Check dataset IDs and user permissions in DHIS2.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize application');
    } finally {
      setLoading(false);
    }
  };

  const loadDataSet = async (dataSetId: string): Promise<boolean> => {
    const dataSet = await DHIS2Api.getDataSet(dataSetId);
    if (dataSet) {
      setSelectedDataSet(dataSet);
      setError('');
      return true;
    }
    return false;
  };

  const handleDataSetChange = async (dataSetId: string) => {
    setSelectedDataSetId(dataSetId);
    setDatasetColumns(getDatasetColumnConfig(dataSetId));
    setLoading(true);
    setError('');
    try {
      const ok = await loadDataSet(dataSetId);
      if (!ok) {
        setError(`Dataset ${dataSetId} is not accessible for this DHIS2 user/instance`);
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleGenericColumn = (key: keyof GenericColumnVisibility) => {
    setGenericColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleDatasetColumn = (key: keyof DatasetColumnConfig) => {
    setDatasetColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const activeDatasetConfig = CONFIGURED_DATASETS.find(d => d.id === selectedDataSetId);

  const genericColumnDefs: { key: keyof GenericColumnVisibility; label: string }[] = [
    { key: 'showRegion', label: 'Region' },
    { key: 'showCountry', label: 'Country' },
    { key: 'showISO3', label: 'ISO3' },
    { key: 'showFormStatus', label: 'Form Status' },
    { key: 'showCompleteness', label: 'Completeness Score' },
    { key: 'showLatestUpdate', label: 'Latest Update' },
  ];

  const datasetColumnDefs: { key: keyof DatasetColumnConfig; label: string }[] = [
    { key: 'showSubnationalData', label: 'Subnational Data' },
    { key: 'showIRDiscriminating', label: 'IR Discriminating Concentration' },
  ];

  // Only show dataset-specific toggles for columns the current dataset supports
  const activeDatasetColumnDefs = datasetColumnDefs.filter(
    def => activeDatasetConfig?.columns[def.key] !== undefined
      && CONFIGURED_DATASETS.find(d => d.id === selectedDataSetId)?.columns[def.key] !== undefined
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-blue-50 to-indigo-100">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-blue-600 rounded-lg">
                  <Activity className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-gray-900">WMR Forms Status</h1>
                  {loading && (
                    <p className="text-sm text-gray-600">Initializing application...</p>
                  )}
                  {!loading && !selectedDataSet && (
                    <p className="text-sm text-red-500">Dataset not accessible</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-3">
              {/* Dataset selector */}
              <div className="relative flex items-center space-x-2">
                <label className="text-sm text-gray-500 whitespace-nowrap hidden sm:block">Dataset:</label>
                <div className="relative">
                  <select
                    value={selectedDataSetId}
                    onChange={e => handleDataSetChange(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-1.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-800 font-medium hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors cursor-pointer"
                  >
                    {CONFIGURED_DATASETS.map(ds => (
                      <option key={ds.id} value={ds.id}>{ds.label}</option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                </div>
              </div>

              {/* Period selector */}
              <div className="flex items-center space-x-2">
                <label className="text-sm text-gray-500 whitespace-nowrap hidden sm:block">Period:</label>
                <div className="relative">
                  <select
                    value={selectedPeriod}
                    onChange={e => setSelectedPeriod(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-1.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-800 font-medium hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors cursor-pointer"
                  >
                    <option value="2025">2025</option>
                    <option value="2024">2024</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                </div>
              </div>

              {/* Column visibility toggle */}
              <div className="relative" ref={columnsRef}>
                <button
                  onClick={() => setColumnsOpen(v => !v)}
                  className={`inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                    columnsOpen
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-600 border-gray-300 hover:border-blue-400 hover:text-blue-600'
                  }`}
                >
                  <Columns className="w-4 h-4 mr-1.5" />
                  Columns
                </button>

                {columnsOpen && (
                  <div className="absolute right-0 top-10 z-30 w-64 bg-white border border-gray-200 rounded-xl shadow-xl p-4">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                      Generic columns
                    </p>
                    <div className="space-y-1.5 mb-4">
                      {genericColumnDefs.map(({ key, label }) => (
                        <label key={key} className="flex items-center space-x-2 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={genericColumns[key]}
                            onChange={() => toggleGenericColumn(key)}
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="text-sm text-gray-700 group-hover:text-gray-900">{label}</span>
                        </label>
                      ))}
                    </div>

                    {activeDatasetColumnDefs.length > 0 && (
                      <>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                          {activeDatasetConfig?.label ?? 'Dataset'} columns
                        </p>
                        <div className="space-y-1.5">
                          {activeDatasetColumnDefs.map(({ key, label }) => (
                            <label key={key} className="flex items-center space-x-2 cursor-pointer group">
                              <input
                                type="checkbox"
                                checked={datasetColumns[key]}
                                onChange={() => toggleDatasetColumn(key)}
                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              />
                              <span className="text-sm text-gray-700 group-hover:text-gray-900">{label}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <a
                href={homepageURL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-blue-600 transition-colors"
              >
                <ExternalLink className="w-4 h-4 mr-1.5" />
                Homepage
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="space-y-8">
          <ConnectionStatus />

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-6">
              <div className="flex items-center space-x-3">
                <div className="w-5 h-5 text-red-500">⚠️</div>
                <div>
                  <h3 className="text-lg font-semibold text-red-900">Error Initializing Application</h3>
                  <p className="text-red-700 mt-1">{error}</p>
                  <button
                    onClick={initializeApp}
                    className="mt-3 inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 transition-colors"
                  >
                    Retry Initialization
                  </button>
                </div>
              </div>
            </div>
          )}

          <OrganisationUnitList
            dataSet={selectedDataSet}
            genericColumns={genericColumns}
            datasetColumns={datasetColumns}
            selectedPeriod={selectedPeriod}
            onPeriodChange={setSelectedPeriod}
          />
        </div>
      </div>

    
    </div>
  );
}

export default App;