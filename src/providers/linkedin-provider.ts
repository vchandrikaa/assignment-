import { chromium, type Locator, type Page } from 'playwright';
import { existsSync } from 'node:fs';
import type { Education, Experience, Profile } from '../types.js';
import type { ProfileProvider } from './profile-provider.js';

const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || undefined;
const unique = (items: string[]) => [...new Set(items.map(clean).filter((item): item is string => Boolean(item)))];

export class PublicAccessDeniedError extends Error {
  constructor() {
    super('LinkedIn denied anonymous access to this profile.');
    this.name = 'PublicAccessDeniedError';
  }
}

async function text(page: Page, selector: string): Promise<string | undefined> {
  return clean(await page.locator(selector).first().textContent().catch(() => null));
}

async function allText(page: Page, selector: string): Promise<string[]> {
  const values = await page.locator(selector).allTextContents().catch(() => []);
  return unique(values);
}

async function section(page: Page, name: string): Promise<Locator> {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: new RegExp(`^${name}`, 'i') }) }).first();
}

async function entryLines(container: Locator): Promise<string[][]> {
  const entries = container.locator('li.pvs-list__paged-list-item, li.artdeco-list__item');
  const count = await entries.count().catch(() => 0);
  const lines: string[][] = [];
  for (let index = 0; index < count; index += 1) {
    const value = await entries.nth(index).innerText().catch(() => '');
    const parsed = value.split('\n').map(clean).filter((item): item is string => Boolean(item));
    if (parsed.length) lines.push(parsed);
  }
  return lines;
}

const dateRange = (line?: string) => {
  const match = line?.match(/(.+?)\s*[–-]\s*(.+?)(?:\s*[·•]\s*|$)/);
  return match ? { startDate: clean(match[1]), endDate: clean(match[2]) } : {};
};

function parseExperience(lines: string[][]): Experience[] {
  return lines.map((item) => {
    const dateIndex = item.findIndex((line) => /(?:\d{4}|present|months?|years?)/i.test(line));
    const dates = dateRange(item[dateIndex]);
    return {
      title: item[0],
      company: item[1],
      location: dateIndex > 2 ? item[2] : undefined,
      ...dates,
      description: item.slice(Math.max(dateIndex + 1, 3)).join(' ') || undefined,
    };
  }).filter((item) => Boolean(item.title));
}

function parseEducation(lines: string[][]): Education[] {
  return lines.map((item) => {
    const dateIndex = item.findIndex((line) => /(?:\d{4}|present)/i.test(line));
    const dates = dateRange(item[dateIndex]);
    return {
      school: item[0],
      degree: item[1],
      fieldOfStudy: item[2]?.includes('·') ? clean(item[2].split('·')[0]) : undefined,
      ...dates,
    };
  }).filter((item) => Boolean(item.school));
}

async function sectionValues(page: Page, heading: string): Promise<string[]> {
  const container = await section(page, heading);
  const lines = await entryLines(container);
  return unique(lines.map((item) => item[0]));
}

async function jsonLdPerson(page: Page): Promise<Record<string, unknown>> {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents().catch(() => []);
  for (const script of scripts) {
    try {
      const data = JSON.parse(script) as Record<string, unknown> | Record<string, unknown>[];
      const values = Array.isArray(data) ? data : [data];
      const person = values.find((value) => value['@type'] === 'Person');
      if (person) return person;
    } catch { /* Ignore malformed structured-data blocks. */ }
  }
  return {};
}

/**
 * Browser provider for a profile that the configured account is authorized to view.
 * Selectors intentionally live in this one module because LinkedIn's markup changes.
 */
export class LinkedInProvider implements ProfileProvider {
  async getProfile(profileUrl: string): Promise<Profile> {
    const email = process.env.LINKEDIN_EMAIL;
    const password = process.env.LINKEDIN_PASSWORD;
    const statePath = process.env.LINKEDIN_STORAGE_STATE_PATH;
    const hasStoredSession = Boolean(statePath && existsSync(statePath));

    const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
    try {
      const context = await browser.newContext(hasStoredSession ? { storageState: statePath } : undefined);
      const page = await context.newPage();
      // Public profiles can be queried anonymously. Credentials are optional and
      // only used when the caller has legitimate access to extra profile fields.
      if (email && password) {
        await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });
        await page.getByLabel(/email or phone/i).fill(email);
        await page.getByLabel(/password/i).fill(password);
        await Promise.all([
          page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20_000 }),
          page.getByRole('button', { name: /sign in/i }).click(),
        ]);
      }
      const response = await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 });
      if (response?.status() === 999) throw new PublicAccessDeniedError();
      await page.waitForTimeout(750);

      const [person, experienceLines, educationLines] = await Promise.all([
        jsonLdPerson(page),
        section(page, 'Experience').then(entryLines),
        section(page, 'Education').then(entryLines),
      ]);
      const image = await page.locator('img.pv-top-card-profile-picture__image, img.profile-photo-edit__preview').first().getAttribute('src').catch(() => null);

      return {
        sourceUrl: profileUrl,
        retrievedAt: new Date().toISOString(),
        access: email && password || hasStoredSession ? 'authenticated' : 'public',
        name: await text(page, 'h1') ?? clean(person.name as string),
        headline: await text(page, '.text-body-medium') ?? clean(person.jobTitle as string),
        location: await text(page, '.text-body-small.inline.t-black--light'),
        about: await text(page, '#about ~ .display-flex .inline-show-more-text, #about ~ .pvs-list__outer-container'),
        profileImageUrl: image || clean(person.image as string),
        experience: parseExperience(experienceLines),
        education: parseEducation(educationLines),
        skills: unique([...(await sectionValues(page, 'Skills')), ...(await allText(page, '#skills ~ .pvs-list__outer-container span[aria-hidden="true"]'))]),
        certifications: await sectionValues(page, 'Licenses & certifications'),
        languages: await sectionValues(page, 'Languages'),
      };
    } finally {
      await browser.close();
    }
  }
}
