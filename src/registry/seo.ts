import { useEffect } from 'react';
import seoData from './seoData.json';

export interface ToolFaqItem {
  q: string;
  a: string;
}

export interface ToolSeoEntry {
  seoTitle: string;
  metaDescription: string;
  summary: string;
  useCases: string[];
  inputs: string[];
  outputs: string[];
  faq: ToolFaqItem[];
}

export const SITE_SEO = seoData.site;

const TOOL_SEO_MAP = seoData.tools as Record<string, ToolSeoEntry>;

export function getToolSeo(toolId: string): ToolSeoEntry | undefined {
  return TOOL_SEO_MAP[toolId];
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function setJsonLd(payload: Record<string, unknown> | Array<Record<string, unknown>>) {
  const id = 'lf-dynamic-jsonld';
  let script = document.getElementById(id) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function useDocumentSeo(options: {
  title: string;
  description: string;
  canonicalPath: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}) {
  const { title, description, canonicalPath, jsonLd } = options;

  useEffect(() => {
    const canonicalUrl = `${SITE_SEO.baseUrl}${canonicalPath === '/' ? '/' : canonicalPath}`;
    document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('name', 'twitter:title', title);
    setMetaTag('name', 'twitter:description', description);
    setCanonical(canonicalUrl);
    if (jsonLd) {
      setJsonLd(jsonLd);
    }
  }, [title, description, canonicalPath, jsonLd]);
}
