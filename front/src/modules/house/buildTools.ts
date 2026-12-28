import type { Component } from 'vue'
import type { OpeningKind } from '@/types'
import { AppWindow, BrickWall, DoorOpen, Hammer, Lightbulb, MousePointer2, RectangleHorizontal, SquareDashed } from '@lucide/vue'

/** What a click or drag on the plan does. */
export type BuildTool = 'select' | 'room' | 'wall' | OpeningKind | 'light' | 'demolish'

/** Up to the ceiling, or a half wall. */
export type WallHeight = 'full' | 'half'

export const HALF_WALL_MM = 1100

export interface BuildToolInfo {
  value: BuildTool
  label: string
  icon: Component
  key: string
  hint: string
}

export const BUILD_TOOLS: BuildToolInfo[] = [
  { value: 'select', label: 'Selecionar', icon: MousePointer2, key: 'V', hint: 'Clique para selecionar. No cômodo selecionado, arraste os pontos azuis para mover as paredes.' },
  { value: 'room', label: 'Cômodo', icon: RectangleHorizontal, key: 'C', hint: 'Arraste de um canto ao outro. Dentro de um cômodo, separa um pedaço dele.' },
  { value: 'wall', label: 'Parede', icon: BrickWall, key: 'P', hint: 'Arraste para levantar uma parede. De um lado ao outro, ela divide o cômodo; fechando um retângulo, cria um.' },
  { value: 'door', label: 'Porta', icon: DoorOpen, key: 'O', hint: 'Clique na parede onde fica a porta.' },
  { value: 'window', label: 'Janela', icon: AppWindow, key: 'J', hint: 'Clique na parede onde fica a janela.' },
  { value: 'passage', label: 'Vão', icon: SquareDashed, key: 'L', hint: 'Clique na parede onde fica o vão.' },
  { value: 'light', label: 'Luz', icon: Lightbulb, key: 'I', hint: 'Clique onde fica a luminária.' },
  { value: 'demolish', label: 'Demolir', icon: Hammer, key: 'X', hint: 'Clique numa parede para abri-la inteira, ou numa porta, janela ou vão para fechar a parede.' },
]

export const isOpeningTool = (tool: BuildTool): tool is OpeningKind => tool === 'door' || tool === 'window' || tool === 'passage'
