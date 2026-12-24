/** Where the bubble of the tutorial goes: beside what it is about, and never over it if it can. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Place {
  left: number;
  top: number;
  /** Which side of the target it is on; null when it lies apart, without an arrow. */
  side: 'right' | 'left' | 'above' | 'below' | null;
  /** How far along its edge the arrow sits. */
  arrow: number;
}

const GAP = 16;
const MARGIN = 8;
const ARROW_MARGIN = 26;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

export const placeBubble = (target: Box | null, bubble: Size, screen: Size): Place => {
  const { width, height } = bubble;
  const lowest = screen.height - height - MARGIN;
  const rightmost = screen.width - width - MARGIN;
  const apart: Place = {
    left: clamp((screen.width - width) / 2, MARGIN, rightmost),
    top: clamp((screen.height - height) / 3, MARGIN, lowest),
    side: null,
    arrow: 0,
  };
  if (!target) return apart;
  const x = (target.left + target.right) / 2;
  const y = (target.top + target.bottom) / 2;
  const left = clamp(x - width / 2, MARGIN, rightmost);
  const top = clamp(y - height / 2, MARGIN, lowest);
  const across = clamp(x - left, ARROW_MARGIN, width - ARROW_MARGIN);
  const down = clamp(y - top, ARROW_MARGIN, height - ARROW_MARGIN);
  const places: Place[] = [
    { left: target.right + GAP, top, side: 'right', arrow: down },
    { left: target.left - GAP - width, top, side: 'left', arrow: down },
    { left, top: target.top - GAP - height, side: 'above', arrow: across },
    { left, top: target.bottom + GAP, side: 'below', arrow: across },
  ];
  // Something along the near edge is best explained from above, not from on top of its neighbors.
  if (target.top > screen.height / 2) places.unshift(places[2]!);
  const fits = (place: Place) =>
    place.left >= MARGIN && place.left <= rightmost && place.top >= MARGIN && place.top <= lowest;
  return places.find(fits) ?? { ...apart, left: rightmost, top: lowest };
};
