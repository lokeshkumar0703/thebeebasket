import './CatalogNotice.css';

type CatalogNoticeProps = {
  retrying: boolean;
  onRetry: () => void;
  variant?: 'card' | 'bar' | 'compact';
  sampleMode?: boolean;
};

export default function CatalogNotice({
  retrying,
  onRetry,
  variant = 'card',
  sampleMode = false,
}: CatalogNoticeProps) {
  const classes =
    variant === 'bar'
      ? 'catalog-notice catalog-notice--bar'
      : variant === 'compact'
        ? 'catalog-notice catalog-notice--compact'
        : 'catalog-notice';

  const message = sampleMode
    ? 'Showing sample prices and availability because dev sample mode is active.'
    : 'Showing sample prices and availability. Adding to basket and checkout are paused until the live catalog reconnects.';

  return (
    <section className={classes} role="status" aria-live="polite">
      <div className="catalog-notice-inner">
        <span className="catalog-notice-icon material-icons" aria-hidden="true">
          cloud_off
        </span>
        <div className="catalog-notice-copy">
          <strong>Live catalog unavailable</strong>
          <p>{message}</p>
        </div>
        <button
          type="button"
          className="catalog-notice-retry"
          disabled={retrying}
          aria-busy={retrying}
          onClick={onRetry}
        >
          <span
            className={`material-icons${retrying ? ' catalog-notice-spin' : ''}`}
            aria-hidden="true"
          >
            {retrying ? 'autorenew' : 'refresh'}
          </span>
          <span>{retrying ? 'Retrying…' : 'Retry'}</span>
        </button>
      </div>
    </section>
  );
}
