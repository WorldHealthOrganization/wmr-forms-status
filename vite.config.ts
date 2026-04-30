import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const dhis2BaseUrl = env.VITE_REMOTE_API_BASE || env.VITE_DHIS2_BASE_URL || '';

  return {
    base: './',
    plugins: [react()],
    optimizeDeps: {
      exclude: ['lucide-react'],
    },
    server: {
      proxy: {
        // Proxy all /dhis2-api/* requests to the DHIS2 server, stripping the prefix.
        // This avoids CORS issues entirely — the browser talks to localhost,
        // Vite forwards the request to the real server server-side.
        '/dhis2-api': {
          target: dhis2BaseUrl.replace(/\/api$/, ''), // strip trailing /api if present
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/dhis2-api/, ''),
          secure: false,
        },
      },
    },
  };
});