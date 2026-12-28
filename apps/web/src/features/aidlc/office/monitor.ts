import * as THREE from "three";
import { DUR } from "@starterkit/ui/motion";
import { freshRows, wrapParts, type Dot, type Ink, type Monitor, type Part, type Row } from "../office-monitor";

/**
 * One of the office's screens, drawn from its words (office-monitor.ts) on a canvas twice as sharp as the mockup's, so that
 * from the desk (§12.12.7 POV) the text reads as text. It draws again only when something changed: a new line or a goal
 * that turned appears one after the other, a cursor blinks where something is written, a page longer than the screen is
 * read through while its agent works. The first look shows everything at once: nothing that is over is played again.
 */
export interface Screen {
  mat: THREE.MeshBasicMaterial;
  show(m: Monitor): void;
  /** The agent waits, or its work is paused: the last picture stays, darker (§12.12.7a). */
  dim(on: boolean): void;
  tick(t: number): void;
}

const SHARP = 2;
/** Seconds a line of a page is read for, and how many of them the reader stays at its end. */
const READ = 1.4, STAY = 4;
/** At most this many steps until everything that came is on the screen, whatever came at once. */
const CATCH_UP = 12;

interface Look { bg: string; bar: string; barH: number; title: string; titleSize: number; mono: boolean; size: number; line: number; gap: number; left: number; ink: Record<Ink, string>; dots: Record<Dot, string>; cursor: string }
const DARK: Record<Ink, string> = {
  ink: "#d6dae3", strong: "#f1f3f8", mute: "#8b93a6", prompt: "#8b93a6", pass: "#4cc995", fail: "#ff8a7a", warn: "#e7aa4a", hidden: "#8b93a6",
  keyword: "#c792ea", string: "#c3e88d", comment: "#676e95", fn: "#82aaff",
};
const PAPER: Record<Ink, string> = {
  ink: "#4a5263", strong: "#1b2030", mute: "#7a8193", prompt: "#7a8193", pass: "#0f7a4e", fail: "#b93a2c", warn: "#8a5a00", hidden: "#7a8193",
  keyword: "#4a5263", string: "#4a5263", comment: "#7a8193", fn: "#4a5263",
};
const DARK_DOTS: Record<Dot, string> = { pass: "#4cc995", fail: "#ff5a4a", warn: "#e7aa4a", open: "#4a5060", busy: "#ffd36b" };
const PAPER_DOTS: Record<Dot, string> = { pass: "#16a36a", fail: "#d2483a", warn: "#e7aa4a", open: "#c9ced8", busy: "#e7aa4a" };
const DARK_LOOK = { bar: "#23262f", barH: 22, title: "#9aa3b5", titleSize: 12, mono: true, gap: 0, ink: DARK, dots: DARK_DOTS, cursor: "#d6dae3" };
const PAPER_LOOK = { bg: "#fbfaf7", bar: "#eef0f5", barH: 26, title: "#4a5263", titleSize: 12, mono: false, size: 13, ink: PAPER, dots: PAPER_DOTS, cursor: "#2d8fd5" };
/** The mockup's colours and sizes (kantor-3d-v2 `screenTex`, `drawRack`). */
const LOOKS: Record<Monitor["look"], Look> = {
  code: { ...DARK_LOOK, bg: "#1b1d24", size: 14, line: 19, left: 40 },
  term: { ...DARK_LOOK, bg: "#111317", size: 14, line: 19, left: 12 },
  sec: { ...DARK_LOOK, bg: "#1b1d24", size: 13, line: 18, gap: 10, left: 14 },
  doc: { ...PAPER_LOOK, line: 20, gap: 7, left: 22 },
  check: { ...PAPER_LOOK, line: 18, gap: 12, left: 22 },
  rack: { ...DARK_LOOK, bg: "#0f1116", bar: "#1a1d26", barH: 40, title: "#c9cfdb", titleSize: 20, size: 18, line: 26, gap: 10, left: 18 },
};
const BANDS = { add: "rgba(76,201,149,0.13)", del: "rgba(255,90,74,0.13)", active: "rgba(45,143,213,0.16)" };
const TREE = 116;

interface Line { row: number; y: number; h: number; parts: Part[]; first: boolean; sub: boolean }

export function makeScreen(W: number, H: number): Screen {
  const c = document.createElement("canvas");
  c.width = W * SHARP; c.height = H * SHARP;
  // A CPU canvas, for the same reason as the wall screen's (dash.ts).
  const x = c.getContext("2d", { willReadFrequently: true })!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "ui-monospace, monospace";

  /** What is asked for, what is drawn, and the rows of the first the second does not have yet, in order. */
  let target: Monitor | null = null, now: Monitor | null = null, queue: number[] = [];
  let clock = 0, nextAt = 0, cursor = true, read = 0, readEnd = 0, readAt = 0, rest = 0;
  let picture: { src: string; img: HTMLImageElement; ready: boolean } | null = null;
  let wrapped = new WeakMap<Row, Map<string, Part[][]>>();

  const font = (l: Look, size: number, weight = 400) => { x.font = `${weight} ${size}px ${l.mono ? mono : sans}`; };
  const width = (s: string) => x.measureText(s).width;
  /** `s` within `max`, cut at its end, or at its start for a path (its file name matters most). */
  const cut = (s: string, max: number, path = false) => {
    if (width(s) <= max) return s;
    let n = s.length;
    while (n > 1 && width(path ? `…${s.slice(-n)}` : `${s.slice(0, n)}…`) > max) n--;
    return path ? `…${s.slice(-n)}` : `${s.slice(0, n).trimEnd()}…`;
  };
  const sizeOf = (l: Look, r: Row) => (r.size === "head" ? 17 : r.size === "small" ? l.size - 1 : l.size);
  /** Words stand beside their dot; on the console a check's output stands under its name. */
  const indent = (m: Monitor, r: Row) => (r.dot || (m.look === "rack" && r.size === "small") ? 24 : 0);
  const cutParts = (parts: readonly Part[], max: number): Part[] => {
    let left = max;
    const out: Part[] = [];
    for (const p of parts) {
      if (left <= 0) break;
      const text = cut(p.text, left);
      out.push({ ...p, text }); left -= width(text);
      if (text !== p.text) break;
    }
    return out;
  };
  /** A row's words broken over lines; kept with the row, which stays the same object while its words do. */
  const broken = (r: Row, key: string, make: () => Part[][]) => {
    const had = wrapped.get(r) ?? new Map<string, Part[][]>();
    if (!had.has(key)) { had.set(key, make()); wrapped.set(r, had); }
    return had.get(key)!;
  };

  /** Where each line goes. Goals get the room there is: closer together, then without their evidence, before any is off the screen. */
  const lay = (m: Monitor, l: Look, left: number, room: number): { lines: Line[]; h: number } => {
    const tries = m.look === "check" ? [{ gap: l.gap, sub: true }, { gap: 6, sub: true }, { gap: 6, sub: false }, { gap: 1, sub: false }] : [{ gap: l.gap, sub: true }];
    let out: { lines: Line[]; h: number } = { lines: [], h: 0 };
    for (const o of tries) {
      const lines: Line[] = [];
      let y = m.look === "code" || m.look === "term" ? 8 : 14;
      m.rows.forEach((r, row) => {
        const size = sizeOf(l, r), w = W - left - 14 - indent(m, r), h = r.size === "head" ? 24 : r.size === "small" ? l.line - 2 : l.line;
        font(l, size, r.size === "head" ? 600 : 400);
        const end = r.end ? width(r.end.text) + 16 : 0;
        const parts = m.look === "code" || r.end ? broken(r, `cut${w}`, () => [cutParts(r.parts, w - end)]) : broken(r, `${size}:${w}`, () => wrapParts(r.parts, w, width));
        parts.forEach((p, i) => { lines.push({ row, y, h, parts: p, first: i === 0, sub: false }); y += h; });
        if (r.sub && o.sub) {
          font(l, l.size - 2);
          for (const p of broken(r, `sub${w}`, () => wrapParts([{ text: r.sub!, ink: "mute" }], w, width))) { lines.push({ row, y, h: 15, parts: p, first: false, sub: true }); y += 15; }
        }
        y += r.size === "small" && m.look === "rack" ? 2 : o.gap;
      });
      out = { lines, h: y };
      if (y <= room) break;
    }
    return out;
  };

  const dot = (l: Look, d: Dot, cx: number, cy: number, r: number) => {
    x.fillStyle = l.dots[d]; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    if (d === "open" || d === "busy") return;
    x.strokeStyle = l.ink === PAPER ? "#ffffff" : l.bg; x.lineWidth = r * 0.3; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath();
    if (d === "pass") { x.moveTo(cx - r * 0.45, cy + r * 0.02); x.lineTo(cx - r * 0.1, cy + r * 0.38); x.lineTo(cx + r * 0.5, cy - r * 0.32); }
    else if (d === "fail") { x.moveTo(cx - r * 0.35, cy - r * 0.35); x.lineTo(cx + r * 0.35, cy + r * 0.35); x.moveTo(cx + r * 0.35, cy - r * 0.35); x.lineTo(cx - r * 0.35, cy + r * 0.35); }
    else { x.moveTo(cx, cy - r * 0.5); x.lineTo(cx, cy + r * 0.1); x.moveTo(cx, cy + r * 0.5); x.lineTo(cx, cy + r * 0.52); }
    x.stroke();
  };
  const line = (parts: readonly Part[], ink: Record<Ink, string>, from: number, y: number) => { let at = from; for (const p of parts) { x.fillStyle = ink[p.ink]; x.fillText(p.text, at, y); at += width(p.text); } return at; };

  const draw = () => {
    const m = now;
    if (!m) return;
    const l = LOOKS[m.look];
    x.setTransform(SHARP, 0, 0, SHARP, 0, 0);
    x.textBaseline = "middle"; x.textAlign = "left";
    x.fillStyle = l.bg; x.fillRect(0, 0, W, H);

    let bottom = H;
    if (m.foot) {
      font(l, 13, 600);
      const said = wrapParts([{ text: m.foot.text, ink: "strong" }], W - 60, width), h = said.length * 18 + 14;
      bottom = H - h;
      x.fillStyle = l.bar; x.fillRect(0, bottom, W, h);
      dot(l, m.foot.dot, 30, bottom + 16, 8);
      said.forEach((p, i) => line(p, l.ink, 46, bottom + 16 + i * 18));
    }
    const tree = m.files ? TREE : 0, left = tree + l.left, top = l.barH, room = bottom - top;
    if (m.picture && picture?.ready) {
      const iw = picture.img.naturalWidth || W, ih = picture.img.naturalHeight || room, k = Math.min((W - 24) / iw, (room - 20) / ih);
      x.drawImage(picture.img, (W - iw * k) / 2, top + (room - ih * k) / 2, iw * k, ih * k);
    }
    const { lines, h } = lay(m, l, left, room), over = Math.max(0, h - room);
    const topOf = (row: number) => Math.max(0, (lines.find((ln) => ln.row === row)?.y ?? 0) - 14);
    readEnd = over ? Math.max(0, m.rows.findIndex((_, i) => topOf(i) >= over)) : 0;
    const offset = !over ? 0 : m.at === "end" ? over : Math.min(over, topOf(read));
    x.save(); x.beginPath(); x.rect(0, top, W, room); x.clip();
    let endX = left, endY = top + 8 + l.line / 2;
    for (const ln of lines) {
      const y = top + ln.y - offset, r = m.rows[ln.row]!, mid = y + ln.h / 2;
      // Never the lower half of a line under the title.
      if (y > bottom || y < top - 2) continue;
      if (r.band) { x.fillStyle = BANDS[r.band]; x.fillRect(r.band === "active" ? tree + 14 : tree, y, W, ln.h); }
      const size = ln.sub ? l.size - 2 : sizeOf(l, r);
      if (ln.first && r.no) { font(l, l.size - 2); x.fillStyle = "#4b5263"; x.textAlign = "right"; x.fillText(String(r.no), left - 10, mid); x.textAlign = "left"; }
      if (ln.first && r.dot) dot(l, r.dot, left + 8, mid, Math.min(8, l.line * 0.36));
      font(l, size, r.size === "head" && !ln.sub ? 600 : 400);
      endX = line(ln.parts, l.ink, left + indent(m, r), mid); endY = mid;
      if (ln.first && r.end) { x.fillStyle = l.ink[r.end.ink]; x.textAlign = "right"; x.fillText(r.end.text, W - 14, mid); x.textAlign = "left"; }
    }
    if ((m.typing || queue.length > 0) && m.look !== "check" && cursor) { x.fillStyle = l.cursor; x.fillRect(endX + 3, endY - l.size * 0.55, l.mono ? l.size * 0.5 : 2, l.size * 1.1); }
    x.restore();

    // The files beside the code, and the title bar over everything.
    if (m.files) {
      x.fillStyle = "#16181e"; x.fillRect(0, top, TREE, H - top);
      x.font = `400 11px ${mono}`;
      m.files.forEach((f, i) => {
        const y = top + 8 + i * 20;
        if (f.on) { x.fillStyle = "#2a2e3a"; x.fillRect(0, y, TREE, 20); }
        x.fillStyle = f.on ? "#d6dae3" : "#8b93a6"; x.fillText(cut(f.name, TREE - 18), 10, y + 10);
      });
    }
    x.fillStyle = l.bar; x.fillRect(0, 0, W, l.barH);
    x.font = `600 ${l.titleSize}px ${sans}`; x.fillStyle = l.title;
    const side = m.side ? cut(m.side, W * 0.45) : "", taken = side ? width(side) + 20 : 0;
    x.fillText(cut(m.title, W - 28 - taken, m.look === "code"), 14, l.barH / 2 + 0.5);
    if (side) { x.textAlign = "right"; x.fillText(side, W - 14, l.barH / 2 + 0.5); x.textAlign = "left"; }
    tex.needsUpdate = true;
  };

  /** The picture of `target` with the rows still in the queue as they were before (or not there yet). */
  const partly = (to: Monitor, before: Monitor | null): Monitor => {
    if (!queue.length) return to;
    if (to.look !== "check") return { ...to, rows: to.rows.slice(0, queue[0]) };
    const rows = to.rows.map((r, i) => (queue.includes(i) ? before?.rows[i] ?? r : r));
    return { ...to, rows, ...(before?.side ? { side: before.side } : {}), foot: before?.foot };
  };
  const opens = (m: Monitor) => (typeof m.at === "number" ? m.at : 0);

  // The faces may still be on their way: draw again with them, every line broken anew.
  void Promise.all([document.fonts.load(`14px ${mono}`), document.fonts.load(`600 12px ${sans}`)]).then(() => { wrapped = new WeakMap(); draw(); }).catch(() => undefined);

  return {
    mat,
    show(m) {
      if (target && JSON.stringify(target) === JSON.stringify(m)) return;
      const before = now;
      if (!before || before.id !== m.id) { read = opens(m); rest = 0; readAt = clock + READ * STAY; }
      queue = freshRows(before, m);
      target = m;
      now = partly(m, before);
      if (m.picture && picture?.src !== m.picture) {
        const p = { src: m.picture, img: new Image(), ready: false };
        picture = p;
        p.img.onload = () => { p.ready = true; if (picture === p) draw(); };
        p.img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.picture)}`;
      }
      draw();
    },
    dim(on) { mat.color.setScalar(on ? 0.3 : 1); },
    tick(t) {
      clock = t;
      if (!target || !now) return;
      let changed = false;
      if (queue.length && t >= nextAt) {
        queue = queue.slice(target.look === "check" ? 1 : Math.ceil(queue.length / CATCH_UP));
        nextAt = t + (target.look === "check" ? DUR.draw : DUR.instant);
        now = partly(target, now);
        changed = true;
      }
      if (target.typing || queue.length) { const on = Math.floor(t / DUR.tween) % 2 === 0; if (on !== cursor) { cursor = on; changed = true; } }
      // Reading a long page through, line by line, then again from where it opened.
      if (target.live && !target.typing && target.at !== "end" && readEnd > opens(target) && t >= readAt) {
        readAt = t + READ;
        const before = read;
        if (rest > 0) { if (--rest === 0) read = opens(target); }
        else if (read < readEnd) read++; else rest = STAY;
        changed ||= read !== before;
      }
      if (changed) draw();
    },
  };
}
