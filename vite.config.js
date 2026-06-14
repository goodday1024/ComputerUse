import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4317,
    proxy: {
      '/api': 'http://localhost:4318',
      '/screenshots': 'http://localhost:4318',
      '/artifacts': 'http://localhost:4318',
    },
  },
});
