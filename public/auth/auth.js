'use strict'
// auth: autenticação de peças. Tela estática; os dados vêm da Edge Function `pecas`.
const API = 'https://bfhfikboegfrzkhylfwz.supabase.co/functions/v1/pecas'
const SLOTS = {1:['Frente',1],2:['Verso',1],3:['Logotipo de perto',1],4:['Número de série ou etiqueta interna',1],5:['Costuras e ferragens',0],6:['Nota fiscal ou embalagem',0],7:['Interior',0],8:['Sola ou base',0]}
const CATS = ['Bolsa','Relógio','Calçado','Roupa','Joia','Óculos','Acessório','Outro']
const ROT = {pendente:'Em análise',autentica:'Autêntica',nao_autentica:'Não autêntica',cancelado:'Certificado cancelado'}
const ICO = {autentica:'<path d="M7 12.5l3.5 3.5L17 9"/>',nao_autentica:'<path d="M8 8l8 8M16 8l-8 8"/>',cancelado:'<path d="M5 19L19 5"/>',pendente:'<path d="M12 7v5l3 2"/>'}
const $ = s => document.querySelector(s)
const tela = $('#tela'), q = new URLSearchParams(location.search)
const e = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
const ico = s => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/>${ICO[s]}</svg>`
const data = t => new Date(t).toLocaleDateString('pt-BR', {day:'2-digit',month:'long',year:'numeric'})
const cod = c => c.match(/.{1,4}/g).join('-')
const sessao = {
  get: () => { try { return localStorage.getItem('auth_pecas') || '' } catch { return '' } },
  set: v => { try { v ? localStorage.setItem('auth_pecas', v) : localStorage.removeItem('auth_pecas') } catch {} },
}
let cfg = {nome:'auth', contato:'', url:''}
const linkCert = c => `${cfg.url || location.origin}/auth/?c=${c}`

async function api(acao, dados = {}) {
  let r
  try {
    r = await fetch(API, {method:'POST', headers:{'content-type':'application/json','x-sessao':sessao.get()}, body:JSON.stringify({...dados, acao})})
  } catch { throw new Error('Sem conexão com o sistema. Tente de novo.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const x = new Error(j.erro || 'Algo deu errado. Tente de novo.'); x.status = r.status; throw x }
  return j
}
function qr(txt) {
  const c = qrcode(0, 'M'); c.addData(txt); c.make()
  const n = c.getModuleCount(), t = n + 8; let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (c.isDark(y, x)) d += `M${x+4} ${y+4}h1v1h-1z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="600" height="600" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h${t}v${t}H0z"/><path fill="#0a0a0a" d="${d}"/></svg>`
}
const urlSvg = s => 'data:image/svg+xml,' + encodeURIComponent(s)
const mostra = (titulo, html) => { document.title = `${titulo} | ${cfg.nome}`; tela.innerHTML = html }
const erroEm = (el, t) => { el.textContent = t; el.hidden = !t; if (t) el.scrollIntoView({block:'center'}) }
const MSG = '<p class="aviso erro" role="alert" hidden></p>'

/** Liga um formulário: trava o botão durante o envio e mostra o erro no lugar. */
function envia(form, texto, acao) {
  form.addEventListener('submit', async ev => {
    ev.preventDefault()
    const b = form.querySelector('button'), msg = form.querySelector('[role=alert]'), antes = b.textContent
    erroEm(msg, ''); b.disabled = true; b.textContent = texto
    try { await acao(new FormData(form)) } catch (x) { erroEm(msg, x.message) }
    b.disabled = false; b.textContent = antes
  })
}
const figuras = (fotos, extra = () => '') => `<div class="fotos">${fotos.map(f => `<figure><a href="${e(f.url)}" target="_blank" rel="noopener"><img src="${e(f.url)}" alt="${SLOTS[f.slot][0]}"></a><figcaption>${SLOTS[f.slot][0]}${extra(f.slot)}</figcaption></figure>`).join('')}</div>`

// ---------- telas públicas ----------
function inicio() {
  mostra('Autenticação de peças de luxo', `<section class="heroi"><div><h1>Prove que a sua peça é original</h1><p>Envie as fotos, receba o parecer e mostre ao comprador uma página de validação com QR code.</p><div class="linha"><a class="bt" href="/auth/?v=enviar">Enviar minha peça</a><a class="bt claro" href="#verificar">Verificar um código</a></div></div><div class="tag" aria-hidden="true"><div><b>${e(cfg.nome)}</b>${qr((cfg.url || location.origin) + '/auth/')}</div></div></section>
<div class="larg miolo"><div class="passos"><div><h3>Você fotografa</h3><p>Frente, verso, logotipo e número de série. O formulário mostra cada foto necessária.</p></div><div><h3>Nós analisamos</h3><p>Examinamos os detalhes nas fotos e emitimos o parecer.</p></div><div><h3>O comprador confere</h3><p>O QR code abre a página com o nome da peça, as fotos e o resultado.</p></div></div>
<section id="verificar" class="estreito"><h2>Verificar um certificado</h2><form action="/auth/"><label>Código do certificado<input name="c" required maxlength="20" autocomplete="off" placeholder="Ex.: A1B2-C3D4-E5F6"></label><button class="bt">Verificar</button></form></section></div>`)
}
async function reduz(arq) {
  const url = URL.createObjectURL(arq)
  try {
    const im = new Image(); im.src = url; await im.decode()
    const k = Math.min(1, 1800 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k))
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height)
    // 8 fotos precisam caber em um envio só.
    let d, qual = .84
    do { d = c.toDataURL('image/jpeg', qual); qual -= .12 } while (d.length > 1.4e6 && qual > .3)
    return d
  } finally { URL.revokeObjectURL(url) }
}
function enviar() {
  mostra('Enviar peça', `<div class="larg miolo estreito"><h1>Enviar peça</h1><p>Use boa luz e deixe os detalhes nítidos. As quatro primeiras fotos são obrigatórias.</p><form id="f"><div class="fotos">${Object.entries(SLOTS).map(([k,[n,o]]) => `<label class="slot"><input type="file" accept="image/*" data-slot="${k}"><span>${n}${o ? '' : ' <small>opcional</small>'}</span></label>`).join('')}</div>
<label>Nome da peça<input name="produto" required maxlength="120" placeholder="Ex.: Bolsa de couro preta, tamanho médio"></label><div class="duas"><label>Marca<input name="marca" required maxlength="60"></label><label>Categoria<select name="categoria">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label></div>
<label>Número de série <small>(se houver)</small><input name="serie" maxlength="60" autocomplete="off"></label><label>Onde comprou e outras observações <small>(opcional)</small><textarea name="obs" rows="3" maxlength="1000"></textarea></label>
<div class="duas"><label>Seu nome<input name="cliente" required maxlength="80" autocomplete="name"></label><label>WhatsApp ou e-mail<input name="contato" required maxlength="120"></label></div>
<p>Seu nome e contato não aparecem no certificado. Fotos escolhidas da peça aparecem.</p>${MSG}<button class="bt">Enviar para análise</button></form></div>`)
  const form = $('#f'), fotos = {}, msg = form.querySelector('[role=alert]'); let ocupadas = 0
  form.querySelectorAll('[data-slot]').forEach(i => i.addEventListener('change', async () => {
    const arq = i.files[0]; if (!arq) return
    erroEm(msg, ''); ocupadas++
    try {
      const d = await reduz(arq), lab = i.closest('label'); fotos[i.dataset.slot] = d
      lab.querySelector('img')?.remove(); const im = new Image(); im.src = d; im.alt = ''; lab.prepend(im); lab.classList.add('tem')
    } catch { erroEm(msg, 'Não consegui abrir essa foto. Tente uma em JPG ou PNG.') } finally { ocupadas--; i.value = '' }
  }))
  envia(form, 'Enviando fotos…', async f => {
    if (ocupadas) throw new Error('Aguarde as fotos terminarem de carregar.')
    const falta = Object.entries(SLOTS).filter(([k,[,o]]) => o && !fotos[k]).map(([,[n]]) => n)
    if (falta.length) throw new Error('Faltam estas fotos: ' + falta.join(', ') + '.')
    const r = await api('enviar', {...Object.fromEntries(f), fotos})
    location.href = '/auth/?pedido=' + r.protocolo
  })
}
async function pedido(p) {
  const d = await api('acompanhar', {protocolo:p}), s = d.situacao
  mostra('Seu pedido', `<div class="larg miolo estreito"><h1>${s === 'pendente' ? 'Recebemos sua peça' : 'Análise concluída'}</h1><dl><dt>Peça</dt><dd>${e(d.produto)}</dd><dt>Situação</dt><dd class="st ${s}">${ico(s)}${ROT[s]}</dd><dt>Protocolo</dt><dd class="cod">${e(d.protocolo)}</dd></dl>${d.codigo ? `<a class="bt" href="/auth/?c=${d.codigo}">Abrir página de validação</a>` : '<p class="aviso">Salve o endereço desta página. É por ela que você acompanha o resultado.</p>'}</div>`)
}
async function certificado(c) {
  let d
  try { d = await api('certificado', {codigo:c}) } catch (x) {
    if (x.status !== 404) throw x
    return mostra('Código não encontrado', `<div class="selo nao_autentica"><div class="larg">${ico('nao_autentica')}<h1>Código não encontrado</h1><p>Nenhum certificado foi emitido com este código.</p></div></div><div class="larg miolo"><a class="bt" href="/auth/#verificar">Tentar outro código</a></div>`)
  }
  const s = d.situacao, sub = {autentica:'Peça analisada e considerada original.',nao_autentica:'Peça analisada e não reconhecida como original.',cancelado:'Este certificado não vale mais. Não use em uma venda.'}[s]
  mostra(d.produto, `<div class="selo ${s}"><div class="larg">${ico(s)}<h1>${ROT[s]}</h1><p class="peca">${e(d.produto)}</p><p>${sub}</p></div></div><div class="larg miolo analise"><section><h2>Compare com a peça</h2>${figuras(d.fotos)}</section>
<section><dl><dt>Marca</dt><dd>${e(d.marca)}</dd><dt>Categoria</dt><dd>${e(d.categoria)}</dd>${d.serie ? `<dt>Série</dt><dd>final ${e(d.serie)}</dd>` : ''}<dt>Emitido em</dt><dd>${data(d.emitido)}</dd><dt>Código</dt><dd class="cod">${cod(d.codigo)}</dd></dl>${d.parecer ? `<h3>Parecer</h3><p style="white-space:pre-line">${e(d.parecer)}</p>` : ''}<p class="aviso">Vai comprar? Confira se marcas de uso, costuras e detalhes são iguais aos das fotos. Um QR code pode ser copiado para outra peça.</p></section></div>`)
}

// ---------- painel ----------
function entrar(primeiro) {
  mostra('Entrar', `<div class="larg miolo estreito"><h1>${primeiro ? 'Criar senha' : 'Painel'}</h1><form id="f">${primeiro ? '<label>Código de primeiro acesso<input name="codigo" required autocomplete="off"></label><label>Nova senha <small>(10 caracteres ou mais)</small><input type="password" name="nova" required minlength="10" autocomplete="new-password"></label>' : '<label>Senha<input type="password" name="senha" required autocomplete="current-password"></label>'}${MSG}<button class="bt">${primeiro ? 'Criar senha' : 'Entrar'}</button></form><p style="margin-top:28px"><a href="/auth/?v=${primeiro ? 'painel' : 'primeiro'}">${primeiro ? 'Já tenho senha' : 'Primeiro acesso'}</a></p></div>`)
  envia($('#f'), 'Entrando…', async f => { const r = await api(primeiro ? 'criar_senha' : 'entrar', Object.fromEntries(f)); sessao.set(r.sessao); location.href = '/auth/?v=painel' })
}
async function painel() {
  const d = await api('lista'), nomes = {pendente:'Para analisar',autentica:'Autênticas',nao_autentica:'Não autênticas',cancelado:'Canceladas'}, f = nomes[q.get('f')] ? q.get('f') : 'pendente', l = d.pedidos.filter(p => p.situacao === f)
  mostra('Pedidos', `<div class="larg miolo"><h1>Pedidos</h1>${d.temEndereco ? '' : '<p class="aviso">Antes de imprimir QR codes, informe o endereço do site em <a href="/auth/?v=ajustes">Ajustes</a>. O endereço fica gravado no QR.</p>'}<nav class="abas">${Object.entries(nomes).map(([k,n]) => `<a href="/auth/?v=painel&f=${k}" ${k === f ? 'aria-current="page"' : ''}>${n} (${d.pedidos.filter(p => p.situacao === k).length})</a>`).join('')}</nav>
${l.length ? `<ul class="lista">${l.map(p => `<li><a href="/auth/?v=peca&id=${p.id}"><img loading="lazy" src="${e(p.capa)}" alt=""><span><b>${e(p.produto)}</b><small>${e(p.marca)}, enviada por ${e(p.cliente)} em ${data(p.criado)}</small></span><span class="st ${p.situacao}">${ico(p.situacao)}${ROT[p.situacao]}</span></a></li>`).join('')}</ul>` : '<p>Nenhuma peça aqui.</p>'}</div>`)
}
async function peca(id) {
  const p = await api('detalhe', {id}), c = p.certificado, s = p.situacao, pub = c ? c.fotos : [1, 2]
  const svg = c && qr(linkCert(c.codigo))
  mostra(p.produto, `<div class="larg miolo"><p><a href="/auth/?v=painel">Voltar aos pedidos</a></p><h1>${e(c?.produto || p.produto)}</h1><p class="st ${s}">${ico(s)}${ROT[s]}</p><div class="analise"><section>${figuras(p.fotos, k => c ? `<br>${pub.includes(k) ? 'Pública' : 'Privada'}` : `<label><input type="checkbox" form="f" name="foto" value="${k}" ${pub.includes(k) ? 'checked' : ''}>Mostrar na página</label>`)}
<dl><dt>Marca</dt><dd>${e(p.marca)}</dd><dt>Categoria</dt><dd>${e(p.categoria)}</dd><dt>Série</dt><dd>${e(p.serie) || 'Não informada'}</dd><dt>Observações</dt><dd>${e(p.obs) || 'Nenhuma'}</dd><dt>Cliente</dt><dd>${e(p.cliente)}</dd><dt>Contato</dt><dd>${e(p.contato)}</dd><dt>Protocolo</dt><dd><a href="/auth/?pedido=${p.protocolo}">${p.protocolo}</a></dd></dl></section><section>
${c ? `<h2>Certificado</h2><img class="qr" src="${urlSvg(svg)}" alt="QR code do certificado"><p class="cod">${cod(c.codigo)}</p><div class="linha"><a class="bt" href="/auth/?c=${c.codigo}">Ver página pública</a><a class="bt claro" href="/auth/?v=etiqueta&c=${c.codigo}">Imprimir etiqueta</a><a class="bt claro" id="baixar" download="qr-${c.codigo}.svg">Baixar QR</a></div><p style="margin-top:20px;white-space:pre-line">${e(c.parecer)}</p><form id="f">${MSG}<button class="bt claro">${c.cancelado ? 'Reativar certificado' : 'Cancelar certificado'}</button></form>`
: `<h2>Sua decisão</h2><form id="f"><label>Nome no certificado<input name="produto" required maxlength="120" value="${e(p.produto)}"></label><label>Marca<input name="marca" required maxlength="60" value="${e(p.marca)}"></label><fieldset><legend>Resultado</legend><label class="opc"><input type="radio" name="resultado" value="autentica" required>Autêntica</label><label class="opc"><input type="radio" name="resultado" value="nao_autentica">Não autêntica</label></fieldset><label>Parecer <small>(aparece na página pública)</small><textarea name="parecer" rows="5" maxlength="1500" placeholder="O que você conferiu e o que encontrou"></textarea></label>${MSG}<button class="bt">Emitir certificado</button></form>`}</section></div></div>`)
  if (c) $('#baixar').href = URL.createObjectURL(new Blob([svg], {type:'image/svg+xml'}))
  envia($('#f'), 'Salvando…', async f => {
    if (c) {
      if (!confirm(c.cancelado ? 'Reativar este certificado?' : 'Cancelar este certificado? A página pública vai avisar que ele não vale mais.')) return
      await api('cancelar', {id, cancelar:!c.cancelado})
    } else {
      if (!confirm('Emitir o certificado com este resultado?')) return
      const o = Object.fromEntries(f); delete o.foto
      await api('decidir', {...o, id, fotos:f.getAll('foto').map(Number)})
    }
    location.reload()
  })
}
async function etiqueta(c) {
  const d = await api('certificado', {codigo:c})
  mostra('Etiqueta', `<div class="larg"><div class="etiqueta"><h3>${e(cfg.nome)}</h3><img src="${urlSvg(qr(linkCert(d.codigo)))}" alt="QR code"><p><b>${e(d.produto)}</b></p><p>Aponte a câmera para ver o resultado</p><p class="cod">${cod(d.codigo)}</p></div><p class="naoimprime" style="margin:0 auto 40px;text-align:center"><button class="bt" id="imprimir">Imprimir</button></p></div>`)
  $('#imprimir').onclick = () => print()
}
async function ajustes() {
  await api('lista') // confirma a sessão antes de mostrar a tela
  mostra('Ajustes', `<div class="larg miolo estreito"><h1>Ajustes</h1><form id="f"><label>Nome do negócio<input name="nome" required maxlength="40" value="${e(cfg.nome)}"></label><label>Endereço do site <small>(vai dentro dos QR codes)</small><input name="url" type="url" placeholder="https://seudominio.com.br" value="${e(cfg.url || location.origin)}"></label><label>Contato no rodapé<input name="contato" maxlength="120" value="${e(cfg.contato)}"></label>${MSG}<button class="bt">Salvar ajustes</button></form><h2 style="margin-top:44px">Trocar senha</h2><form id="s"><label>Senha atual<input type="password" name="atual" required autocomplete="current-password"></label><label>Nova senha <small>(10 caracteres ou mais)</small><input type="password" name="nova" required minlength="10" autocomplete="new-password"></label>${MSG}<button class="bt">Trocar senha</button></form><p style="margin-top:44px"><button class="bt claro" id="sair">Sair do painel</button></p></div>`)
  envia($('#f'), 'Salvando…', async f => { await api('ajustes', Object.fromEntries(f)); location.href = '/auth/?v=painel' })
  envia($('#s'), 'Salvando…', async f => { const r = await api('trocar_senha', Object.fromEntries(f)); sessao.set(r.sessao); location.href = '/auth/?v=painel' })
  $('#sair').onclick = async () => { try { await api('sair') } catch {} sessao.set(''); location.href = '/auth/' }
}

async function abre() {
  const v = q.get('v'), adm = ['painel', 'peca', 'ajustes', 'etiqueta'].includes(v)
  try { cfg = {...cfg, ...await api('inicio')} } catch (x) { if (q.size) throw x }
  $('#nome').textContent = cfg.nome
  $('#menu').innerHTML = adm ? '<a href="/auth/?v=painel">Pedidos</a><a href="/auth/?v=ajustes">Ajustes</a>' : '<a href="/auth/?v=enviar">Enviar peça</a><a href="/auth/#verificar">Verificar</a>'
  $('#rodape').textContent = `${cfg.nome} é um serviço independente e não representa as marcas analisadas. O resultado é um parecer feito a partir das fotos enviadas.${cfg.contato ? ' Contato: ' + cfg.contato : ''}`
  if (q.get('c') && v !== 'etiqueta') return certificado(q.get('c'))
  if (q.get('pedido')) return pedido(q.get('pedido'))
  if (v === 'enviar') return enviar()
  if (v === 'primeiro') return entrar(true)
  if (adm) {
    if (!sessao.get()) return entrar()
    try { return await {painel, ajustes, peca:() => peca(q.get('id')), etiqueta:() => etiqueta(q.get('c'))}[v]() } catch (x) { if (x.status !== 401) throw x; sessao.set(''); return entrar() }
  }
  inicio()
  if (location.hash === '#verificar') $('#verificar').scrollIntoView()
}
abre().catch(x => mostra('Aviso', `<div class="larg miolo"><h1>${e(x.message)}</h1><a class="bt" href="/auth/">Ir para o início</a></div>`))
