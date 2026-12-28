import type { BillOfMaterials, BudgetStatus } from './BillOfMaterials'
import { MaterialSpec } from '@/domain/material'
import { hardwareKindLabels, materialUnitLabels } from '@/lib/format'

/** What the report is about, printed at the top of each file. */
export interface ReportHeader {
  name: string
  /** Overall size, for one furniture. */
  size?: { width_mm: number, height_mm: number, depth_mm: number }
  /** What the list covers, for several. */
  furniture?: Array<{ name: string, quantity: number }>
  date: Date
  currency: string
}

const STATUS_LABELS: Record<BudgetStatus, string> = {
  included: 'sim',
  short: 'em parte',
  missing: 'não',
}

/**
 * Spreadsheet exports for the workshop. Semicolons and decimal commas, the way
 * Excel and LibreOffice open CSV files in Brazilian Portuguese.
 */
export class ProductionCsv {
  readonly bom: BillOfMaterials
  readonly header: ReportHeader

  constructor(bom: BillOfMaterials, header: ReportHeader) {
    this.bom = bom
    this.header = header
  }

  /** Cut list, stock, hardware, accessories and totals. */
  billOfMaterials(): string {
    const { bom } = this
    const several = Boolean(this.header.furniture)
    const rows: Cell[][] = [
      ...this.title('Lista de materiais'),
      [],
      ['Peças'],
      ['Código', 'Peça', 'Módulo', 'Material', 'Corte: comprimento (mm)', 'Corte: largura (mm)', 'Espessura (mm) ou seção', 'Fita de borda', 'Cortes em ângulo', 'Final: comprimento (mm)', 'Final: largura (mm)', 'Quantidade', 'Pedaços por peça', ...(several ? ['Móveis'] : [])],
      ...bom.parts.map(row => [
        row.code,
        row.names.join(', '),
        row.modules.join(', '),
        row.material.name,
        num(row.length),
        row.type === 'bar' ? '' : num(row.width),
        row.type === 'bar' ? MaterialSpec.of(row.material).sizeLabel : num(row.thickness),
        row.banding,
        row.angles,
        num(row.finished.length),
        row.type === 'bar' ? '' : num(row.finished.width),
        row.quantity,
        row.piecesPerPart,
        ...(several ? [row.furniture.map(f => `${f.name} (${f.quantity})`).join(', ')] : []),
      ]),
      [],
      ['Materiais'],
      ['Material', 'Quantidade', 'Unidade', 'Peças', 'Área (m²)', 'Comprimento (m)', 'Aproveitamento (%)', `Valor (${this.header.currency})`],
      ...bom.materials.map(line => [
        line.material.name,
        line.stock_units,
        line.linear ? 'barra' : materialUnitLabels[line.material.unit],
        line.parts,
        line.linear ? '' : num(line.area_m2, 2),
        num(line.length_m, 2),
        line.utilization === null ? '' : num(line.utilization * 100, 0),
        money(line.cost),
      ]),
      [],
      ['Fita de borda'],
      ['Fita', 'Para', 'Espessura (mm)', 'Metros', 'A comprar', `Valor (${this.header.currency})`],
      ...bom.banding.map(line => [
        line.tape?.name ?? 'sem fita cadastrada',
        line.sheets.map(m => m.name).join(', '),
        num(line.thickness, 2),
        num(line.length_m, 2),
        num(line.quantity, 2),
        money(line.cost),
      ]),
      [],
      ['Ferragens previstas'],
      ['Tipo', 'Ferragem', 'Quantidade', 'Item do catálogo'],
      ...bom.hardware.map(({ line, material }) => [hardwareKindLabels[line.kind], line.spec, line.quantity, material?.name ?? 'sem item cadastrado']),
      [],
      ['Compra de ferragens'],
      ['Item', 'Quantidade', 'Unidade', `Valor (${this.header.currency})`, 'No orçamento'],
      ...bom.purchases.map(p => [p.material.name, p.quantity, materialUnitLabels[p.material.unit], money(p.cost), STATUS_LABELS[p.status]]),
      [],
      ['Acessórios e acabamentos'],
      ['Item', 'Quantidade', `Valor (${this.header.currency})`],
      ...bom.accessories.map(a => [a.material.name, a.quantity, money(a.cost)]),
      [],
      ['Materiais', money(bom.materialsCost)],
      ['Fita de borda', money(bom.bandingCost)],
      ['Acessórios', money(bom.accessoriesCost)],
      ['Total estimado', money(bom.total)],
      ...(bom.pendingHardwareCost > 0
        ? [['Ferragens fora do orçamento', money(bom.pendingHardwareCost)], ['Total com ferragens', money(bom.total + bom.pendingHardwareCost)]]
        : []),
    ]

    return toCsv(rows)
  }

  /** One line per piece: on which sheet or bar, where, and turned or not. */
  cutPlan(): string {
    const { bom } = this
    const rows: Cell[][] = [
      ...this.title('Plano de corte'),
      [],
      ['Material', 'Chapa / barra', 'Código', 'Peça', 'Comprimento (mm)', 'Largura (mm)', 'X (mm)', 'Y (mm)', 'Girada', 'Cortes em ângulo'],
    ]

    for (const plan of bom.plan.sheetPlans) {
      for (const sheet of plan.sheets) {
        const label = `Chapa ${sheet.index + 1} de ${plan.sheets.length}`
        for (const placed of sheet.pieces) {
          rows.push([plan.material.name, label, bom.pieceLabel(placed.piece), placed.piece.name, num(placed.length), num(placed.width), num(placed.x), num(placed.y), placed.rotated ? 'sim' : 'não', bom.anglesOf(placed.piece)])
        }
      }
      for (const piece of plan.unplaced)
        rows.push([plan.material.name, 'não cabe', bom.pieceLabel(piece), piece.name, num(piece.length), num(piece.width), '', '', '', bom.anglesOf(piece)])
    }

    for (const plan of bom.plan.barPlans) {
      for (const bar of plan.bars) {
        const label = `Barra ${bar.index + 1} de ${plan.bars.length}`
        for (const cut of bar.cuts)
          rows.push([plan.material.name, label, bom.pieceLabel(cut.piece), cut.piece.name, num(cut.length), '', num(cut.start), '', '', bom.anglesOf(cut.piece)])
      }
    }

    for (const plan of bom.plan.loosePlans) {
      for (const piece of plan.pieces)
        rows.push([plan.material.name, 'sem medida de estoque', bom.pieceLabel(piece), piece.name, num(piece.length), piece.width ? num(piece.width) : '', '', '', '', bom.anglesOf(piece)])
    }

    return toCsv(rows)
  }

  private title(kind: string): Cell[][] {
    const { name, size, furniture, date } = this.header
    return [
      [kind, name],
      ...(size ? [['Medidas (mm)', `${num(size.width_mm)} × ${num(size.height_mm)} × ${num(size.depth_mm)}`]] : []),
      ['Gerado em', date.toLocaleString('pt-BR')],
      ...(furniture ? [[], ['Móveis', 'Quantidade'], ...furniture.map(f => [f.name, f.quantity])] : []),
    ]
  }
}

type Cell = string | number

function num(value: number, digits = 1): string {
  return value.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: digits })
}

function money(value: number): string {
  return value.toLocaleString('pt-BR', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function toCsv(rows: Cell[][]): string {
  return rows.map(row => row.map(escape).join(';')).join('\r\n')
}

function escape(cell: Cell): string {
  const text = String(cell)
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
