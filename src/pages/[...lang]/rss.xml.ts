import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { articles, siteDescription, slugOf } from '../../lib/content';
import { absolute, href, langPaths, t, type Lang } from '../../lib/i18n';

export const getStaticPaths = langPaths;

export async function GET({ props }: APIContext) {
  const { lang } = props as { lang: Lang };
  return rss({
    title: t(lang, 'siteTitle'),
    description: await siteDescription(lang),
    site: absolute(href(lang)),
    trailingSlash: true,
    items: (await articles(lang)).map((article) => ({
      title: article.data.title,
      description: article.data.description,
      pubDate: article.data.published,
      link: absolute(href(lang, `/news/${slugOf(article)}/`)),
      categories: [t(lang, `category.${article.data.category}`)],
    })),
    customData: `<language>${lang}</language>`,
  });
}
