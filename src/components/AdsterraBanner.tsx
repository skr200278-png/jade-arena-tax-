import { useMemo } from 'react';

export const DEFAULT_ADSTERRA_BANNER_KEY = 'd6a0ddb461bfb4f152cb2323556475fe';

const HEX_KEY_RE = /^[a-f0-9]{32}$/i;

function buildAdsterraBannerDoc(rawKey: string): string {
  const safeKey = HEX_KEY_RE.test(rawKey.trim())
    ? rawKey.trim()
    : DEFAULT_ADSTERRA_BANNER_KEY;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 50px;
        overflow: hidden;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${safeKey}',
        'format' : 'iframe',
        'height' : 50,
        'width' : 320,
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="https://bauval.org/22/${safeKey}"></script>
  </body>
</html>`;
}

interface AdsterraBannerProps {
  adKey?: string;
  compact?: boolean;
  className?: string;
}

export function AdsterraBanner({
  adKey = DEFAULT_ADSTERRA_BANNER_KEY,
  compact = false,
  className = '',
}: AdsterraBannerProps) {
  const resolvedKey = HEX_KEY_RE.test((adKey || '').trim())
    ? adKey.trim()
    : DEFAULT_ADSTERRA_BANNER_KEY;

  const srcDoc = useMemo(() => buildAdsterraBannerDoc(resolvedKey), [resolvedKey]);

  return (
    <aside
      aria-label="Sponsored advertisement"
      className={`mx-auto flex w-full max-w-[336px] flex-col items-center overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0B172B]/85 px-1.5 ${
        compact ? 'py-1' : 'py-1.5'
      } ${className}`}
    >
      {!compact && (
        <span className="mb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          Sponsored
        </span>
      )}
      <div className="flex h-[50px] w-full max-w-[320px] items-center justify-center overflow-hidden rounded-lg bg-[#070D19]/70">
        <iframe
          key={resolvedKey}
          title="Sponsored Adsterra Banner"
          srcDoc={srcDoc}
          width={320}
          height={50}
          scrolling="no"
          loading="lazy"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
          className="h-[50px] w-[320px] max-w-full border-0"
        />
      </div>
    </aside>
  );
}
