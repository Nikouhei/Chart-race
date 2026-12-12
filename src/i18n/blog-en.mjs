/*
 * 英語ブログ記事のメタデータ一覧（/en/blog/ の一覧ページと構造化データで使用）
 *
 * 新しい英語記事を追加するときの手順:
 *   1. src/i18n/routes.mjs の PAGES に記事の id と日英パスを追加する
 *      （公開前の確認中は drafts: ['en'] を付ける）
 *   2. 画像・動画は public/en/blog/<slug>/ に配置する（WebP + JPG）
 *   3. src/pages/en/blog/<slug>/index.astro を BlogPostLayout.astro を使って作成する
 *   4. このファイルの EN_BLOG_POSTS の先頭（新しい順）にメタデータを1件追加する
 *
 * 下書き判定は routes.mjs の drafts を参照するため、ここで二重管理する必要はない。
 *
 * 1件の形式:
 * {
 *   id: 'blog-how-to-make-bar-chart-race', // routes.mjs の id と一致させる
 *   slug: 'how-to-make-bar-chart-race',
 *   title: 'How to Make a Bar Chart Race Video (Free & No Coding)',
 *   excerpt: 'Step-by-step guide to creating animated bar chart race videos in your browser...',
 *   category: 'Video Guide',
 *   publishedAt: '2026-12-01',
 *   updatedAt: '2026-12-01',
 *   eyecatch: {
 *     webp: '/en/blog/how-to-make-bar-chart-race/eyecatch.webp',
 *     jpg: '/en/blog/how-to-make-bar-chart-race/eyecatch.jpg',
 *     alt: '...',
 *     width: 1280,
 *     height: 720,
 *   },
 * }
 */

export const EN_BLOG_POSTS = [
  {
    id: 'blog-horse-race-simulator',
    slug: 'horse-race-simulator',
    title: 'Free 3D Virtual Horse Race Simulator: Build Custom Races Like a Live Broadcast',
    excerpt: 'Simulate custom 3D horse races in your browser with realistic tracks, per-horse running styles (front-runner, stalker, closer), reproducible race seeds, and direct MP4 export.',
    category: 'Guide',
    publishedAt: '2026-12-06',
    updatedAt: '2026-12-06',
    eyecatch: {
      webp: '/en/blog/horse-race-simulator/eyecatch.webp',
      jpg: '/en/blog/horse-race-simulator/eyecatch.jpg',
      alt: '3D virtual horse race simulator Ranking Derby showing four 3D horses battling down the homestretch toward the finish post with English name labels',
      width: 1280,
      height: 720,
    },
  },
  {
    id: 'blog-how-to-make-bar-chart-race',
    slug: 'how-to-make-bar-chart-race',
    title: 'How to Make a Bar Chart Race: Step-by-Step Guide & CSV Template',
    excerpt: 'Step-by-step tutorial on making animated bar chart race videos from CSV or Excel — including a copy-paste template, Python vs. Flourish comparison, AI data prep, and MP4 export tips.',
    category: 'Video Guide',
    publishedAt: '2026-12-01',
    updatedAt: '2026-12-12',
    eyecatch: {
      webp: '/en/blog/how-to-make-bar-chart-race/eyecatch.webp',
      jpg: '/en/blog/how-to-make-bar-chart-race/eyecatch.jpg',
      alt: 'How to Make a Bar Chart Race — free browser-based tutorial with animated country GDP bars and MP4 export',
      width: 1280,
      height: 720,
    },
  },
];
