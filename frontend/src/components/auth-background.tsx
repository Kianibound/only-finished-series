import Image from 'next/image';

export function AuthBackground() {
  return (
    <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden">
      <Image
        decoding="async"
        src="/auth-background.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-zinc-950/75" />
    </div>
  );
}
