# Site do Martellus

A página que apresenta o Martellus, separada da aplicação. Vue 3 e three.js, sem servidor: o
`npm run build` escreve o HTML com todo o texto dentro, para os buscadores lerem sem executar nada.

```bash
npm install
npm run dev       # http://127.0.0.1:5174; "Entrar" e "Criar conta" abrem o front em :5173
npm run build     # dist/, pronto para qualquer servidor de arquivos
npm run preview
```

| Onde | O quê |
| --- | --- |
| `src/i18n/{pt-PT,en}.ts` | Todos os textos, um arquivo por idioma. O `pt-PT.ts` define a forma; o TypeScript acusa o que faltar no outro |
| `src/site.ts` | As páginas e o endereço de cada uma em cada idioma |
| `src/prices.ts` | O preço de cada plano. Vazio = "Preço sob consulta" |
| `src/pages/`, `src/components/`, `src/style.css` | As páginas, o cabeçalho e o rodapé |
| `src/api.ts` | O envio do formulário de contato |
| `src/scene/Stage.ts` | A câmera, as cores de fundo e o que acontece em cada ponto da rolagem |
| `src/scene/{HammerScene,Sideboard,RoomScene}.ts` | O martelo, o aparador e a sala |
| `src/scene/{showcase,totals}.json` | O aparador e os números dele nos textos, calculados pelo motor da aplicação |
| `public/shots/` | Fotos da aplicação (1600 × 1000), com os dados de exemplo |
| `src/llms.ts` | O `llms.txt` |
| `scripts/prerender.mjs` | Escreve um HTML por página e idioma, o sitemap e o `llms.txt` |

## Páginas e idiomas

| | Português (Portugal) | Inglês |
| --- | --- | --- |
| Início | `/` | `/en/` |
| Funcionalidades | `/funcionalidades/` | `/en/features/` |
| Planos | `/planos/` | `/en/plans/` |
| Contacto | `/contacto/` | `/en/contact/` |

Cada endereço é um HTML próprio, com título, descrição e `hreflang` para a outra versão. A
aplicação continua só em português do Brasil, e as perguntas frequentes avisam isso.

**llms.txt.** `/llms.txt` e `/en/llms.txt` resumem o site para modelos de linguagem. Não se editam: cada
`npm run build` os escreve de novo com os textos, as páginas e os preços do site. Em `npm run dev` não
existem.

**Contato.** O formulário manda para `POST /api/contact-messages` da API, que envia por e-mail a
`CONTACT_ADDRESS`. Sem esse endereço, ou com `MAIL_MAILER=log`, a API responde `503` e a página diz
que não deu para enviar, sem apagar o texto.

**O aparador é real.** As peças, ferragens, chapas, peso e custo saem do mesmo código que a
aplicação usa. O teste `front/src/test/siteShowcase.test.ts` falha se o motor passar a dar outro
resultado; para gerar o arquivo de novo, em `front/`: `npx vitest run siteShowcase -u`.

**Sem 3D, a página continua inteira.** O three.js só carrega depois do texto. Sem WebGL ou sem
JavaScript, cada seção fica com a cor dela. Com "reduzir movimento" ligado no sistema, as cenas
trocam sem animação. As cores de cada seção estão em `style.css` e em `Stage.ts`: mude nos dois.

**Cartão de compartilhamento.** `public/og.jpg` (1200 × 630) é uma foto da primeira seção. Refaça
se ela mudar.

## Produção

A imagem é um nginx com dois endereços, lidos ao arrancar:

| Variável | Exemplo | Para quê |
| --- | --- | --- |
| `SITE_URL` | `https://exemplo.com` | canonical, sitemap e imagem de compartilhamento |
| `APP_URL` | `https://app.exemplo.com` | destino de "Entrar", "Criar conta" e do formulário de contato |

Os dois sem barra no fim.
