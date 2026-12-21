/**
 * Pieces shared by the home page and the per-sport landing pages.
 */
export const APP_STORE_URL = "https://apps.apple.com/us/app/imuatrak/id6774396124";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=app.imuatrak";

export type Feature = { icon: string; title: string; body: string; isNew?: boolean };

export function FeatureGrid({ items }: { items: Feature[] }) {
  return (
    <div className="lp-grid">
      {items.map((f) => (
        <div key={f.title} className="lp-feature">
          <div className="lp-feature-icon" aria-hidden>
            {f.icon}
          </div>
          <h3>
            {f.title}
            {f.isNew && <span className="lp-new">New</span>}
          </h3>
          <p>{f.body}</p>
        </div>
      ))}
    </div>
  );
}

export function StoreButtons() {
  return (
    <div className="lp-cta-row">
      <a className="lp-store" href={APP_STORE_URL}>
        <AppleGlyph />
        <span>
          <small>Download on the</small>App Store
        </span>
      </a>
      <a className="lp-store" href={PLAY_STORE_URL}>
        <PlayGlyph />
        <span>
          <small>Get it on</small>Google Play
        </span>
      </a>
    </div>
  );
}

export function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details>
      <summary>{q}</summary>
      <p>{children}</p>
    </details>
  );
}

function AppleGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.66-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.34-3.53zM14.18 6.14c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.92 2.69.98.08 1.97-.5 2.58-1.23z" />
    </svg>
  );
}

function PlayGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M4.2 2.3c-.3.2-.5.6-.5 1.1v17.2c0 .5.2.9.5 1.1L13.9 12 4.2 2.3zm11.1 8.3L6.2 1.6l10.6 6.1-1.5 2.9zm0 2.8 1.5 2.9-10.6 6.1 9.1-9zm4.4-2.8-2.4-1.4-1.7 2.8 1.7 2.8 2.4-1.4c.8-.5.8-1.9 0-2.8z" />
    </svg>
  );
}
