export type GoogleButtonProps = {
  /** Told whether a button the person can press is on the page. */
  onUsable?: (usable: boolean) => void;
};

/** "Continue with Google" is web only for now (see GoogleButton.web.tsx). */
export function GoogleButton(_props: GoogleButtonProps): null {
  return null;
}
