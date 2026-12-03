# Button

One button style for everything that isn't a tile or card: 44px tall, `radius-md`, `button` type, with the `press` lip.

- **Default:** `bg-400` ground, `ink` text. Use it for secondary actions and HUD buttons (Tech tree, Stats, Pause).
- **Primary:** `brand` ground, `on-brand` text, `glow-brand`. Only one primary per view: the phase action in the dock, or the confirm action in a popup's action bar. The active speed step uses the primary look too.
- **Ghost:** dashed `line-100` outline, `ink-dim` text. Use it for a disabled or waiting phase ("Week running…").

Pressed: `pressed` lip and translateY(2px). Icon-only buttons (❚❚, ▶) need an `aria-label`.
