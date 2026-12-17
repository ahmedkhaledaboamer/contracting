import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Guard against accidentally shipping the in-browser mock API in a production build. */
function warnAboutMocks(mode: string): Plugin {
  return {
    name: 'warn-about-mocks',
    apply: 'build',
    buildStart() {
      const env = loadEnv(mode, process.cwd(), 'VITE_');
      // T-29: a demo build never knows the address of a real server.
      if (env.VITE_USE_MOCKS === 'true' && /^https?:/i.test(env.VITE_API_URL ?? ''))
        this.error('VITE_USE_MOCKS=true is the demo: leave VITE_API_URL=/api, never a real server.');
      if (mode === 'production' && env.VITE_USE_MOCKS === 'true') {
        this.warn(
          [
            '',
            '************************************************************************',
            '  VITE_USE_MOCKS=true in a production build.',
            '  This build answers every request from in-browser mock data.',
            '  Set VITE_USE_MOCKS=false in .env.production once the backend is ready.',
            '************************************************************************'
          ].join('\n')
        );
      }
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), warnAboutMocks(mode)],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](recharts|d3-|victory-vendor)/.test(id)) return 'recharts';
          if (/[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/.test(id)) return 'i18n';
          if (/[\\/]node_modules[\\/]@dnd-kit[\\/]/.test(id)) return 'dnd-kit';
          if (/[\\/]node_modules[\\/]@tanstack[\\/](react-table|table-core)[\\/]/.test(id)) return 'tanstack-table';
          if (/[\\/]node_modules[\\/]@tanstack[\\/](react-router|router-core)[\\/]/.test(id)) return 'tanstack-router';
          if (/[\\/]node_modules[\\/]@tanstack[\\/](react-query|query-core)[\\/]/.test(id)) return 'tanstack-query';
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-redux|redux|@reduxjs)[\\/]/.test(id)) {
            return 'react';
          }
          if (/[\\/]node_modules[\\/]date-fns[\\/]/.test(id)) return 'date-fns';
          if (/[\\/]node_modules[\\/](framer-motion|motion-dom|motion-utils|lucide-react|sonner)[\\/]/.test(id)) {
            return 'ui';
          }
          return undefined;
        }
      }
    }
  }
}));
