// Three interlaced strands — road (indigo), water (teal), power (amber).
export default function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 22 C 10 6, 22 6, 28 22" fill="none" stroke="#3b28cc" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M4 16 C 12 28, 20 4, 28 16" fill="none" stroke="#0b9e8e" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M4 10 L 12 18 L 18 12 L 28 26" fill="none" stroke="#f08c00" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
