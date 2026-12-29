# Armaghan bin Zahid, game developer portfolio

A road trip across a 3D map of Pakistan. Scrolling drives a truck from Karachi to the mountains, with a stop for each game, while the day turns to night.

It is plain HTML, CSS and JavaScript with no build step or libraries. Serve the folder (`python -m http.server`) and open it.

- `index.html`: all the text. Each `.stop` section is one stop on the road.
- `css/style.css`: the cards, menu and stop line.
- `js/world.js`: the 3D renderer. `STOPS` sets where the truck waits and where the camera sits; `DAY` sets the light at each stop. Both need one entry per `.stop`, in order.
- `js/world-data.js`: the map model, exported from the Idle Dhabba Blender file (gzipped, base64). It is generated, so don't edit it by hand.
- `js/main.js`: video clips, pause button, stop line, trailer, copy email and the horn.

Browsers without WebGL2 get a still picture of the map instead. Visitors who ask their system for less motion start with the animation paused.

When you change a CSS or JS file, raise its `?v=` number in `index.html`. Otherwise returning visitors get the old file with the new page for up to ten minutes.
