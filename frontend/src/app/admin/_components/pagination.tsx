import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

const buttonClass =
  "inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:opacity-40";

export function Pagination({
  hasPrevious,
  hasNext,
  loading = false,
  onPrevious,
  onNext,
}: {
  hasPrevious: boolean;
  hasNext: boolean;
  loading?: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  if (!hasPrevious && !hasNext) return null;

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3"
    >
      <button
        type="button"
        onClick={onPrevious}
        disabled={!hasPrevious || loading}
        className={buttonClass}
      >
        <ChevronLeftIcon />
        Previous
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={!hasNext || loading}
        className={buttonClass}
      >
        Next
        <ChevronRightIcon />
      </button>
    </nav>
  );
}
