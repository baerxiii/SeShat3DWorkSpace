# SeShat 3D Workspace

A private workshop planner based on the Three.js scene and orbit-control approach
used by KelownaInventory. Set room dimensions and colors; add, select, resize,
rotate, recolor, and drag storage objects, cabinets, tool chests, and machines. Dimensions and
positions are in inches, with X and Z measured from the center of the room.
Objects are simple visual blocks. Drag an object onto another to stack it;
it snaps to the highest supporting surface when nearly aligned. Objects cannot overlap, and a stacked
object must fit entirely on one support. Move items on top before moving,
resizing, rotating, or removing their support. The elevation field shows the
object's height above the floor; change it by dragging the object.
Select an object and use **Rotate 90°** to turn it immediately. Rotation is
blocked if the object would leave the room, overlap another item, or make a
stack unsupported. Other edits in the selected-object form still require
**Update object**.

Existing saved layouts load unchanged, including any overlapping objects created
before collision detection was added. Move or edit those objects to resolve
overlaps. Newly added objects appear in available floor space.

Each account can have multiple private workspaces. Sign in, choose **New workspace**
and a name, and select **Save workspace** to store it. Switch between saved
workspaces with the selector; switching or creating another workspace discards
unsaved changes only after confirmation. Create reusable item types with a name,
shape, dimensions, and color; they are private to your account and available
across your workspaces. Deleting a type does not delete objects already placed.
All items use simple block-based shapes.

## Workshop challenges

Select **Play challenges** to play a separate, signed-out game without changing
your workspaces. Move each colored item into its matching floor outline, within
6 inches of the displayed X and Z coordinates, and match the requested rotation.
Drag items or select one and enter its position; use **Rotate 90°** to turn it.
Items cannot overlap or leave the room. Finish before time runs out to unlock
the next challenge. After the first three levels, new challenges are generated
with different items and layouts. They require more rotations and offer less
time as you progress, down to a minimum of 75 seconds. Restarting or replaying
keeps the same layout. Each correctly placed item is worth 100 points, plus one
point per whole second remaining when you finish. Progress and scores last only
for the current page session.

Signed-out editing is an unsaved preview and is discarded when signing in.
Save conflicts from another device are reported rather
than silently overwriting its changes; reload the page to see the newer version.
Unsaved work is not retained when the page closes. Internet access is required
for the CDN libraries and cloud accounts.

## Setup

1. Create a **separate Supabase project** and enable email/password authentication.
   Configure the site URL, redirect URLs, and email confirmation settings for your
   deployment. Supabase service limits and email delivery restrictions apply.
2. For a new project, run `database/workspaces.sql` and then
   `database/multiple-workspaces.sql` in the SQL editor. For an existing project,
   back up your database and run only `database/multiple-workspaces.sql` before
   deploying this version. The migration copies each existing workspace into the
   new table and leaves the original table intact. Stop use of the old version
   during migration and deployment: later saves from the old version will not
   appear in the new tables. Row-level security restricts workspaces and item
   types to their owners.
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
