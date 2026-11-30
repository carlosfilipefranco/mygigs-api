# Promotoras e bilhetes

Aplicar `migrations/20261130_promoters_tickets.sql` antes de publicar a API.
Publicar a API antes do frontend e voltar a gerar o HTML público e o sitemap.
A migração cria apenas tabelas novas; não altera os eventos existentes.

## Gestão na aplicação

- **Promotoras** está na navegação principal e em Conta. O catálogo e os perfis
  são públicos. Os administradores podem criar e editar promotoras.
- O nome é o único campo obrigatório. Apresentação, cidade/região, imagem,
  email público, site, Instagram e Facebook são opcionais.
- Depois de criar um concerto, evento, festival ou edição, abrir a respetiva
  página e usar **Gerir bilhetes e promotoras**. Permite até 10 ligações de
  bilhetes (nome e URL) e 20 promotoras diretamente associadas.
- Os links usam HTTP/HTTPS, sem credenciais no URL, e abrem numa nova janela.
  O sistema encaminha para a bilheteira externa; não processa compras.

## Herança

As promotoras são somadas, sem duplicados, pela hierarquia
concerto → evento → edição → festival. Os links de bilhetes usam o primeiro
nível com ligações: as próprias substituem as herdadas; remover todas as
ligações próprias volta a usar as herdadas. A ordem entre vários pais do mesmo
nível é o ID ascendente. Não há inferência a partir de nomes nem alterações
nos dados importados do setlist.fm.

A agenda da promotora agrupa os alinhamentos de festivais por edição e os
concertos com vários artistas por evento. Concertos sem evento aparecem
individualmente. Inclui associações feitas em qualquer nível do programa.
Festivais sem edições também aparecem na agenda, com data por anunciar.
Datas não anunciadas aparecem no fim de Próximos; edições em curso continuam
em Próximos até à sua data final. O histórico tem paginação própria.

## API

Leitura pública:

- `GET /api/promoter?page=1&search=` — 24 entradas e `hasMore`.
- `GET /api/promoter/:id` — perfil, incluindo ligações sociais.
- `GET /api/promoter/:id/agenda?page=1&period=upcoming|past` — 12 entradas e
  `hasMore`; cada entrada identifica `entity_type`, `id`, nome, datas e local.
- `GET /api/event-details/:type/:id` — `ticket_links`, `promoters`, `own` e
  `inherited`. `type`: `gig`, `event`, `edition` ou `festival`.

Escrita protegida por `requireAdmin`:

- `POST /api/promoter` e `PUT /api/promoter/:id` — `name`, `description`,
  `image`, `city`, `email`, `website`, `social_links: [{label, url}]`.
- `PUT /api/event-details/:type/:id` — substituição atómica das associações
  diretas: `{ticket_links: [{label, url}], promoter_ids: [1, 2]}`.

Os IDs positivos e os URLs com `id-slug` são aceites. O ID é a identidade
permanente; mudar o nome atualiza o slug sem quebrar os links antigos.
As chaves estrangeiras removem automaticamente metadados e associações quando
um registo do catálogo é apagado.

## Pesquisa e partilha

`/promotoras` e `/promotoras/:id-slug` são páginas públicas. Os perfis integram
os endpoints SEO e o sitemap. O HTML gerado inclui as relações diretas com
concertos, eventos, edições e festivais e dados estruturados de Organization.
Não é necessário um site externo para criar ou partilhar um perfil.
