import { createHash } from 'node:crypto';
import { requireValue } from './catalog.mjs';

const globalErrorNames = new Set(['GlobalErrorHandling', 'OnGlobalError']);
const apiName = /^[a-z\d_][a-z\d_.-]*$/i;
const exportMetadata = new Set([
  'id', 'flowId', 'orgId', 'projectId', 'version', 'versionId', 'status', 'createdBy', 'createdDate',
  'lastModifiedBy', 'lastModifiedDate', 'comment', 'tags',
]);

export function digest(value) {
  const sortKeys = (item) => {
    if (Array.isArray(item)) return item.map(sortKeys);
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, sortKeys(item[key])]));
  };
  return createHash('sha256').update(JSON.stringify(sortKeys(value))).digest('hex');
}

// Compare the same API representation between releases. Keep activity settings and event graphs.
export function flowDigest(flow) {
  const definition = Object.fromEntries(Object.entries(flow).filter(([key]) => !exportMetadata.has(key)));
  definition.name = definition.flowName ?? definition.name;
  delete definition.flowName;
  return digest(definition);
}

export function checkGlobalError(flow) {
  const handlers = Array.isArray(flow.eventFlows)
    ? flow.eventFlows.filter((handler) => globalErrorNames.has(handler?.event))
    : [];
  requireValue(handlers.length === 1,
    'Configure one OnGlobalError handler in Event Flows and export it as a FlowV2 event graph (GlobalErrorHandling).');
  const { nodes, edges } = handlers[0];
  requireValue(Array.isArray(nodes) && Array.isArray(edges),
    'OnGlobalError must contain activities and routing connections.');
  requireValue(nodes.every((node) => typeof node?.name === 'string' && node.name.trim()),
    'Every OnGlobalError activity needs a name.');
  const activities = new Map(nodes.map((node) => [node.name, node]));
  const entries = nodes.filter(({ activityType }) => ['event', 'start'].includes(activityType));
  requireValue(entries.length === 1 && activities.size === nodes.length,
    'OnGlobalError needs one event entry and unique activity names.');
  const outgoing = new Map();
  for (const edge of edges) {
    const from = edge?.from ?? edge?.from_node;
    const to = edge?.to ?? edge?.to_node;
    const port = edge?.condition ?? edge?.from_port;
    requireValue(activities.has(from) && activities.has(to) && typeof port === 'string' && port,
      'OnGlobalError connections need two valid activities and an output condition.');
    outgoing.set(from, [...(outgoing.get(from) ?? []), to]);
  }
  const pending = [...(outgoing.get(entries[0].name) ?? [])];
  const seen = new Set([entries[0].name]);
  while (pending.length) {
    const name = pending.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    if (activities.get(name).activityType === 'end') return;
    pending.push(...(outgoing.get(name) ?? []));
  }
  throw new Error('OnGlobalError must have a connected fallback path from the event to an ending activity.');
}

export function resourceBindings(raw) {
  const entries = JSON.parse(raw || '{}');
  requireValue(entries && typeof entries === 'object' && !Array.isArray(entries),
    'WXCC_RESOURCE_BINDINGS must be a JSON object keyed by exact flow name.');
  for (const [flow, bindings] of Object.entries(entries)) {
    requireValue(Array.isArray(bindings), `Resource bindings for ${flow} must be a list.`);
    for (const binding of bindings) {
      requireValue(typeof binding?.activity === 'string' && binding.activity.trim() &&
        typeof binding.input === 'string' && apiName.test(binding.input) &&
        typeof binding.name === 'string' && binding.name.trim() === binding.name && binding.name !== '',
        `Each resource binding for ${flow} needs an activity, an API input name, and a resource name.`);
      requireValue(binding.event === undefined || (typeof binding.event === 'string' && binding.event.trim()),
        `Invalid event in the resource binding for ${flow}.`);
      requireValue(binding.parentInput === undefined ||
        (typeof binding.parentInput === 'string' && apiName.test(binding.parentInput)),
        `Invalid parentInput in the resource binding for ${flow}.`);
      if (binding.path !== undefined) {
        requireValue(Array.isArray(binding.path) && binding.path.length > 1 &&
          ['inputs', 'properties'].includes(binding.path[0]) &&
          binding.path.every((part) => typeof part === 'string' && part.length > 0),
          `The resource binding path for ${flow} must start with inputs or properties and identify a field.`);
      }
    }
  }
  return new Map(Object.entries(entries));
}

function fieldPath(node, input) {
  const containers = ['inputs', 'properties']
    .filter((container) => node[container] && Object.hasOwn(node[container], input));
  requireValue(containers.length === 1,
    `Specify a path for ${node.name}.${input} when its field cannot be identified uniquely.`);
  return [containers[0], input];
}

function literalField(node, path) {
  const parent = path.slice(0, -1).reduce((item, key) =>
    item && typeof item === 'object' && Object.hasOwn(item, key) ? item[key] : undefined, node);
  const key = path.at(-1);
  const value = parent && typeof parent === 'object' && Object.hasOwn(parent, key) ? parent[key] : undefined;
  requireValue(key !== 'activityName' && typeof value === 'string' && value.trim() &&
    !value.includes('{{') && !value.includes('${'),
    `Resource binding for ${node.name} must point to an existing literal activity input: ${path.join('.')}.`);
  return { parent, key, value };
}

// Use declared names so plain strings, graph IDs, and runtime expressions are never inferred as resources.
export async function resolveResources(flow, bindings, lookup) {
  if (!bindings.length) return flow;
  const resolved = structuredClone(flow);
  const fields = new Set();
  for (const { activity, event, input, name, path, parentInput } of bindings) {
    let graph = resolved;
    if (event) {
      const eventFlows = Array.isArray(resolved.eventFlows) ? resolved.eventFlows : [];
      const matches = eventFlows.filter((candidate) => candidate?.event === event);
      requireValue(matches.length === 1, `Resource binding must match one event graph named ${event}.`);
      [graph] = matches;
    }
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const matches = nodes.filter((node) => node?.name === activity);
    requireValue(matches.length === 1, `Resource binding must match one activity named ${activity}.`);
    const [node] = matches;
    const activityType = node.activityName ?? node.properties?.activityName;
    requireValue(typeof activityType === 'string' && apiName.test(activityType),
      `Webex API activity name is missing or invalid for ${activity}.`);

    const inputPath = path ?? fieldPath(node, input);
    const field = literalField(node, inputPath);
    const key = JSON.stringify([event ?? null, activity, inputPath]);
    requireValue(!fields.has(key), `Resource binding is duplicated for ${activity}.${inputPath.join('.')}.`);
    fields.add(key);
    const parentValue = parentInput ? literalField(node, fieldPath(node, parentInput)).value : undefined;
    field.parent[field.key] = await lookup({ activity, activityType, input, name, parentInput, parentValue });
  }
  return resolved;
}
