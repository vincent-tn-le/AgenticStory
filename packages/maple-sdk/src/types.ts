export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

export interface ConnectOptions {
  /** Base URL of Mode A control-plane, e.g. http://127.0.0.1:8765 */
  url?: string;
  /** Optional fetch impl (tests) */
  fetch?: typeof fetch;
}

export interface PlayerState {
  id: number;
  name: string;
  mapId: number;
  x: number;
  y: number;
  foothold?: number | null;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  job: number;
  level: number;
  exp: number;
  mesos: number;
}

export interface MobState {
  objectId: number;
  id: number;
  name: string;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  alive: boolean;
}

export interface DropState {
  objectId: number;
  meso: number;
  itemId: number;
  quantity: number;
  x: number;
  y: number;
}

export interface NpcState {
  objectId: number;
  id: number;
  name: string;
  x: number;
  y: number;
}

export interface PortalState {
  id: number;
  name: string;
  targetMap: number;
  x: number;
  y: number;
}

export interface InventoryItem {
  slot: number;
  itemId: number;
  quantity: number;
}

export interface GameState {
  mode: "live" | "demo" | string;
  player: PlayerState;
  inventory: Record<string, InventoryItem[]>;
  mobs: MobState[];
  npcs: NpcState[];
  drops: DropState[];
  portals: PortalState[];
}

export interface AttachResult {
  token: string;
  mode: string;
  character: string;
  id?: number;
  mapId?: number;
}

export interface MoveResult {
  ok: boolean;
  x: number;
  y: number;
  mode: string;
}

export interface AttackResult {
  ok: boolean;
  objectId?: number;
  mobId?: number;
  damage?: number;
  hpBefore?: number;
  hpAfter?: number;
  /** Live: true when Cosmic broadcast a close-range / ranged attack packet. */
  visible?: boolean;
  ranged?: boolean;
  skill?: number;
  stance?: number;
  error?: string;
  mode?: string;
}

export interface LootResult {
  ok: boolean;
  objectId?: number;
  /** too_far | not_available | already_picked | too_soon | loot_failed | no_drop */
  error?: string;
  mode?: string;
  dx?: number;
  dy?: number;
}
