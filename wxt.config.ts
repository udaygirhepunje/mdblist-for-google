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
    name: 'MDBList for Google',
    description:
      'Unofficial extension to add movies and TV shows from Google Search directly to your MDBList watchlist and watched history.',
    version: '0.1.0',
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      96: 'icons/icon-96.png',
      128: 'icons/icon-128.png',
    },
    permissions: ['identity', 'storage'],
    host_permissions: [...EXTENSION_HOST_PERMISSIONS],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: FIREFOX_GECKO_ID,
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
            gecko_android: {
              strict_min_version: '142.0',
            },
          },
        }
      : {}),
  }),
});
