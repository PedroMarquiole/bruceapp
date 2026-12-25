-- auth: autenticação de peças (rota /auth). Módulo separado do Bruceapp: só acrescenta tabelas.
-- Nenhum acesso direto pelo navegador: RLS ligado e sem políticas. Tudo passa pela Edge Function
-- `pecas`, que confere a sessão do painel e usa a service role.
create table public.pecas_ajustes (
  chave text primary key check (char_length(chave) <= 40),
  valor text not null check (char_length(valor) <= 400)
);
create table public.pecas_sessoes (
  hash text primary key check (char_length(hash) = 64),
  expira timestamptz not null
);
create table public.pecas_tentativas (
  id bigint generated always as identity primary key,
  chave text not null check (char_length(chave) <= 120),
  criado timestamptz not null default now()
);
create index pecas_tentativas_idx on public.pecas_tentativas (chave, criado);
create table public.pecas_pedidos (
  id uuid primary key default gen_random_uuid(),
  protocolo text not null unique check (protocolo ~ '^[0-9A-F]{16}$'),
  criado timestamptz not null default now(),
  cliente text not null check (char_length(cliente) between 1 and 80),
  contato text not null check (char_length(contato) between 1 and 120),
  produto text not null check (char_length(produto) between 1 and 120),
  marca text not null check (char_length(marca) between 1 and 60),
  categoria text not null check (char_length(categoria) <= 20),
  serie text not null default '' check (char_length(serie) <= 60),
  obs text not null default '' check (char_length(obs) <= 1000),
  fotos int[] not null check (fotos <@ array[1, 2, 3, 4, 5, 6, 7, 8] and cardinality(fotos) > 0)
);
create index pecas_pedidos_criado_idx on public.pecas_pedidos (criado desc);
create table public.pecas_certificados (
  codigo text primary key check (codigo ~ '^[0-9A-F]{12}$'),
  pedido uuid not null unique references public.pecas_pedidos (id),
  emitido timestamptz not null default now(),
  produto text not null check (char_length(produto) between 1 and 120),
  marca text not null check (char_length(marca) between 1 and 60),
  resultado text not null check (resultado in ('autentica', 'nao_autentica')),
  parecer text not null default '' check (char_length(parecer) <= 1500),
  fotos int[] not null check (cardinality(fotos) > 0),
  cancelado timestamptz
);

alter table public.pecas_ajustes enable row level security;
alter table public.pecas_sessoes enable row level security;
alter table public.pecas_tentativas enable row level security;
alter table public.pecas_pedidos enable row level security;
alter table public.pecas_certificados enable row level security;
revoke all on public.pecas_ajustes, public.pecas_sessoes, public.pecas_tentativas,
  public.pecas_pedidos, public.pecas_certificados from anon, authenticated;
grant select, insert, update, delete on public.pecas_ajustes, public.pecas_sessoes,
  public.pecas_tentativas, public.pecas_pedidos, public.pecas_certificados to service_role;

-- Fotos privadas: exibidas só por URL assinada curta, criada pela Edge Function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pecas-fotos', 'pecas-fotos', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;
