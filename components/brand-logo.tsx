export default function BrandLogo({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static brand asset
    <img
      src="/linengrass-logo.png"
      alt="LinenGrass logo"
      className={className}
      draggable={false}
    />
  );
}
