
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');

  return {
    plugins: [react(), tailwindcss()],

    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },

    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },

    server: {
      host: '0.0.0.0',
      allowedHosts: [
        'desktop-c1iinds.tail53b679.ts.net',
      ],
      hmr: process.env.DISABLE_HMR !== 'true',
      // Merged main hosts the Unity project at root: never watch its
      // generated dirs (locked Temp files crash the watcher with EBUSY).
      watch: {
        ignored: [
          '**/Temp/**',
          '**/Library/**',
          '**/Logs/**',
          '**/Obj/**',
          '**/Build/**',
          '**/Builds/**',
          '**/MemoryCaptures/**',
          '**/Recordings/**',
          '**/UserSettings/**',
        ],
      },
    },
  };
});
