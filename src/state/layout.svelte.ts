// How much room there is. From 840px across (Material's "expanded" width:
// a tablet, an unfolded phone, a desktop window) a trip opens as two panes,
// the shelf lays its trips out in a grid and the map keeps its list beside
// it. Below that, everything is the phone layout, unchanged.

export const WIDE_QUERY = '(min-width: 840px)';

class Layout {
  wide = $state(false);

  constructor() {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(WIDE_QUERY);
    this.wide = query.matches;
    query.addEventListener('change', (ev) => (this.wide = ev.matches));
  }
}

export const layout = new Layout();
