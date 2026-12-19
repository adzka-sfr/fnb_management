import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

const api = process.env.VITE_API_PROXY ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: 5173,
    host: true, // bisa dibuka dari HP/tablet di jaringan yang sama
    // ws: true supaya WebSocket realtime (/api/socket.io) ikut diteruskan ke server Nest
    proxy: { '/api': { target: api, ws: true }, '/uploads': api },
  },
});
