# SeShat3DWorkSpace
A personal 3D workspace visualizer. Each user registers an account, defines the dimensions of their own
storage area or workspace (width × depth × height, in cm/in/ft/m), and places boxes/items inside it,
viewed in an interactive 3D scene (inspired by KelownaInventory).

## Run
    npm start        # http://localhost:3000 (PORT, DATA_FILE env vars supported)
    npm test

Passwords are hashed with scrypt; sessions use HttpOnly cookies; data is stored per user in `data/db.json`.
The 3D view loads three.js from a CDN. Double-click an item in the 3D view to select it for editing.
