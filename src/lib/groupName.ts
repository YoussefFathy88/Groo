export const GROUP_NAME_MAX = 40;

/** A group name as saved: spaces collapsed and trimmed. Null when empty or longer than 40 characters. */
export function cleanGroupName(raw: string): string | null {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name.length === 0 || [...name].length > GROUP_NAME_MAX) return null;
  return name;
}
