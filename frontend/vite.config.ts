import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:phone` (mode "phone"): serve over HTTPS on the local network so a phone on the
// same Wi-Fi can open it. Phones only allow camera access on https:// pages (or localhost).
export default defineConfig(({ mode }) => {
  const phone = mode === 'phone';
  return {
    base: './',
    plugins: [react(), ...(phone ? [basicSsl()] : [])],
    server: {
      open: true,
      host: phone ? true : undefined,
      // Lets teammates open it through a Cloudflare quick tunnel (https://<random>.trycloudflare.com),
      // which gives the camera the https:// it needs. `vite preview` uses the same hosts and /api proxy.
      allowedHosts: ['.trycloudflare.com'],
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  };
});
