# Admin Credentials & Multi-Admin Access Guide

## Where Admin Credentials Live
- **Repository policy**: Plaintext passwords are **never** stored in this public repository.
- **Database table**: Staff accounts and their `PBKDF2-SHA256` (100,000 iterations) hashes are stored in the Cloudflare D1 `users` table (`horse-registry`), paired with granular roles and overrides in `rbac_custom_roles` and `rbac_user_overrides` (`migrations/0128_granular_rbac.sql`).
- **CLI generator**: `tools/make_admin.py` generates a `PBKDF2-SHA256` SQL `INSERT` statement for creating a new Super Admin or staff user from the command line.

## Managing Staff, Roles & Passwords in the Visual Admin Studio
Once signed in at **`/admin`** as a `super_admin`:
1. Open the **Admins & RBAC (Violet Zone)** tab.
2. **Add Staff / Admin**: Click `+ Add Admin / Staff Member` to create a new account with email, password (≥12 characters), and role template.
3. **Reset Passwords**: Select any staff member and enter a new ≥12-character password directly in the inspector.
4. **Granular Per-User Overrides**: Toggle any of the 27 capabilities (`horse.create`, `horse.edit`, `horse.archive`, `person.create`, `person.edit`, `person.verify`, `pedigree.edit`, `claim.review`, `change.review`, `user.manage`, `role.manage`, etc.) between **Role (Inherit)**, **+Allow**, and **−Deny**.
5. **Custom Roles**: Switch to the **Custom Roles** sub-tab to create, edit, or delete custom role templates.
6. **Instant Role Preview**: Use the top-bar **👁 Preview as User** selector to test-drive the entire Visual Studio as any lower-privilege staff role without signing out.

## Production Deployment (`asb-ir`)
- Unified production Worker config: `wrangler.asb-ir.jsonc`
- Live URL: `https://asb-ir.rogerfires10.workers.dev`
- Build & deploy command:
  ```bash
  npm run build
  npx wrangler deploy -c wrangler.asb-ir.jsonc
  ```
