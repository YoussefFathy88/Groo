// The 20 ready-made avatars (decided 2026-10-10). Files: assets/avatars/*.svg, made by
// scripts/generate-avatars.mjs. The SVG text is bundled in avatarSvgs.ts so web and native
// render the same way with SvgXml. profiles.avatar stores the key ('' = default initial).
import { validAvatarKey } from '@/lib/profile';

import { AVATAR_SVGS } from './avatarSvgs';

export const AVATAR_KEYS: readonly string[] = Object.keys(AVATAR_SVGS);

/** SVG text for a key, or null when the key is empty or unknown. */
export function avatarSvg(key: string | null | undefined): string | null {
  const valid = validAvatarKey(key, AVATAR_KEYS);
  return valid ? (AVATAR_SVGS[valid] ?? null) : null;
}
