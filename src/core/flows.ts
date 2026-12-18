// Power Automate flows from the [flow: Name (Input, Input)] layer-name tag.
//
// The click runs the flow with `'Name'.Run(...)`, passing the values of the input layers named in
// the tag. For each flow the converter also writes a starter flow definition: a Power Apps (V2)
// trigger whose inputs match what the app passes, and a "Respond to a Power App" step. Makers add
// their own steps between the two in Power Automate. The definition has the shape a solution's
// Workflows/*.json file needs, so solution packaging can include it.

export type FlowInputType = 'string' | 'number' | 'boolean';

export interface FlowInput {
  /** The layer name as written in the tag. */
  title: string;
  type: FlowInputType;
}

export interface FlowUse {
  /** The flow's display name as written in the tag. */
  name: string;
  inputs: FlowInput[];
}

/** One flow for a solution: the same shape solution packaging takes (SolutionFlow). */
export interface FlowDefinition {
  /** Unique name, no spaces. */
  name: string;
  displayName: string;
  /** Lowercase GUID, stable for the same display name. */
  workflowId: string;
  /** The flow's clientdata JSON. */
  json: string;
  /** Logical names of the connection references the flow uses (none for a starter flow). */
  connectionReferences: string[];
}

/** How the app calls the flow: `'Send approval'.Run(a, b)`. */
export function flowRunFx(name: string, args: string[]): string {
  return `'${name.replace(/'/g, "''")}'.Run(${args.join(', ')})`;
}

const CONTENT_HINT: Record<FlowInputType, string> = { string: 'TEXT', number: 'NUMBER', boolean: 'BOOLEAN' };
const KEY_BASE: Record<FlowInputType, string> = { string: 'text', number: 'number', boolean: 'boolean' };

/** The flow's clientdata: a Power Apps (V2) trigger with the inputs in the order the app passes
 *  them (all required, so Power Apps keeps that order), and a Respond to a Power App step. */
export function flowClientData(use: FlowUse): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const used: Record<string, number> = {};
  for (const i of use.inputs) {
    const base = KEY_BASE[i.type];
    const k = used[base] ? `${base}_${used[base]}` : base;
    used[base] = (used[base] ?? 0) + 1;
    properties[k] = {
      title: i.title,
      type: i.type,
      'x-ms-dynamically-added': true,
      description: `Please enter ${i.title}`,
      'x-ms-content-hint': CONTENT_HINT[i.type],
    };
  }
  return {
    properties: {
      connectionReferences: {},
      definition: {
        $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
        contentVersion: '1.0.0.0',
        parameters: {
          $connections: { defaultValue: {}, type: 'Object' },
          $authentication: { defaultValue: {}, type: 'SecureObject' },
        },
        triggers: {
          manual: {
            type: 'Request',
            kind: 'PowerAppV2',
            inputs: { schema: { type: 'object', properties, required: Object.keys(properties) } },
          },
        },
        actions: {
          Respond_to_a_Power_App: {
            runAfter: {},
            type: 'Response',
            kind: 'PowerApp',
            inputs: {
              statusCode: 200,
              body: { status: 'done' },
              schema: { type: 'object', properties: { status: { title: 'status', 'x-ms-dynamically-added': true, type: 'string' } } },
            },
          },
        },
      },
      templateName: '',
    },
    schemaVersion: '1.0.0.0',
  };
}

/** A GUID made from text, so the same flow name always gets the same id. */
export function stableGuid(text: string): string {
  // Four 32-bit FNV-1a hashes with different seeds; enough to tell flows apart in one solution.
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((seed) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  });
  const hex = words.join('');
  const v = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${v}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Every flow the screens run, once each (the first use decides the inputs). */
export function collectFlows(results: { flows?: FlowUse[] }[]): FlowUse[] {
  const out = new Map<string, FlowUse>();
  for (const f of results.flatMap((r) => r.flows ?? [])) {
    const key = f.name.toLowerCase();
    if (!out.has(key)) out.set(key, f);
  }
  return [...out.values()];
}

/**
 * Starter flow definitions for a solution, one per flow the app runs. Pass the app name as scope
 * so two apps with a flow of the same name get different ids and do not replace each other's flow
 * when both are imported into one environment.
 */
export function flowDefinitions(results: { flows?: FlowUse[] }[], scope?: string): FlowDefinition[] {
  return collectFlows(results).map((f) => ({
    name: f.name.replace(/[^A-Za-z0-9]/g, '') || 'Flow',
    displayName: f.name,
    workflowId: stableGuid('flow:' + (scope ? scope.trim().toLowerCase() + ':' : '') + f.name.toLowerCase()),
    json: JSON.stringify(flowClientData(f)),
    connectionReferences: [],
  }));
}

/** Checklist steps: create (or import) each flow and add it to the app. */
export function flowSteps(results: { flows?: FlowUse[] }[]): string[] {
  return collectFlows(results).map((f) => {
    const ins = f.inputs.length ? ` with ${f.inputs.length === 1 ? 'one input' : `${f.inputs.length} inputs`} (${f.inputs.map((i) => `${i.title}: ${i.type === 'string' ? 'text' : i.type === 'boolean' ? 'yes/no' : 'number'}`).join(', ')})` : '';
    return `Add the flow "${f.name}" (Power Automate pane > Add flow). If it does not exist yet, create an instant flow with the Power Apps (V2) trigger${ins} and a "Respond to a Power App" step, or import it with the solution.`;
  });
}
