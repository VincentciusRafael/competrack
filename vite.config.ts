import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Fail the production build instead of deploying an app that cannot reach Supabase.
  // Vite reads .env.local locally and .env.production in CI/hosting builds; real
  // environment variables set by the hosting dashboard still take precedence.
  const env = loadEnv(mode, '.', 'VITE_');
  if (mode === 'production' && (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY)) {
    throw new Error(
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set for production builds. ' +
      'Add them in the hosting dashboard or commit them to .env.production.',
    );
  }

  return {
    plugins: [react()],
    server: { open: true },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('three') || id.includes('@react-three')) return 'vendor-3d';
            if (id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('react-router') || id.includes('@remix-run')) return 'vendor-router';
            if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
          },
        },
      },
    },
  };
});
