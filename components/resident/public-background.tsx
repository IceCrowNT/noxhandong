import Image from "next/image";

export function PublicBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <Image
        className="hidden h-full w-full object-cover md:block"
        src="/images/resident-home-desktop.webp"
        alt=""
        fill
        priority
      />
      <Image
        className="h-full w-full object-cover md:hidden"
        src="/images/resident-home-mobile.webp"
        alt=""
        fill
        priority
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[rgba(247,250,248,0.58)] via-[rgba(247,250,248,0.78)] to-[rgba(247,250,248,0.95)]" />
    </div>
  );
}
