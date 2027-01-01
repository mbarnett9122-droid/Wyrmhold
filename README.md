# Wyrmhold — Phase 1: Ashmark Highlands

An original 3D browser game foundation built with **Three.js `0.188.0`**, **Vite `8.4.6`**, ES modules, and **WebGL2**. Zero external 3D models or image downloads are required: all terrain, PBR textures, normal/roughness maps, sky shaders, particles, landmarks, and the **Ashmark Cinderwyrm** dragon are generated procedurally in real time.

## Setup & Local Run

Requires **Node.js 20.19+ / 22.12+** (or newer) for Vite 8 and a WebGL2-capable browser.

```bash
npm install
npm run dev
```

To build and preview the production bundle:

```bash
npm run build
npm run preview
```

Open the URL printed by Vite (default: `http://localhost:5173`).

## Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` / Arrow Keys | Move camera (Free Cam) or nudge orbit/zoom (Orbit Cam) |
| `Q` / `E` (or `Space` up) | Descend / Ascend |
| `Shift` | Sprint (faster free-flight movement) |
| Mouse Drag or `L` | Look around (click-drag fallback or Pointer-Lock toggle) |
| Mouse Wheel | Zoom in/out in Orbit mode |
| `C` | Toggle Orbit Camera vs Free-Flight Camera |
| `R` | Reset camera position |
| `1` – `5` | Dragon states: `1` Hover, `2` Cruise, `3` Roar, `4` Breath, `5` Flare |
| `P` | Pause / Resume day-night cycle |
| `H` | Expand / Collapse Controls Guide |
| **Touch** | Single-finger swipe to look around |
| **Gamepad API** | Left stick move, Right stick look, LT/RT down/up, LB/L3 sprint, `Y` cam toggle, `A` Roar, `B` Flare, `X` Breath, `Start` pause time |

## Project Structure

- `package.json`, `vite.config.js`, `index.html`, `README.md`
- `src/core/`: `gameLoop.js`, `input.js`, `settings.js`, `saveLoad.js`
- `src/render/`: `renderer.js`, `environment.js`, `materials.js`, `postProcessing.js`, `qualityTiers.js`
- `src/world/`: `noise.js`, `ashmarkRegion.js`, `dayNight.js`, `weather.js`
- `src/dragons/`: `cinderwyrm.js`, `dragonAnimator.js`
- `src/data/`: `breeds.json` (Phase 2-ready schema), `regions.json` (Phase 4-ready schema)
- `src/ui/`: `hud.js`
- `src/main.js`

## Phase 1 Testing Checklist

- [ ] App boots cleanly with WebGL2, fades out the loading screen, and displays the **Ashmark Cinderwyrm** hovering above the volcanic caldera.
- [ ] **Dragon Animation**: Verify smooth continuous figure-8 wing flaps with elbow/wrist lag, head tracking toward the camera, breathing ribcage expansion, and tail wave sway.
- [ ] **Dragon States (`1`–`5` or HUD pills)**: Test `Hover`, `Cruise` (figure-8 flight drift), `Roar` (jaw open, throat glow, slight camera shake), `Breath` (windup ember cone), and `Flare` (upright braking posture, extended legs).
- [ ] **Camera Modes (`C`)**: Verify Orbit drag/wheel zoom, Free-Cam `WASD`/`Q`/`E`/`Shift` flight, pointer-lock toggle (`L`), and terrain floor clearance.
- [ ] **World & Landmarks**: Fly over the 16 km² chunked Ashmark terrain; inspect **Cinder-Span Bridge** spanning the glowing lava rift, **Broken Ash-Gate** ruins, **Wyrmhold Citadel** with flickering beacon braziers, obsidian cliffs, and volcanic vents.
- [ ] **Day/Night Cycle**: Scrub the Time-of-Day slider from `00:00` to `24:00` and test Pause/Resume (`P`). Confirm sun/moon arc, sky gradient, twinkling stars at night, and PMREM reflections update smoothly.
- [ ] **Weather Modes**: Switch between `Clear`, `Fog`, `Ash Storm`, and `Rain`. Confirm GPU particles wrap seamlessly around the camera, wind sways dragon tail, fog/exposure shift, and rain gives stone/basalt a wet sheen.
- [ ] **Quality Tiers & Auto-DRS**: Switch `Low`, `Medium`, `High`, `Ultra` and toggle Auto-DRS. Verify FPS, shadow sharpness, bloom, SMAA, chunk count, and DRS resolution readout (capped at `3840 × 2160`).
- [ ] **Persistence**: Adjust FOV, quality, weather, or time, refresh the page, and confirm settings restore from `localStorage` (`wyrmhold.save`).

## Graphics upgrade

What changed and where to see it:

- **Ambient occlusion (GTAO)** darkens the creases where scales, rock, and ruins meet the ground. Enabled on High and Ultra.
- **Sharper textures.** Procedural textures render at 512 px on High and 1024 px on Ultra (previously 256 px). They're generated once at startup, so a texture-tier change takes effect after a reload.
- **Full anisotropic filtering.** Textures use the GPU's maximum (usually 16x, previously 4x). Normal maps, which previously had none, now get it too. Surfaces stay crisp at grazing angles.
- **Dragon materials.** Scales have a thin clearcoat lacquer for a wet, ember-lit sheen. Wing membranes have a sheen that glows at the edges when backlit.
- **Film grain.** Animated grain, weighted toward shadows, on Medium and above. Tune it per tier with `filmGrain` in `src/render/qualityTiers.js`.

Tuning: `textureScale`, `aoEnabled`, `aoSamples`, and `filmGrain` are per-tier in `src/render/qualityTiers.js`. If the browser console shows "Ambient occlusion unavailable", the installed three.js rejected the GTAO setup. The rest of the game still runs, and that message is the thing to report.

To compare, load the same spot on Low and on Ultra, then zoom in on the dragon's flank and the ground near the citadel.

## Shapes, lighting, and controls (Phase 1.3)

**Dragon shapes.** The Cinderwyrm is now built from continuous swept surfaces instead of stacked primitives. The torso, neck, head, horns, wings, legs, and tail each follow a smooth curve with elliptical cross-sections, so the silhouette has no boxes or cylinder seams. The rig names and pivots are unchanged, so the animator works as before.

**Lighting.** Tone mapping switched from ACES to Neutral, which keeps colours true. Exposure is higher, the sun and sky fill are stronger, and rain and ash storms no longer cut the light as hard. Haze is lighter, the vignette is softer, and the film grain is off by default, since it read as sandpaper on dark ground. The ash ground albedo has a colour gain so it reads as ash rather than black.

**Controls.**
- Orbit mode now flies the dragon. Left stick, WASD, or arrow keys turn and climb. W or the THRUST button adds speed. S or BRAKE slows down. The camera follows and still drags with a swipe or mouse.
- Cruise flies at about 18 m/s, and the other states hold station. Hover and Roar sit still, and Flare brakes.
- On touch devices an on-screen stick and THRUST/BRAKE buttons appear. They share the same input path as the keyboard.
- Gamepad sticks and keyboard still work as before.

Not yet in this pass: terrain shaping. The mountains are still the procedural ridges from Phase 1.
## Ready for Phase 2

`breeds.json`, `regions.json`, and `saveLoad.js` migration hooks are already versioned and structured so Phase 2 can add 14+ dragon breeds, flight physics/stamina, and active breath VFX without refactoring Phase 1 systems.
