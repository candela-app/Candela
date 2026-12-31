import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

/** The two ends of the glass and their speeds, counted in tabs from the left of the bar. */
interface Drop {
  left: number;
  right: number;
  leftSpeed: number;
  rightSpeed: number;
}

/** The front end pulls and the back end drags behind. A higher number is a faster end. */
const FRONT_PULL = 17;
const BACK_PULL = 9;
/** While a finger holds the glass both ends stay closer to it. */
const HELD_FRONT_PULL = 34;
const HELD_BACK_PULL = 15;

const STEP_S = 1 / 240;
const FRAME_S = 1 / 60;
const LONGEST_SLIDE_S = 1.4;
/** A finger that moves less than this is a tap. */
const DRAG_START_PX = 8;

const resting = (index: number): Drop => ({ left: index, right: index + 1, leftSpeed: 0, rightSpeed: 0 });

function pull(drop: Drop, index: number, seconds: number, front: number, back: number): Drop {
  let { left, right, leftSpeed, rightSpeed } = drop;
  const toRight = index + 0.5 > (left + right) / 2;
  const leftPull = toRight ? back : front;
  const rightPull = toRight ? front : back;
  for (let time = 0; time < seconds; time += STEP_S) {
    leftSpeed += (leftPull * leftPull * (index - left) - 2 * leftPull * leftSpeed) * STEP_S;
    rightSpeed += (rightPull * rightPull * (index + 1 - right) - 2 * rightPull * rightSpeed) * STEP_S;
    left += leftSpeed * STEP_S;
    right += rightSpeed * STEP_S;
  }
  return { left, right, leftSpeed, rightSpeed };
}

const settled = (drop: Drop, index: number) =>
  Math.abs(drop.left - index) + Math.abs(drop.right - index - 1) < 0.004 &&
  Math.abs(drop.leftSpeed) + Math.abs(drop.rightSpeed) < 0.04;

/** The glass takes this shape, and what is seen in it takes the opposite one, so the icons stay in place. */
export function glassShape(drop: Pick<Drop, 'left' | 'right'>, count: number) {
  const wide = Math.max(0.5, drop.right - drop.left);
  // A stretched drop gets thinner.
  const tall = Math.min(1.04, Math.max(0.86, 1 - (wide - 1) * 0.24));
  return {
    glass: `translateX(${drop.left * 100}%) scale(${wide}, ${tall})`,
    row: `scale(${1 / wide}, ${1 / tall}) translateX(${(-100 * drop.left) / count}%)`,
  };
}

/** At rest the glass is clear, so no name is cut at its edge. */
function bend({ left, right, leftSpeed, rightSpeed }: Drop) {
  return Math.min(1, Math.abs(right - left - 1) * 6 + (Math.abs(leftSpeed) + Math.abs(rightSpeed)) * 0.2);
}

/** Moves the glass of the phone bar: it is pulled to a tapped page, or dragged there by a finger. */
export function usePhoneGlass(index: number, count: number) {
  const nav = useRef<HTMLElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const edge = useRef<HTMLSpanElement>(null);
  const latest = useRef(index);
  latest.current = index;

  const drop = useRef<Drop>(resting(index));
  const slide = useRef<{ target: number; path: Drop[]; animations: Animation[] }>();
  const press = useRef<{ id: number; startX: number; x: number; held: boolean; frame: number }>();
  const swallowClick = useRef(false);

  const rows = () => Array.from(track.current?.querySelectorAll<HTMLElement>('[data-glass-row]') ?? []);

  const draw = (now: Drop) => {
    const shape = glassShape(now, count);
    if (track.current) track.current.style.transform = shape.glass;
    rows().forEach((row) => (row.style.transform = shape.row));
    if (edge.current) edge.current.style.opacity = String(bend(now));
  };

  /** Stops a slide and keeps the shape and speed the glass has now, so the next move goes on from there. */
  const stopSlide = () => {
    const current = slide.current;
    if (!current) return;
    const time = Number(current.animations[0]?.currentTime ?? 0) / 1000;
    drop.current = current.path[Math.min(current.path.length - 1, Math.round(time / FRAME_S))];
    current.animations.forEach((animation) => animation.cancel());
    slide.current = undefined;
  };

  const slideTo = (target: number) => {
    if (target < 0 || !track.current || slide.current?.target === target) return;
    stopSlide();
    const start = drop.current;
    drop.current = resting(target);
    draw(drop.current);
    if (settled(start, target) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // The whole path is worked out first, so the slide stays smooth while the next page loads.
    const path = [start];
    while (path.length * FRAME_S < LONGEST_SLIDE_S && !settled(path[path.length - 1], target))
      path.push(pull(path[path.length - 1], target, FRAME_S, FRONT_PULL, BACK_PULL));
    path.push(resting(target));
    const shapes = path.map((step) => glassShape(step, count));
    const duration = (path.length - 1) * FRAME_S * 1000;
    const animations = [track.current.animate(shapes.map(({ glass }) => ({ transform: glass })), { duration })];
    rows().forEach((row) => animations.push(row.animate(shapes.map((shape) => ({ transform: shape.row })), { duration })));
    if (edge.current) animations.push(edge.current.animate(path.map((step) => ({ opacity: bend(step) })), { duration }));
    const own = { target, path, animations };
    slide.current = own;
    animations[0].onfinish = () => {
      if (slide.current === own) slide.current = undefined;
    };
  };

  useEffect(() => {
    if (!press.current?.held) slideTo(index);
    // Only a new page moves the glass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count]);

  useEffect(() => () => cancelAnimationFrame(press.current?.frame ?? 0), []);

  /** The place under the finger, kept inside the bar. */
  const underFinger = (x: number) => {
    const box = nav.current!.getBoundingClientRect();
    return Math.min(count - 1, Math.max(0, ((x - box.left) / box.width) * count - 0.5));
  };

  const letGo = (event: PointerEvent<HTMLElement>, open: boolean) => {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    press.current = undefined;
    if (!current.held) return;
    cancelAnimationFrame(current.frame);
    const target = Math.round(underFinger(current.x));
    if (!open || target === latest.current) {
      slideTo(latest.current);
      return;
    }
    slideTo(target);
    nav.current?.querySelectorAll<HTMLElement>(':scope > a, :scope > button')[target]?.click();
    // "More" opens the menu and leaves the page open, so the glass goes back.
    setTimeout(() => {
      if (!press.current?.held) slideTo(latest.current);
    });
  };

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      swallowClick.current = false;
      if (press.current || latest.current < 0 || event.button !== 0) return;
      press.current = { id: event.pointerId, startX: event.clientX, x: event.clientX, held: false, frame: 0 };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = press.current;
      if (!current || current.id !== event.pointerId) return;
      current.x = event.clientX;
      if (current.held || Math.abs(current.x - current.startX) < DRAG_START_PX) return;
      current.held = true;
      swallowClick.current = true;
      nav.current?.setPointerCapture(event.pointerId);
      stopSlide();
      let last = performance.now();
      const follow = (now: number) => {
        const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        drop.current = pull(drop.current, underFinger(current.x), seconds, HELD_FRONT_PULL, HELD_BACK_PULL);
        draw(drop.current);
        current.frame = requestAnimationFrame(follow);
      };
      current.frame = requestAnimationFrame(follow);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => letGo(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => letGo(event, false),
    // The browser may also send a click to the tab where the finger started.
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!swallowClick.current || !event.nativeEvent.isTrusted) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
  };

  return { nav, track, edge, handlers };
}
