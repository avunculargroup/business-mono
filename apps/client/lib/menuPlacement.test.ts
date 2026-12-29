import { describe, it, expect } from 'vitest';
import { placeMenu } from './menuPlacement';

describe('placeMenu', () => {
  it('keeps the desktop placement when the menu fits to the left of the button', () => {
    // Button at the far right of a wide row.
    expect(
      placeMenu({ anchorLeft: 1100, anchorRight: 1200, menuWidth: 220, viewportWidth: 1440 }),
    ).toEqual({ side: 'end' });
  });

  it('opens from the left edge when the row has wrapped on a phone', () => {
    // The screenshot's case: a 402px iPhone, button at 105-191px. Opening
    // leftwards would put the menu's left edge at -29px.
    expect(
      placeMenu({ anchorLeft: 105, anchorRight: 191, menuWidth: 220, viewportWidth: 402 }),
    ).toEqual({ side: 'start' });
  });

  it('takes the roomier side and caps the width when neither side fits', () => {
    expect(
      placeMenu({ anchorLeft: 120, anchorRight: 200, menuWidth: 260, viewportWidth: 320 }),
    ).toEqual({ side: 'end', maxWidth: 184 });
    expect(
      placeMenu({ anchorLeft: 40, anchorRight: 120, menuWidth: 300, viewportWidth: 320 }),
    ).toEqual({ side: 'start', maxWidth: 264 });
  });

  it('opens rightwards first when the start side is preferred, and flips when that runs off', () => {
    expect(
      placeMenu({ anchorLeft: 40, anchorRight: 160, menuWidth: 220, viewportWidth: 1440, prefer: 'start' }),
    ).toEqual({ side: 'start' });
    // A button near the right edge of a phone: rightwards would run off.
    expect(
      placeMenu({ anchorLeft: 300, anchorRight: 386, menuWidth: 220, viewportWidth: 402, prefer: 'start' }),
    ).toEqual({ side: 'end' });
  });
});
