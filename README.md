# ryanhelms (Rulebook Hub)

Canonical Rulebook hub for universal cross-harness engineering standards, packs, and executable policies.

## Packs

- **`base`** — Baseline shared rules for any repository (1 local rules)

## Rules Catalog

| Rule | Mode | Paths | Policy | Description |
| :--- | :--- | :--- | :--- | :--- |
| `rules/global/core.md` | `always` | — | — | Shared baseline engineering invariants across repositories |

## Subscribe from a Project or Globally

```bash
rulebook hub subscribe --hub ryanhelms --packs base
rulebook hub subscribe --global --hub ryanhelms --packs base
```
