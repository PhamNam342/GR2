import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // @tour/shared build ra CommonJS: phải đóng gói sẵn để dev server dùng được import giá trị
  // (countByStatus, ROUND_STATUS_LABEL…). Bản build production không cần.
  optimizeDeps: { include: ['@tour/shared'] },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // MQTT qua WebSocket (EMQX :8083/mqtt) – cùng đường dẫn với Nginx khi triển khai
      '/mqtt': {
        target: 'ws://localhost:8083',
        ws: true,
      },
    },
  },
});
