import { OrcaMascotSvg } from './OrcaMascot';

export function ItemIllustration({
  label,
}: {
  kind?: 'generic';
  label: string;
}) {
  return (
    <div
      className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F6EDF7] via-[#F8F7FA] to-[#E6F4F4] p-4"
      role="img"
      aria-label={`${label} 示意圖`}
    >
      <div className="flex flex-col items-center justify-center gap-1.5">
        <OrcaMascotSvg variant="peeking" className="h-14 w-24" animated={false} />
        <span className="font-mono text-[10px] font-semibold tracking-wider text-[#69056E]">
          KCIS L&amp;F
        </span>
      </div>
    </div>
  );
}
