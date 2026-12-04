interface LogoProps {
  dark?: boolean;
}

export default function Logo({ dark = false }: LogoProps) {
  const chipColor = dark ? "#EDE7DA" : "#141414";
  const bgColor = dark ? "#111111" : "#F3F0E8";
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="5" y="5" width="18" height="18" fill={chipColor} />
      <path
        d="M5 9h-3M5 14h-3M5 19h-3M23 9h3M23 14h3M23 19h3M9 5v-3M14 5v-3M19 5v-3M9 23v3M14 23v3M19 23v3"
        stroke={chipColor}
        strokeWidth="1.5"
      />
      <path d="M5 5h4l-4 4z" fill={bgColor} />
      <rect x="11" y="11" width="6" height="6" fill="#C46A26" />
    </svg>
  );
}
