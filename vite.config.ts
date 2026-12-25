import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

const pwaStubPlugin = {
  name: 'capacitor-pwa-stub',
  resolveId(id: string) {
    if (id === 'virtual:pwa-register') return '\0virtual:pwa-register';
    return null;
  },
  load(id: string) {
    if (id === '\0virtual:pwa-register') {
      return 'export function registerSW() { return () => {}; }';
    }
    return null;
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), pwaStubPlugin],
});
