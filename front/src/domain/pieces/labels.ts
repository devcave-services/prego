import type { HingeEdge, TemplateBehavior, TemplatePlacement } from '@/types'

export const placementLabels: Record<TemplatePlacement, { label: string, hint: string }> = {
  side: { label: 'Lateral', hint: 'Vertical, ao lado do móvel, na altura e profundidade dele' },
  divider: { label: 'Divisória', hint: 'Vertical, no meio do vão, entre base e tampo' },
  horizontal: { label: 'Em cima', hint: 'Horizontal, em cima do móvel (tampo, tampa)' },
  shelf: { label: 'Prateleira', hint: 'Horizontal, no meio do maior vão livre entre as laterais' },
  back: { label: 'Fundo', hint: 'Atrás de tudo, encostado na parede' },
  front: { label: 'Frente', hint: 'Na frente do móvel (portas, painéis)' },
  bottom: { label: 'Base', hint: 'Embaixo, entre as laterais quando não há outra base' },
  bay: { label: 'Entre as laterais', hint: 'Ocupa o vão inteiro entre as laterais, da base ao tampo' },
  gap: { label: 'Vão livre', hint: 'Ocupa o maior vão livre entre as laterais (gavetas, nichos)' },
  under: { label: 'Embaixo do móvel', hint: 'Sob o móvel, que sobe se estiver no chão (pés, rodapé)' },
  counter: { label: 'Bancada', hint: 'Sobre cada conjunto de módulos baixos' },
  facing: { label: 'Sobre um painel', hint: 'Na frente do maior painel fixo' },
  frame: { label: 'Sob o tampo', hint: 'Logo abaixo do painel mais alto, entre as pernas' },
  free: { label: 'Solta', hint: 'Em cima do móvel, com medidas próprias' },
}

export const behaviorLabels: Record<TemplateBehavior, string> = {
  none: 'Fixa',
  hinge: 'Dobradiça (abre girando)',
  slide: 'Gaveta com corrediças',
}

export const hingeEdgeLabels: Record<HingeEdge, string> = {
  left: 'Esquerda',
  right: 'Direita',
  bottom: 'Embaixo',
  top: 'Em cima',
  back: 'Atrás',
  front: 'Frente',
}
