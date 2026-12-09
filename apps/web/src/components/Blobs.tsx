/** Soft drifting colour blobs behind a page. Purely decorative. */
export function Blobs({ dark = false }: { dark?: boolean }) {
  const o = dark ? 'opacity-40' : 'opacity-50';
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className={`animate-drift absolute -top-24 -right-24 h-80 w-80 rounded-full bg-lilac blur-3xl ${o}`}
      />
      <div
        className={`animate-drift absolute top-1/3 -left-32 h-96 w-96 rounded-full bg-mint blur-3xl ${o} [animation-delay:-5s]`}
      />
      <div
        className={`animate-drift absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-sun blur-3xl ${o} [animation-delay:-10s]`}
      />
    </div>
  );
}
