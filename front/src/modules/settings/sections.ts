import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import { Building2, DoorOpen, Palette, Plug, Ruler, Scissors, Users } from '@lucide/vue'

export interface SettingsSection {
  /** Last part of the address: `/configuracoes/<path>`. */
  path: string
  title: string
  description: string
  icon: Component
  load: () => Promise<Component>
}

/** What the settings page is made of, in the order of its menu. The routes come from here too. */
export const SETTINGS_GROUPS: Array<{ title: string, sections: SettingsSection[] }> = [
  {
    title: 'Empresa',
    sections: [
      {
        path: 'empresa',
        title: 'Dados da empresa',
        description: 'O nome dela, os dados de exemplo e a criação de outras empresas.',
        icon: Building2,
        load: () => import('@/modules/tenant/TenantSection.vue'),
      },
      {
        path: 'pessoas',
        title: 'Pessoas e convites',
        description: 'Quem trabalha com você nos mesmos materiais, móveis e plantas.',
        icon: Users,
        load: () => import('@/modules/tenant/PeopleSection.vue'),
      },
    ],
  },
  {
    title: 'Projetos',
    sections: [
      {
        path: 'orcamento',
        title: 'Corte e orçamento',
        description: 'Regras usadas no plano de corte e nos preços dos móveis. Valem para todos da empresa.',
        icon: Scissors,
        load: () => import('@/modules/settings/sections/EstimateSection.vue'),
      },
      {
        path: 'folgas',
        title: 'Folgas e cargas',
        description: 'O que o designer e a análise consideram ao montar e conferir um móvel. Vale para todos da empresa.',
        icon: Ruler,
        load: () => import('@/modules/settings/sections/ClearancesSection.vue'),
      },
      {
        path: 'comodos',
        title: 'Cômodos',
        description: 'Por onde se filtram as peças e os módulos no designer.',
        icon: DoorOpen,
        load: () => import('@/modules/settings/sections/RoomTypesSection.vue'),
      },
    ],
  },
  {
    title: 'Integrações',
    sections: [
      {
        path: 'mcp',
        title: 'Conectar via MCP',
        description: 'Deixe o Claude Code, o Cursor ou outro assistente criar móveis e plantas na sua empresa.',
        icon: Plug,
        load: () => import('@/modules/mcp/McpSection.vue'),
      },
    ],
  },
  {
    title: 'Preferências',
    sections: [
      {
        path: 'aparencia',
        title: 'Aparência',
        description: 'Só para você, neste navegador.',
        icon: Palette,
        load: () => import('@/modules/settings/sections/AppearanceSection.vue'),
      },
    ],
  },
]

export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap(group => group.sections)

export const settingsRoute: RouteRecordRaw = {
  path: '/configuracoes',
  component: () => import('@/modules/settings/SettingsPage.vue'),
  redirect: `/configuracoes/${SETTINGS_SECTIONS[0]!.path}`,
  children: SETTINGS_SECTIONS.map(section => ({ path: section.path, component: section.load, meta: { title: section.title } })),
}
