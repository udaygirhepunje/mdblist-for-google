import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXTENSION_HOST_PERMISSIONS } from '../googleDomains';

const ROOT_DIR = resolve(process.cwd());
const ICON_SIZES = [16, 32, 48, 96, 128] as const;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buffer = readFileSync(filePath);
  expect(buffer.length).toBeGreaterThanOrEqual(24);
  expect(buffer.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(buffer.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

describe('release packaging contracts', () => {
  it('ships valid PNG icons at all required Chrome and Firefox sizes', () => {
    for (const size of ICON_SIZES) {
      const iconPath = resolve(ROOT_DIR, 'public', 'icons', `icon-${size}.png`);
      expect(existsSync(iconPath), `Missing ${iconPath}`).toBe(true);
      expect(readPngDimensions(iconPath)).toEqual({ width: size, height: size });
    }
  });

  it('declares icons, MV3, and minimal permissions in wxt.config.ts', () => {
    const configSource = readFileSync(resolve(ROOT_DIR, 'wxt.config.ts'), 'utf8');
    expect(configSource).toContain('manifestVersion: 3');
    expect(configSource).toContain('FIREFOX_GECKO_ID');
    expect(configSource).toContain("strict_min_version: '140.0'");
    expect(configSource).toContain('gecko_android');
    expect(configSource).toContain("strict_min_version: '142.0'");
    expect(configSource).toContain('data_collection_permissions');
    expect(configSource).toContain("required: ['none']");
    expect(configSource).not.toContain('<all_urls>');
    expect(EXTENSION_HOST_PERMISSIONS).not.toContain('<all_urls>');

    for (const size of ICON_SIZES) {
      expect(configSource).toContain(`${size}: 'icons/icon-${size}.png'`);
    }
  });

  it('includes zip packaging scripts targeting MV3 in package.json', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(ROOT_DIR, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };

    expect(pkg.scripts?.zip).toBe('wxt zip');
    expect(pkg.scripts?.['zip:firefox']).toBe('wxt zip -b firefox --mv3');
    expect(pkg.scripts?.package).toBe('npm run zip && npm run zip:firefox');
  });

  it('ships clean store documentation without em dashes', () => {
    const privacy = readFileSync(resolve(ROOT_DIR, 'PRIVACY.md'), 'utf8');
    const readme = readFileSync(resolve(ROOT_DIR, 'README.md'), 'utf8');
    const development = readFileSync(
      resolve(ROOT_DIR, 'docs', 'development.md'),
      'utf8',
    );
    const checklist = readFileSync(
      resolve(ROOT_DIR, 'docs', 'manual-verification.md'),
      'utf8',
    );

    for (const doc of [privacy, readme, development, checklist]) {
      expect(doc).not.toMatch(/[\u2013\u2014]/);
    }

    expect(privacy).toContain('browser.storage.local');
    expect(privacy).toContain('api.mdblist.com');
    expect(privacy).toContain('mdblist.com');
    expect(privacy).toContain('does not request `<all_urls>`');
    expect(privacy).toContain('no analytics');
    expect(privacy).toContain('identity');
    expect(privacy).toContain('storage');

    expect(readme).toContain('https://addons.mozilla.org/firefox/addon/mdblist-for-google/');
    expect(readme).toContain('https://github.com/udaygirhepunje/mdblist-for-google/releases/latest');
    expect(readme).toContain('chrome://extensions');
    expect(readme).toContain('Load unpacked');
    expect(readme).toContain('docs/development.md');
    expect(readme).toContain('PRIVACY.md');
    expect(readme).toContain('docs/manual-verification.md');

    expect(development).toContain('VITE_MDBLIST_CLIENT_ID');
    expect(development).toContain('npm run build');
    expect(development).toContain('npm run build:firefox');
    expect(development).toContain('npm run package');

    expect(checklist).toContain('Public PKCE');
    expect(checklist).toContain('device code');
    expect(checklist).toContain('Individual TV episode');
    expect(checklist).toContain('Wrong match?');
    expect(checklist).toContain('Not found on MDBList.');
    expect(checklist).toContain('Check MDBList only when clicked');
    expect(checklist).toContain('429');
  });
});
