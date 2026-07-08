import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks: {
          framework: ['vue', 'pinia'],
          charts: ['echarts'],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 8089,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 8089,
    strictPort: true,
  },
});
