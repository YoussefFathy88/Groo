import { useEffect, useRef, useState } from 'react';

const POP_MS = 900;

/**
 * The id of the task that was just added, for its small pop. Cleared after the pop, so folding
 * and unfolding a section later never replays it.
 */
export function usePop(): [string | null, (id: string) => void] {
  const [id, setId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pop = (next: string) => {
    clearTimeout(timer.current);
    setId(next);
    timer.current = setTimeout(() => setId(null), POP_MS);
  };
  return [id, pop];
}
