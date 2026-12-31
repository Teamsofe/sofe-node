import JoinRedirectClient from '@/components/JoinRedirectClient';

export const dynamicParams = true;

export function generateStaticParams() {
  return [
    { slug: 'futo' },
    { slug: 'unilag' },
    { slug: 'oau' },
    { slug: 'unn' },
    { slug: 'ui' },
    { slug: 'uniben' },
    { slug: 'abu' },
    { slug: 'lasu' },
    { slug: 'uniport' },
    { slug: 'covenant' },
    { slug: 'default' }
  ];
}

export function generateMetadata({ params }) {
  return {
    title: `Join ${params.slug.toUpperCase()} Node | Sofe Node`,
    description: `Connect with your local campus node and join the official WhatsApp student chapter.`,
  };
}

export default function JoinChapterPage({ params }) {
  return <JoinRedirectClient slug={params.slug} />;
}
