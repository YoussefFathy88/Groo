# Groo avatars

20 ready-made avatars `a01` to `a20` (boys and girls, hijab, curly hair, beards, mixed skin tones).

- Design: "Avataaars" by Pablo Stanley (free for personal and commercial use).
- Generated with DiceBear (`@dicebear/core`, `@dicebear/collection`, MIT licence) by
  `scripts/generate-avatars.mjs`. DiceBear is a dev-time tool only: it is not an app dependency.
- The app reads `src/data/avatarSvgs.ts` (the same SVGs as text, generated together with these files).
- Keys are stored in `profiles.avatar`. Never rename a key once users have picked it.
