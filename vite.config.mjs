import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    test: { environment: 'jsdom', globals: true, setupFiles: './src/test/setup.js', css: false, include: ['src/**/*.test.{js,jsx}'] },
    server: {
      port: 5173,
      // Proxying keeps the browser on one origin so HTTP-only auth cookies work without CORS tricks.
      proxy: { '/api': { target: env.VITE_PROXY_TARGET || 'http://localhost:4000', changeOrigin: true } },
    },
  };
});
