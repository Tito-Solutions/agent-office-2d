// A worker's terminal as the office mirrors it: a headless xterm, read off as text for what's on it.
// What a browser shows is the terminal's own output (the 'term.data' stream), not anything read back
// from here.
import headless from '@xterm/headless';
import serialize from '@xterm/addon-serialize';
import type { WorkerInfo } from '../../shared/protocol.js';
import { SCROLLBACK } from '../ptys.js';
import { screenSnapshot } from '../screen.js';
import type { Worker } from './types.js';

export type HeadlessTerminal = InstanceType<typeof headless.Terminal>;

/** How often a worker's screen is read with nothing new on it: one stuck on a login screen prints nothing more. */
const LOOK_EVERY_MS = 8000;

/**
 * The workers whose screen the office should read now: the ones that printed something, and every
 * one of them at least every LOOK_EVERY_MS, since a worker stuck on a trust or login screen sits
 * there printing nothing at all. They are marked as read as they come (see WorkerManager.checkBlocked).
 */
export function* toLookAt(workers: Iterable<Worker>, now = Date.now()): Generator<Worker> {
  for (const w of workers) {
    if (!w.printed && now - w.lookedAt <= LOOK_EVERY_MS) continue;
    w.printed = false;
    w.lookedAt = now;
    yield w;
  }
}

/**
 * A fresh screen for a worker's terminal, in place of the one it had, reading its progress reports
 * (`progress`, see ProviderAdapter.screen) and its title off it.
 */
export function newTerm(w: Worker, on: { progress?(busy: boolean): void; title(title: string): void }): HeadlessTerminal {
  const term = new headless.Terminal({ cols: w.info.cols, rows: w.info.rows, scrollback: SCROLLBACK, allowProposedApi: true });
  const ser = new serialize.SerializeAddon();
  term.loadAddon(ser as any);
  // OSC 9;4 progress (Claude Code emits it): 0 = idle, anything else = busy. Catches Esc-cancel,
  // which fires no Stop hook.
  const progress = on.progress;
  if (progress) {
    term.parser.registerOscHandler(9, (data: string) => {
      const m = /^4;(\d)/.exec(data);
      if (m) progress(m[1] !== '0');
      return true;
    });
  }
  term.onTitleChange((title: string) => on.title(title));
  w.term?.dispose();
  w.term = term;
  w.ser = ser;
  w.snapshot = screenSnapshot(term, ser);
  w.printed = true;
  w.fresh = undefined;
  return term;
}

/** The text on screen, leaving out rows above buffer row `from`. */
export function screenText(term: HeadlessTerminal, from = 0): string {
  const buf = term.buffer.active;
  const out: string[] = [];
  for (let y = Math.max(0, from - buf.viewportY); y < term.rows; y++) out.push(buf.getLine(buf.viewportY + y)?.translateToString(true) ?? '');
  return out.join('\n');
}

/** What a browser opening the terminal of a worker that isn't running sees. */
export function offlineBanner(info: WorkerInfo): string {
  const hint = info.kind === 'shell' ? ' Press R to restart it.' : info.sessionId ? ' Press R to resume the session.' : '';
  return `\x1b[2m${info.name} is not running.${hint}\x1b[0m\r\n`;
}
