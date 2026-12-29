// The JSON the API speaks. Its types are written by `laravel front:contract`; here are the names the
// app prefers for some of them and what isn't a resource: forms, streams and errors.
import type {
  Accessory,
  Account,
  Fastening,
  FurnitureInput,
  JointMethod,
  Light,
  MaterialCandidate,
  Part,
  SceneModel,
  Setting,
  Wall,
  Workshop,
} from './api'

export type * from './api'

// `Part`, `Wall`, `Light` and `JointMethod` are also what the 3D scenes and the engine call their own...
export type FurniturePart = Part
export type FurnitureAccessory = Accessory
export type FasteningSettings = Fastening
export type JoinMethod = JointMethod
export type WallSide = Wall
export type HouseLight = Light
export type Settings = Setting
export type SampleDataResult = Workshop

/** What removing a record of the catalog answers: the shared one it had changed, when there was one. */
export interface Restored<T> {
  restored: T | null
}

/** What it takes to keep a new model; only the name can change later. */
export type SceneModelInput = Pick<SceneModel, 'name'> & Partial<Pick<SceneModel, 'source' | 'source_id' | 'width_mm' | 'height_mm' | 'depth_mm' | 'thumbnail'>> & { file?: Blob }

/** `GET /assistant`: whether the design assistant can answer, and with which model. */
export interface AssistantStatus {
  configured: boolean
  model: string
}

/** One message of a furniture's chat, as `GET /furniture/{id}/assistant` reads it back. */
export interface AssistantEntry {
  role: 'user' | 'assistant'
  text: string
  /** What the assistant did in that reply ("Adicionou 4 peças"…). */
  actions: string[]
}

export interface AssistantConversation extends AssistantStatus {
  messages: AssistantEntry[]
}

/** `POST /furniture/{id}/assistant`: the request, the editor's unsaved draft and the problems its analysis found. */
export interface AssistantTurnInput {
  message: string
  furniture: FurnitureInput
  issues: string[]
}

/** What the assistant streams back while it works on a turn. */
export type AssistantEvent =
  | { type: 'text', delta: string }
  | { type: 'action', id: string, name: string, label: string }
  | { type: 'action_done', id: string, ok: boolean }
  | { type: 'draft', furniture: FurnitureInput }
  | { type: 'done' }
  | { type: 'error', message: string }

/** 422 body returned by the API when validation fails. */
export interface ValidationErrorBody {
  message: string
  errors: Record<string, string[]>
}

export interface LoginInput {
  email: string
  password: string
  device_name?: string
}

export interface RegisterInput {
  name: string
  email: string
  password: string
  password_confirmation: string
  /** Name of the company to start; the user's own name without it. */
  tenant_name?: string
  device_name?: string
}

/** Returned by login and registration: the account plus a Bearer token shown only once. */
export interface AuthSession extends Account {
  token: string
}

/** Access given to another program, such as an MCP client. Its text is only known when it's created. */
export interface ApiToken {
  id: number
  name: string
  created_at: string
}

/** What to import from; at least one of them. */
export interface MaterialImportInput {
  url: string
  text: string
  files: File[]
}

export type MaterialImportEvent =
  | { type: 'step', id: string, label: string }
  | { type: 'step_done', id: string, ok: boolean }
  | { type: 'materials', materials: MaterialCandidate[] }
  /** Something couldn't be read; `blocked` when the site refuses automated readers. */
  | { type: 'warning', message: string, blocked: boolean }
  | { type: 'done' }
  | { type: 'error', message: string }

/** `token` and `email` come from the link in the e-mail. */
export interface PasswordResetInput {
  token: string
  email: string
  password: string
  password_confirmation: string
}
