import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const statePath = process.env.LINKEDIN_STORAGE_STATE_PATH ?? '.auth/linkedin.json';
await mkdir(dirname(statePath), { recursive: true });

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });

console.log('Sign in manually in the browser, complete any verification, then press Enter here to save the local session.');
await new Promise<void>((resolve) => process.stdin.once('data', () => resolve()));
await context.storageState({ path: statePath });
await browser.close();
console.log(`Saved local LinkedIn session to ${statePath}. This file is ignored by Git.`);
