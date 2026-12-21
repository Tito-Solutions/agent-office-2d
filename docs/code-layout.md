# Code layout

Back to the [README](../README.md).

Where the code lives, and where a new feature's pieces go. The office used to grow by adding to the middle of a few big files: the server's message switch, the page's key handler, its frame loop and its store. Each of those is a registry now, and a feature is a folder of its own plus one line in each list it joins. If a change has you editing the middle of `main.ts`, `server.ts`, the store or `protocol.ts`, it probably belongs somewhere else.

There are three parts: `src/client` (the page, built by Vite, drawn on a `<canvas>`), `src/server` (Node) and `src/shared` (types and pure code both use, with no Node imports).

## Client

### `main.ts` and the context

`src/client/main.ts` is the install list: it makes the canvas, the camera and you, calls each part's `install…(ctx, …)` in turn, and boots. The order is the order everything registers in (messages, keys, ticks, store topics), and it's kept on purpose, so a new feature's line goes at the end of its group unless it has to come before something.

Every part gets `ctx`: the `Ctx` type in `core/context.ts`, built by `createCtx` in `core/ctx.ts`. It has the canvas, the camera, you (`player`, a `Walker`), the floor's plan, the socket (`net`), sound, settings, the hint bar, the confetti (`fx`), and the registries. A feature imports `Ctx` as a type and never imports `main.ts` (a test checks). When a part needs another one, it says which: a small `deps` object of callbacks that `main.ts` passes in (`BoardsDeps` in `features/boards/index.ts`), or a `Pick` of `Parts` (`core/parts.ts`, every part `main.ts` makes, by name). Parts are only read when something happens, never while installing, so a part can reach one installed after it.

### The registries

They're in `core/registry.ts`, and each is a field of `ctx`. Every registration hands back an `Off` that takes it out again.

| Registry | What it's for |
| --- | --- |
| `ctx.messages` | Server messages. `on(type, fn)` runs `fn` once the store has applied the message (`'before'` as a third argument: before it has); `onAny(fn)` runs on every message. |
| `ctx.keys` | Key presses. `add(stage, fn)` for the stages before the office's own keys (`guard`, `activity`, `emote`), and `bind({ code, when, run })` for a key of the office's own. |
| `ctx.ticks` | What runs each frame. `add(phase, fn)`, where the phases run in `TICK_PHASES` order: `pre`, `steer`, `vehicles`, `move`, `moved`, `play`, `me`, `others`, `world`, `env`, `aim`, `hud`, `render`. Within a phase, ticks run in install order. The office uses `move` (you walk), `me` (the camera, where you are, what you hear), `others` (everyone else), `world` (the confetti), `hud` (the hint bar) and `render` (drawing). |
| `ctx.interactions` | What each kind of thing you can use does: `define(kind, { reach, hint, use })`, once per kind. `reach` is how close (meters) you have to be. |
| `ctx.windowOpened` | What lets go when a window opens (the emote wheel). |

`tests/client-registry.test.ts` pins how each one orders and dispatches. The registries the 3D office used for what took over the controls (`Activities`, `View`, `Usables`) are still in `registry.ts`, tested and unused.

### Folders

- **`features/<name>/`** is the home of a feature. `index.ts` has its `install<Name>(ctx, deps)`, and beside it is whatever it needs: `logic.ts` (what it works out, with no page), `sound.ts` (its sound recipes), `ui.ts` and `ui.css` (its window). `features/workers/` is the one without an `index.ts`: its install functions are in `actions.ts` (what you do at a desk) and `views.ts` (what follows the workers). `tests/client-structure.test.ts` checks `main.ts` calls every feature's install function once.
- **`core/`** is the office's own parts that aren't a feature: the floor's plan (`plan.ts`: the room, the desks, what's in the way and what there is to use, from `shared/layout.ts`), you (`player.ts`: stepping with the keys; `features/walking/` puts you where you click in a blink, on the nearest clear spot of `shared/nav.ts`'s grid), the camera (`camera.ts`), the frame loop (`loop.ts`), drawing the floor (`render.ts`, with the pieces in `core/draw/`: the room, the people and the workers, text, the confetti), what you're near (`interact.ts`), the hint bar (`hintbar.ts`, with the pieces every hint is made of in `hint.ts`), floors and the elevator (`travel.ts`), arriving (`arrival.ts`), where you are (`place.ts`), and the kinds of thing you can use (`types.ts`).
- **`input/`** is the keyboard (`keyboard.ts`, which walks you and hands every other press to `ctx.keys`), the mouse and fingers on the floor (`pointer.ts`: clicking to go somewhere or use something, the wheel and pinching to zoom), and windows and the office taking turns with the keys (`focus.ts`).
- **`state/`** is the store. `store.ts` declares the core fields (who you are, the people, the floors, and the floor you're on with its workers, screens, boards and queue), and `core.ts` keeps them up to date. Everything else is a slice in `state/slices/`: a module that adds its fields and topics to `Store` and `Topics` (`declare module '../store'`), sets where they start (`init`), and says what it takes in from each server message (`on`) and from each floor you arrive on (`enter`). Slices run in the order of `SLICES` in `state/slices/index.ts`, which is the order their topics fire in, so a new one goes at the end. Features follow a topic with `store.on('<topic>', fn)`. What the browser remembers between visits is `persist.ts`.
- **`ui/`** is the app shell: the HUD, the menu and the windows (settings, the palette, terminals, changes, the queue, the character select, and the GitHub windows in `ui/github/`). Each module imports its own stylesheet (`import './palette.css'`), as a feature's `ui.ts` does (`import './ui.css'`).
- **`sound/`** is the office's sound. `OfficeSound` (`sound/index.ts`, the `ctx.sound` every part uses) is a facade over `AudioCore` (`sound/core.ts`: the audio context, its buses, where your ears are) and the recipes, each in a file of its own, here (`steps.ts`, `typing.ts`) or in its feature's folder (`features/gong/sound.ts`).
- **`shared/`** (`src/client/shared/`) is what the office and the phone view at `/lite` both use: the tab title and hiring. The phone view loads nothing from `core/`, `features/` or `input/`; `tests/client-structure.test.ts` follows `lite.ts`'s imports to check.

### Drawing

The floor is drawn every frame by `core/render.ts`, through the `Camera` (`core/camera.ts`), which turns meters into pixels: the room (`core/draw/room.ts`, everything where `shared/layout.ts` has it), then the workers at their seats and the people (`core/draw/people.ts`), then the confetti (`core/draw/effects.ts`). The room is the exception: `core/draw/layer.ts` (`RoomLayer`) draws it into an offscreen canvas and copies that each frame, drawing it again only when its key changes (the camera, the window, the floor's colors, the desk signs, the bean bags, the elevator doors, the boards' counts, the meeting room's and the whiteboard's signs). So nothing in `room.ts` may move by itself: what it shows has to be in `RoomState` and in that key. Everything else is drawn every frame, and nothing else is kept between frames but what the store knows and a few numbers (where each person is easing to, when a worker last cheered). Something new on the floor is a rectangle or a disc in `room.ts`, drawn from a constant in `shared/layout.ts`, so the server and the walkable grid know it too.

### Stylesheets

`style.css` is the office's sheet. It pulls in `styles/base.css` (the colors, the reset, panels, buttons and the window frame, which the phone view's `lite.css` loads too), `styles/hud.css` and `styles/loading.css`. Every other sheet sits next to its module and comes in with it. A module's sheet loads in no fixed order against `base.css`, so a module rule that overrides a base rule of the same specificity has to be more specific, or live at the end of `base.css` with the others there.

## Server

- **`server.ts`** is the composition root: `startServer` builds the office's context a stage at a time, starts the hook server, opens the floors, and hands the context to the HTTP handler and the WebSocket.
- **`office/`** is that context (`Ctx` in `office/context.ts`: the building-wide services, sending to browsers, the floors, the people in the office, going between floors, and the checks before something happens) and the pieces that make it.
- **`ws/`** takes the sockets. Each domain's messages are handled in `ws/handlers/<domain>.ts`, a map from message type to handler that `satisfies HandlerMap<ItsClientMsg>`, and `ws/handlers/index.ts` puts them all in one `HandlerMap<ClientMsg>`: a message type with no handler, or a handler for a type that doesn't exist, fails the typecheck. The same file lists the features that keep something per person on a floor (`features`: what each lets go of when someone is `leaving` a floor, and once their socket has `closed`) and the pieces of what someone arriving on a floor is sent (`views`, one for each field of `FloorView`, put together by `office/views.ts`).
- **`http/`** answers HTTP from a route table. Each file in `http/routes/` exports its routes, and `http/routes/index.ts` lists them in the order they're tried. Every route says its `auth` (`public`, or `session` for a signed-in browser), and the `Route` type won't let you leave it out.
- **`hooks/`** is the loopback-only hook server the workers call: their agents' hook events (`/hooks/<provider>`), the board agents' queue (`/office/queue`) and `office-workers` (`/office/workers`).
- **`workers/`** is the worker manager (`WorkerManager` in `workers/manager.ts`) and its pieces: worktrees, pull requests, tasks, terminals, ACP workers, and saving to `workers.json`. `src/server/workers.ts` re-exports it for the modules that imported it from there.
- **`providers/`** holds one adapter per agent CLI (see [Adding an agent provider](#adding-an-agent-provider)).
- **`tunnel/`** is `agent-office tunnel`, the one part that runs on someone's own computer instead of the office's: it asks the office for the workers' web servers (`/api/services`, in `http/routes/services.ts`) and listens on each one's port there. It imports nothing from the office but what the two say to each other (`tunnel/wire.ts`) and the cookie's name.

The rest of `src/server/` is a module per service or per thing a floor keeps (`queue.ts`, `meetings.ts`, `whiteboard.ts`), made by the office or by each `Floor` (`floor.ts`). A few of them (`dog.ts`, `jukebox.ts`, `cabinet.ts`, `court.ts`, `garage.ts`, `jail.ts`, `decor.ts`, `maps.ts`, `theme.ts`, `sky.ts`) keep state the 2D office no longer shows; they stay so the protocol, and older clients, keep working.

## Shared

- **`protocol.ts`** is the wire protocol. It puts the domain files in `protocol/<domain>.ts` back together (`export *`) and makes the `ClientMsg` and `ServerMsg` unions every frame is one of. Keep `import type` between domain files: some name each other's types (`floors.ts` and `presence.ts` do), which only type imports can do without a cycle at run time.
- **`providers.ts`** is the provider table: every agent a worker can run, and what the office knows about each.
- **`layout.ts`** is the floor: every desk, board, wall, door and window in meters, which the client draws and walks and the server validates. **`nav.ts`** is the half-meter grid of what's in the way, and the way round it.

The rest is data and pure code both sides use: the floor's maps (`shared/maps/`), the sun, the garage and so on, which the server still keeps.

## Adding a feature

A new feature adds files of its own and one line in each list it joins. For something on the floor that everyone there sees and uses, that's:

1. **Its messages** in a protocol domain file (`src/shared/protocol/toys.ts`, say). A new domain file also goes in `protocol.ts`: its `import type`, its `export *` and its members of the unions.
2. **A server handler file**, `src/server/ws/handlers/<name>.ts`, and its line in `handlers` in `ws/handlers/index.ts`. If it keeps something per person, its `FeatureHooks` go in `features` there; if people arriving on a floor need its state, that's a field of `FloorView` (`protocol/floors.ts`) and its piece in `views`. What a floor keeps is a module of its own in `src/server/`, which `Floor` makes.
3. **A state slice**, `src/client/state/slices/<name>.ts`, and its line at the end of `SLICES` in `state/slices/index.ts`.
4. **`src/client/features/<name>/`** with its `install<Name>(ctx, deps)`, and its line in `main.ts`. If another part needs what it returns, a line in `Parts` (`core/parts.ts`) too.
5. **What you can use.** The file that calls `ctx.interactions.define('<kind>', …)` also adds the kind, by augmenting `InteractKinds` in `core/types.ts` (`declare module '../../core/types'`); `tests/client-registry.test.ts` checks every kind is defined once, in the file that adds it. Where it stands on the floor is an entry in `usables` in `buildPlan` (`core/plan.ts`), from a constant in `shared/layout.ts`, and how it looks is a few lines in `core/draw/room.ts`.
6. **A help row** in `HELP_ROWS` in `src/client/ui/help.ts`.
7. **A sound recipe** in its `sound.ts` (a function or class that takes the `AudioCore`), and the method on `OfficeSound` that plays it.
8. **Its CSS** next to its ui module, imported from there.

Its HTTP routes, if it has any, go in `http/routes/`, and its tests in `tests/`.

## Adding an agent provider

One adapter file in `src/server/providers/`, one entry in `PROVIDERS` in `src/server/providers/index.ts`, and one row in `src/shared/providers.ts` (its id in `AGENT_PROVIDERS`, its entry in `PROVIDER_META`). The typecheck fails until all three are there. Its row says which models and efforts it takes and how the hire dialog asks for them; one whose CLI lists its models gets a lister in `src/server/models.ts` too. What reads them, and the one place that still names providers one by one, are in [Provider seams](dsh-acp-integration.md#provider-seams).

## The size guard

`tests/size.test.ts` holds every `.ts` and `.css` file under `src/` to 600 lines. It asks `git ls-files` for them (tracked, and new ones that aren't ignored) rather than walking the folder, so a worktree checked out inside the repo can't trip it. The files that were longer when it came in are listed in `CEILINGS`, each with the length it had then: they may shrink, but never grow past it. Once one is down to 600 lines or fewer, or gone, the test fails until you take it off the list, so the list only gets shorter.

When it fails, split the file along the registries: a feature's code goes in its folder, a message handler in its domain's file, a tick or a key in the feature it's for, and what the page keeps of it in its own slice. Raising a ceiling, or adding a file to the list, only hands the problem to the next person, so the honest way to make room is to split the file. When you shrink a listed file, lower its ceiling to its new length in the same change, so it can't grow back.
