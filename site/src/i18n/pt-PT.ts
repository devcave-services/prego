import { totals } from './figures'

const number = new Intl.NumberFormat('pt-PT')
const money = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })

/** Every text of the site. The other language has this same shape. */
const copy = {
  meta: {
    home: { title: 'Martellus: projeto de móveis em 3D com plano de corte e orçamento', description: 'Desenhe móveis de madeira e tubo metálico em 3D no navegador. O Martellus escolhe as ferragens, verifica se o móvel se aguenta, calcula o material e entrega o plano de corte.' },
    features: { title: 'Funcionalidades do Martellus: desenho, análise, corte e planta', description: 'Desenho em 3D, ferragens e análise da estrutura, orçamento, plano de corte, planta da casa, assistente e trabalho em equipa: tudo o que o Martellus faz.' },
    plans: { title: 'Planos do Martellus', description: 'Planos do Martellus para quem projeta sozinho, para oficinas com equipa e para quem tem várias empresas.' },
    contact: { title: 'Contacto: fale com o Martellus', description: 'Dúvidas sobre o Martellus, os planos ou um problema na utilização? Escreva-nos.' },
  },
  /** The words of llms.txt that aren't on the pages (see src/llms.ts). */
  llms: { pages: 'Páginas', features: 'Funcionalidades', plans: 'Planos', questions: 'Perguntas frequentes', other: 'Outros idiomas', app: 'Aplicação' },
  nav: { features: 'Funcionalidades', plans: 'Planos', contact: 'Contacto', login: 'Entrar', register: 'Criar conta', menu: 'Menu', language: 'Idioma', main: 'Principal' },
  footer: ['Do latim medieval', ': martelo.'],
  hero: {
    title: 'Do projeto à última martelada.',
    text: 'O Martellus desenha móveis de madeira e tubo metálico em 3D, escolhe as ferragens, verifica se se aguentam de pé e entrega o plano de corte.',
    strike: 'Dar uma martelada',
  },
  chapters: {
    draw: {
      title: 'Desenhe peça a peça',
      text: 'Construa com placa, madeira maciça e tubo metálico, em qualquer ângulo. Comece do zero, de um módulo pronto ou com um pedido ao assistente. Trocou a placa de 15 por uma de 18 mm? As outras peças ajustam-se e a medida exterior mantém-se.',
      figures: [
        { value: number.format(totals.parts), label: 'peças neste aparador' },
        { value: totals.size.map(n => number.format(n)).join(' × '), label: 'mm por fora' },
      ],
    },
    test: {
      title: 'Abra antes de cortar',
      text: 'As portas rodam e as gavetas deslizam no ecrã, com as folgas reais. Se uma bate na outra, se a prateleira vai ceder ou se o móvel tomba com a porta aberta, fica a saber agora.',
      figures: [
        { value: `${number.format(totals.weight_kg)} kg`, label: 'de peso próprio' },
        { value: '3 mm', label: 'de folga entre as frentes' },
      ],
    },
    fasten: {
      title: 'Cada parafuso no seu lugar',
      text: 'Encoste uma peça a outra e a ligação aparece: parafuso, cavilha, minifix, dobradiça, corrediça ou soldadura, com quantidade, medida e posição. Pode trocar qualquer uma.',
      figures: [
        { value: number.format(totals.joints), label: 'ligações' },
        { value: number.format(totals.fasteners), label: 'ferragens, uma a uma' },
      ],
    },
    cut: {
      title: 'Do desenho para a serra',
      text: 'As mesmas peças, encaixadas nas placas e nas barras, a contar com a largura do disco e o acerto das bordas. Sai em CSV ou impresso, com a lista de compras e o custo.',
      figures: [
        { value: `${totals.sheets} placas e ${totals.bars} barra`, label: 'para comprar' },
        { value: money.format(totals.cost), label: 'em placas e barras, com preços de exemplo' },
      ],
    },
    place: {
      title: 'Veja-o no sítio',
      text: 'Desenhe a planta com portas, janelas e luzes, e ponha o móvel onde vai ficar. O Martellus avisa se tapa a janela ou se a porta não abre.',
      figures: [] as Array<{ value: string, label: string }>,
    },
  },
  assistant: {
    title: 'Ou diga apenas o que quer',
    text: [
      'O assistente monta o móvel com os seus materiais, à sua frente. Depois é só pedir ajustes, ou puxar as peças com o rato.',
      'Usa o Claude Code, o Cursor ou outro programa com MCP? Ligue-o à sua empresa e peça a partir daí.',
    ],
    all: 'Ver todas as funcionalidades',
    chatLabel: 'Exemplo de conversa com o assistente',
    chat: [
      'Uma estante de 80 × 180 cm com quatro prateleiras, em MDF branco.',
      'Montei-a com placa de 15 mm e 30 cm de profundidade. As prateleiras são reguláveis.',
      'Vai levar livros pesados.',
      'Então compensa passar para 18 mm e pôr uma divisória ao meio, para não ceder. Avanço?',
    ],
  },
  questions: {
    title: 'Perguntas frequentes',
    list: [
      { question: 'Preciso de instalar alguma coisa?', answer: 'Não. O Martellus funciona no navegador do computador. Cria a conta e começa a desenhar.' },
      { question: 'A aplicação está em português de Portugal?', answer: 'Ainda não. Este site está, mas a aplicação usa o português do Brasil: verá «chapa» em vez de «placa» e «metalon» em vez de «tubo metálico».' },
      { question: 'Serve para serralharia?', answer: 'Sim. Tubo, cantoneira, barra chata e perfil em U entram como barras, com soldadura ou parafuso com porca, corte em ângulo e plano de corte por barra.' },
      { question: 'De onde vêm os preços?', answer: 'Dos materiais que registar. Pode escrevê-los ou importá-los de um link, uma fotografia, uma folha de cálculo ou um PDF, e confere tudo antes de guardar.' },
      { question: 'A minha equipa pode usar em conjunto?', answer: 'Pode. Convide as pessoas por e-mail e todos trabalham nos mesmos materiais, móveis e plantas da empresa.' },
      { question: 'A análise substitui um engenheiro?', answer: 'Não. Usa valores médios de catálogo e uma margem de segurança para comparar opções e encontrar pontos fracos. Cargas elevadas e móveis suspensos pesados pedem um profissional.' },
    ],
  },
  ending: 'O próximo móvel começa aqui.',
  features: {
    title: 'Tudo o que faz, da peça ao corte',
    text: 'O mesmo desenho serve para ver, verificar, orçamentar e cortar. Muda uma medida e o resto acompanha.',
    groups: {
      design: {
        title: 'Desenhar',
        text: 'Um editor em 3D, em milímetros, com os materiais que tem.',
        shot: 'O editor de móveis, com as peças prontas à esquerda e as medidas à direita.',
        list: [
          { name: 'Placa, madeira e metal', text: 'MDF, contraplacado, pinho, tubo metálico, cantoneira e vidro no mesmo móvel.' },
          { name: 'Qualquer ângulo', text: 'Rode a peça, corte as pontas a 45° ou deixe o Martellus ajustá-las às vizinhas.' },
          { name: 'Troca de material', text: 'De 15 para 18 mm, ou de um tubo para outro: as peças vizinhas ajustam-se e a medida exterior mantém-se.' },
          { name: 'Módulos prontos', text: 'Armários inferiores, superiores, torres e blocos de gavetas, na medida que pedir.' },
          { name: 'Texturas à escala', text: 'Vinte texturas, ou a fotografia da sua placa, com o veio no sentido certo.' },
        ],
      },
      check: {
        title: 'Verificar',
        text: 'A análise corre a cada alteração e diz o que está errado, e onde.',
        shot: 'O modo Testar: as portas e gavetas abrem no ecrã, e a análise acompanha.',
        list: [
          { name: 'Ferragens automáticas', text: 'Parafusos, cavilhas, minifix, dobradiças, corrediças e soldadura, com medida, quantidade e posição.' },
          { name: 'Prateleiras que cedem', text: 'A flecha ao longo do tempo, conforme o vão, a placa e a carga.' },
          { name: 'Móveis que tombam', text: 'Com a gaveta aberta, alguém apoiado na porta ou um empurrão no topo.' },
          { name: 'Portas e gavetas', text: 'Abrem no ecrã e param onde bateriam. As folgas são verificadas.' },
          { name: 'Física em tempo real', text: 'Puxe, empurre e veja se o móvel escorrega ou cai.' },
        ],
      },
      produce: {
        title: 'Orçamentar e cortar',
        text: 'Do desenho saem a lista de compras e a folha que vai para a oficina.',
        shot: 'O plano de corte, com cada peça na placa.',
        list: [
          { name: 'Plano de corte', text: 'Placas e barras, a contar com o disco da serra e o acerto das bordas.' },
          { name: 'Lista de materiais', text: 'Peças iguais agrupadas e com código, em CSV ou para imprimir.' },
          { name: 'Orla', text: 'Escolhida lado a lado e somada em metros.' },
          { name: 'Custo e stock', text: 'Quanto custa, quanto se desperdiça e o que falta comprar.' },
          { name: 'Importar materiais', text: 'De um link, uma fotografia, uma folha de cálculo ou um PDF. Confere antes de guardar.' },
        ],
      },
      house: {
        title: 'Montar a casa',
        text: 'A planta onde os móveis vão ficar, em 2D e em 3D.',
        shot: 'A planta em 3D, com os móveis no sítio.',
        list: [
          { name: 'Divisões e aberturas', text: 'Portas, janelas, vãos e paredes soltas, com medidas.' },
          { name: 'Avisos de posição', text: 'Porta que bate no móvel, janela tapada, passagem bloqueada.' },
          { name: 'Luzes', text: 'Candeeiros de teto, focos e fitas LED, com lúmenes e temperatura de cor.' },
          { name: 'Imagens para mostrar', text: 'De dia, de noite ou em estúdio, em PNG.' },
          { name: 'Modelos de decoração', text: 'Da biblioteca gratuita Poly Haven ou de um ficheiro seu.' },
        ],
      },
      team: {
        title: 'Trabalhar em conjunto',
        text: 'Toda a oficina, e os programas que já usa, no mesmo projeto.',
        shot: 'Os materiais da empresa, que todos veem e usam.',
        list: [
          { name: 'Empresa com várias pessoas', text: 'Convites por e-mail, e responsáveis que tratam deles.' },
          { name: 'Assistente', text: 'Diga o que quer e ele monta o móvel aberto. Um Ctrl+Z desfaz.' },
          { name: 'MCP', text: 'O Claude Code, o Cursor e outros criam e editam os seus móveis.' },
          { name: 'Catálogo à sua maneira', text: 'Altere um módulo ou uma peça pronta, e a sua empresa passa a usar a sua versão.' },
        ],
      },
    },
  },
  plans: {
    title: 'Um plano para cada oficina',
    text: 'Todos têm o Martellus completo. O que muda é quantas pessoas e empresas o usam.',
    onRequest: 'Preço sob consulta',
    ask: 'Falar sobre este plano',
    list: {
      solo: { name: 'Individual', text: 'Para quem projeta por conta própria.', points: ['1 pessoa', '1 empresa'] },
      workshop: { name: 'Oficina', text: 'Para a equipa que desenha, orçamenta e corta em conjunto.', points: ['Várias pessoas', '1 empresa', 'Convites e responsáveis'] },
      group: { name: 'Várias empresas', text: 'Para quem gere mais do que uma marca ou unidade.', points: ['Várias pessoas', 'Várias empresas na mesma conta', 'Condições combinadas consigo'] },
    },
    included: 'Em todos os planos',
    includes: ['Desenho em 3D', 'Análise da estrutura', 'Orçamento e lista de compras', 'Plano de corte em CSV e impresso', 'Planta da casa em 2D e 3D', 'Assistente e MCP', 'Módulos e peças prontas'],
    tryTitle: 'Quer ver primeiro?',
    tryText: 'Crie uma conta, junte os dados de exemplo e abra um móvel pronto.',
  },
  contact: {
    title: 'Fale connosco',
    text: 'Conte-nos o que faz e do que precisa. Respondemos para o e-mail que deixar aqui.',
    name: 'Nome',
    email: 'E-mail',
    topic: 'Assunto',
    topics: { question: 'Dúvida sobre o Martellus', plans: 'Planos', problem: 'Problema na utilização', other: 'Outro assunto' },
    message: 'Mensagem',
    send: 'Enviar mensagem',
    sending: 'A enviar…',
    sent: 'Mensagem enviada',
    sentText: 'Vamos responder para',
    again: 'Escrever outra',
    failed: 'Não foi possível enviar agora. O seu texto continua aqui: tente novamente daqui a pouco.',
    tooMany: 'Já enviou várias mensagens. Espere uma hora para enviar outra.',
    errors: { name: 'Escreva o seu nome.', email: 'Escreva um e-mail válido, como nome@exemplo.com.', message: 'Escreva a mensagem.' },
    planWanted: 'Tenho interesse no plano {plan}.',
  },
}

export type Copy = typeof copy
export default copy
