/** How each MCP client is told about the Martellus server. */
export interface McpClient {
  value: string
  label: string
  /** Where the snippet goes. */
  where: string
  snippet: (url: string, token: string) => string
  /** What to do after pasting it. */
  then: string
}

const authorization = (token: string) => `Bearer ${token}`
const json = (value: unknown) => JSON.stringify(value, null, 2)

export const MCP_CLIENTS: McpClient[] = [
  {
    value: 'claude-code',
    label: 'Claude Code',
    where: 'Rode no terminal, em qualquer pasta:',
    snippet: (url, token) => `claude mcp add --scope user --transport http martellus ${url} --header "Authorization: ${authorization(token)}"`,
    then: 'Abra uma sessão nova do Claude Code e digite /mcp: "martellus" deve aparecer como conectado.',
  },
  {
    value: 'cursor',
    label: 'Cursor',
    where: 'Cole no arquivo ~/.cursor/mcp.json (se ele já tiver servidores, acrescente só o "martellus"):',
    snippet: (url, token) => json({ mcpServers: { martellus: { url, headers: { Authorization: authorization(token) } } } }),
    then: 'Nas configurações de MCP do Cursor, confira se "martellus" está ligado.',
  },
  {
    value: 'vscode',
    label: 'VS Code',
    where: 'Cole no arquivo .vscode/mcp.json do projeto (não envie este arquivo ao Git: ele contém o token):',
    snippet: (url, token) => json({ servers: { martellus: { type: 'http', url, headers: { Authorization: authorization(token) } } } }),
    then: 'Clique em "Start" acima do servidor, no próprio arquivo, e use o chat no modo agente.',
  },
  {
    value: 'other',
    label: 'Outro',
    where: 'Em qualquer cliente MCP que aceite "Streamable HTTP" e cabeçalhos:',
    snippet: (url, token) => `URL: ${url}\nAuthorization: ${authorization(token)}`,
    then: 'O cliente deve listar as ferramentas do Martellus, como create_furniture e create_house.',
  },
]

export const MCP_EXAMPLES = [
  'Liste meus materiais do Martellus.',
  'Crie no Martellus uma estante de 80 × 180 × 30 cm com 4 prateleiras, usando o MDF que tenho cadastrado.',
  'Crie uma planta com sala de 4 × 3 m e quarto de 3 × 3 m, com portas e janelas, e ponha a estante na sala.',
]
