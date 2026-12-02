# SeShat 3D Workspace

A private workshop planner based on the Three.js scene and orbit-control approach
used by KelownaInventory. Set room dimensions and colors; add, select, resize,
rotate, recolor, and drag storage boxes, shelves, and benches. Dimensions and
positions are in inches, with X and Z measured from the center of the room.
Objects are simple visual blocks, not detailed models or a collision simulation.

Each account has one private workspace. Sign in, make changes, and select **Save
workspace** to store them. Signed-out editing is an unsaved preview and is
discarded when signing in. Save conflicts from another device are reported rather
than silently overwriting its changes; reload the page to see the newer version.
Unsaved work is not retained when the page closes. Internet access is required
for the CDN libraries and cloud accounts.

## Setup

1. Create a **separate Supabase project** and enable email/password authentication.
   Configure the site URL, redirect URLs, and email confirmation settings for your
   deployment. Supabase service limits and email delivery restrictions apply.
2. Run `database/workspaces.sql` (creates the `SeShat3dWorkSpace` table) in the project's SQL editor. Row-level security
   restricts each account to its own workspace.
3. Set `supabaseUrl` and `supabaseKey` in `config.js` to the project URL and its
   **publishable or anon key**. These values are public in the browser. Never use
   a secret or service-role key.
4. Serve the repository over HTTP, for example `python3 -m http.server 8000`,
   then visit `http://localhost:8000`. Configure and deploy the static files to
   your host when ready.

Sign-up may require email confirmation before the user can sign in. The existing
KelownaInventory database is not used or modified.

## Tests

Run `node --test tests/*.test.js`.
