import type { LogicTags } from './logic';
// Intermediate representation shared by the Figma plugin adapter and the REST adapter.
// Every coordinate is in Figma pixels, relative to the parent IR node.

export interface RGBA {
  r: number; // 0-255
  g: number;
  b: number;
  a: number; // 0-1
}

export type Paint =
  | { kind: 'solid'; color: RGBA }
  | { kind: 'image'; ref: string; scaleMode: 'FILL' | 'FIT' | 'CROP' | 'TILE' | 'STRETCH'; opacity: number }
  | {
      kind: 'gradient';
      stops: { color: RGBA; position: number }[];
      /** LINEAR, RADIAL, ANGULAR or DIAMOND (Figma's GRADIENT_ suffix); linear when unknown. */
      type?: string;
      /** Figma's gradient handles in 0..1 layer space: start, end, width. Top to bottom when unknown. */
      handles?: { x: number; y: number }[];
    };

export interface TextStyle {
  fontFamily: string;
  fontWeight: number;
  fontSize: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: RGBA | null;
  lineHeightPx: number | null; // null = auto
  letterSpacing: number;
  textCase: 'ORIGINAL' | 'UPPER' | 'LOWER' | 'TITLE';
}

export interface TextSegment {
  characters: string;
  style: TextStyle;
}

export interface TextInfo {
  characters: string;
  style: TextStyle; // dominant style
  segments: TextSegment[]; // one per styled run (length 1 when uniform)
  alignH: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED';
  alignV: 'TOP' | 'CENTER' | 'BOTTOM';
  autoResize: 'NONE' | 'WIDTH_AND_HEIGHT' | 'HEIGHT' | 'TRUNCATE';
}

export interface AutoLayout {
  mode: 'HORIZONTAL' | 'VERTICAL';
  gap: number;
  padding: { top: number; right: number; bottom: number; left: number };
  primary: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
  counter: 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
  wrap: boolean;
}

/** How a layer follows its parent when the parent resizes (Figma constraints, plugin API names). */
export type Constraint = 'MIN' | 'MAX' | 'CENTER' | 'STRETCH' | 'SCALE';

export interface LayoutChild {
  grow: number; // layoutGrow: 1 = fill along parent's primary axis
  stretch: boolean; // fills parent's counter axis
  absolute: boolean; // ignores parent's auto layout
}

export interface Shadow {
  radius: number;
  offsetX: number;
  offsetY: number;
  color: RGBA;
}

export type NodeType =
  | 'FRAME'
  | 'GROUP'
  | 'COMPONENT'
  | 'INSTANCE'
  | 'SECTION'
  | 'TEXT'
  | 'RECTANGLE'
  | 'ELLIPSE'
  | 'LINE'
  | 'VECTOR' // vector, boolean op, star, polygon
  | 'OTHER';

export interface IRNode {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  opacity: number;
  fills: Paint[];
  strokes: Paint[];
  strokeWeight: number;
  strokeDashed: boolean;
  radii: [number, number, number, number]; // tl, tr, br, bl
  clips: boolean;
  isMask: boolean;
  shadow: Shadow | null;
  blurred: boolean;
  /** Effects and blending Power Apps cannot draw (optional: older adapters leave them out). */
  innerShadow?: boolean;
  blendMode?: string;
  layout: AutoLayout | null;
  child: LayoutChild;
  constraints: { h: Constraint; v: Constraint };
  text: TextInfo | null;
  componentName: string | null; // main component (or component set) name for instances
  /** Component description (main component's for instances); used as the screen reader label. */
  description?: string;
  /** For instances (and main components): which component and variant this is. */
  component?: ComponentRef | null;
  /** Component properties this layer is wired to (clean names, without Figma's #id suffix). */
  propRefs?: { characters?: string; visible?: string };
  /** Prototype overlay settings, for frames that open as overlays. */
  overlay?: OverlaySettings | null;
  /** Figma variables bound to this node: slot -> variable id (see VarSlot). */
  vars: Partial<Record<VarSlot, string>>;
  /** Prototype interactions that run on click. */
  reactions: Reaction[];
  /** App logic from tags in the layer name, like [notify: Saved] (see logic.ts). */
  logic?: LogicTags;
  children: IRNode[];
}

export type VarSlot =
  | 'fill'
  | 'stroke'
  | 'strokeWeight'
  | 'gap'
  | 'paddingTop'
  | 'paddingRight'
  | 'paddingBottom'
  | 'paddingLeft'
  | 'radiusTL'
  | 'radiusTR'
  | 'radiusBR'
  | 'radiusBL'
  | 'textColor'
  | 'fontSize'
  | 'fontFamily'
  | 'characters'
  | 'visible'
  | 'width'
  | 'height';

export type Reaction =
  | { kind: 'navigate'; targetId: string; targetName: string | null }
  | { kind: 'back' }
  | { kind: 'url'; url: string }
  /** Open an overlay; 'swap' replaces the overlay that is open. */
  | { kind: 'overlay'; targetId: string; targetName: string | null; swap?: boolean }
  | { kind: 'close' }
  /** Interactive component: switch this instance to another variant. */
  | { kind: 'changeTo'; targetId: string }
  | { kind: 'scrollTo'; targetId: string };

export interface ComponentRef {
  /** Main component id. */
  id: string;
  /** Component set id when the main component is a variant. */
  setId: string | null;
  /** setId ?? id: instances with the same key are one Power Apps component. */
  key: string;
  /** Component set name, else the component name. */
  name: string;
  /** Variant properties of the main component, e.g. { State: 'Hover', Size: 'Large' }. */
  variant: Record<string, string>;
  /** Text and boolean component property values set on this instance (clean names). */
  props: Record<string, string | boolean>;
}

export interface OverlaySettings {
  position: 'CENTER' | 'TOP_LEFT' | 'TOP_CENTER' | 'TOP_RIGHT' | 'BOTTOM_LEFT' | 'BOTTOM_CENTER' | 'BOTTOM_RIGHT' | 'MANUAL';
  /** Dimmed backdrop color, null for none. */
  background: RGBA | null;
  closeOnOutside: boolean;
}

/** Figma variables in the REST /v1/files/:key/variables/local "meta" shape. */
export interface VariablesMeta {
  variables: Record<string, {
    id: string;
    name: string;
    variableCollectionId: string;
    resolvedType: 'COLOR' | 'FLOAT' | 'STRING' | 'BOOLEAN';
    valuesByMode: Record<string, unknown>;
    remote?: boolean;
  }>;
  variableCollections: Record<string, {
    id: string;
    name: string;
    modes: { modeId: string; name: string }[];
    defaultModeId: string;
  }>;
}

/** Rasterised content gathered by an adapter for nodes the planner asked for. Values are data: URIs. */
export interface Assets {
  nodes: Map<string, string>; // node id -> data URI (svg or png of the whole node)
  imageFills: Map<string, string>; // image fill ref -> data URI
}

export const emptyAssets = (): Assets => ({ nodes: new Map(), imageFills: new Map() });
