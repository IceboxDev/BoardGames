import type { OvalTable } from "./geometry";
import type { FeltPalette } from "./palettes";

/** The oval cloth on its rim. Purely decorative. */
export function TableFelt({ layout, palette }: { layout: OvalTable; palette: FeltPalette }) {
  const { centre, felt, rim } = layout;
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <div
        className="absolute rounded-full"
        style={{
          left: centre.x - felt.rx - rim,
          top: centre.y - felt.ry - rim,
          width: (felt.rx + rim) * 2,
          height: (felt.ry + rim) * 2,
          background: palette.rim,
          border: `2px solid ${palette.rimEdge}`,
          boxShadow: palette.shadow,
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          left: centre.x - felt.rx,
          top: centre.y - felt.ry,
          width: felt.rx * 2,
          height: felt.ry * 2,
          background: palette.weave ? `${palette.weave}, ${palette.felt}` : palette.felt,
          boxShadow: palette.feltInset,
        }}
      />
    </div>
  );
}
