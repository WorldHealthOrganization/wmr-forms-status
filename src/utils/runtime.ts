type RuntimeMode = 'installed-session' | 'dev-local';

const isDebug = () => import.meta.env.VITE_DEBUG === 'true';

const normalizeNoTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

const ensureLeadingSlash = (value: string): string => (value.startsWith('/') ? value : `/${value}`);

export const getRuntimeMode = (): RuntimeMode => {
  if (import.meta.env.DEV) return 'dev-local';
  return 'installed-session';
};

// Detects /<context>/api/apps/<namespace>/index.html
export const getRuntimeContextPath = (pathname: string = window.location.pathname): string => {
  const appsIndex = pathname.indexOf('/api/apps/');
  if (appsIndex < 0) return '';
  return pathname.slice(0, appsIndex);
};

export const getRuntimeApiBase = (pathname: string = window.location.pathname): string => {
  const mode = getRuntimeMode();

  if (mode === 'dev-local') {
    const configured = import.meta.env.VITE_REMOTE_API_BASE || import.meta.env.VITE_DHIS2_BASE_URL || '';
    const apiSuffix = configured.match(/\/api(\/.*)?$/)?.[0] || '/api';
    return `/dhis2-api${apiSuffix}`;
  }

  const contextPath = getRuntimeContextPath(pathname);
  return contextPath ? `${contextPath}/api` : '/api';
};

export const getRuntimeWebBase = (
  pathname: string = window.location.pathname,
  origin: string = window.location.origin
): string => {
  const mode = getRuntimeMode();

  if (mode === 'dev-local') {
    const configured =
      import.meta.env.VITE_REMOTE_WEB_BASE ||
      import.meta.env.VITE_REMOTE_API_BASE ||
      import.meta.env.VITE_DHIS2_BASE_URL ||
      '';
    if (configured) return normalizeNoTrailingSlash(configured.replace(/\/api(\/.*)?$/, ''));
  }

  const contextPath = getRuntimeContextPath(pathname);
  return normalizeNoTrailingSlash(`${origin}${ensureLeadingSlash(contextPath || '')}`.replace(/\/+$/, ''));
};

export const getRuntimeDiagnostics = () => ({
  mode: getRuntimeMode(),
  apiBase: getRuntimeApiBase(),
  webBase: getRuntimeWebBase(),
  contextPath: getRuntimeContextPath(),
});

// Lightweight built-in assertions for resolver behavior in debug mode.
export const runRuntimeResolverAssertions = (): void => {
  if (!isDebug()) return;

  const cases = [
    { pathname: '/dhis2/api/apps/wmr/index.html', expectedContext: '/dhis2', expectedApi: '/dhis2/api' },
    { pathname: '/dhis2-discovery/api/apps/wmr/index.html', expectedContext: '/dhis2-discovery', expectedApi: '/dhis2-discovery/api' },
    { pathname: '/api/apps/wmr/index.html', expectedContext: '', expectedApi: '/api' },
  ];

  if (import.meta.env.PROD) {
    for (const testCase of cases) {
      const context = getRuntimeContextPath(testCase.pathname);
      const apiBase = getRuntimeApiBase(testCase.pathname);
      console.assert(context === testCase.expectedContext, `Context path mismatch for ${testCase.pathname}: ${context}`);
      console.assert(apiBase === testCase.expectedApi, `API base mismatch for ${testCase.pathname}: ${apiBase}`);
    }
  }
};
