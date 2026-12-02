# SeShat 3D Workspace

An initial personal inventory visualizer using the same Supabase accounts as
SeShat Hub. Each account owns its workspaces; an owner can create a view-only
link that works without signing in. Creating another link invalidates the old
one, and **Revoke link** disables it. Anyone with a link can see all part names,
identifiers, positions and dimensions in that workspace, and can pass the link
to others.

## Setup

The app is **not ready to use** until its database migration and hosting are
configured. In the existing SeShat Hub Supabase project, review and apply
`supabase/migrations/20261201000000_workspaces.sql` once. It creates separate
workspace tables and owner-only row-level security; it does not migrate or
modify KelownaInventory data. Confirm with two different accounts that each
can access only its own workspaces, and confirm an anonymous share link cannot
write, before using it for private information.

Publish the repository as a static HTTPS site. The Hub's existing account
credentials work because the app uses the same Supabase project; on a different
origin, users may need to sign in again. Account confirmation redirects must
be permitted in the Supabase Auth URL configuration. Supabase, Three.js and
OrbitControls are loaded from CDNs, so internet access is required.

## Using the initial version

Create a workspace, set its width, depth and height (12–1200 inches each), add
boxes with identifiers, part names, dimensions and coordinates, and save
changes. Use 2D or 3D view, search the part legend, and select a box to edit it.
Resizing is rejected if a box would fall outside the new dimensions.
Stacked boxes need at least 50% support. Saves reject conflicting changes from
another browser instead of silently overwriting them.

This is an initial implementation, not a full copy of KelownaInventory.
Drag-to-move, auto-stack, import/export, the
technician log, and device-name logging are not implemented.

Run the local placement checks with `node --test tests/boxes.test.js`.
