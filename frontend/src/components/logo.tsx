type LogoMarkProps = {
  className?: string;
};

type LogoProps = {
  className?: string;
  markClassName?: string;
};

export function LogoMark({ className }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3.2 11.4V4.6A1.4 1.4 0 0 1 4.6 3.2H11.4"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M20.6 3.2H27.4A1.4 1.4 0 0 1 28.8 4.6V11.4"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M28.8 20.6V27.4A1.4 1.4 0 0 1 27.4 28.8H20.6"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M11.4 28.8H4.6A1.4 1.4 0 0 1 3.2 27.4V20.6"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="3.4" fill="currentColor" />
    </svg>
  );
}

export function Logo({ className = "", markClassName = "" }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={`h-5 w-5 shrink-0 ${markClassName}`} />
      <span className="text-sm font-semibold tracking-tight">cognis</span>
    </span>
  );
}
