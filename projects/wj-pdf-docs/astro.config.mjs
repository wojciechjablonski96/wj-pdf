import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

import { BASE, SITE } from './address.mjs';

export default defineConfig({
  site: SITE,
  base: BASE,
  integrations: [
    starlight({
      title: 'wj-pdf',
      description: 'A PDF viewer for Angular, on the core of pdf.js.',
      favicon: '/favicon.svg',
      logo: { src: './public/favicon.svg' },
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/wojciechjablonski96/wj-pdf' },
      ],
      customCss: ['@fontsource-variable/hanken-grotesk', './src/styles/site.css'],
      components: { Hero: './src/components/Hero.astro' },
      sidebar: [
        {
          label: 'Start',
          items: ['start/introduction', 'start/install', 'start/policy', 'start/limits'],
        },
        {
          label: 'Document',
          items: [
            'document/source',
            'document/password',
            'document/errors',
            'document/download',
            'document/print',
            'document/properties',
            'document/attachments',
            'document/layers',
          ],
        },
        {
          label: 'Reading',
          items: [
            'reading/page-and-zoom',
            'reading/presentation',
            'reading/search',
            'reading/outline',
            'reading/thumbnails',
            'reading/links-and-text',
            'reading/notes',
            'reading/place',
            'reading/accessibility',
          ],
        },
        { label: 'Toolbar', items: ['toolbar/ready', 'toolbar/own'] },
        { label: 'Look', items: ['look/colours', 'look/material'] },
        'reference',
      ],
    }),
  ],
});
