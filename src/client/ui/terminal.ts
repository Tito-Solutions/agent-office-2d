// A worker's terminal window, loaded the first time one opens: the terminal (xterm) is the biggest
// part of the page, and plenty of visits never open one. The window itself is terminal-window.ts.
import type { Net } from '../net';
import type { ServerMsg } from '../../shared/protocol';
import { toast } from './dom';
import type { TerminalFind, TerminalOptions } from './terminal-window';

export type { TerminalFind, TerminalOptions } from './terminal-window';

type TerminalWindow = typeof import('./terminal-window');

let loaded: TerminalWindow | null = null;
let loading: Promise<TerminalWindow> | null = null;
/** The worker whose terminal is opening while the window's code is still on its way. */
let opening: string | null = null;

function load(): Promise<TerminalWindow> {
  loading ??= import('./terminal-window').then(
    (m) => (loaded = m),
    (err: unknown) => {
      // Try again next time (the office restarted on a new version, say, or the connection dropped).
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** Main feeds every server message through here so open terminals can pick theirs. */
export function routeTerminalMessage(msg: ServerMsg) {
  loaded?.routeTerminalMessage(msg);
}

/** The worker whose terminal is open (or opening), if any. */
export function openTerminalFor(): string | null {
  return loaded?.openTerminalFor() ?? opening;
}

export function openTerminal(net: Net, workerId: string, onChanges?: () => void, find?: TerminalFind, opts: TerminalOptions = {}) {
  if (loaded) return loaded.openTerminal(net, workerId, onChanges, find, opts);
  opening = workerId;
  load().then(
    (m) => {
      // Something else was opened, or this was closed, while it loaded.
      if (opening !== workerId) return;
      opening = null;
      m.openTerminal(net, workerId, onChanges, find, opts);
    },
    () => {
      if (opening === workerId) opening = null;
      toast("Couldn't load the terminal: check the connection and try again", 'error');
    },
  );
}
