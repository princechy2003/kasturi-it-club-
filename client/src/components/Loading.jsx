/**
 * Shared loading state.
 *
 * Default: a spinner with a short label, faded in so it does not flash.
 * Pass `skeleton` for list pages — three shimmering placeholder cards
 * keep the page's shape while the data arrives, which feels faster than
 * a single spinner on an otherwise empty page.
 *
 * Both variants announce themselves to screen readers: the text is
 * visible for the spinner and hidden for the skeleton blocks.
 */
export default function Loading({ label = 'Loading…', skeleton = false, rows = 3 }) {
  if (skeleton) {
    return (
      <div className="skeleton-page" role="status" aria-live="polite">
        {Array.from({ length: rows }).map((_, i) => (
          <div className="skeleton-card" key={i} aria-hidden="true">
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ))}
        <span className="visually-hidden">{label}</span>
      </div>
    );
  }

  return (
    <div className="center-loading" role="status" aria-live="polite">
      <div className="loading-stack">
        <div className="spinner" aria-hidden="true" />
        <div className="loading-label">{label}</div>
      </div>
    </div>
  );
}
