# IssueToast

A short result notice after an issue is resolved, shown under the clock HUD (above the dock on phone).

- **Badge:** names the choice and the outcome ("RISKY ✗", "RISKY ✓", "SAFE").
- **Text:** one sentence with the effect.
- **OK button:** dismisses it.

`warn` ring on `warn-deep`. The issue choice itself is a PopupFrame with Safe and Risky choice cards, never a toast.
