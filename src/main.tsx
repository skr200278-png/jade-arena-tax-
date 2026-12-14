import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function isNetlifyInjectedElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  const id = (el.id || '').toLowerCase();
  const cls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
  const text = (el.textContent || '').toLowerCase();
  const src = el.getAttribute('src')?.toLowerCase() || '';
  const hasNetlifyLink = Boolean(
    el.querySelector?.('a[href*="netlify.com"], iframe[src*="netlify"]')
  );
  const shadowText = (el.shadowRoot?.textContent || '').toLowerCase();
  const hasShadowNetlify = Boolean(
    el.shadowRoot?.querySelector?.(
      'a[href*="netlify.com"], iframe[src*="netlify"], [class*="netlify"], [id*="netlify"]'
    )
  );
  return (
    tag.includes('netlify') ||
    id.includes('netlify') ||
    cls.includes('netlify') ||
    src.includes('netlify') ||
    hasNetlifyLink ||
    text.includes('powered by netlify') ||
    shadowText.includes('powered by netlify') ||
    hasShadowNetlify
  );
}

function removeInjectedNetlifyBadge(): void {
  if (typeof document === 'undefined') return;
  const rootEl = document.getElementById('root');
  for (const parent of [document.body, document.documentElement]) {
    if (!parent) continue;
    for (const el of Array.from(parent.children)) {
      if (
        el === rootEl ||
        el === document.head ||
        el.tagName === 'BODY' ||
        el.tagName === 'SCRIPT' ||
        el.tagName === 'STYLE'
      ) {
        continue;
      }
      if (isNetlifyInjectedElement(el)) {
        el.remove();
      }
    }
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  removeInjectedNetlifyBadge();
  const observer = new MutationObserver(() => removeInjectedNetlifyBadge());
  observer.observe(document.documentElement, { childList: true, subtree: false });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: false });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
