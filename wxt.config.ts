import preact from '@preact/preset-vite';
import { defineConfig } from 'wxt';
import {
  EXTENSION_HOST_PERMISSIONS,
  FIREFOX_GECKO_ID,
} from './src/shared/googleDomains';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  vite: () => ({
    plugins: [preact()],
  }),
  manifest: ({ browser }) => ({
    name: 'Google to MDBList Watchlist',
    description:
      'Add movies and TV shows from Google Search directly to your MDBList watchlist.',
    version: '0.1.0',
    permissions: ['identity', 'storage'],
    host_permissions: [...EXTENSION_HOST_PERMISSIONS],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: FIREFOX_GECKO_ID,
              strict_min_version: '121.0',
            },
          },
        }
      : {}),
  }),
});
