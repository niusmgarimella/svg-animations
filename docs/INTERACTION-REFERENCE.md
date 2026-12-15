# Character and prop interactions

## Interaction Engine

The Interaction Engine is an extension of the existing six core engines. The Timeline Engine resolves action times and dependencies. The Interaction Engine samples authored Motion Engine state, applies interaction phases and Character Rig poses, and resolves actor-to-actor attachments before the Scene Engine draws with the Camera Engine. The Animation Engine coordinates the same evaluation in previews and standalone exports. Stick and Rounded use the same joint packets and handlers. Classic SVG supports available sprite gestures and compatible landmarks.

### Action settings

Add `"type": "interaction"` actions to `timeline.actions`. Use the existing scheduling fields, including `id`, `actor`, `start`, `duration`, `dependsOn`, `delay`, and forward repeats. Use seconds. Every actor referenced by an interaction needs one visible placement declaration in each scene it is active in. Hide an actor through its actor state when it still needs a placement. Reserve zero duration for immediate relationship operations such as attach, detach, stack, and connect tow. Author inverse changes explicitly and use the usual seek controls to review earlier timestamps.

```json
{
  "id": "lift-bag",
  "type": "interaction",
  "actor": "maya",
  "start": 1,
  "duration": 2.2,
  "params": {
    "kind": "pick-up",
    "target": "bag",
    "hand": "left",
    "targetAnchor": "grip",
    "childAnchor": "grip",
    "attachment": {"depth": 0.05}
  }
}
```

| Parameters | Meaning |
| --- | --- |
| `kind`, `target` | Registered action name and target actor ID. Cast objects, environmental landmarks, and vehicles as actors even when they stay still. |
| `item` | Separate cargo or tabletop actor for load, unload, place, and pick-from-table actions. |
| `participants` | Optional `{actor, role, anchor?, offset?}` records. Handover needs a receiver and receive identifies the holder. Shared carry uses helper participants and a single owner. Vehicle entry can assign extra driver or passenger participants to independent seat anchors. |
| `hand`, `sourceAnchor`, `targetAnchor`, `receiverAnchor`, `childAnchor` | Left, right, or both hands and optional named contact points. For generic attach and change-anchor, `sourceAnchor` selects the parent anchor and `childAnchor` the point on the attached object. |
| `offset`, `approachOffset`, `distance` | Optional two-number vectors. Alignment offsets use target anchor space. Approach offsets use world pixels. Push, pull, and drop distances use world pixels. Exit and stand distances use the vehicle or seat actor’s local space. |
| `phases`, `cancelAt`, `interrupts` | Override phase seconds, cancel at an action-relative second, or interrupt one or more named active interactions when the new action starts. Explicit phase lengths consume their share of the duration and remaining handler phases divide the time by their default weights. |
| `attachment` | Local `offset`, extra `rotation` in radians, `scaleMode` of `inherit`, `world`, or `animated`, `inheritMovement`, `inheritRotation`, `inheritVisibility`, `hideOccupant`, `keepWorld`, and `depth` relative to the parent layer. Attachment offsets rotate and scale with the anchor by default. `animated` applies the child's authored scale changes relative to its scale at attachment time. |
| `trajectory` | Throws require a world-space `to: [x, y]` and can set `height` and Motion Engine `easing`. Catch with a separate action that takes ownership at contact. |
| `state`, `part`, `angle` | State actions expose a named object state. Doors and buttons can drive the local rotation of a separate artwork actor. That actor can be attached to a hinge or other authored point. |

Handlers use the phases they need from approaching, aligning, reaching, contact, engaged, releasing, and recovering. The evaluated status is pending before start, completed at the end, or cancelled after an interruption or cancel point. Committed changes survive cancellation. Attachments resolve to one owner, including shared carries. Vehicles and seats reject overlapping occupancy of the same seat. Detachment preserves world position, angle, and scale by default. Future authored motion on a detached actor contributes its displacement relative to the release sample. Attached actors follow their parent and suspend independent positional motion while linked.

### Handler families

- Character and object actions include reach, grab, pickup, hold, carry, drop, put down, push, pull, handover, receive, throw, catch, use, and surface placement.
- Shared character actions include greetings, directed waves, handshakes, high fives, hugs, holding hands, walking together, assisting, and shared carrying. For coordinated walking, schedule the leader’s walk through the Motion Engine.
- Vehicle actions include approaches, door states, entry and exit, driver and passenger seating, bicycle and motorcycle mounting and dismounting, wheel and handlebar grips, and cargo loading and unloading.
- Environmental actions include door and button states, chair or bench seating, standing, leaning, table placement and pickup, and stair-step alignment. Register or select suitable artwork and author its contact points.
- Generic actions handle attachment, detachment, transfer, anchor changes, stacks, containers, cargo, and paired tow points.

The [showcase](../index.html#interactions) lists the exact handler IDs. The [demo story](../stories/interaction-engine-demo.json) uses a pickup, carry, handover, throw and catch, put-down, handshake, bench seat, and vehicle entry and exit.

### Anchors and evaluation

Use `interaction.anchors` to map actor IDs to named local `[x, y]` or `[x, y, rotation]` points. Asset manifest entries can also declare local `interactionAnchors`. Rig anchors cover the head, chest, back, hands, waist, and feet. `both-hands` resolves their midpoint. Sprite edges come from artwork dimensions. Registered objects, vehicles, and the bench supply selected additional landmarks. Define any extra attachment points, chair or table surfaces, doorways, step, wall, or ground contact for the asset in use. The compiler reports unavailable anchors.

Set `interaction.debugAnchors: true` for the world-space overlay. The compiled animation exposes `interaction.evaluate(seconds)` and `interaction.getAnchor(actor, name, seconds)`. Evaluation returns the actor and rig maps, statuses, resolved attachment descriptors, and object states. Standalone player seeking uses the same evaluation. Boundary samples freeze committed transforms and ownership, and each frame derives its active poses and paths from the requested time. Timeline start and completion events retain their event semantics. Interaction cancellation is exposed through the evaluated status.

### Limits and verification

Interaction actions run forward. Render profiles and legacy templates keep their own choreography. A timeline can schedule up to 512 expanded interaction instances. Compatible motions can play while an actor carries a prop or follows a vehicle, and authored overlaps that claim the same interaction channel are rejected. Classic actor sprites offer their existing poses and gestures. Articulated contact requires Stick, Rounded, or another compatible rig renderer.

Static PNGs retain their original body artwork when their door state changes. Use a hinged artwork actor for visible door rotation. The grip solver adjusts shoulders and elbows within the existing rig limits. Unreachable targets use the closest sampled reach. Body alignment uses authored offsets and shared poses. Seating does not simulate bicycle pedals or vehicle interiors. Throws, drops, exits, and towing use scripted paths and relationships. Collision response, rigid bodies, and full-body inverse kinematics are outside this phase.

The project suite covers the registered handlers, including direct and backward seeking, transform inheritance, ownership and seat conflicts, role and anchor validation, interruption, and standalone generation. Generate the demo and refresh the showcase from the project root.

```sh
node generate.mjs stories/interaction-engine-demo.json
npm run showcase
npm test
```

[Interaction source](../engine/extensions/interaction-engine.js) · [Handler registry](../engine/interactions/interaction-registry.js) · [Interaction tests](../test-interaction-engine.mjs)
