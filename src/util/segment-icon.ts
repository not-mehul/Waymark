// The icon a booking is drawn with, everywhere it is drawn.

import type { GroundMode, Segment } from '../domain/model';
import type { IconName } from './icons';

export const MODE_ICON: Record<GroundMode, IconName> = {
  TRAIN: 'train',
  TRANSIT: 'tram',
  BUS: 'bus',
  FERRY: 'ship',
  TAXI: 'car',
  RIDESHARE: 'car',
  RENTAL_CAR: 'car',
  SHUTTLE: 'bus',
  WALK: 'walk',
  OTHER: 'more'
};

export function segmentIcon(s: Segment): IconName {
  switch (s.kind) {
    case 'FLIGHT':
      return 'plane';
    case 'LODGING':
      return 'bed';
    case 'GROUND':
      return MODE_ICON[s.mode];
    case 'EXPERIENCE':
      return 'compass';
  }
}
