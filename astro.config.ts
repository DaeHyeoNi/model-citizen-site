import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { isReleased } from './src/lib/phase';
import { site } from './src/lib/site';

export default defineConfig({
  site: site.url,
  base: site.base,
  trailingSlash: 'always',
  i18n: { defaultLocale: 'ko', locales: ['ko', 'en'], routing: { prefixDefaultLocale: false } },
  integrations: [
    mdx(),
    sitemap({
      i18n: { defaultLocale: 'ko', locales: { ko: 'ko', en: 'en' } },
      filter: (page) => !page.includes('/404') && (isReleased(site.phase) || !page.includes('/news/category/')),
    }),
  ],
  build: { format: 'directory', inlineStylesheets: 'auto' },
  image: {
    layout: 'none',
    // 기본값(4)보다 파일이 조금 커지는 대신 빌드가 몇 배 빨라진다.
    service: { entrypoint: 'astro/assets/services/sharp', config: { avif: { effort: 2 } } },
  },
  devToolbar: { enabled: false },
});
