import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';

const config = {
  plugins: [react()],
  root: '.',
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    hmr: false,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
  },
} satisfies UserConfig & { test: { environment: string; setupFiles: string[]; restoreMocks: boolean } };

export default config;
