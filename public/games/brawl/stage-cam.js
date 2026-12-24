// Rammelrand: stage hazards the camera must show. The camera frames the
// fighters; a stamper that is about to slam (or slamming) is framed too, so its
// warning shake is never above the top of the screen.
import { HAZ, stampAt } from '../../../shared/maps/brawl-stages.js';

const st = { y: 0, warn: false, hot: false };

export function followHazards(scene, S, k) {
  const H = S.hazard;
  if (H.type !== HAZ.STAMP) return;
  for (let i = 0; i < H.xs.length; i++) {
    stampAt(H, i, k, st);
    if (st.warn || st.hot) scene.follow(H.xs[i], st.y + H.h);
  }
}
