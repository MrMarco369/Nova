export function NovaLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="24" height="24" rx="7" fill="#0F172A" />
      <circle cx="14" cy="14" r="3" fill="#FFFFFF" />
      <circle cx="8" cy="8.5" r="1.75" fill="#60A5FA" />
      <circle cx="20" cy="8.5" r="1.75" fill="#60A5FA" />
      <circle cx="8" cy="19.5" r="1.75" fill="#60A5FA" />
      <circle cx="20" cy="19.5" r="1.75" fill="#60A5FA" />
      <path
        d="M9.4 9.9L11.8 12.1M18.6 9.9L16.2 12.1M9.4 18.1L11.8 15.9M18.6 18.1L16.2 15.9"
        stroke="#93C5FD"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
