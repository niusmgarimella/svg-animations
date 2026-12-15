# Final regression report

**Phase 9 · 13 December 2026 · Pass for the tested scope**

## Executive summary

The project suite, independent motion and integration suites, and MCP suite passed. Walking V09, Running V01, Sprinting V01, and Jumping V01 produced exact matches for all 2,733 approved baseline frames. All eight transition presets passed. The Studio and standalone export produced identical numerical states and Canvas images at 27 matching seek times. Headless Chrome ran with network access disabled for the test pages and recorded zero HTTP(S) requests and zero page errors.

One critical runtime regression was reproduced and corrected. A greeting could select a front view while an independent side-view walking pose was still held. During a legacy interaction pose, the renderer now receives that pose's compatible rig. The handoff transfers any active local elevation to the existing visual transform once. No known critical or high-priority blockers remain in the tested scope. Full-speed visual review and device audio remain subject to the checks below.

- [60-second regression story](../stories/final-regression-demo.json)
- [Offline standalone HTML](../exports/final-regression-demo.html)
- [Root showcase and Animation Studio](../index.html#studio)

## Environment and execution

Apple M1 Pro, 10 logical CPUs, 16 GiB RAM, arm64 macOS 26.7.3 (25G342). Node.js 26.14.0, npm 11.21.3, Chrome 138.0.7204.158 in headless mode. Test-generated files and browser profiles were isolated in temporary directories. The showcase contains the new demo and current runtime. Earlier standalone HTML files still contain the runtime embedded when they were exported.

| Suite | Baseline | Final | Final wall time |
| --- | --- | --- | ---: |
| `npm test` | 22/22 named regression groups passed, 2.21 s | 22 passed, 0 failed, 0 skipped | 2.18 s |
| `node --test tests/*.test.mjs` | 60/60 passed, 4.19 s | 60 passed, 0 failed, 0 skipped | 4.27 s |
| `npm --prefix mcp-server test` | Not run at phase entry | TypeScript build and all 3 tests passed, 0 failed, 0 skipped | 2.07 s |
| Timeline suite invoked directly via its exported test function | Covered by baseline `npm test` | Pass, also counted in the project suite | — |

Final count is **85 passing test entries** across the three test commands, including 22 project groups. The standalone Timeline invocation duplicates coverage already counted. The baseline suites passed before edits. The greeting crash was found by a separate targeted probe and was absent from the previous automated cases.

## Engine inventory and verification

| Area | Status | Coverage |
| --- | --- | --- |
| Scene Engine | Pass | Scene cuts and transitions, scene boundaries, rendering, world-space and screen-space layers, validation, seek |
| Actor Engine and Character Rig | Pass | Stick, Rounded, diagnostic rig projection, authored appearance, scales, side views and legacy views, bones, depth, anchor transforms and ground contacts |
| Central Motion Engine and Motion Registry | Pass | Auto, explicit Auto, explicit Independent, explicit Legacy, compatible fallback, invalid settings, metadata, legacy sprint rejection, paths, state tracks and same-actor ownership |
| Motion Adapter and shared utilities | Pass | Angle conversion, interpolation, kinematics, mirrors, cyclic and timed sampling, coordinates, scale, depth, ground, trajectory, finite joints, single horizontal displacement and elevation |
| Motion Transition Engine | Pass | All eight presets, custom timing, both easings, cuts, exact endpoints, phase offsets, independent actors, deterministic seeks and unsupported configuration errors |
| Timeline Engine | Pass | Sequential and parallel clips, delays, dependencies, events, pause, resume, restart, seeks, repeats, reverse, ping-pong and transition validation |
| Camera Engine | Pass | Pan, zoom, rotation, follow, focus and framing. With and without camera actions, 241 samples produced identical actor and rig states |
| Animation Engine and standalone player | Pass | Compilation, transport, asset lifecycle, Canvas rendering, offline export and arbitrary seeks |
| Interaction Engine | Pass | Greeting, handshake, pickup, transfer, receipt, carry, seats, vehicle controls and anchor ownership. Added coverage for locomotion before and after a greeting, with grounded and airborne handoffs |
| Animation Studio and showcase | Pass | Scene and actor creation, character and clip selection, provider and transition metadata, speed, jump mode, clip timing, duplication, undo/redo, import and download, preview and regeneration |

### Independent provider parity

The fixture includes a 241-point uniform grid for each native cycle or action and independent exact-keyframe probes. Jump cases include multiple height and distance settings and forward and vertical modes. The integration tests also cover signed side views, in-place locomotion, configured rates, simultaneous actors, different authored jump durations and steady ground contact. Sprinting resolved to its dedicated provider in tests and in Studio-created JSON.

| Provider | Native duration | Complete frames | Maximum numeric difference |
| --- | ---: | ---: | ---: |
| Walking V09 | 1.40 s | 372 | 0 |
| Running V01 | 0.88 s | 314 | 0 |
| Sprinting V01 | 0.64 s | 319 | 0 |
| Jumping V01 | 2.20 s | 1,728 | 0 |

Explicit legacy evaluation also matched the captured baseline for 7,997 evaluations across 17 Scene Engine stories. The new demo produced finite joint coordinates at all 1,801 timestamps on its 30 Hz grid.

### Transition geometry, phase and boundaries

For each preset the regression demo was sampled at 241 evenly spaced transition timestamps. The table compares limb lengths against the outgoing boundary pose. Boundary columns show the greatest local point difference from the exact boundary to either adjacent sample, spaced (10^{-7}) seconds away. The measured points are hip, torso, head, knee, ankle, toe, shoulder, elbow and wrist in rig-local coordinates.

| Preset | Window (s) | Max limb deviation | At transition start | At window end | At target clip end |
| --- | --- | ---: | ---: | ---: | ---: |
| Stand → walk | 3–3.30 | 4.97e−14 | 9.65e−12 | 2.98e−5 | 3.11e−5 |
| Walk → run | 8–8.40 | 3.55e−14 | 3.11e−5 | 2.22e−5 | 3.00e−6 |
| Run → sprint | 13–13.30 | 3.38e−14 | 3.00e−6 | 5.71e−5 | 5.95e−5 |
| Sprint → run | 18–18.35 | 3.02e−14 | 5.95e−5 | 1.62e−5 | 1.51e−5 |
| Run → walk | 22–22.45 | 5.33e−14 | 1.51e−5 | 1.30e−5 | 8.65e−6 |
| Walk → stand | 26–26.35 | 2.31e−14 | 8.65e−6 | 6.81e−12 | 44.05 (authored cut to run) |
| Run → jump | 33–33.25 | 3.91e−14 | 3.30e−5 | 7.22e−6 | 6.51e−12 |
| Jump → walk | 36–36.35 | 2.84e−14 | 6.51e−12 | 4.04e−11 | 1.00e−5 |

The maximum movement across jump takeoff and landing probes was 1.05e−5 local units at either boundary. The maximum support-line residual after accounting for lift was 3.55e−15. Upper arms, forearms, thighs, shins and feet stayed constant to floating-point precision. Torso, head and shoulder offsets vary with provider geometry. The largest intended change among those lengths was 0.4552 local units. Deviation from their expected eased interpolation was at most 3.91e−14 units.

At the four gait-to-gait boundaries in the demo, the incoming phase matched the outgoing contact or push-off slot, including near/far support or airborne state. Those checks cover the sampled poses. They cannot establish physical foot locking at other speeds or path timings. The deliberately unauthored stand-to-run blend at 29 s is a cut. World-space velocity follows authored timing and path easing. Repeat, reverse and ping-pong on transition participants produce validation errors.

## Performance measurements

All values are milliseconds. Each timing cell lists **mean / median / p95 / maximum**. HTML sizes are bytes. These are measurements, with no imposed threshold.

| Characters | Node compile | Node frame evaluation | Chrome Canvas drawing | Standalone HTML bytes |
| ---: | --- | --- | --- | ---: |
| 1 | 0.703 / 0.653 / 0.994 / 0.994 | 0.023 / 0.021 / 0.035 / 0.401 | 0.149 / 0.100 / 0.200 / 0.600 | 239,439 |
| 5 | 1.819 / 1.880 / 2.515 / 2.515 | 0.082 / 0.079 / 0.134 / 0.526 | 0.380 / 0.400 / 0.500 / 1.400 | 248,596 |
| 10 | 2.362 / 2.173 / 3.226 / 3.226 | 0.149 / 0.145 / 0.211 / 0.814 | 0.709 / 0.700 / 0.800 / 2.900 | 253,450 |
| 20 | 4.502 / 4.317 / 5.537 / 5.537 | 0.281 / 0.277 / 0.402 / 0.809 | 1.312 / 1.300 / 1.400 / 25.100 | 263,287 |
| 50 | 11.138 / 11.113 / 12.048 / 12.048 | 0.752 / 0.753 / 1.178 / 1.658 | 2.961 / 3.000 / 3.200 / 5.300 | 292,800 |

Each 960 × 540 workload used mixed Stick and Rounded actors facing both directions, each following six clips over 19 seconds. The clips were walk, run, sprint, run, jump and walk, with five incoming transitions. Node compilation used seven timed runs per actor count after warm-up, with an already loaded asset registry. Evaluation used 2,700 samples per count after 225 warm-up evaluations. Each pass combined 600 distributed timestamps with 300 samples near incoming transition windows. It measured production `evaluate()`, including actor state and rig packets, without drawing.

Chrome measured 540 draws per count after 100 warm-up draws. Each draw used a pre-evaluated frame, production Canvas rendering, and a one-pixel readback to complete the draw. The input included 120 distributed and 60 transition-window timestamps, each used in three passes. Timing resolution was approximately 0.1 ms. The 25.1 ms maximum at 20 characters was an observed outlier. These measurements exclude compositing, display presentation and audio. FPS and browser memory were not measured.

## Studio, export and visual review

- **Pass — Studio workflow.** Exercised creation of dedicated sprint and native-default jump clips, per-clip speed, provider settings and fallback, vertical mode, transition presets, custom duration and easing, disabling blends, undo/redo, jump-preparation validation, import, validated download, replay, pause and seeking. Project tests also exercised scene creation and action duplication.
- **Pass — Preview and export parity.** Compared the Studio canvas with the standalone canvas at 27 identical timestamps. Pixel data matched exactly, along with production actor states, joint packets, provider and transition metadata, elevation, facing, scene and camera state. Studio import preserved the story JSON.
- **Pass — Offline execution in Chrome.** Tested actual local file URLs with HTTP(S) blocking and network offline emulation. All four independent previews drew and advanced fixed poses. The 60-second standalone initialized, rendered both scenes, and replayed and sought deterministically. No missing loaded assets, unresolved modules, page exceptions or external requests were reported on the tested paths.
- **Pass — Sampled visual review.** Inspected captured frames for grounded walking, distinct running and sprinting posture, standing and locomotion blends, forward and vertical jump elevation, and the walk-to-greeting handoff. Both comparison lanes, shot labels and interaction actors rendered. The handshake was visible and the right-hand anchors matched exactly at five sampled contact times.
- **Not verified — Full-motion visual quality.** A human full-speed review should scrub and play the four previews and both comparison lanes, checking for apparent backward gait, sliding, abrupt reversal and contact quality at different scene travel speeds. The sampled images and numerical checks do not establish that every authored path appears foot-locked.
- **Not verified — Other devices and audio.** No cross-browser playback matrix, mobile-device frame pacing, or audible speech and audio checks were performed in this phase.

## Defects and release readiness

| ID | Severity | Finding | Result |
| --- | --- | --- | --- |
| FR-01 | Critical | After independent walking, a greeting could ask the held side-view pose to render in a front view. Evaluation at 4.0 seconds in a six-second reproduction threw `Independent motion requires the left or right character view`. The same path could also bypass legacy arm overlays when the view stayed compatible. | Corrected in [Interaction Engine](../engine/extensions/interaction-engine.js). A legacy interaction joint layer takes over from the provider pose for the duration of that layer. Original movement continues to own position. Active lift transfers once to the existing visual transform. [Tests](../test-interaction-engine.mjs) assert a front-facing greeting after walking, deterministic seeks, independent locomotion on departure, and the same elevation in an airborne greeting. Verified in the demo's Studio and standalone playback. |

The phase also added the regression demo and regenerated the showcase. The early Chrome harness assumed the first Next click in every preview would change pixels. Running can start at the same contact pose selected by that first click. The harness compared two successive fixed poses instead, and all four previews passed.

Phase 9 meets the numerical, build, offline and workspace-integrity checks in the tested environment. There are no known critical or high-priority blockers in that scope. Broader device and motion-quality sign-off remains open as described above.

## Existing file integrity

SHA-256 checks matched for **31 existing story JSON files and 31 completed HTML exports**, including all prior demos. Approved motion sources, shared utilities and standalone independent previews also matched their entry hashes. Added the new regression story, its HTML export and this report. Updated the Interaction Engine and its regression assertions and regenerated the root showcase. `git diff --check` passed.
