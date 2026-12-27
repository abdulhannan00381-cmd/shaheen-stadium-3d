// Lets node run the app's TypeScript as written: extensionless imports and the @/ alias.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const src = new URL('../src/', import.meta.url).href;
registerHooks({ resolve(spec, ctx, next) {
  const base = spec.startsWith('@/') ? src + spec.slice(2) : spec.startsWith('.') && ctx.parentURL?.startsWith('file:') ? new URL(spec, ctx.parentURL).href : null;
  if (base) for (const end of ['.ts', '.tsx', '/index.ts', '/index.tsx']) if (existsSync(fileURLToPath(base + end))) return next(base + end, ctx);
  return next(spec, ctx);
} });
