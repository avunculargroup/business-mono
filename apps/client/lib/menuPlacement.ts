/**
 * Which side of its button a small popover menu opens from, so it stays on
 * screen.
 *
 * The default is `end`: the menu's right edge lines up with the button's, the
 * desktop behaviour, where the button sits at the far right of its row. When
 * the row wraps on a phone the button lands near the left edge instead, and a
 * menu opening leftwards from there runs off the screen. Then it opens from
 * the button's left edge. If neither side has room, it takes the roomier side
 * and is capped to fit.
 *
 * `prefer: 'start'` flips the default, for a button at the left of its row
 * (law and rulings, the Brief's findings): the menu opens rightwards from the
 * button's left edge unless that runs off the screen.
 */
export type MenuPlacement = { side: 'start' | 'end'; maxWidth?: number };

export function placeMenu({
  anchorLeft,
  anchorRight,
  menuWidth,
  viewportWidth,
  gutter = 16,
  prefer = 'end',
}: {
  /** The button's left and right edges, in viewport pixels. */
  anchorLeft: number;
  anchorRight: number;
  menuWidth: number;
  viewportWidth: number;
  /** Space kept clear at the screen's edge. */
  gutter?: number;
  /** The side to open from when both have room. */
  prefer?: 'start' | 'end';
}): MenuPlacement {
  const roomEnd = anchorRight - gutter;
  const roomStart = viewportWidth - gutter - anchorLeft;

  if (prefer === 'start' && menuWidth <= roomStart) return { side: 'start' };
  if (menuWidth <= roomEnd) return { side: 'end' };
  if (menuWidth <= roomStart) return { side: 'start' };

  return roomStart > roomEnd
    ? { side: 'start', maxWidth: Math.max(roomStart, 0) }
    : { side: 'end', maxWidth: Math.max(roomEnd, 0) };
}
