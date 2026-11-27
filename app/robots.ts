import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/review', '/api'],
    },
    sitemap: '[https://automation.aiatlasindia.com/sitemap.xml](https://automation.aiatlasindia.com/sitemap.xml)',
  };
}