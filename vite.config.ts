import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const __viteDir = path.dirname(fileURLToPath(import.meta.url));
const brandConfig = JSON.parse(
  fs.readFileSync(path.resolve(__viteDir, 'src/brand/brand.json'), 'utf8')
) as {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  colors: { background: string };
};
const brandTitle = `${brandConfig.name} — Musik Apa Pun, Gratis, di Semua Perangkat`;

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sync-brand-html-meta',
        transformIndexHtml(html: string) {
          return html
            .replace(/<title>[^<]*<\/title>/, `<title>${brandTitle}</title>`)
            .replace(
              /(<meta\s+property="og:title"\s+content=")[^"]*(")/,
              `$1${brandTitle}$2`
            )
            .replace(
              /(<meta\s+name="description"\s+content=")[^"]*(")/,
              `$1${brandConfig.description}$2`
            )
            .replace(
              /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
              `$1${brandConfig.description}$2`
            )
            .replace(
              /(<meta\s+name="theme-color"\s+content=")[^"]*(")/,
              `$1${brandConfig.colors.background}$2`
            )
            .replace(
              /(<meta\s+name="apple-mobile-web-app-title"\s+content=")[^"]*(")/,
              `$1${brandConfig.shortName}$2`
            );
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'og-image.png', 'splash-refourx.png'],
        manifest: {
          id: '/',
          name: brandTitle,
          short_name: brandConfig.shortName,
          description: brandConfig.description,
          theme_color: brandConfig.colors.background,
          background_color: brandConfig.colors.background,
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          share_target: {
            action: './',
            method: 'GET',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
            },
          },
          file_handlers: [
            {
              action: './',
              accept: {
                'audio/mpeg': ['.mp3'],
                'audio/flac': ['.flac'],
                'audio/wav': ['.wav'],
                'audio/ogg': ['.ogg'],
              },
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: null,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**', 'assets/aistudio/**'],
          runtimeCaching: [
            {
              urlPattern: ({ request, url }) =>
                request.mode === 'navigate' ||
                url.pathname === '/' ||
                url.pathname.endsWith('/index.html') ||
                url.pathname.endsWith('.html'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'refourx-html-navigation-v1',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/version\.json$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/api\/catalog\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'refourx-catalog-api-v1',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 5,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/api\/suggest.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'refourx-suggest-api-v1',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 5,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      {
        name: 'emit-version-json',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__viteDir, 'dist');
          if (!fs.existsSync(distDir)) return;
          const pkg = JSON.parse(
            fs.readFileSync(path.resolve(__viteDir, 'package.json'), 'utf8')
          ) as { version?: string };
          const buildTime = new Date().toISOString();
          const payload = {
            version: pkg.version || '11.0.0',
            buildTime,
            buildId: `${pkg.version || '11.0.0'}-${Date.now().toString(36)}`,
          };
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify(payload, null, 2),
            'utf8'
          );
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__viteDir, 'dist');
          const srcAssets = path.resolve(__viteDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            const normalized = id.replace(/\\/g, '/');
            if (
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              normalized.includes('/node_modules/motion/') ||
              normalized.includes('/node_modules/motion-dom/') ||
              normalized.includes('/node_modules/motion-utils/') ||
              normalized.includes('/node_modules/framer-motion/')
            ) {
              return 'vendor-motion';
            }
            if (normalized.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__viteDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
