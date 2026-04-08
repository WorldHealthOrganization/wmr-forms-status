import React, { useState, useEffect } from 'react';
import { ChevronDown, Database, Search, Calendar, Info } from 'lucide-react';
import { DHIS2Api } from '../services/dhis2Api';
import { DataSet } from '../types/dhis2';

interface DataSetSelectorProps {
  onDataSetSelect: (dataSet: DataSet | null) => void;
  selectedDataSet: DataSet | null;
}

export const DataSetSelector: React.FC<DataSetSelectorProps> = ({
  onDataSetSelect,
  selectedDataSet
}) => {
  const [dataSets, setDataSets] = useState<DataSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    loadDataSets();
  }, []);

  const loadDataSets = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await DHIS2Api.getDataSets();
      setDataSets(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load datasets');
    } finally {
      setLoading(false);
    }
  };

  const handleDataSetSelect = (dataSet: DataSet | null) => {
    onDataSetSelect(dataSet);
    setIsOpen(false);
    setSearchTerm('');
  };

  const filteredDataSets = dataSets.filter(dataSet =>
    dataSet.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (dataSet.code && dataSet.code.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString();
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-red-200 p-6">
        <div className="text-center">
          <Database className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-red-900 mb-2">Error Loading Datasets</h3>
          <p className="text-red-600 mb-4">{error}</p>
          <button
            onClick={loadDataSets}
            className="inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 transition-colors"
          >
            <Database className="w-4 h-4 mr-2" />
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-6">
      <div className="mb-4">
        <label className="block text-sm font-semibold text-gray-900 mb-2">
          Select Dataset
        </label>
        <p className="text-sm text-gray-600">
          Choose a dataset to view its associated organization units
        </p>
      </div>

      <div className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between px-4 py-3 border-2 border-gray-200 rounded-lg bg-white text-left hover:border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
        >
          <div className="flex items-center space-x-3">
            <Database className="w-5 h-5 text-gray-400" />
            <div className="min-w-0 flex-1">
              <span className="block text-gray-900 font-medium truncate">
                {selectedDataSet ? selectedDataSet.displayName : 'Choose a dataset...'}
              </span>
              {selectedDataSet && selectedDataSet.code && (
                <span className="block text-sm text-gray-500 truncate">
                  Code: {selectedDataSet.code}
                </span>
              )}
            </div>
          </div>
          <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && (
          <div className="absolute z-20 w-full mt-2 bg-white border border-gray-200 rounded-lg shadow-xl max-h-96 overflow-hidden">
            <div className="p-3 border-b border-gray-200">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Search datasets..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>
            
            <div className="max-h-64 overflow-y-auto">
              <button
                onClick={() => handleDataSetSelect(null)}
                className="w-full px-4 py-3 text-left hover:bg-gray-50 text-gray-500 border-b border-gray-100 transition-colors"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-5 h-5" />
                  <span>Clear selection</span>
                </div>
              </button>
              
              {filteredDataSets.length === 0 ? (
                <div className="px-4 py-8 text-center text-gray-500">
                  <Search className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  <p>No datasets found matching your search</p>
                </div>
              ) : (
                filteredDataSets.map((dataSet) => (
                  <button
                    key={dataSet.id}
                    onClick={() => handleDataSetSelect(dataSet)}
                    className="w-full px-4 py-3 text-left hover:bg-blue-50 border-b border-gray-100 transition-colors group"
                  >
                    <div className="flex items-start space-x-3">
                      <Database className="w-5 h-5 text-gray-400 group-hover:text-blue-500 flex-shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-gray-900 group-hover:text-blue-900 truncate">
                          {dataSet.displayName}
                        </div>
                        <div className="flex items-center space-x-4 mt-1 text-sm text-gray-500">
                          {dataSet.code && (
                            <span>Code: {dataSet.code}</span>
                          )}
                          {dataSet.periodType && (
                            <div className="flex items-center space-x-1">
                              <Calendar className="w-3 h-3" />
                              <span>{dataSet.periodType}</span>
                            </div>
                          )}
                        </div>
                        {dataSet.organisationUnits && (
                          <div className="mt-1 text-xs text-gray-400">
                            {dataSet.organisationUnits.length} organization unit{dataSet.organisationUnits.length !== 1 ? 's' : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      
      {dataSets.length > 0 && (
        <div className="mt-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
          <div className="flex items-center space-x-2">
            <Info className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-medium text-blue-900">
              {dataSets.length} dataset{dataSets.length !== 1 ? 's' : ''} available
            </span>
          </div>
        </div>
      )}
    </div>
  );
};