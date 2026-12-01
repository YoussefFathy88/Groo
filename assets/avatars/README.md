# Groo avatars

24 ready-made avatars `a01` to `a24` (boys and girls, hijab, curly hair, beards, mixed skin tones).
`a21` to `a24` (added 2026-12-01) wear a backwards baseball cap (snapback opening, strap and buckle at the front,
brim behind the head): Avataaars has no cap, so the cap is drawn by us
on top of the Avataaars avatar (`drawCap` in the generator script, same flat style).

- Design: "Avataaars" by Pablo Stanley (free for personal and commercial use).
- Generated with DiceBear (`@dicebear/core`, `@dicebear/collection`, MIT licence) by
  `scripts/generate-avatars.mjs`. DiceBear is a dev-time tool only: it is not an app dependency.
- The app reads `src/data/avatarSvgs.ts` (the same SVGs as text, generated together with these files).
- Keys are stored in `profiles.avatar`. Never rename a key once users have picked it.
