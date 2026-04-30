import React, { useState, useEffect } from 'react';
import { CheckCircle, XCircle, Loader2, RefreshCw, AlertTriangle } from 'lucide-react';
import { DHIS2Api } from '../services/dhis2Api';
import { User } from '../types/dhis2';
import { isDevMode } from '../utils/dev';
import { getRuntimeDiagnostics } from '../utils/runtime';

export const ConnectionStatus: React.FC = () => {
  const [status, setStatus] = useState<'checking' | 'connected' | 'error'>('checking');
  const [userInfo, setUserInfo] = useState<User | null>(null);
  const [error, setError] = useState<string>('');
  const [isRetrying, setIsRetrying] = useState(false);
  const diagnostics = getRuntimeDiagnostics();

  useEffect(() => {
    checkConnection();
  }, []);

  const checkConnection = async () => {
    setStatus('checking');
    setError('');
    setIsRetrying(false);
    
    try {
      const isConnected = await DHIS2Api.testConnection();
      
      if (isConnected) {
        const user = await DHIS2Api.getCurrentUser();
        setUserInfo(user);
        setStatus('connected');
      } else {
        setStatus('error');
        setError('Failed to connect to DHIS2 instance');
      }
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Unknown connection error occurred');
    }
  };

  const handleRetry = async () => {
    setIsRetrying(true);
    await checkConnection();
    setIsRetrying(false);
  };

  const getStatusIcon = () => {
    if (isRetrying) {
      return <RefreshCw className="w-5 h-5 animate-spin text-blue-500" />;
    }
    
    switch (status) {
      case 'checking':
        return <Loader2 className="w-5 h-5 animate-spin text-blue-500" />;
      case 'connected':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'error':
        return <XCircle className="w-5 h-5 text-red-500" />;
    }
  };

  const getStatusText = () => {
    if (isRetrying) return 'Retrying connection...';
    
    switch (status) {
      case 'checking':
        return 'Connecting to DHIS2...';
      case 'connected':
        return `Connected as ${userInfo?.displayName || userInfo?.name || 'Unknown User'}`;
      case 'error':
        return 'Connection Failed';
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'checking':
        return 'border-blue-200 bg-blue-50';
      case 'connected':
        return 'border-emerald-200 bg-emerald-50';
      case 'error':
        return 'border-red-200 bg-red-50';
    }
  };

  // Hide the panel once connected and not in debug mode
  if (status === 'connected' && !isDevMode()) return null;

  return (
    <div className={`rounded-xl border-2 p-6 transition-all duration-300 ${getStatusColor()}`}>
      <div className="flex items-start space-x-4">
        <div className="flex-shrink-0 mt-0.5">
          {getStatusIcon()}
        </div>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-900">{getStatusText()}</h3>
            {status === 'error' && (
              <button
                onClick={handleRetry}
                disabled={isRetrying}
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isRetrying ? (
                  <>
                    <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />
                    Retrying...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 mr-1.5" />
                    Retry
                  </>
                )}
              </button>
            )}
          </div>
          
          {status === 'connected' && userInfo && (
            <div className="mt-2 space-y-1">
              {isDevMode() && (
                <p className="text-sm text-gray-600">
                  <span className="font-medium">Instance:</span> {diagnostics.webBase}
                </p>
              )}
              {isDevMode() && (
                <p className="text-sm text-gray-600">
                  <span className="font-medium">Mode:</span> {diagnostics.mode}
                </p>
              )}
              {userInfo.email && (
                <p className="text-sm text-gray-600">
                  <span className="font-medium">Email:</span> {userInfo.email}
                </p>
              )}
              {userInfo.organisationUnits && userInfo.organisationUnits.length > 0 && (
                <p className="text-sm text-gray-600">
                  <span className="font-medium">Organization Units:</span> {userInfo.organisationUnits.length} assigned
                </p>
              )}
            </div>
          )}
          
          {status === 'error' && (
            <div className="mt-3 p-3 bg-red-100 border border-red-200 rounded-lg">
              <div className="flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-red-700">
                  <p className="font-medium">Connection Error</p>
                  <p className="mt-1">{error}</p>
                  <div className="mt-2 text-xs text-red-600">
                    <p>Please check:</p>
                    <ul className="list-disc list-inside mt-1 space-y-0.5">
                      <li>DHIS2 server URL is correct and accessible</li>
                      <li>API token is valid and has proper permissions</li>
                      <li>Network connection is stable</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};