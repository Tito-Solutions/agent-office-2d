// The rows of the controls help (openHelp in hud.ts), in the order it shows them: a key or an emoji, and
// what it does. A new control is a new row here.

import { IS_MAC } from './termkeys';

export const HELP_ROWS: readonly (readonly [string, string])[] = [
  ['W A S D', 'Walk (the arrow keys too; hold Shift to run)'],
  ['Click', 'Be at the spot you clicked in a blink, or beside what you clicked (a desk, a board, the elevator…), using it. On a phone, tap'],
  ['Wheel / + −', 'Zoom in on where you are, or out until the whole floor fits (pinch on a phone)'],
  ['E', 'Use what you’re next to (it’s named at the bottom of the screen): hire a worker, open its terminal, read a board, call a meeting in the meeting room, draw on the whiteboard, read the docs at the bookshelf, bang the gong, ride the elevator'],
  ['👥', 'Click someone under "In the office" to be next to them in a blink (on another floor, you go there first). The line under their name says what they have open or where they are'],
  ['🛗', 'Every project is a floor: walk into the elevator on the north wall and press E (or click the project name, top left) to go to another one or add a project'],
  ['🤖', 'An agent stands by the issues board, the PR board and the task queue. Press E at one and type what you want: it runs as an agent that knows that board. O there opens its terminal; Hide, ✕ or Esc closes the terminal without sending it home; X sends it home'],
  ['📝', 'The whiteboard between the desks and the lounge: press E to draw on it with everyone on your floor, live. What you draw stays up on the board'],
  ['🎉', 'Whenever a pull request merges, the gong next to the elevator rings, confetti rains down over the floor and every worker jumps for joy. Walk up to the gong and press E to bang it yourself'],
  ['N', "Next worker that needs you: go to whoever needs input (they pulse red at their desk, and a banner up top says what each is asking), then whoever is done and nobody's looked at, longest-waiting first, and again for the next one"],
  ['P', 'Prompt: give a task to a new or existing worker at the desk you’re at'],
  ['🎬', 'Hire for a job: the hire dialog has a Role — Scriptwriter, Researcher, Lead Editor, Colorist, Thumbnail Designer, QA Reviewer and the rest of the studio, from the idea to the comments under the upload. The worker is told what that role does ahead of your task, and wears it at its desk and in the workers list. Leave it on No role and it is told nothing but the task, as the office always hired'],
  ['C', 'Changes: what the worker at this desk changed — files and diff, commit, discard, open a PR'],
  ['B', 'Open a shared shell (dev servers, git, tests) at an empty desk'],
  ['R', 'Resume a sleeping worker'],
  ['X', 'Send a worker home (frees the desk)'],
  ['L', 'Hang a big sign over the desk you’re at ("Operations", "Code cleanup"), or change or take down the one there'],
  ['🚧', 'Room to grow: E at the sign on the north wall past the gong knocks through into a back office with 2 more desks, and again for 2 more. The same sign walls a row back up'],
  ['O', 'Open a pull request for a worker on its own branch, or see the one it has'],
  ['T', 'Chat'],
  ['G / 1–6', 'Emote: hold G, point at one and let go (or tap G and click one), or press 1–6: wave, thumbs up, clap, dance, point, facepalm. Everyone on your floor sees it over your head'],
  ['/', 'Search the chat and every terminal on your floor, back to before the office last restarted'],
  [IS_MAC ? '⌘K' : 'Ctrl+K', 'Command palette: type a few letters to find a worker, issue, PR, service, board, teammate or action. Enter opens it, Shift+Enter puts you beside it first'],
  ['V', 'Join voice. In voice, hold V to talk (push to talk): you’re muted once you let go. Leave voice from the ☰ menu'],
  ['M', 'Mute or unmute your mic in voice. ⚙️ Settings can have you join muted, for push to talk'],
  ['Ctrl+Space', 'Dictate: in a worker’s terminal or a prompt box, hold Ctrl+Space (or the 🎤) and talk, and what you said is typed in when you let go, for you to read over and send. A quick tap leaves it listening until you tap again. The browser does the listening (Chrome, Edge and Safari can), so there’s nothing to install'],
  ['Tab', 'The ☰ menu, top right: every window, and what shows on screen. Pin what you use most to the top bar'],
  ['Esc', 'Close any window and get back to the office'],
  ['Ctrl + [', 'Send Esc to a terminal instead, to close a menu like Claude’s /skills or interrupt Claude. ⎋ Esc in the terminal’s header does the same'],
  ['📱', 'On a phone, the ☰ menu’s Phone view (/lite) lists the workers and their terminals without the floor'],
];
