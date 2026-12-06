interface CatalystLogoProps {
  size?: number;
  className?: string;
}

export function CatalystLogo({ size = 36, className = '' }: CatalystLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="CATALYST Neural C Logo"
    >
      <defs>
        <linearGradient id="catalyst-grad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="50%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#16a34a" />
        </linearGradient>
        <filter id="catalyst-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Dark obsidian neural core */}
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#030705" stroke="url(#catalyst-grad)" strokeWidth="2" />

      {/* Synaptic background links */}
      <path
        d="M44 18L31 24L20 32L31 40L44 46"
        stroke="#10b981"
        strokeOpacity="0.4"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <path
        d="M22 18L31 24M22 46L31 40M16 32H28"
        stroke="#34d399"
        strokeOpacity="0.5"
        strokeWidth="1.4"
      />

      {/* Neural Letter C */}
      <path
        d="M45 19.5C41.2 15.8 36.2 14 30.8 14C20.4 14 13 21.6 13 32C13 42.4 20.4 50 30.8 50C36.4 50 41.4 48 45 44.2"
        stroke="url(#catalyst-grad)"
        strokeWidth="5"
        strokeLinecap="round"
        filter="url(#catalyst-glow)"
      />

      {/* Neural Nodes */}
      <circle cx="45" cy="19.5" r="3.4" fill="#6ee7b7" />
      <circle cx="45" cy="44.2" r="3.4" fill="#6ee7b7" />
      <circle cx="13.5" cy="32" r="3.2" fill="#34d399" />
      <circle cx="22" cy="18" r="2.5" fill="#10b981" />
      <circle cx="22" cy="46" r="2.5" fill="#10b981" />
      <circle cx="31" cy="24" r="2.2" fill="#4ade80" />
      <circle cx="31" cy="40" r="2.2" fill="#4ade80" />
      <circle cx="28" cy="32" r="2.8" fill="#a7f3d0" />
    </svg>
  );
}
