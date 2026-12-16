import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base './' lets the built site run from any static folder
export default defineConfig({ base: './', plugins: [react(), tailwindcss()] });
