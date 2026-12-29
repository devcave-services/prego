import type {
  Account,
  ApiToken,
  AuthSession,
  BuiltModule,
  Furniture,
  FurnitureInput,
  FurnitureModuleInput,
  HardwareSpec,
  HardwareSpecInput,
  House,
  HouseInput,
  Invitation,
  InvitationInput,
  LoginInput,
  Material,
  MaterialFamilyInput,
  MaterialFamilySpec,
  MaterialInput,
  MemberRole,
  PartTemplate,
  PartTemplateEntry,
  PartTemplateInput,
  PasswordResetInput,
  Person,
  RegisterInput,
  RoomType,
  RoomTypeEntry,
  RoomTypeInput,
  SampleDataResult,
  Settings,
  SettingsInput,
  SharedModuleInput,
  SharedPieceInput,
  Standards,
  TenantOption,
} from '@/types'
import { ApiClient } from './ApiClient'
import { AssistantClient } from './AssistantClient'
import { BuildClient } from './BuildClient'
import { CatalogClient } from './CatalogClient'
import { MaterialImportClient } from './MaterialImportClient'
import { ModelLibraryClient } from './ModelLibraryClient'
import { ResourceClient } from './ResourceClient'
import { SceneModelClient } from './SceneModelClient'
import { LocalStorageValue, TabValue } from './StoredValue'
import { TextureClient } from './TextureClient'

export { ApiClient } from './ApiClient'
export { ApiError } from './ApiError'
export { AssistantClient } from './AssistantClient'
export { BuildClient, isBuilt } from './BuildClient'
export type { BuildRequest } from './BuildClient'
export { CatalogClient } from './CatalogClient'
export { MaterialImportClient } from './MaterialImportClient'
export { ResourceClient } from './ResourceClient'

const http = new ApiClient(
  // In production it's `/api`, on the site's own domain; MCP clients are shown the full address...
  new URL(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000/api', globalThis.location?.href).href,
  // Going to another tenant in one tab doesn't take the others along: what they have open is of the first...
  { token: new LocalStorageValue('designeron:token'), tenant: new TabValue('designeron:tenant') },
)

/** Every endpoint of the Martellus API, grouped by resource. */
export const api = {
  http,
  auth: {
    login: (input: LoginInput) => http.post<AuthSession>('/auth/login', input),
    register: (input: RegisterInput) => http.post<AuthSession>('/auth/register', input),
    me: () => http.get<Account>('/auth/me'),
    logout: () => http.post<void>('/auth/logout'),
    /** E-mails a link to choose another password; the answer never tells whether the address has an account. */
    forgotPassword: (email: string) => http.post<void>('/auth/password-resets', { email }),
    resetPassword: (input: PasswordResetInput) => http.put<void>('/auth/password-resets', input),
  },
  mail: {
    /** Whether e-mails really go out, or only reach the API's log. */
    status: () => http.get<{ configured: boolean }>('/mail'),
  },
  tenants: {
    create: (name: string) => http.post<TenantOption>('/tenants', { name }),
  },
  /** The tenant the requests are about, and its people. */
  tenant: {
    update: (name: string) => http.put<TenantOption>('/tenant', { name }),
    remove: () => http.delete('/tenant'),
    people: () => http.get<Person[]>('/tenant/memberships'),
    changeRole: (id: number, role: MemberRole) => http.put<Person>(`/tenant/memberships/${id}`, { role }),
    removePerson: (id: number) => http.delete(`/tenant/memberships/${id}`),
    invitations: () => http.get<Invitation[]>('/tenant/invitations'),
    invite: (input: InvitationInput) => http.post<Invitation>('/tenant/invitations', input),
    cancelInvitation: (id: number) => http.delete(`/tenant/invitations/${id}`),
  },
  receivedInvitations: {
    accept: (id: number) => http.put<Account>(`/received-invitations/${id}`),
    decline: (id: number) => http.delete(`/received-invitations/${id}`),
  },
  tokens: {
    list: () => http.get<ApiToken[]>('/api-tokens'),
    create: (name: string) => http.post<{ token: string }>('/api-tokens', { name }),
    remove: (id: number) => http.delete(`/api-tokens/${id}`),
  },
  materials: new ResourceClient<Material, MaterialInput>(http, '/materials'),
  materialImports: new MaterialImportClient(http),
  textures: new TextureClient(http),
  furniture: new ResourceClient<Furniture, FurnitureInput>(http, '/furniture'),
  furnitureModules: new CatalogClient<BuiltModule, FurnitureModuleInput>(http, '/furniture-modules'),
  partTemplates: new CatalogClient<PartTemplateEntry, PartTemplateInput>(http, '/part-templates'),
  roomTypes: new CatalogClient<RoomTypeEntry, RoomTypeInput>(http, '/room-types'),
  builds: new BuildClient(http),
  standards: {
    get: () => http.get<Standards>('/standards'),
  },
  /** What every tenant sees until it changes it; only for administrators. */
  shared: {
    furnitureModules: new ResourceClient<BuiltModule, SharedModuleInput>(http, '/shared/furniture-modules'),
    partTemplates: new ResourceClient<PartTemplate, SharedPieceInput>(http, '/shared/part-templates'),
    roomTypes: new ResourceClient<RoomType, RoomTypeInput>(http, '/shared/room-types'),
    hardwareSpecs: new ResourceClient<HardwareSpec, HardwareSpecInput>(http, '/shared/hardware-specs'),
    updateMaterialFamily: (id: number, input: MaterialFamilyInput) => http.put<MaterialFamilySpec>(`/shared/material-families/${id}`, input),
  },
  houses: new ResourceClient<House, HouseInput>(http, '/houses'),
  sceneModels: new SceneModelClient(http),
  modelLibrary: new ModelLibraryClient(http),
  settings: {
    get: () => http.get<Settings>('/settings'),
    update: (input: SettingsInput) => http.put<Settings>('/settings', input),
  },
  assistant: new AssistantClient(http),
  sampleData: {
    create: () => http.post<SampleDataResult>('/sample-data'),
  },
}

export type Api = typeof api
