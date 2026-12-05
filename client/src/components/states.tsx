// Loading, empty and error states. Copy names what is missing and what to do next.
import type { ReactNode } from "react";

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="page-skeleton" role="status" aria-live="polite" data-testid="loading-state">
      <span className="sr-only">{label}</span>
      <div className="skeleton-line" />
      <div className="skeleton-line" />
      <div className="skeleton-line" />
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty" data-testid="empty-state">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function ErrorState({ title, message, detail, onRetry }: { title: string; message: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert" data-testid="error-state">
      <h2>{title}</h2>
      <p>{message}</p>
      {onRetry && <button type="button" className="primary" onClick={onRetry}>Try again</button>}
      {detail && (
        <details>
          <summary>Technical detail</summary>
          <p>{detail}</p>
        </details>
      )}
    </div>
  );
}
