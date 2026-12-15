# Fixed choreography templates

Choose a matching on-screen action and use its story JSON as the schema and minimal working example. Create a new JSON file in `stories/`. Keep the reference fields, durations and asset slots. Templates supply vehicle movement, traffic signals, effects and scene action. JSON supplies narration, labels, copy and exposed asset selections.

## Templates

| Template | On-screen action | Duration and format | Reference story JSON |
| --- | --- | --- | --- |
| `wrong-way` | Wrong-way rider blocks traffic, then a rewind shows the correct route | 30 s portrait | [`wrong-way.json`](../stories/wrong-way.json) |
| `free-left` | A rider blocks a permitted left turn, then uses the correct lane | 30 s portrait | [`free-left.json`](../stories/free-left.json) |
| `friendship` | Friends riding side by side obstruct traffic, then ride single file | 30 s portrait | [`friendship.json`](../stories/friendship.json) |
| `roadside-pickup` | An in-lane pickup blocks traffic, then the driver uses a pickup bay | 30 s portrait | [`roadside-pickup-svg.json`](../stories/roadside-pickup-svg.json) |
| `red-light-violation` | A rider crosses on red, then waits for the signal and pedestrian clearance | 30 s portrait | [`red-light-violation.json`](../stories/red-light-violation.json) |
| `reduce-pollution` | Cleaner commuting and everyday choices improve a city | 60 s landscape | [`reduce-pollution.json`](../stories/reduce-pollution.json) |
| `save-money` | Durable purchases and efficient lighting reduce long-term costs | 60 s portrait | [`Save-Money-By-Spending-It.json`](../stories/Save-Money-By-Spending-It.json) |
| `machiavelli-appearance-vs-reality` | Contrasting first impressions and actions | 60 s portrait | [`Machiavelli-Appearance-vs-Reality.json`](../stories/Machiavelli-Appearance-vs-Reality.json) |

Portrait is 1080 × 1920 for Shorts and Reels. Landscape is 1920 × 1080. The 30-second templates use six short narration lines, one per five-second window, and labels at 0, 5, 10, 15, and 20 seconds. The 60-second templates use their reference story timings and separate subtitles. Default to English subtitles and a male English voice, preferably Indian English. Voice availability depends on the device.

## Other existing profile behavior

The [running-track profile](../engine/running-track.js) paints the running surface with `beforeLayers` and projects the three lanes, scenery, and actors through a camera keyed to story time. It uses Motion Engine positions and jump elevations, derives planted strides from travel distance and the configured rate, and uses the Actor Engine's front and side SVG head artwork. The red actor's rotation channel controls the exhaustion pose and breathing. The profile samples visuals at 30 fps using the shared player clock.

Sprite motion uses whole-sprite transforms and registered pose artwork, including stride and wave artwork and a transform-based sit/stand fallback. Rig actors use articulated limb poses. Vehicle lights and traffic simulation require template code. Bézier and circular paths use parametric progress. The standalone player uses fixed-resolution Canvas output with a responsive preview. Visual playback works offline.

[Template validation and exporter](../generate.mjs) · [Legacy regression tests](../test.mjs)
