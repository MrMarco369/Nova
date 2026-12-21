export function NovaLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#1D4ED8" />
      <circle cx="12" cy="12" r="2.5" fill="#FFFFFF" />
      <circle cx="7" cy="7.5" r="1.4" fill="#BFDBFE" />
      <circle cx="17" cy="7.5" r="1.4" fill="#BFDBFE" />
      <circle cx="7" cy="16.5" r="1.4" fill="#BFDBFE" />
      <circle cx="17" cy="16.5" r="1.4" fill="#BFDBFE" />
      <path d="M8.1 8.5L10.3 10.5M15.9 8.5L13.7 10.5M8.1 15.5L10.3 13.5M15.9 15.5L13.7 13.5" stroke="#93C5FD" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
