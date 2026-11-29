// Native stand-in for the web-only Turnstile widget (Turnstile.web.tsx). The waitlist form
// lives on the web landing page only, so native renders nothing.
import type { TurnstileProps } from './Turnstile.types';

export const TURNSTILE_SITE_KEY = '';

export function Turnstile(_props: TurnstileProps) {
  return null;
}
