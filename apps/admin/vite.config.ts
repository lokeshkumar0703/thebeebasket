import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

export default defineConfig({
  plugins: [react()],
  envDir: repositoryRoot,
});
