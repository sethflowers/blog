// The Character Creator inside another game: the whole designer, over the game, in its own frame (so its
// panels, styles and 3D studio can't clash with the game's), handing the person back when you're done.
//
//   import { openCreator } from '/experiments/character-creator/js/embed.js';
//   const got = await openCreator({ spec, note: 'Make your detective' });   // or { code }, or nothing (a random person)
//   if (got){ got.spec; got.code; got.name; got.thumb }                   // null if they cancelled
//
// Options: spec (a character to change), code (a code or seed number), name (for a new person), note
// (a line shown when it opens), tab (which tab to open on). It's on screens only (no VR inside a game).
// Characters saved with 💾 in it are the same "My characters" as the Character Creator page's.
// The game should stop drawing its own scene while it's open (onOpen / onClose), to save the device's
// memory and battery: two 3D views at once is a lot for a tablet.
let open = null;
export function openCreator(opts = {}){
  if (open) return open.promise;
  const frame = document.createElement('iframe');
  frame.src = '/experiments/character-creator/?embed=1';
  frame.title = 'Character Creator';
  frame.allow = 'camera';
  frame.id = 'cc-frame';
  Object.assign(frame.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', border: '0', zIndex: '1000', background: '#16181d' });
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  const onMsg = (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data) return;
    const m = e.data;
    if (m.type === 'cc-ready') frame.contentWindow.postMessage({ type: 'cc-open', spec: opts.spec || null, code: opts.code || null, name: opts.name || '', note: opts.note || '', tab: opts.tab || null }, location.origin);
    else if (m.type === 'cc-done') finish({ spec: m.spec, code: m.code, name: m.name, thumb: m.thumb });
    else if (m.type === 'cc-cancel') finish(null);
  };
  function finish(v){
    removeEventListener('message', onMsg);
    frame.remove(); open = null;
    if (opts.onClose) opts.onClose();
    resolve(v);
  }
  addEventListener('message', onMsg);
  document.body.appendChild(frame);
  if (opts.onOpen) opts.onOpen();
  open = { promise, frame, finish };
  return promise;
}
// (for tests) the frame while it's open
export const creatorFrame = () => (open ? open.frame : null);
