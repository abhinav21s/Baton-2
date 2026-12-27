import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { testTimeout: 30000, hookTimeout: 30000, fileParallelism: false, coverage: { provider: 'v8', include: ['packages/*/src/**/*.ts'], reporter: ['text', 'json-summary', 'html'] } } });
