import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',use:{baseURL:process.env.SCOUT_E2E_URL||'http://127.0.0.1:8000'},workers:1});
