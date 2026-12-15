# Transition reference

Scene transitions composite complete frames. See [scene transition fields](SCENE-REFERENCE.md#layout-fields) for cuts, fades, crossfades and slides. Motion transitions blend the local pose at a clip boundary.

## Motion transitions

Opt in on the incoming clip with `params.transition: true` for a Timeline action or `transition: true` for a top-level motion. An object can set `duration` in seconds and `easing` to `smoothstep` (default) or `linear`. Omit the field or use `false` for the original clip behavior. Zero duration cuts directly to the target pose. Positive durations fit inside the incoming clip and leave every authored action time and distance in place.

```json
{
  "id": "run-1",
  "type": "run",
  "actor": "runner",
  "start": 4,
  "duration": 5,
  "params": {"to": [700, 400], "transition": {"duration": 0.4, "easing": "smoothstep"}}
}
```

| Clip pair | Default blend |
| --- | ---: |
| Standing → Walking | 0.30 s |
| Walking → Running | 0.40 s |
| Running → Sprinting | 0.30 s |
| Sprinting → Running | 0.35 s |
| Running → Walking | 0.45 s |
| Walking → Standing | 0.35 s |
| Running → Jump preparation | 0.25 s |
| Grounded jump recovery → Walking | 0.35 s |

Supported pairs require adjacent forward clips on the same compatible side-view rig, with matching view and mirroring. The compiler rejects repeated or reversed participants, ambiguous pose or facing overlaps, and mixed or legacy gait providers. Running-to-jump blends must finish by native takeoff, mapped to the authored jump duration. Jump-to-walk starts after a grounded landing or recovery. The blend preserves pose continuity, with no foot locking.

Build the [comparison story](../stories/motion-transition-demo.json) with `node generate.mjs stories/motion-transition-demo.json`. The [standalone HTML](../exports/motion-transition-demo.html) embeds the transition code with the existing provider bundle and plays offline.

## Evaluation and API

The Central Motion Engine captures the outgoing pose at the shared boundary. It maps the outgoing gait's normalized keyframe phase into the incoming provider's native cycle and holds that time offset after the blend. Transitions from standing or a jump start the incoming walk at its first contact. Opt-in standing clips use the rig's neutral posture with the walking provider's segment proportions. The Transition Engine reconstructs local joints from shortest-arc segment orientations, keeping limb lengths fixed and carrying the providers' torso and head geometry between their endpoints. Local ground alignment accounts for blended lift. The motion path and the existing renderer still own world travel, scale and mirroring. Use authored path easing for world-space velocity changes.

Use `getMotionTransitions()` on compiled Motion or Timeline Engine instances to read source, destination, preset, duration, easing and phase offset.

[Transition source](../engine/motions/motion-transition-engine.js) · [Integration tests](../tests/motion-transition-integration.test.mjs)
