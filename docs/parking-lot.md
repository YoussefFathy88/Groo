# Parking Lot

Ideas outside the current milestone (M1). Not planned, not promised.
Format: `- <date> <idea> (source, suggested milestone)`

- 2026-10-09 Advanced personal stats: filters, compare habits and periods over months/years (Joee, M2)
- 2026-10-09 Global leaderboard across all users on fixed categories (Joee, M3 with verified habits)
- Profile photo uploads, next milestone (Joee, 2026-10-10; M1 uses an avatar set with hijab/hair/skin options). Would use Supabase Storage (1 GB free, separate from the 500 MB database).
- 2026-11-26 Groo MCP server: let people log and check their habits from Claude or ChatGPT (Joee, right after the first launch)
- 2026-11-29 Email fallback to Gmail: when Brevo's free daily limit (300) is reached or Brevo fails, send reset/waitlist emails through Gmail directly (SMTP port 465; hosted functions block 25/587), and the screen tells the person "check your Spam folder". Gmail limit ~500/day; needs a Google app password stored only as a server secret (it opens the whole inbox, so weigh a separate Gmail account for it). (Joee, after launch; goes through the feature gate)
- 2026-12-01 Encouragement epic (replaces nudge): send a friend a short message, a ready Egyptian phrase or an emoji to push them, instead of the removed "nudge". Discuss the design with Joee first (free text vs picks, abuse, notifications). (Joee, later)
- 2026-12-02 Many categories feel busy: with lots of categories, showing all of them (chips / sections) can look confusing. Joee will think about it in production and send feedback; ideas then (e.g. fewer chips, collapse, search). (Joee, after live use of #41)
