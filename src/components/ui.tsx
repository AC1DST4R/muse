import { Music2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCoverUrl } from '../lib/covers';
import { cn, gradientFor } from '../lib/utils';
import { THEMES } from '../lib/themes';

export function Cover({
  coverId,
  seed,
  className,
  alt = '',
}: {
  coverId?: string;
  seed?: string;
  className?: string;
  alt?: string;
}) {
  const url = useCoverUrl(coverId);
  return (
    <div
      className={cn('cover', className)}
      style={url ? undefined : { backgroundImage: gradientFor(seed || 'muse') }}
    >
      {url ? <img src={url} alt={alt} loading="lazy" draggable={false} /> : <Music2 strokeWidth={1.6} />}
    </div>
  );
}

export function SectionHead({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section__head">
      <div>
        <h2 className="section__title">{title}</h2>
        {subtitle ? <p className="section__subtitle">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ThemePicker({
  value,
  onChange,
  layout = 'grid',
}: {
  value: string;
  onChange: (theme: string) => void;
  layout?: 'grid' | 'row';
}) {
  return (
    <div className={cn('theme-grid', layout === 'row' && 'theme-grid--row')}>
      {THEMES.map((theme) => (
        <button
          key={theme.id}
          type="button"
          className={cn('theme-swatch', theme.id === value && 'is-active')}
          onClick={() => onChange(theme.id)}
          aria-pressed={theme.id === value}
        >
          <span
            className="theme-swatch__chip"
            style={{
              background: `linear-gradient(135deg, ${theme.swatch[0]} 0 42%, ${theme.swatch[1]} 42% 72%, ${theme.swatch[2]} 72% 100%)`,
            }}
          />
          <span className="theme-swatch__name">{theme.name}</span>
        </button>
      ))}
    </div>
  );
}

export function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
  className,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={cn('modal', wide && 'modal--wide', className)} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal__head">
          <div>
            <h2 className="modal__title">{title}</h2>
            {subtitle ? <p className="modal__subtitle">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer ? <footer className="modal__foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}
