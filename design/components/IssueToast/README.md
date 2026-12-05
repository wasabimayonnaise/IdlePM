# IssueToast

A short result notice after an issue is resolved, shown under the clock HUD (above the dock on phone).

- **Badge:** names the choice and the outcome: "RISKY · SUCCESS ✓", "RISKY · FAILED ✗" or "SAFE" (✓ and ✗ are SVG icons; the fonts lack them).
- **Text:** one line only: the Job and a short result. The full sentence is its tooltip (hover and focus). It never covers the route line or the station badges.
- **OK button:** dismisses it.

Colored by the outcome, not the choice:

| Outcome | Ground | Ring and badge |
| --- | --- | --- |
| Risky, success | `success-deep` | `success` |
| Risky, failed | `warn-deep` | `warn` |
| Safe | `bg-100` | `brand` |

Badge text is `on-brand`; toast text is `ink` (13.6:1 on `success-deep`, 14.3:1 on `warn-deep`). The issue choice itself is a PopupFrame with Safe and Risky choice cards, never a toast.
