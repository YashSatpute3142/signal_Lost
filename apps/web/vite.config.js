import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Set TUNNEL_HOST only while testing on two devices (see docs/TWO_DEVICE_TEST.md).
const allowedHosts = process.env.TUNNEL_HOST ? [process.env.TUNNEL_HOST] : [];

export default defineConfig({ 
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts,
    proxy: { '/api': 'http://localhost:4000', '/socket.io': { target: 'http://localhost:4000', ws: true } },
  },
});
