import {rotateActorPoint} from '../core/actor-engine.js';
import {easeMotion, sampleMotionPath} from '../core/motion-engine.js';
import {mixCharacterPoses, sampleCharacterPose} from '../characters/character-poses.js';
import {interactionHandlers} from '../interactions/interaction-registry.js';
import {interactionLocalAnchors, interactionReadAnchors, interactionToActor, interactionToWorld, interactionWorldActor} from '../interactions/interaction-anchors.js';
import {interactionAimArm, interactionHandAnchor, interactionPhaseAt, interactionPlan, interactionPoseLayer, interactionProgress} from '../interactions/interaction-handlers.js';
import {interactionCheckLink, interactionError, interactionNumber, interactionObject, interactionPhaseTimes, interactionQuantize, interactionValidateOptions} from '../interactions/interaction-constraints.js';

const interactionLERP = (a, b, weight) => a + (b - a) * weight;
const interactionPhaseWeight = (node, time, phase) => phase === 'recovering'
  ? 1 - interactionProgress(time, node.phases.get(phase)?.start ?? node.end, node.end)
  : phase === 'reaching' ? interactionProgress(time, node.phases.get(phase).start, node.phases.get(phase).end) : 1;

function interactionCompileNodes(schedule, actors, placements, scenes) {
  const entries = schedule.filter(action => action.type === 'interaction');
  if (entries.length > 512) interactionError('interaction', 'at most 512 scheduled interaction instances are supported');
  const nodes = entries.map((entry, order) => {
    const recipe = interactionHandlers[entry.params.kind];
    interactionValidateOptions(entry, recipe, actors);
    if (entry.direction !== 'forward') interactionError(entry.id, 'interactions run forward only');
    const phases = interactionPhaseTimes(entry, recipe);
    const plan = interactionPlan(entry, recipe);
    const refs = new Set([entry.actor, entry.params.target, ...entry.params.participants?.map(person => person.actor) ?? []]);
    for (const id of [entry.params.item, entry.params.part]) if (id) refs.add(id);
    for (const scene of scenes) {
      if (entry.start >= scene.end || entry.end < scene.start || entry.end === scene.start && entry.start < scene.start) continue;
      const sceneActors = placements.get(scene.id);
      for (const id of refs) {
        if (!sceneActors.has(id)) interactionError(entry.id, 'actor ' + id + ' needs a placement in scene ' + scene.id);
        if (sceneActors.get(id).duplicate) interactionError(entry.id, 'actor ' + id + ' has multiple placements in scene ' + scene.id);
      }
    }
    const naturalCancel = entry.params.cancelAt === undefined || entry.params.cancelAt === entry.duration
      ? Infinity : interactionQuantize(entry.start + entry.params.cancelAt);
    const cancel = Math.min(naturalCancel, entry.end < entry.naturalEnd ? entry.end : Infinity);
    const commit = plan.release ? phases.get('releasing')?.start ?? entry.naturalEnd :
      phases.get('contact')?.start ?? phases.get('engaged')?.start ?? entry.naturalEnd;
    const endAlignment = ['walk-together', 'push', 'pull'].includes(entry.params.kind) ? entry.naturalEnd : commit;
    return {...entry, order, recipe, phases, plan, refs, cancel, commit, endAlignment};
  });
  for (const node of nodes) for (const id of node.params.interrupts ?? []) {
    const interrupted = nodes.find(other => other.id === id && other.start < node.start && node.start < Math.min(other.end, other.cancel));
    if (!interrupted) interactionError(node.id, 'no active interaction to interrupt: ' + id);
    interrupted.cancel = node.start;
  }
  const reservations = new Map();
  for (const node of nodes) {
    const {recipe, plan, params} = node;
    const end = Math.min(node.end, node.cancel);
    if (end <= node.start) continue;
    const keys = new Set();
    const reserve = (channel, ids) => { for (const id of ids.filter(Boolean)) keys.add(channel + ':' + id); };
    if (recipe.hand || recipe.gesture || recipe.body || recipe.partnerPose || ['seat', 'unseat'].includes(recipe.mode)) {
      reserve('pose', [node.actor, recipe.partnerPose ? params.target : undefined, plan.receiver?.actor,
        ...plan.extra.map(person => person.actor), ...plan.occupants.map(person => person.actor)]);
    }
    if (recipe.align) reserve('position', [
      {actor: node.actor, receiver: plan.receiver?.actor, follower: params.target}[recipe.align],
      ...plan.occupants.map(person => person.actor)
    ]);
    if (recipe.mode === 'travel') reserve('position', [params.target]);
    if (recipe.mode === 'shared') reserve('position', plan.extra.map(person => person.actor));
    reserve('ownership', [...plan.acquire.map(link => link.child), plan.release?.child, plan.required?.child]);
    if (recipe.mode === 'travel') reserve('ownership', [params.target]);
    if (plan.objectState) reserve(plan.objectState.key, [params.target, params.part]);
    for (const key of keys) {
      const previous = reservations.get(key);
      const catchingFlight = key.startsWith('ownership:') && params.kind === 'catch' &&
        previous?.node.recipe.mode === 'throw' && previous.node.commit <= node.start;
      if (previous && node.start < previous.end && !catchingFlight) {
        interactionError(node.id, 'conflicts with ' + previous.node.id + ' on ' + key);
      }
      reservations.set(key, {node, end});
    }
  }
  return nodes;
}

function interactionScenePlacements(scenes) {
  return new Map(scenes.map(scene => {
    const map = new Map();
    for (const layer of scene.layers) for (const element of layer.elements) {
      if (element.actor !== undefined && element.visible !== false && element.opacity !== 0) {
        map.set(element.actor, {...element, zIndex: layer.zIndex, duplicate: map.has(element.actor)});
      }
    }
    return [scene.id, map];
  }));
}

function interactionDrawAnchors(ctx, frame) {
  ctx.fillStyle = '#ffae3b';
  ctx.font = '12px system-ui,sans-serif';
  for (const [id, anchors] of frame.anchors) for (const [name, point] of anchors) {
    ctx.fillRect(point.x - 2, point.y - 2, 4, 4);
    ctx.fillText(id + '.' + name, point.x + 4, point.y - 4);
  }
}

export function createInteractionEngine(config = {}, {schedule = [], scenes, actors, registry, sampleActors = () => new Map()} = {}) {
  interactionObject(config, 'interaction', ['anchors', 'debugAnchors']);
  if (config.debugAnchors !== undefined && typeof config.debugAnchors !== 'boolean') {
    interactionError('interaction.debugAnchors', 'expected a boolean');
  }
  const authored = interactionReadAnchors(config, actors);
  const duration = scenes.at(-1).end;
  const placements = interactionScenePlacements(scenes);
  const sceneAt = time => scenes.find(scene => time < scene.end) ?? scenes.at(-1);
  const nodes = interactionCompileNodes(schedule, actors, placements, scenes);
  const used = new Set([...Object.keys(authored), ...nodes.flatMap(node => [...node.refs])]);
  if (config.debugAnchors) for (const actor of actors?.snapshot() ?? []) used.add(actor.id);
  const baseActors = new Map([...used].map(id => {
    const {x, y, scale, rotation, opacity, visible, flipX, flipY, view, pose} = actors.getActor(id);
    return [id, {x, y, scale, rotation, opacity, visible, flipX, flipY, view, pose}];
  }));
  const motionProfiles = new Map([...used].map(id => [id, actors.getMotionProfile(id)]));
  const history = [];
  const current = {relationships: new Map(), properties: new Map(), parts: new Map()};
  const liveLinks = new Map();

  function previous(time) {
    let low = 0, high = history.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (history[mid].time <= time) low = mid + 1;
      else high = mid;
    }
    return history[low - 1] ?? {relationships: new Map(), properties: new Map(), parts: new Map()};
  }

  function sample(time, sceneId, snapshot, options = {}) {
    const {through = Infinity, closing, actorStates} = options;
    const scenePlacements = placements.get(sceneId);
    const authoredStates = actorStates ?? sampleActors(time);
    const states = new Map(authoredStates);
    const raw = new Map(), base = new Map(), cache = new Map(), rigCache = new Map();
    const linkPlacements = snapshot.relationships;
    const putDown = new Map();
    const effective = nodes.filter(node => node === closing || (node.start < time || node.start === time && node.order <= through) &&
      time < Math.min(node.end, node.cancel));

    function ownRig(id) {
      if (!rigCache.has(id)) rigCache.set(id, actors.evaluateRig(id, states.get(id), time));
      return rigCache.get(id);
    }
    function localAnchors(id) {
      return interactionLocalAnchors(actors, registry, id, states.get(id), ownRig(id), authored[id]);
    }
    function useInteractionRig(id, state) {
      const localPose = state.rigBody?.motionPose;
      if (!localPose) return;
      delete state.rigBody;
      if (localPose.elevation > 0) {
        // The legacy rig no longer contains the provider's local elevation.
        // Transfer it through the actor transform before resolving anchors.
        state.elevation = localPose.elevation * state.scale;
        const [x, y] = rotateActorPoint([0, state.flipY ? state.elevation : -state.elevation], state.rotation);
        const visual = state.visual ?? {};
        state.visual = {...visual, x: (visual.x ?? 0) + x, y: (visual.y ?? 0) + y};
        raw.get(id).visual = interactionWorldActor(state, scenePlacements.get(id)).visual;
      }
      rigCache.delete(id);
      cache.clear();
    }
    function anchor(id, name, supplied) {
      const local = localAnchors(id).get(name);
      if (!local) interactionError('interaction anchor', id + ' does not support ' + name);
      return interactionToWorld(supplied ?? resolve(id), local);
    }
    function offsetFrom(point, offset) {
      const [dx, dy] = rotateActorPoint(offset.map(value => value * point.scale), point.angle);
      return [point.x + dx, point.y + dy];
    }
    function resolve(id, chain = new Set()) {
      if (cache.has(id)) return cache.get(id);
      if (chain.has(id)) interactionError('interaction', 'circular attachment relationship');
      chain.add(id);
      const world = {...raw.get(id)};
      const entry = linkPlacements.get(id);
      if (entry?.kind === 'link') {
        const parent = resolve(entry.parent, chain);
        const point = anchor(entry.parent, entry.anchor, parent);
        const placementPoint = entry.inheritMovement ? point : entry.point;
        const position = offsetFrom(placementPoint, entry.offset);
        const rotation = (entry.inheritRotation ? point.angle + entry.rotation : entry.rotation) +
          (partAngles.get(id) ?? 0) - entry.partAngle;
        const scale = entry.scaleMode === 'inherit' ? parent.scale * entry.scale :
          entry.scaleMode === 'animated' ? world.scale * entry.scale : entry.scale;
        const childPoint = anchor(id, entry.childAnchor, {...world, x: 0, y: 0, rotation, scale});
        world.x = position[0] - childPoint.x;
        world.y = position[1] - childPoint.y;
        world.rotation = rotation;
        world.scale = scale;
        world.visible &&= !entry.hide && (!entry.inheritVisibility || parent.visible);
        world.opacity *= entry.inheritVisibility ? parent.opacity : 1;
        if (putDown.has(id)) {
          const {weight, parent: holder} = putDown.get(id);
          const ground = anchor(holder, 'center', resolve(holder, chain));
          const feet = ownRig(holder)?.skeleton.anchors;
          if (feet) ground.y = Math.max(anchor(holder, 'left-foot').y, anchor(holder, 'right-foot').y);
          const bottom = anchor(id, 'bottom', world);
          world.y += (ground.y - bottom.y) * weight;
        }
      }
      cache.set(id, world);
      return world;
    }
    function setPose(id, node, partner = false) {
      const phase = interactionPhaseAt(node, time);
      const weight = interactionPhaseWeight(node, time, phase);
      const {recipe, start, commit, plan} = node;
      const state = states.get(id);
      if (recipe.gesture === 'waving' && phase !== 'approaching' && phase !== 'aligning') {
        const other = raw.get(id === node.params.target ? node.actor : node.params.target);
        const desired = raw.get(id).x < other.x ? 'front-right' : 'front-left';
        if (motionProfiles.get(id).views.includes(desired)) state.view = desired;
      }
      if (!motionProfiles.get(id).rig) {
        if (recipe.gesture === 'waving' && weight > 0 && phase !== 'approaching' && phase !== 'aligning' &&
          motionProfiles.get(id).gestures.includes('wave')) state.gesture = 'wave';
        return;
      }
      const layer = interactionPoseLayer(recipe, plan.hand, phase, weight, time - start, partner,
        interactionProgress(time, start, commit));
      if (layer.rigBody || layer.rigArms) useInteractionRig(id, state);
      if (recipe.mode === 'seat' && phase === 'reaching') {
        layer.rigBody = sampleCharacterPose('standing-up', 0, {progress: 1 - weight});
      } else if (recipe.mode === 'unseat' && time >= commit) {
        layer.rigBody = sampleCharacterPose('standing-up', 0, {progress: interactionProgress(time, commit, node.end)});
      } else if (layer.rigBody && weight < 1 && recipe.gesture !== 'walking') {
        const rest = state.rigBody ?? sampleCharacterPose(state.pose ?? 'standing');
        layer.rigBody = mixCharacterPoses(rest, layer.rigBody, weight);
      }
      for (const [key, value] of Object.entries(layer)) if (value !== undefined) state[key] = value;
    }

    for (const [id, actor] of baseActors) {
      const layout = scenePlacements.get(id);
      const state = {...actor, ...authoredStates?.get(id)};
      states.set(id, state);
      const world = interactionWorldActor(state, layout);
      base.set(id, world);
      const entry = linkPlacements.get(id);
      const value = {...world};
      if (entry?.kind === 'freeze' || entry?.kind === 'flight') {
        let x = entry.world.x, y = entry.world.y;
        if (entry.kind === 'flight') {
          const progress = easeMotion(entry.easing, interactionProgress(Math.min(time, entry.until), entry.start, entry.end));
          [x, y] = entry.path ? sampleMotionPath(entry.path, progress) : [x, y];
        }
        const seed = entry.base;
        Object.assign(value, {x: x + world.x - seed.x, y: y + world.y - seed.y,
          rotation: entry.world.rotation + world.rotation - seed.rotation, scale: entry.world.scale * world.scale / seed.scale});
      }
      if (entry?.kind === 'link' && entry.seat) {
        if (motionProfiles.get(id).poses.includes('sitting')) state.pose = 'sitting';
        else if (motionProfiles.get(id).poses.includes('standing')) state.pose = 'standing';
        delete state.rigBody;
      }
      raw.set(id, value);
    }

    const partAngles = new Map([...snapshot.parts].map(([id, value]) => [id, value]));
    for (const node of effective) {
      const {actor, recipe, plan, params, commit} = node;
      setPose(actor, node);
      if (recipe.partnerPose || recipe.mode === 'group') setPose(params.target, node, true);
      if (plan.receiver) setPose(plan.receiver.actor, node);
      for (const person of plan.extra) setPose(person.actor, node);
      for (const person of plan.occupants) if (person.actor !== actor) setPose(person.actor, node);
      if (params.kind === 'put-down' && time <= commit) {
        putDown.set(params.target, {parent: actor,
          weight: interactionProgress(time, node.phases.get('reaching')?.start ?? node.start, commit)});
      }
      if (params.part) {
        const from = snapshot.parts.get(params.part) ?? 0;
        const desired = params.angle ?? (plan.objectState.value === 'open' ? 1.1 : 0);
        partAngles.set(params.part, interactionLERP(from, desired, interactionProgress(time,
          node.phases.get('reaching')?.start ?? node.start, commit)));
      }
    }
    for (const [id, angle] of partAngles) raw.get(id).rotation += angle;

    function align(moving, target, first, second, weight, offset, approach) {
      if (!weight || !scenePlacements.has(moving) || !scenePlacements.has(target) || linkPlacements.get(moving)?.kind === 'link') return;
      for (let p = target; p; p = linkPlacements.get(p)?.parent) if (moving === p) return;
      const world = raw.get(moving);
      // Classic sprites can approach a landmark from their center without an articulated hand.
      if (!motionProfiles.get(moving).rig && !localAnchors(moving).has(first)) first = 'center';
      const from = anchor(moving, first);
      const to = anchor(target, second);
      const [dx, dy] = offsetFrom(to, offset ?? [0, 0]);
      const spread = approach ?? [0, 0];
      world.x += (dx - from.x + spread[0] * (1 - weight)) * weight;
      world.y += (dy - from.y + spread[1] * (1 - weight)) * weight;
      cache.clear();
    }

    for (const node of effective) {
      const {actor, params, recipe, plan} = node;
      const target = params.target;
      const {sourceAnchor, targetAnchor, receiverAnchor} = plan;
      if (recipe.mode === 'travel' && linkPlacements.get(target)?.kind !== 'link') {
        const distance = params.distance ?? [params.kind === 'pull' ? -45 : 45, 0];
        const weight = easeMotion('ease-in-out', interactionProgress(time, node.start, node.endAlignment));
        raw.get(target).x += distance[0] * weight;
        raw.get(target).y += distance[1] * weight;
        cache.clear();
      }
      if (recipe.align && time <= node.endAlignment && time <= node.cancel) {
        const weight = easeMotion('ease-in-out', interactionProgress(time, node.start, node.endAlignment));
        if (recipe.align === 'actor') align(actor, target, sourceAnchor, targetAnchor, weight, params.offset, params.approachOffset);
        else if (recipe.align === 'receiver') align(plan.receiver.actor, target, receiverAnchor, plan.acquire[0].childAnchor,
          weight, plan.receiver.offset ?? params.offset, params.approachOffset);
        else align(target, actor, targetAnchor, sourceAnchor, weight, params.offset, params.approachOffset);
        for (const person of plan.occupants) if (person.actor !== actor) {
          align(person.actor, target, 'waist', person.anchor, weight, person.offset ?? params.offset, params.approachOffset);
        }
      }
      if (recipe.mode === 'shared') for (const [index, person] of plan.extra.entries()) {
        const weight = easeMotion('ease-in-out', interactionProgress(time, node.start, Math.min(node.end, node.start + .5)));
        align(person.actor, target, interactionHandAnchor(plan.hand), person.anchor ?? (index % 2 ? 'right' : 'left'),
          weight, person.offset);
      }
    }
    for (const node of effective) {
      if (node.recipe.mode !== 'controls') continue;
      const {actor, plan, params} = node;
      const state = states.get(actor);
      useInteractionRig(actor, state);
      const world = resolve(actor);
      const point = anchor(params.target, plan.targetAnchor);
      const sides = plan.hand === 'both' ? ['left', 'right'] : [plan.hand];
      let joints = state.rigArms?.joints ?? {};
      for (const side of sides) {
        const spacing = plan.hand === 'both' ? (side === 'left' ? -9 : 9) : 0;
        const [x, y] = params.offset ?? [0, 0];
        const destination = offsetFrom(point, [x + spacing, y]);
        const aim = candidate => {
          const rig = actors.evaluateRig(actor, {...state, rigArms: {joints: candidate}}, time);
          return interactionToWorld(world, rig.skeleton.anchors[side + '-hand']);
        };
        joints = interactionAimArm(joints, side, destination, aim);
      }
      state.rigArms = {joints};
      rigCache.delete(actor);
      cache.clear();
    }
    const world = new Map([...used].map(id => [id, resolve(id)]));
    const anchorMap = config.debugAnchors ? new Map([...used].filter(id => world.get(id).visible)
      .map(id => [id, new Map([...localAnchors(id).keys()].map(name => [name, anchor(id, name)]))])) : new Map();
    for (const id of used) {
      if (motionProfiles.get(id).rig) ownRig(id);
      states.set(id, interactionToActor(states.get(id), world.get(id), scenePlacements.get(id)));
    }
    return {actors: states, world, base, anchors: anchorMap, anchor, rigs: rigCache, links: linkPlacements};
  }

  function checkAnchors(node) {
    const {params, plan, recipe, start} = node;
    const actor = node.actor, target = params.target;
    const names = [];
    for (const link of plan.acquire) names.push([link.parent, link.anchor], [link.child, link.childAnchor]);
    if (recipe.align === 'actor' || recipe.mode === 'controls' || recipe.align === 'follower') {
      names.push([target, plan.targetAnchor]);
      if (motionProfiles.get(actor).rig || params.sourceAnchor || !recipe.classic) names.push([actor, plan.sourceAnchor]);
    }
    if (recipe.mode === 'shared') for (const [index, person] of plan.extra.entries()) {
      names.push([target, person.anchor ?? (index % 2 ? 'right' : 'left')], [person.actor, interactionHandAnchor(plan.hand)]);
    }
    for (const person of plan.occupants) {
      if (motionProfiles.get(person.actor).rig) names.push([person.actor, 'waist']);
    }
    const patches = sampleActors(start);
    for (const [id, name] of names) {
      const state = patches?.get(id);
      const skeleton = actors.evaluateRig(id, state, start);
      const available = interactionLocalAnchors(actors, registry, id, state, skeleton, authored[id]);
      if (available.has(name)) continue;
      if (name === 'waist' && recipe.mode === 'seat' && !motionProfiles.get(id).rig && params.childAnchor === undefined) {
        for (const link of plan.acquire) if (link.child === id) link.childAnchor = 'center';
        continue;
      }
      interactionError(node.id, id + ' does not support anchor ' + name);
    }
  }

  // Resolve the few state-changing boundaries against authored motion. Frame evaluation
  // reads these immutable snapshots and samples active poses and trajectories at its time.
  const operations = [];
  for (const node of nodes) {
    checkAnchors(node);
    const {plan, recipe, params} = node;
    const bake = Math.min(node.endAlignment, node.end, node.cancel);
    const active = Math.min(node.end, node.cancel) > node.start;
    const shifted = [];
    if (active && recipe.align === 'actor' && recipe.mode !== 'seat') shifted.push(node.actor);
    if (active && recipe.align === 'receiver') shifted.push(plan.receiver.actor);
    if (active && recipe.align === 'follower') shifted.push(params.target);
    if (active && recipe.mode === 'travel') shifted.push(params.target);
    if (active && recipe.mode === 'shared') {
      for (const person of plan.extra) shifted.push(person.actor);
    }
    if (active && Number.isFinite(node.cancel) && recipe.mode === 'seat' && node.cancel <= node.commit) {
      shifted.push(...plan.occupants.map(person => person.actor));
    }
    if (shifted.length) operations.push({time: recipe.mode === 'shared' ? Math.min(node.end, node.cancel) : bake, node, shifted});
    if (active && plan.required) operations.push({time: node.start, node, required: plan.required});
    if (node.commit < node.cancel && node.commit <= node.end && (plan.acquire.length || plan.release || plan.objectState || recipe.mode === 'travel')) {
      operations.push({time: node.commit, node, commit: true});
    }
  }
  operations.sort((a, b) => a.time - b.time || a.node.order - b.node.order);
  function freeze(id, frame) {
    const world = frame.world.get(id);
    current.relationships.set(id, {kind: 'freeze', world, base: frame.base.get(id)});
  }
  for (const {time, node, shifted, required, commit} of operations) {
    const {plan, params, id, recipe} = node;
    const {attachment = {}} = params;
    if (required && liveLinks.get(required.child)?.parent !== required.parent) {
      interactionError(id, required.child + ' must already be attached to ' + required.parent);
    }
    if (commit && recipe.mode === 'travel' && liveLinks.has(params.target)) {
      interactionError(id, params.target + ' must be detached before pushing or pulling');
    }
    if (!commit && !shifted) continue;
    const scene = node.end === time && time > node.start ? scenes.find(scene => scene.start < time && time <= scene.end) : sceneAt(time);
    const frame = sample(time, scene.id, current, {through: node.order, closing: node});
    for (const moved of shifted ?? []) if (!liveLinks.has(moved)) freeze(moved, frame);
    if (commit && plan.release) {
      const {child, parent} = plan.release;
      if (liveLinks.get(child)?.parent !== parent) interactionError(id, child + ' is not attached to ' + parent);
      liveLinks.delete(child);
      const world = frame.world.get(child);
      if (recipe.mode === 'throw') {
        const {to, height = 50, easing = 'linear'} = params.trajectory;
        const from = [world.x, world.y];
        const control = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 2 * height];
        const moving = from.some((v, i) => v !== to[i] || v !== control[i]);
        const path = moving ? {type: 'quadratic', from, to, control} : undefined;
        current.relationships.set(child, {kind: 'flight', path, easing, world, base: frame.base.get(child),
          start: time, end: node.end, until: node.cancel});
      } else if (attachment.keepWorld === false) current.relationships.delete(child);
      else if (recipe.mode === 'unseat' || params.kind === 'drop') {
        const from = [world.x, world.y];
        const vehicleOrSeat = frame.world.get(parent);
        let distance = params.distance ?? (motionProfiles.get(parent).category === 'vehicles' ? [42, 0] : [26, 0]);
        if (params.kind === 'drop') {
          const bottom = frame.anchor(child, 'bottom');
          const floor = Math.max(frame.anchor(parent, 'left-foot').y, frame.anchor(parent, 'right-foot').y);
          distance = params.distance ?? [0, Math.max(0, floor - bottom.y)];
        }
        const [dx, dy] = params.kind === 'drop' ? distance :
          rotateActorPoint(distance.map(value => value * vehicleOrSeat.scale), vehicleOrSeat.rotation);
        const path = dx || dy ? {type: 'linear', from, to: [from[0] + dx, from[1] + dy]} : undefined;
        current.relationships.set(child, {kind: 'flight', path, easing: 'ease-in-out', world, base: frame.base.get(child),
          start: time, end: node.end, until: node.cancel});
      }
      else freeze(child, frame);
    }
    if (commit) for (const acquire of plan.acquire) {
      const {child, parent, anchor, childAnchor, seat} = acquire;
      const previous = liveLinks.get(child);
      if (previous ? previous.parent !== acquire.previous : acquire.previous && !acquire.allowLoose) {
        interactionError(id, child + (previous ? ' is already attached to ' + previous.parent : ' must already be attached to ' + acquire.previous));
      }
      interactionCheckLink(liveLinks, child, parent, anchor, seat, id);
      const point = frame.anchor(parent, anchor);
      const childPoint = frame.anchor(child, childAnchor);
      const world = frame.world.get(child);
      const keepWorld = attachment.keepWorld ?? false;
      const inheritRotation = attachment.inheritRotation ?? true;
      const scaleMode = attachment.scaleMode ?? 'inherit';
      const shift = keepWorld ? rotateActorPoint([childPoint.x - point.x, childPoint.y - point.y], -point.angle)
        .map(value => value / point.scale) : [0, 0];
      const offset = attachment.offset ?? acquire.offset ?? [0, 0];
      const link = {kind: 'link', parent, anchor, childAnchor, point, seat, hide: attachment.hideOccupant ?? Boolean(acquire.hide),
        offset: offset.map((value, index) => value + shift[index]), rotation: (attachment.rotation ?? 0) +
          world.rotation - (inheritRotation ? point.angle : 0), scale: scaleMode === 'inherit' ? world.scale / point.scale :
          scaleMode === 'animated' ? world.scale / frame.base.get(child).scale : world.scale,
        partAngle: current.parts.get(child) ?? 0, scaleMode, inheritRotation, inheritMovement: attachment.inheritMovement ?? true,
        inheritVisibility: attachment.inheritVisibility ?? true, depth: attachment.depth ?? 0};
      liveLinks.set(child, link);
      current.relationships.set(child, link);
    }
    if (commit && plan.objectState) {
      const {target, key, value} = plan.objectState;
      current.properties.set(target, {...current.properties.get(target), [key]: value});
      if (params.part) current.parts.set(params.part, params.angle ?? (value === 'open' ? 1.1 : 0));
    }
    history.push({time, relationships: new Map(current.relationships), properties: new Map(current.properties), parts: new Map(current.parts)});
  }

  function locate(time, sceneId) {
    interactionNumber(time, 'interaction.time');
    time = Math.max(0, Math.min(duration, time));
    const selected = sceneId ?? sceneAt(time).id;
    if (!placements.has(selected)) interactionError('interaction.scene', 'unknown scene ' + selected);
    return {time, selected};
  }

  function evaluate(rawTime, {sceneId, actorStates} = {}) {
    const {time, selected} = locate(rawTime, sceneId);
    const snapshot = previous(time);
    const frame = sample(time, selected, snapshot, {actorStates});
    return {actors: frame.actors, rigs: frame.rigs, anchors: frame.anchors,
      attachments: new Map([...frame.links].filter(([, value]) => value.kind === 'link').map(([id, value]) =>
        [id, {parent: value.parent, anchor: value.anchor, childAnchor: value.childAnchor, seat: Boolean(value.seat), depth: value.depth}])),
      objectStates: new Map([...snapshot.properties].map(([id, value]) => [id, {...value}])),
      actions: nodes.map(node => ({id: node.id, instance: node.instance, kind: node.params.kind, actor: node.actor,
        target: node.params.target, phase: time < node.start ? 'pending' : time >= node.cancel ? 'cancelled' :
          time >= node.end ? 'completed' : interactionPhaseAt(node, time)}))};
  }

  function orderElements(scene, frame) {
    const scenePlacements = placements.get(scene.id);
    const depth = (id, value) => {
      const link = frame.attachments.get(id);
      return link && scenePlacements.has(link.parent) ? depth(link.parent, scenePlacements.get(link.parent).zIndex) + link.depth : value;
    };
    return scene.layers.flatMap(layer => layer.elements.map(element =>
      ({element, depth: depth(element.actor, layer.zIndex)}))).sort((a, b) => a.depth - b.depth).map(item => item.element);
  }

  function getAssetRequirements() {
    const selections = new Map();
    const candidates = new Set(nodes.flatMap(node => node.recipe.gesture === 'waving'
      ? [node.actor, node.params.target, ...node.plan.extra.map(person => person.actor)] : []));
    for (const id of candidates) if (motionProfiles.get(id).gestures.includes('wave') && !motionProfiles.get(id).rig) {
      for (const view of actors.getAvailableViews(id)) {
        for (const gesture of [undefined, 'wave']) {
          for (const pose of [undefined, ...motionProfiles.get(id).poses]) {
            for (const selection of actors.getRenderAssets(id, {view, gesture, pose}).selections) {
              selections.set(JSON.stringify(selection), selection);
            }
          }
        }
      }
    }
    return [...selections.values()];
  }

  return {evaluate, orderElements, getAssetRequirements,
    getAnchor(id, name, rawTime, {sceneId} = {}) {
      const {time, selected} = locate(rawTime, sceneId);
      if (!used.has(id)) interactionError('interaction anchor', 'unknown participant ' + id);
      return sample(time, selected, previous(time)).anchor(id, name);
    },
    ...(config.debugAnchors && {drawAnchors: interactionDrawAnchors})};
}
