"use client";

import { useEffect, useRef } from "react";

// The logo is drawn at three o'clock, so the dot starts there and winds to now.
const LOGO = 180;

/** The dot of the j. Shows `at`, or the present when nothing is being planned. */
export function Clock({ now, at }: { now: number; at?: number | null }) {
  const target = Math.floor((at ?? now) / 60000);
  const hour = useRef<SVGLineElement>(null);
  const minute = useRef<SVGLineElement>(null);
  const sweep = useRef<SVGPathElement>(null);
  const shown = useRef(LOGO);
  const before = useRef(0);

  useEffect(() => {
    if (!target) return;
    const date = new Date(target * 60000);
    const from = shown.current;
    const goal = date.getHours() * 60 + date.getMinutes();
    const back = before.current > target;
    let way = (((goal - from) % 720) + 720) % 720;
    // Later winds forwards, earlier winds back, and past twelve hours goes round once more.
    if (back && way) way -= 720;
    if (before.current && Math.abs(target - before.current) >= 720) way += back ? -720 : 720;
    before.current = target;

    const draw = (m: number, last: number) => {
      shown.current = m;
      hour.current?.setAttribute("transform", `rotate(${m / 2})`);
      minute.current?.setAttribute("transform", `rotate(${m * 6})`);
      // Twelve times the hour hand is too fast to see, so it leaves a trail.
      const a = Math.max(-300, Math.min(300, (m - last) * 6));
      const p = (deg: number) => [Math.sin(deg * Math.PI / 180) * 36, -Math.cos(deg * Math.PI / 180) * 36].join(" ");
      sweep.current?.setAttribute("d", Math.abs(a) < 8 ? "" :
        `M0 0L${p(m * 6 - a)}A36 36 0 ${Math.abs(a) > 180 ? 1 : 0} ${a > 0 ? 1 : 0} ${p(m * 6)}Z`);
    };

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(from + way, from + way);
      return;
    }
    const length = 420 + Math.min(900, Math.abs(way));
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const x = Math.max(0, Math.min(1, (t - start) / length));
      const eased = x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
      draw(from + way * eased, shown.current);
      if (x < 1) frame = requestAnimationFrame(step);
      else sweep.current?.setAttribute("d", "");
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return <svg className="clock" viewBox="-50 -50 100 100" aria-hidden>
    <circle r="50" fill="var(--sun)"/>
    {Array.from({ length: 12 }, (_, i) =>
      <line key={i} y1="-43" y2={i % 3 ? "-41" : "-38"} transform={`rotate(${i * 30})`} stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" opacity={i % 3 ? .35 : .8}/>)}
    <path ref={sweep} fill="var(--ink)" opacity=".16"/>
    <line ref={minute} y1="0" y2="-32" transform="rotate(0)" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round"/>
    <line ref={hour} y1="0" y2="-19" transform="rotate(90)" stroke="var(--ink)" strokeWidth="9" strokeLinecap="round"/>
  </svg>;
}
