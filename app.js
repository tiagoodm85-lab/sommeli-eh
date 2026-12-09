/* ==========================================================================
   APP.JS — Lógica Principal, Compressão de Fotos, CRUD, Ficha, Sugestões e Backup
   ========================================================================== */

let fotoAtualBase64 = '';
let catalogoCache = [];
let perfilCache = { userId: 'usuario_demo', plano: 'free', nuncaSugerir: [] };

const FOTO_PADRAO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160" viewBox="0 0 120 160">' +
      '<rect width="120" height="160" fill="#2A242D"/>' +
      '<text x="50%" y="52%" font-size="42" text-anchor="middle" fill="#A89FB0">🍷</text>' +
    '</svg>'
  );

// ==========================================================================
// 1. INICIALIZAÇÃO DO APP
// ==========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  configurarNavegacao();
  configurarEventosFormulario();
  configurarEventosSugestao();
  configurarEventosPerfil();
  configurarModalDetalhes();

  await carregarDadosIniciais();
});

async function carregarDadosIniciais() {
  try {
    perfilCache = await SommeliStorage.obterPerfil();
    document.getElementById('nunca-sugerir').value = (perfilCache.nuncaSugerir || []).join(', ');
    await atualizarCatalogo();
  } catch (erro) {
    console.error('Erro ao inicializar dados:', erro);
  }
}

// ==========================================================================
// 2. NAVEGAÇÃO ENTRE TELAS (SPA)
// ==========================================================================
function alternarTela(idAlvo) {
  document.querySelectorAll('.tela').forEach((sec) => {
    sec.classList.remove('ativa');
    sec.classList.add('oculta');
  });

  const alvo = document.getElementById(idAlvo);
  if (alvo) {
    alvo.classList.remove('oculta');
    alvo.classList.add('ativa');
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('ativa', btn.dataset.alvo === idAlvo);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function configurarNavegacao() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const alvo = btn.dataset.alvo;
      if (alvo === 'tela-cadastro') {
        resetarFormulario();
      }
      alternarTela(alvo);
    });
  });

  document.getElementById('btn-perfil').addEventListener('click', () => {
    alternarTela('tela-perfil');
  });
}

// ==========================================================================
// 3. COMPRESSÃO DE FOTO DO RÓTULO NO NAVEGADOR (800px / ~120KB - Padrão ADR)
// ==========================================================================
function comprimirImagem(file, maxLargura = 800, qualidade = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let largura = img.width;
        let altura = img.height;

        if (largura > maxLargura) {
          altura = Math.round((altura * maxLargura) / largura);
          largura = maxLargura;
        }

        canvas.width = largura;
        canvas.height = altura;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, largura, altura);

        resolve(canvas.toDataURL('image/jpeg', qualidade));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ==========================================================================
// 4. FORMULÁRIO DE CADASTRO E EDIÇÃO
// ==========================================================================
function configurarEventosFormulario() {
  const inputFoto = document.getElementById('input-foto');
  inputFoto.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      fotoAtualBase64 = await comprimirImagem(file);
      document.getElementById('img-preview').src = fotoAtualBase64;
      document.getElementById('preview-container').classList.remove('oculta');
    } catch (err) {
      alert('Não foi possível processar a foto do rótulo.');
      console.error(err);
    }
  });

  document.getElementById('form-bebida').addEventListener('submit', async (e) => {
    e.preventDefault();

    const idExistente = document.getElementById('bebida-id').value;
    const estrelasRaw = document.getElementById('estrelas').value.trim();
    const vezesRaw = document.getElementById('vezes-comprado').value.trim();

    const bebida = {
      id: idExistente || undefined,
      nome: document.getElementById('nome').value.trim(),
      marca: document.getElementById('marca').value.trim(),
      categoria: document.getElementById('categoria').value,
      fotoRotuloUrl: fotoAtualBase64 || '',
      fichaTecnica: {
        abv: parseFloat(document.getElementById('abv').value) || null,
        dulcor: document.getElementById('dulcor').value || '',
        acucarMg: parseFloat(document.getElementById('acucar').value) || null,
        tamanhoMl: parseInt(document.getElementById('tamanho').value, 10) || null,
        variacaoSabor: document.getElementById('variacao').value.trim()
      },
      precoPago: parseFloat(document.getElementById('preco').value) || null,
      avaliacao: {
        veredito: document.getElementById('veredito').value || '',
        estrelasPessoais: estrelasRaw !== '' ? parseFloat(estrelasRaw) : null,
        reviewPessoal: document.getElementById('review').value.trim(),
        anotacoesPrivadas: document.getElementById('anotacoes-privadas').value.trim()
      },
      interacao: {
        favorito: document.getElementById('favorito').checked,
        vezesComprado: vezesRaw !== '' ? parseInt(vezesRaw, 10) : 0,
        jaTomou: document.getElementById('ja-tomou').checked
      }
    };

    await SommeliStorage.salvarBebida(bebida);
    resetarFormulario();
    await atualizarCatalogo();
    alternarTela('tela-catalogo');
  });

  document.getElementById('btn-cancelar-form').addEventListener('click', () => {
    resetarFormulario();
    alternarTela('tela-catalogo');
  });

  document.getElementById('btn-ler-rotulo-ia').addEventListener('click', () => {
    alert('✨ Leitura automática de rótulo com IA disponível no Sommeli-eh Pro!');
  });
}

function resetarFormulario() {
  document.getElementById('form-bebida').reset();
  document.getElementById('bebida-id').value = '';
  document.getElementById('titulo-form').textContent = 'Nova Bebida';
  document.getElementById('categoria').value = '';
  document.getElementById('dulcor').value = '';
  document.getElementById('veredito').value = '';
  document.getElementById('estrelas').value = '';
  document.getElementById('vezes-comprado').value = '';
  document.getElementById('ja-tomou').checked = false;
  fotoAtualBase64 = '';
  document.getElementById('img-preview').src = '';
  document.getElementById('preview-container').classList.add('oculta');
}

async function abrirEdicaoBebida(id) {
  fecharModalDetalhes();
  const b = await SommeliStorage.obterBebidaPorId(id);
  if (!b) return;

  document.getElementById('titulo-form').textContent = 'Editar Bebida';
  document.getElementById('bebida-id').value = b.id;
  document.getElementById('nome').value = b.nome || '';
  document.getElementById('marca').value = b.marca || '';
  document.getElementById('categoria').value = b.categoria || '';

  document.getElementById('abv').value = b.fichaTecnica?.abv ?? '';
  document.getElementById('dulcor').value = b.fichaTecnica?.dulcor || '';
  document.getElementById('acucar').value = b.fichaTecnica?.acucarMg ?? '';
  document.getElementById('tamanho').value = b.fichaTecnica?.tamanhoMl ?? '';
  document.getElementById('variacao').value = b.fichaTecnica?.variacaoSabor || '';

  document.getElementById('preco').value = b.precoPago ?? '';
  document.getElementById('veredito').value = b.avaliacao?.veredito || '';
  document.getElementById('estrelas').value = b.avaliacao?.estrelasPessoais ?? '';
  document.getElementById('review').value = b.avaliacao?.reviewPessoal || '';
  document.getElementById('anotacoes-privadas').value = b.avaliacao?.anotacoesPrivadas || '';

  document.getElementById('favorito').checked = Boolean(b.interacao?.favorito);
  document.getElementById('vezes-comprado').value = b.interacao?.vezesComprado ?? '';
  document.getElementById('ja-tomou').checked = Boolean(b.interacao?.jaTomou);

  fotoAtualBase64 = b.fotoRotuloUrl || '';
  if (fotoAtualBase64) {
    document.getElementById('img-preview').src = fotoAtualBase64;
    document.getElementById('preview-container').classList.remove('oculta');
  } else {
    document.getElementById('preview-container').classList.add('oculta');
  }

  alternarTela('tela-cadastro');
}

// ==========================================================================
// 5. RENDERIZAÇÃO DO CATÁLOGO E BUSCA RÁPIDA
// ==========================================================================
async function atualizarCatalogo() {
  catalogoCache = await SommeliStorage.listarBebidas();

  document.getElementById('stat-total').textContent = catalogoCache.length;
  const totalFav = catalogoCache.filter((b) => b.interacao?.favorito).length;
  document.getElementById('stat-favoritos').textContent = totalFav;

  const termo = document.getElementById('input-busca-rapida').value.toLowerCase().trim();
  const filtradas = catalogoCache.filter((b) => {
    if (!termo) return true;
    const texto = `${b.nome} ${b.marca} ${b.categoria} ${b.fichaTecnica?.variacaoSabor || ''}`.toLowerCase();
    return texto.includes(termo);
  });

  renderizarCards(filtradas, 'lista-bebidas', true);
}

document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'input-busca-rapida') {
    atualizarCatalogo();
  }
});

function gerarHtmlCardBebida(b, { comAcoes = true, parcialInfo = '' } = {}) {
  const foto = b.fotoRotuloUrl || FOTO_PADRAO;
  const favIcon = b.interacao?.favorito ? '⭐ ' : '';
  const abvTxt = b.fichaTecnica?.abv !== null && b.fichaTecnica?.abv !== undefined ? `${b.fichaTecnica.abv}% ABV` : '';
  const dulcorVal = b.fichaTecnica?.dulcor || '';
  const acucarTxt = b.fichaTecnica?.acucarMg !== null && b.fichaTecnica?.acucarMg !== undefined ? `${b.fichaTecnica.acucarMg} g/L açúcar` : '';
  const precoTxt = b.precoPago !== null && b.precoPago !== undefined ? `$${Number(b.precoPago).toFixed(2)}` : '';
  const estrelas = b.avaliacao?.estrelasPessoais;
  const compras = b.interacao?.vezesComprado ?? 0;

  const vereditoMap = {
    sim: '👍 Compraria',
    'mais-ou-menos': '🤔 Talvez',
    nao: '👎 Não'
  };
  const vereditoTxt = vereditoMap[b.avaliacao?.veredito] || '';
  const classeParcial = parcialInfo ? ' card-parcial' : '';

  return `
    <article class="bebida-card${classeParcial}" onclick="abrirDetalhesBebida('${b.id}')" style="cursor: pointer;">
      <img src="${foto}" alt="${escapeHtml(b.nome)}" class="bebida-thumb">
      <div class="bebida-info">
        <h3>${favIcon}${escapeHtml(b.nome)}</h3>
        <p class="bebida-meta">
          ${escapeHtml(b.marca || 'Marca não inf.')} • ${escapeHtml((b.categoria || 'outro').toUpperCase())}
          ${abvTxt ? ' • ' + abvTxt : ''}
          ${precoTxt ? ' • ' + precoTxt : ''}
        </p>
        <div class="bebida-tags">
          ${estrelas !== null && estrelas !== undefined ? `<span class="tag">★ ${estrelas}/5</span>` : ''}
          ${dulcorVal ? `<span class="tag">${escapeHtml(dulcorVal)}</span>` : ''}
          ${acucarTxt ? `<span class="tag">${acucarTxt}</span>` : ''}
          ${vereditoTxt ? `<span class="tag">${vereditoTxt}</span>` : ''}
          <span class="tag">🛒 ${compras}x</span>
          ${parcialInfo ? `<span class="tag tag-alerta">ℹ️ ${escapeHtml(parcialInfo)}</span>` : ''}
        </div>
        ${
          comAcoes
            ? `<div style="display:flex; gap:8px; margin-top:10px;" onclick="event.stopPropagation();">
                <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem;" onclick="incrementarCompra('${b.id}')">+1 Compra</button>
                <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem;" onclick="abrirEdicaoBebida('${b.id}')">✏️ Editar</button>
                <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem; color:#ff6b6b;" onclick="removerBebida('${b.id}')">🗑️</button>
              </div>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderizarCards(lista, containerId, comAcoes = true) {
  const container = document.getElementById(containerId);

  if (!lista.length) {
    container.innerHTML =
      '<p class="estado-vazio">Nenhuma bebida encontrada. Cadastre uma ou carregue exemplos em ⚙️ Perfil.</p>';
    return;
  }

  container.innerHTML = lista
    .map((b) => gerarHtmlCardBebida(b, { comAcoes }))
    .join('');
}

async function incrementarCompra(id) {
  const b = await SommeliStorage.obterBebidaPorId(id);
  if (!b) return;
  b.interacao = b.interacao || {};
  b.interacao.vezesComprado = (b.interacao.vezesComprado || 0) + 1;
  b.interacao.jaTomou = true;
  await SommeliStorage.salvarBebida(b);
  await atualizarCatalogo();
}

async function removerBebida(id) {
  if (!confirm('Remover esta bebida do seu catálogo?')) return;
  await SommeliStorage.excluirBebida(id);
  await atualizarCatalogo();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==========================================================================
// 6. MODAL DE FICHA COMPLETA + SIMILARES E VARIAÇÕES DA MESMA MARCA
// ==========================================================================
function configurarModalDetalhes() {
  const modal = document.getElementById('modal-detalhes');
  document.getElementById('btn-fechar-modal').addEventListener('click', fecharModalDetalhes);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) fecharModalDetalhes();
  });
}

function fecharModalDetalhes() {
  document.getElementById('modal-detalhes').classList.add('oculta');
}

async function abrirDetalhesBebida(id) {
  const b = await SommeliStorage.obterBebidaPorId(id);
  if (!b) return;

  const foto = b.fotoRotuloUrl || FOTO_PADRAO;
  const marcaNormalizada = (b.marca || '').toLowerCase().trim();
  const dulcorAtual = b.fichaTecnica?.dulcor || '';

  // Busca outras bebidas da mesma marca no catálogo
  const mesmaMarca = marcaNormalizada
    ? catalogoCache.filter(
        (item) => item.id !== b.id && (item.marca || '').toLowerCase().trim() === marcaNormalizada
      )
    : [];

  // Busca produtos similares (mesma categoria e mesmo dulçor quando informado)
  const similares = catalogoCache.filter(
    (item) =>
      item.id !== b.id &&
      item.categoria === b.categoria &&
      (!dulcorAtual || item.fichaTecnica?.dulcor === dulcorAtual) &&
      !mesmaMarca.some((m) => m.id === item.id)
  );

  const renderListaRelacionada = (itens, vazioMsg) => {
    if (!itens.length) return `<p style="color: var(--texto-secundario); font-size: 0.85rem;">${vazioMsg}</p>`;
    return itens
      .map(
        (item) => `
        <div class="relacionado-item" onclick="abrirDetalhesBebida('${item.id}')" style="cursor:pointer;">
          <span>${item.interacao?.favorito ? '⭐ ' : ''}${escapeHtml(item.nome)}</span>
          <span style="color: var(--dourado-destaque);">${item.avaliacao?.estrelasPessoais !== null && item.avaliacao?.estrelasPessoais !== undefined ? '★ ' + item.avaliacao.estrelasPessoais + '/5' : 'Sem nota'}</span>
        </div>
      `
      )
      .join('');
  };

  const notaModalTxt =
    b.avaliacao?.estrelasPessoais !== null && b.avaliacao?.estrelasPessoais !== undefined
      ? `⭐ Nota: <strong>${b.avaliacao.estrelasPessoais}/5</strong> • `
      : '';

  document.getElementById('detalhe-titulo').textContent = b.nome;
  document.getElementById('detalhe-corpo').innerHTML = `
    <div class="detalhe-hero">
      <img src="${foto}" alt="${escapeHtml(b.nome)}">
      <div>
        <p style="color: var(--dourado-destaque); font-weight: 600;">${escapeHtml(b.marca || 'Marca não informada')}</p>
        <p style="font-size: 0.85rem; color: var(--texto-secundario); margin: 4px 0;">
          ${escapeHtml((b.categoria || 'outro').toUpperCase())} ${b.fichaTecnica?.variacaoSabor ? '• ' + escapeHtml(b.fichaTecnica.variacaoSabor) : ''}
        </p>
        <p style="font-size: 0.9rem; margin-top: 6px;">
          ${notaModalTxt}🛒 <strong>${b.interacao?.vezesComprado ?? 0}x</strong>
        </p>
      </div>
    </div>

    <div class="detalhe-grid">
      <div><span style="color:var(--texto-secundario);">ABV:</span> <strong>${b.fichaTecnica?.abv !== null && b.fichaTecnica?.abv !== undefined ? b.fichaTecnica.abv + '%' : '—'}</strong></div>
      <div><span style="color:var(--texto-secundario);">Dulçor:</span> <strong>${escapeHtml(dulcorAtual || '—')}</strong></div>
      <div><span style="color:var(--texto-secundario);">Açúcar:</span> <strong>${b.fichaTecnica?.acucarMg !== null && b.fichaTecnica?.acucarMg !== undefined ? b.fichaTecnica.acucarMg + ' g/L' : '—'}</strong></div>
      <div><span style="color:var(--texto-secundario);">Tamanho:</span> <strong>${b.fichaTecnica?.tamanhoMl ? b.fichaTecnica.tamanhoMl + ' ml' : '—'}</strong></div>
      <div><span style="color:var(--texto-secundario);">Preço Pago:</span> <strong>${b.precoPago !== null && b.precoPago !== undefined ? '$' + Number(b.precoPago).toFixed(2) : '—'}</strong></div>
      <div><span style="color:var(--texto-secundario);">Status:</span> <strong>${b.interacao?.jaTomou ? 'Já experimentei' : 'Quero provar'}</strong></div>
    </div>

    ${
      b.avaliacao?.reviewPessoal
        ? `<div class="detalhe-bloco"><h4>Review & Degustação</h4><p>${escapeHtml(b.avaliacao.reviewPessoal)}</p></div>`
        : ''
    }

    ${
      b.avaliacao?.anotacoesPrivadas
        ? `<div class="detalhe-bloco"><h4>🔒 Anotações Privadas</h4><p>${escapeHtml(b.avaliacao.anotacoesPrivadas)}</p></div>`
        : ''
    }

    <div class="detalhe-bloco">
      <h4>🏷️ Outras Variações da Mesma Marca</h4>
      ${renderListaRelacionada(mesmaMarca, 'Nenhuma outra bebida desta marca no seu catálogo.')}
    </div>

    <div class="detalhe-bloco">
      <h4>🍷 Produtos Similares (${escapeHtml(b.categoria || 'outro')}${dulcorAtual ? ' • ' + escapeHtml(dulcorAtual) : ''})</h4>
      ${renderListaRelacionada(similares, 'Nenhum produto similar encontrado no seu catálogo.')}
    </div>

    <button type="button" class="btn-primario" onclick="abrirEdicaoBebida('${b.id}')">✏️ Editar Ficha Completa</button>
  `;

  document.getElementById('modal-detalhes').classList.remove('oculta');
}

// ==========================================================================
// 7. BUSCA POR SUGESTÃO (MATCH 100% VS PARCIAL) E MODO "SURPREENDA-ME"
// ==========================================================================
function lerNumeroFiltro(id) {
  const val = document.getElementById(id).value.trim();
  if (val === '') return null;
  const num = parseFloat(val);
  return Number.isNaN(num) ? null : num;
}

function avaliarCandidatasSugestao() {
  const palavrasRaw = document.getElementById('filtro-palavras-chave').value.toLowerCase();
  const termosBusca = palavrasRaw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const cat = document.getElementById('filtro-categoria').value;
  const dulcor = document.getElementById('filtro-dulcor').value;
  const abvMin = lerNumeroFiltro('filtro-abv-min');
  const abvMax = lerNumeroFiltro('filtro-abv-max');
  const acucarMin = lerNumeroFiltro('filtro-acucar-min');
  const acucarMax = lerNumeroFiltro('filtro-acucar-max');
  const precoMax = lerNumeroFiltro('filtro-preco-max');
  const jaTomou = document.getElementById('filtro-ja-tomou').value;

  const bloqueados = (perfilCache.nuncaSugerir || []).map((t) => t.toLowerCase().trim());

  const perfeitas = [];
  const parciais = [];

  for (const b of catalogoCache) {
    const textoBuscavel = [
      b.nome,
      b.marca,
      b.categoria,
      b.fichaTecnica?.variacaoSabor,
      b.avaliacao?.reviewPessoal,
      b.avaliacao?.anotacoesPrivadas
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // 1. Trava de segurança absoluta (Nunca Sugerir)
    if (bloqueados.some((termo) => termo && textoBuscavel.includes(termo))) {
      continue;
    }

    // 2. Filtros categóricos e de histórico
    if (cat !== 'todas' && b.categoria !== cat) continue;
    if (jaTomou === 'sim' && !b.interacao?.jaTomou) continue;
    if (jaTomou === 'nao' && b.interacao?.jaTomou) continue;

    // 3. Palavras-chave (vírgula = OU; eliminatório se nenhuma palavra bater)
    if (termosBusca.length > 0) {
      const bateuPalavra = termosBusca.some((termo) => textoBuscavel.includes(termo));
      if (!bateuPalavra) continue;
    }

    // 4. Avaliação dos campos opcionais (Dulçor, ABV, Açúcar, Preço)
    const faltando = [];
    let violouCriterio = false;
    let atendeuAlgumFiltro =
      cat !== 'todas' ||
      jaTomou !== 'todos' ||
      termosBusca.length > 0;

    // Dulçor (se filtrado e não informado na bebida, entra como parcial)
    if (dulcor !== 'todos') {
      const dulcorBebida = b.fichaTecnica?.dulcor || '';
      if (!dulcorBebida) {
        faltando.push('Dulçor não inf.');
      } else if (dulcorBebida !== dulcor) {
        violouCriterio = true;
      } else {
        atendeuAlgumFiltro = true;
      }
    }

    // ABV Mínimo e Máximo
    if (!violouCriterio && (abvMin !== null || abvMax !== null)) {
      const abvVal = b.fichaTecnica?.abv;
      if (abvVal === null || abvVal === undefined) {
        faltando.push('ABV não inf.');
      } else {
        if ((abvMin !== null && abvVal < abvMin) || (abvMax !== null && abvVal > abvMax)) {
          violouCriterio = true;
        } else {
          atendeuAlgumFiltro = true;
        }
      }
    }

    // Açúcar Mínimo e Máximo
    if (!violouCriterio && (acucarMin !== null || acucarMax !== null)) {
      const acucarVal = b.fichaTecnica?.acucarMg;
      if (acucarVal === null || acucarVal === undefined) {
        faltando.push('Açúcar não inf.');
      } else {
        if ((acucarMin !== null && acucarVal < acucarMin) || (acucarMax !== null && acucarVal > acucarMax)) {
          violouCriterio = true;
        } else {
          atendeuAlgumFiltro = true;
        }
      }
    }

    // Preço Máximo
    if (!violouCriterio && precoMax !== null) {
      const precoVal = b.precoPago;
      if (precoVal === null || precoVal === undefined) {
        faltando.push('Preço não inf.');
      } else {
        if (precoVal > precoMax) {
          violouCriterio = true;
        } else {
          atendeuAlgumFiltro = true;
        }
      }
    }

    if (violouCriterio) continue;

    if (faltando.length === 0) {
      perfeitas.push(b);
    } else if (atendeuAlgumFiltro) {
      parciais.push({ bebida: b, motivo: faltando.join(' • ') });
    }
  }

  const ordenarPorNota = (a, b) =>
    (b.avaliacao?.estrelasPessoais || 0) - (a.avaliacao?.estrelasPessoais || 0);

  perfeitas.sort(ordenarPorNota);
  parciais.sort((a, b) => ordenarPorNota(a.bebida, b.bebida));

  return { perfeitas, parciais };
}

function renderizarResultadosSugestao(perfeitas, parciais) {
  const container = document.getElementById('resultado-sugestoes');

  if (!perfeitas.length && !parciais.length) {
    container.innerHTML =
      '<div class="cards-grid"><p class="estado-vazio">Nenhuma bebida encontrada com esses critérios (respeitando sua lista "Nunca Sugerir").</p></div>';
    return;
  }

  let html = '';

  if (perfeitas.length > 0) {
    html += `
      <div class="sugestoes-secao">
        <h3 class="sugestoes-secao-titulo">
          <span>🎯 Match Perfeito (100% atendido)</span>
          <span>${perfeitas.length}</span>
        </h3>
        <p class="sugestoes-secao-subtitulo">Bebidas com todos os critérios preenchidos e dentro dos seus filtros.</p>
        <div class="cards-grid">
          ${perfeitas.map((b) => gerarHtmlCardBebida(b, { comAcoes: false })).join('')}
        </div>
      </div>
    `;
  }

  if (parciais.length > 0) {
    html += `
      <div class="sugestoes-secao">
        <h3 class="sugestoes-secao-titulo parcial">
          <span>💡 Sugestões Parciais (Dados incompletos)</span>
          <span>${parciais.length}</span>
        </h3>
        <p class="sugestoes-secao-subtitulo">Atendem aos filtros informados, mas possuem campos sem valor cadastrado.</p>
        <div class="cards-grid">
          ${parciais
            .map((item) =>
              gerarHtmlCardBebida(item.bebida, { comAcoes: false, parcialInfo: item.motivo })
            )
            .join('')}
        </div>
      </div>
    `;
  }

  container.innerHTML = html;
}

function configurarEventosSugestao() {
  document.getElementById('btn-filtrar').addEventListener('click', () => {
    const { perfeitas, parciais } = avaliarCandidatasSugestao();
    renderizarResultadosSugestao(perfeitas, parciais);
  });

  document.getElementById('btn-surpreenda').addEventListener('click', () => {
    const { perfeitas, parciais } = avaliarCandidatasSugestao();

    const perfeitasAprovadas = perfeitas.filter((b) => b.avaliacao?.veredito !== 'nao');
    if (perfeitasAprovadas.length > 0) {
      const sorteada =
        perfeitasAprovadas[Math.floor(Math.random() * perfeitasAprovadas.length)];
      renderizarResultadosSugestao([sorteada], []);
      return;
    }

    const parciaisAprovadas = parciais.filter((item) => item.bebida.avaliacao?.veredito !== 'nao');
    if (parciaisAprovadas.length > 0) {
      const sorteada =
        parciaisAprovadas[Math.floor(Math.random() * parciaisAprovadas.length)];
      renderizarResultadosSugestao([], [sorteada]);
      return;
    }

    renderizarResultadosSugestao([], []);
  });

  document.getElementById('btn-limpar-filtros').addEventListener('click', () => {
    document.getElementById('filtro-palavras-chave').value = '';
    document.getElementById('filtro-categoria').value = 'todas';
    document.getElementById('filtro-dulcor').value = 'todos';
    document.getElementById('filtro-abv-min').value = '';
    document.getElementById('filtro-abv-max').value = '';
    document.getElementById('filtro-acucar-min').value = '';
    document.getElementById('filtro-acucar-max').value = '';
    document.getElementById('filtro-preco-max').value = '';
    document.getElementById('filtro-ja-tomou').value = 'todos';
    document.getElementById('resultado-sugestoes').innerHTML = '';
  });

  document.getElementById('btn-ia-match').addEventListener('click', () => {
    alert('🧠 O cálculo de Match de Paladar com IA está disponível no Sommeli-eh Pro!');
  });
}

// ==========================================================================
// 8. PERFIL, BACKUP JSON (EXPORTAR / MESCLAR) E DADOS DE DEMONSTRAÇÃO
// ==========================================================================
function configurarEventosPerfil() {
  document.getElementById('btn-salvar-perfil').addEventListener('click', async () => {
    const raw = document.getElementById('nunca-sugerir').value;
    const lista = raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    perfilCache = await SommeliStorage.salvarPerfil({ nuncaSugerir: lista });
    alert('✅ Preferências salvas no dispositivo!');
  });

  // Exportar Backup JSON
  document.getElementById('btn-exportar-backup').addEventListener('click', async () => {
    try {
      const payload = await SommeliStorage.exportarBackupJson();
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const dataHoje = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sommeli-eh-backup-${dataHoje}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('Erro ao exportar backup JSON.');
      console.error(err);
    }
  });

  // Importar Backup JSON (Modo Mesclar)
  const inputBackup = document.getElementById('input-importar-backup');
  document.getElementById('btn-importar-backup').addEventListener('click', () => {
    inputBackup.value = '';
    inputBackup.click();
  });

  inputBackup.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evento) => {
      try {
        const dados = JSON.parse(evento.target.result);
        const resultado = await SommeliStorage.importarBackupJsonMesclar(dados);

        perfilCache = resultado.perfil;
        document.getElementById('nunca-sugerir').value = (perfilCache.nuncaSugerir || []).join(', ');
        await atualizarCatalogo();

        alert(`✅ Backup importado com sucesso! ${resultado.bebidasImportadas} bebida(s) mesclada(s) ao catálogo.`);
      } catch (err) {
        alert('❌ Não foi possível importar o arquivo: ' + (err.message || 'JSON inválido.'));
        console.error(err);
      }
    };
    reader.onerror = () => alert('❌ Erro ao ler o arquivo selecionado.');
    reader.readAsText(file);
  });

  document.getElementById('btn-popular-demo').addEventListener('click', async () => {
    const exemplos = [
      {
        nome: 'Casillero del Diablo Cabernet Sauvignon',
        marca: 'Concha y Toro',
        categoria: 'vinho',
        fichaTecnica: { abv: 13.5, dulcor: 'dry', acucarMg: 3.0, tamanhoMl: 750, variacaoSabor: 'Reserva' },
        precoPago: 16.95,
        avaliacao: { veredito: 'sim', estrelasPessoais: 4.5, reviewPessoal: 'Encorpado, ótimo custo-benefício para carnes.', anotacoesPrivadas: 'Sempre tem na LCBO.' },
        interacao: { favorito: true, vezesComprado: 3, jaTomou: true }
      },
      {
        nome: 'Casillero del Diablo Carmenere',
        marca: 'Concha y Toro',
        categoria: 'vinho',
        fichaTecnica: { abv: 13.5, dulcor: 'dry', acucarMg: 3.5, tamanhoMl: 750, variacaoSabor: 'Carmenere' },
        precoPago: 16.95,
        avaliacao: { veredito: 'sim', estrelasPessoais: 4.0, reviewPessoal: 'Notas de frutas escuras e toque especiado.', anotacoesPrivadas: 'Testar com massas.' },
        interacao: { favorito: false, vezesComprado: 1, jaTomou: true }
      },
      {
        nome: 'Steam Whistle Pilsner',
        marca: 'Steam Whistle',
        categoria: 'cerveja',
        fichaTecnica: { abv: 5.0, dulcor: 'dry', acucarMg: 1.2, tamanhoMl: 473, variacaoSabor: 'Premium Pilsner' },
        precoPago: 3.65,
        avaliacao: { veredito: 'sim', estrelasPessoais: 4.5, reviewPessoal: 'Refrescante, amargor limpo e equilibrado.', anotacoesPrivadas: 'Lata verde 473ml.' },
        interacao: { favorito: true, vezesComprado: 5, jaTomou: true }
      },
      {
        nome: 'Bailey’s Original Irish Cream',
        marca: 'Baileys',
        categoria: 'licor',
        fichaTecnica: { abv: 17.0, dulcor: 'sweet', acucarMg: 20.0, tamanhoMl: 750, variacaoSabor: 'Original' },
        precoPago: 32.95,
        avaliacao: { veredito: 'mais-ou-menos', estrelasPessoais: 3.5, reviewPessoal: 'Muito doce, bom apenas com gelo ou café.', anotacoesPrivadas: 'Comprar só no inverno.' },
        interacao: { favorito: false, vezesComprado: 1, jaTomou: true }
      }
    ];

    for (const item of exemplos) {
      await SommeliStorage.salvarBebida(item);
    }

    await atualizarCatalogo();
    alternarTela('tela-catalogo');
    alert('🍷 4 bebidas de exemplo adicionadas! Toque em uma delas para ver a ficha completa e similares.');
  });

  document.getElementById('btn-simular-upgrade').addEventListener('click', () => {
    alert(
      '🚀 Sommeli-eh Pro:\n' +
      '• Backup e sincronização na nuvem\n' +
      '• Leitura de rótulos pela câmera (OCR IA)\n' +
      '• Match inteligente de paladar e pesquisa de preços'
    );
  });
}
