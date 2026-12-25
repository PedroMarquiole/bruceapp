// auth: autenticação de peças (rota /auth). Sem JWT do Supabase: o painel usa senha e sessão
// próprias, conferidas aqui. As tabelas pecas_* só são acessíveis pela service role.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
const BUCKET = 'pecas-fotos'
const OBRIGATORIAS = [1, 2, 3, 4]
const CATEGORIAS = ['Bolsa', 'Relógio', 'Calçado', 'Roupa', 'Joia', 'Óculos', 'Acessório', 'Outro']
const LIMITE = 12_000_000
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-sessao, apikey, authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
type Dados = Record<string, unknown>
class Erro extends Error {
  status: number
  constructor(status: number, mensagem: string) {
    super(mensagem)
    this.status = status
  }
}
const texto = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const sha = (t: string) => createHash('sha256').update(t).digest('hex')
const hex = (n: number) => randomBytes(n).toString('hex').toUpperCase()

/** Falha alto se o banco recusar; nunca segue com dado pela metade. */
// deno-lint-ignore no-explicit-any
async function ok(consulta: any): Promise<any> {
  const { data, error } = await consulta
  if (error) throw error
  return data
}
const ajuste = async (chave: string): Promise<string> =>
  (await ok(db.from('pecas_ajustes').select('valor').eq('chave', chave).maybeSingle()))?.valor ?? ''
const gravar = (chave: string, valor: string) =>
  ok(db.from('pecas_ajustes').upsert({ chave, valor }))

function cifrar(senha: string): string {
  const sal = randomBytes(16)
  return sal.toString('hex') + ':' + scryptSync(senha, sal, 64).toString('hex')
}
function confere(senha: string, guardada: string): boolean {
  const [sal, h] = guardada.split(':')
  if (!sal || !h) return false
  return timingSafeEqual(Buffer.from(h, 'hex'), scryptSync(senha, Buffer.from(sal, 'hex'), 64))
}
async function limitar(chave: string, max: number, minutos: number, msg: string) {
  const desde = new Date(Date.now() - minutos * 60_000).toISOString()
  const linhas = await ok(
    db.from('pecas_tentativas').select('id').eq('chave', chave).gte('criado', desde).limit(max),
  )
  if (linhas.length >= max) throw new Erro(429, msg)
  await ok(db.from('pecas_tentativas').insert({ chave }))
}
async function limparAntigos() {
  const ontem = new Date(Date.now() - 864e5).toISOString()
  await ok(db.from('pecas_tentativas').delete().lt('criado', ontem))
  await ok(db.from('pecas_sessoes').delete().lt('expira', new Date().toISOString()))
}
async function novaSessao(): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const expira = new Date(Date.now() + 7 * 864e5).toISOString()
  await ok(db.from('pecas_sessoes').insert({ hash: sha(token), expira }))
  return token
}
async function exigirPainel(token: string) {
  const s =
    token &&
    (await ok(
      db
        .from('pecas_sessoes')
        .select('hash')
        .eq('hash', sha(token))
        .gte('expira', new Date().toISOString())
        .maybeSingle(),
    ))
  if (!s) throw new Erro(401, 'Entre no painel para continuar.')
}
async function links(protocolo: string, slots: number[]) {
  if (!slots.length) return []
  const r = await ok(
    db.storage.from(BUCKET).createSignedUrls(
      slots.map((k) => `${protocolo}/${k}.jpg`),
      3600,
    ),
  )
  return slots.map((slot, i) => ({ slot, url: r[i]?.signedUrl ?? '' }))
}
const situacao = (c: { cancelado: string | null; resultado: string } | null) =>
  !c ? 'pendente' : c.cancelado ? 'cancelado' : c.resultado

// ---------- público ----------
async function enviar(d: Dados, ip: string) {
  const v = {
    produto: texto(d.produto, 120),
    marca: texto(d.marca, 60),
    cliente: texto(d.cliente, 80),
    contato: texto(d.contato, 120),
  }
  if (Object.values(v).some((x) => !x))
    throw new Erro(400, 'Preencha nome da peça, marca, seu nome e contato.')
  const origem = (d.fotos ?? {}) as Record<string, unknown>
  const fotos: [number, Buffer][] = []
  for (let k = 1; k <= 8; k++) {
    const bruto = origem[k]
    if (bruto === undefined && !OBRIGATORIAS.includes(k)) continue
    const m = typeof bruto === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(bruto)
    const b = m ? Buffer.from(m[1]!, 'base64') : null
    if (!b || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff || b.length > 3_000_000)
      throw new Erro(400, `A foto ${k} está ausente ou é inválida.`)
    fotos.push([k, b])
  }
  await limitar('envio:' + ip, 10, 60, 'Muitos envios seguidos. Tente de novo em uma hora.')
  await limitar('envio:todos', 100, 60, 'Muitos envios agora. Tente de novo mais tarde.')
  const protocolo = hex(8)
  const caminhos: string[] = []
  try {
    for (const [k, b] of fotos) {
      const caminho = `${protocolo}/${k}.jpg`
      await ok(db.storage.from(BUCKET).upload(caminho, b, { contentType: 'image/jpeg' }))
      caminhos.push(caminho)
    }
    await ok(
      db.from('pecas_pedidos').insert({
        ...v,
        protocolo,
        categoria: CATEGORIAS.includes(d.categoria as string) ? d.categoria : 'Outro',
        serie: texto(d.serie, 60),
        obs: texto(d.obs, 1000),
        fotos: fotos.map((f) => f[0]),
      }),
    )
  } catch (e) {
    if (caminhos.length) await db.storage.from(BUCKET).remove(caminhos)
    throw e
  }
  return { protocolo }
}
async function acompanhar(d: Dados) {
  const p = await ok(
    db
      .from('pecas_pedidos')
      .select('id,produto,protocolo')
      .eq('protocolo', texto(d.protocolo, 16).toUpperCase())
      .maybeSingle(),
  )
  if (!p) throw new Erro(404, 'Pedido não encontrado.')
  const c = await ok(db.from('pecas_certificados').select('*').eq('pedido', p.id).maybeSingle())
  return {
    produto: p.produto,
    protocolo: p.protocolo,
    situacao: situacao(c),
    codigo: c?.codigo ?? null,
  }
}
async function certificado(d: Dados) {
  const codigo = texto(d.codigo, 30)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
  const c = await ok(db.from('pecas_certificados').select('*').eq('codigo', codigo).maybeSingle())
  if (!c) throw new Erro(404, 'Nenhum certificado foi emitido com este código.')
  const p = await ok(
    db.from('pecas_pedidos').select('categoria,serie,protocolo').eq('id', c.pedido).maybeSingle(),
  )
  // Só dados da peça: nome e contato do cliente nunca saem daqui.
  return {
    codigo,
    situacao: situacao(c),
    produto: c.produto,
    marca: c.marca,
    categoria: p.categoria,
    serie: p.serie.length > 5 ? p.serie.slice(-3) : '',
    emitido: c.emitido,
    parecer: c.parecer,
    fotos: await links(p.protocolo, c.fotos),
  }
}
async function entrar(d: Dados, ip: string) {
  await limitar('login:' + ip, 8, 15, 'Muitas tentativas. Espere 15 minutos.')
  if (!confere(texto(d.senha, 200), await ajuste('senha'))) throw new Erro(401, 'Senha incorreta.')
  await ok(
    db
      .from('pecas_tentativas')
      .delete()
      .eq('chave', 'login:' + ip),
  )
  await limparAntigos()
  return { sessao: await novaSessao() }
}
/** Primeiro acesso: troca o código de uso único pela senha escolhida pelo dono. */
async function criarSenha(d: Dados, ip: string) {
  await limitar('login:' + ip, 8, 15, 'Muitas tentativas. Espere 15 minutos.')
  const nova = texto(d.nova, 200)
  if (nova.length < 10) throw new Erro(400, 'A senha precisa de 10 caracteres ou mais.')
  // Apagar e conferir numa operação só: o código vale uma única vez.
  const usado = await ok(
    db
      .from('pecas_ajustes')
      .delete()
      .eq('chave', 'convite')
      .eq('valor', sha(texto(d.codigo, 60)))
      .select(),
  )
  if (!usado.length) throw new Erro(401, 'Código inválido ou já usado.')
  await gravar('senha', cifrar(nova))
  await ok(db.from('pecas_sessoes').delete().neq('hash', ''))
  return { sessao: await novaSessao() }
}

// ---------- painel ----------
async function lista() {
  const pedidos = await ok(
    db
      .from('pecas_pedidos')
      .select('id,produto,marca,cliente,criado,protocolo')
      .order('criado', { ascending: false })
      .limit(300),
  )
  const certs = await ok(
    db
      .from('pecas_certificados')
      .select('pedido,produto,resultado,cancelado')
      .order('emitido', { ascending: false })
      .limit(1000),
  )
  const porPedido = new Map(certs.map((c: { pedido: string }) => [c.pedido, c]))
  const capas = pedidos.length
    ? await ok(
        db.storage.from(BUCKET).createSignedUrls(
          pedidos.map((p: { protocolo: string }) => `${p.protocolo}/1.jpg`),
          3600,
        ),
      )
    : []
  return {
    temEndereco: !!(await ajuste('url')),
    // deno-lint-ignore no-explicit-any
    pedidos: pedidos.map((p: any, i: number) => {
      // deno-lint-ignore no-explicit-any
      const c = (porPedido.get(p.id) ?? null) as any
      return {
        id: p.id,
        produto: c?.produto ?? p.produto,
        marca: p.marca,
        cliente: p.cliente,
        criado: p.criado,
        situacao: situacao(c),
        capa: capas[i]?.signedUrl ?? '',
      }
    }),
  }
}
async function buscar(id: unknown) {
  const uuid = texto(id, 36)
  const p = /^[0-9a-f-]{36}$/.test(uuid)
    ? await ok(db.from('pecas_pedidos').select('*').eq('id', uuid).maybeSingle())
    : null
  if (!p) throw new Erro(404, 'Pedido não encontrado.')
  return p
}
async function detalhe(d: Dados) {
  const p = await buscar(d.id)
  const c = await ok(db.from('pecas_certificados').select('*').eq('pedido', p.id).maybeSingle())
  return { ...p, situacao: situacao(c), certificado: c, fotos: await links(p.protocolo, p.fotos) }
}
async function decidir(d: Dados) {
  const p = await buscar(d.id)
  const produto = texto(d.produto, 120)
  const marca = texto(d.marca, 60)
  if ((d.resultado !== 'autentica' && d.resultado !== 'nao_autentica') || !produto || !marca)
    throw new Erro(400, 'Escolha o resultado e preencha nome e marca.')
  const fotos = (Array.isArray(d.fotos) ? d.fotos : []).filter((k) => p.fotos.includes(k))
  if (!fotos.length)
    throw new Erro(400, 'Escolha pelo menos uma foto para o comprador poder comparar.')
  const existe = await ok(
    db.from('pecas_certificados').select('codigo').eq('pedido', p.id).maybeSingle(),
  )
  if (existe) throw new Erro(409, 'Esta peça já tem certificado.')
  const codigo = hex(6)
  await ok(
    db.from('pecas_certificados').insert({
      codigo,
      pedido: p.id,
      produto,
      marca,
      resultado: d.resultado,
      parecer: texto(d.parecer, 1500),
      fotos,
    }),
  )
  return { codigo }
}
async function cancelar(d: Dados) {
  const p = await buscar(d.id)
  await ok(
    db
      .from('pecas_certificados')
      .update({ cancelado: d.cancelar ? new Date().toISOString() : null })
      .eq('pedido', p.id),
  )
  return {}
}
async function salvarAjustes(d: Dados) {
  let url = texto(d.url, 200)
  if (url) {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:') throw new Error()
      url = u.origin
    } catch {
      throw new Erro(400, 'Use um endereço completo, começando com https://')
    }
  }
  await gravar('nome', texto(d.nome, 40) || 'auth')
  await gravar('url', url)
  await gravar('contato', texto(d.contato, 120))
  return {}
}
async function trocarSenha(d: Dados, ip: string) {
  await limitar('login:' + ip, 8, 15, 'Muitas tentativas. Espere 15 minutos.')
  const nova = texto(d.nova, 200)
  if (nova.length < 10) throw new Erro(400, 'A nova senha precisa de 10 caracteres ou mais.')
  if (!confere(texto(d.atual, 200), await ajuste('senha')))
    throw new Erro(400, 'A senha atual não confere.')
  await gravar('senha', cifrar(nova))
  await ok(db.from('pecas_sessoes').delete().neq('hash', ''))
  return { sessao: await novaSessao() }
}

async function atender(d: Dados, token: string, ip: string): Promise<unknown> {
  switch (d.acao) {
    case 'inicio':
      return {
        nome: (await ajuste('nome')) || 'auth',
        contato: await ajuste('contato'),
        url: await ajuste('url'),
      }
    case 'enviar':
      return enviar(d, ip)
    case 'acompanhar':
      return acompanhar(d)
    case 'certificado':
      return certificado(d)
    case 'entrar':
      return entrar(d, ip)
    case 'criar_senha':
      return criarSenha(d, ip)
  }
  await exigirPainel(token)
  switch (d.acao) {
    case 'lista':
      return lista()
    case 'detalhe':
      return detalhe(d)
    case 'decidir':
      return decidir(d)
    case 'cancelar':
      return cancelar(d)
    case 'ajustes':
      return salvarAjustes(d)
    case 'trocar_senha':
      return trocarSenha(d, ip)
    case 'sair':
      await ok(db.from('pecas_sessoes').delete().eq('hash', sha(token)))
      return {}
  }
  throw new Erro(400, 'Pedido inválido.')
}

Deno.serve(async (req: Request) => {
  const responder = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: {
        ...cors,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder({ erro: 'Método não aceito.' }, 405)
  try {
    if (Number(req.headers.get('content-length') ?? 0) > LIMITE)
      throw new Erro(413, 'As fotos ficaram grandes demais.')
    const bruto = await req.text()
    if (bruto.length > LIMITE) throw new Erro(413, 'As fotos ficaram grandes demais.')
    let d: Dados
    try {
      d = JSON.parse(bruto)
    } catch {
      throw new Erro(400, 'Envio inválido.')
    }
    if (!d || typeof d !== 'object') throw new Erro(400, 'Envio inválido.')
    const ip = (
      req.headers.get('cf-connecting-ip') ??
      req.headers.get('x-forwarded-for')?.split(',')[0] ??
      '?'
    )
      .trim()
      .slice(0, 60)
    return responder(await atender(d, req.headers.get('x-sessao') ?? '', ip))
  } catch (e) {
    if (e instanceof Erro) return responder({ erro: e.message }, e.status)
    console.error('pecas', (e as Error)?.message ?? e)
    return responder({ erro: 'Algo deu errado. Tente de novo.' }, 500)
  }
})
