import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({ entryPoints: [at('steam.tsx')], outfile: at('out/bundle.js'), bundle: true, format: 'iife', jsx: 'automatic', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' },
  alias: { '@decky/api': at('mock-api.ts'), '@decky/ui': at('mock-ui.tsx') } });
await (await import('node:fs/promises')).copyFile(at('index.html'), at('out/index.html'));
