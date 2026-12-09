/** An animated check mark in a mint circle, for "saved" and "answer received" moments. */
export function CheckBurst({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" className="check-burst">
      <circle cx="28" cy="28" r="26" fill="#3DDBB0" className="check-burst-disc" />
      <path
        d="M17 29 l7 7 l15 -16"
        fill="none"
        stroke="#160F33"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="check-burst-tick"
      />
    </svg>
  );
}
