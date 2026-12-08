/* ==========================================================================
   APP.JS — Lógica Principal, Compressão de Fotos, CRUD e Sugestões
   ========================================================================== */

let fotoAtualBase64 = '';
let catalogoCache = [];
let perfilCache = { userId: 'usuario_demo', plano: 'free', nuncaSugerir: [] };

// Placeholder SVG leve quando a bebida ainda não tem foto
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
// 3. COMPRESSÃO DE FOTO DO RÓTULO NO NAVEGADOR
// ==========================================================================
function comprimirImagem(file, maxLargura = 600, qualidade = 0.75) {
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
    const bebida = {
      id: idExistente || undefined,
      nome: document.getElementById('nome').value.trim(),
      marca: document.getElementById('marca').value.trim(),
      categoria: document.getElementById('categoria').value,
      fotoRotuloUrl: fotoAtualBase64 || '',
      fichaTecnica: {
        abv: parseFloat(document.getElementById('abv').value) || null,
        dulcor: document.getElementById('dulcor').value,
        acucarMg: parseFloat(document.getElementById('acucar').value) || null,
        tamanhoMl: parseInt(document.getElementById('tamanho').value, 10) || null,
        variacaoSabor: document.getElementById('variacao').value.trim()
      },
      precoPago: parseFloat(document.getElementById('preco').value) || null,
      avaliacao: {
        veredito: document.getElementById('veredito').value,
        estrelasPessoais: parseFloat(document.getElementById('estrelas').value) || 0,
        reviewPessoal: document.getElementById('review').value.trim()
      },
      interacao: {
        favorito: document.getElementById('favorito').checked,
        vezesComprado: parseInt(document.getElementById('vezes-comprado').value, 10) || 0,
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
  fotoAtualBase64 = '';
  document.getElementById('img-preview').src = '';
  document.getElementById('preview-container').classList.add('oculta');
}

async function abrirEdicaoBebida(id) {
  const b = await SommeliStorage.obterBebidaPorId(id);
  if (!b) return;

  document.getElementById('titulo-form').textContent = 'Editar Bebida';
  document.getElementById('bebida-id').value = b.id;
  document.getElementById('nome').value = b.nome || '';
  document.getElementById('marca').value = b.marca || '';
  document.getElementById('categoria').value = b.categoria || 'vinho';

  document.getElementById('abv').value = b.fichaTecnica?.abv ?? '';
  document.getElementById('dulcor').value = b.fichaTecnica?.dulcor || 'dry';
  document.getElementById('acucar').value = b.fichaTecnica?.acucarMg ?? '';
  document.getElementById('tamanho').value = b.fichaTecnica?.tamanhoMl ?? '';
  document.getElementById('variacao').value = b.fichaTecnica?.variacaoSabor || '';

  document.getElementById('preco').value = b.precoPago ?? '';
  document.getElementById('veredito').value = b.avaliacao?.veredito || 'sim';
  document.getElementById('estrelas').value = b.avaliacao?.estrelasPessoais ?? 4;
  document.getElementById('review').value = b.avaliacao?.reviewPessoal || '';

  document.getElementById('favorito').checked = Boolean(b.interacao?.favorito);
  document.getElementById('vezes-comprado').value = b.interacao?.vezesComprado ?? 1;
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

function renderizarCards(lista, containerId, comAcoes = true) {
  const container = document.getElementById(containerId);

  if (!lista.length) {
    container.innerHTML =
      '<p class="estado-vazio">Nenhuma bebida encontrada para este filtro.</p>';
    return;
  }

  container.innerHTML = lista
    .map((b) => {
      const foto = b.fotoRotuloUrl || FOTO_PADRAO;
      const favIcon = b.interacao?.favorito ? '⭐ ' : '';
      const abvTxt = b.fichaTecnica?.abv ? `${b.fichaTecnica.abv}% ABV` : '';
      const precoTxt = b.precoPago ? `$${Number(b.precoPago).toFixed(2)}` : '';
      const estrelas = b.avaliacao?.estrelasPessoais ?? 0;
      const compras = b.interacao?.vezesComprado ?? 0;

      const vereditoMap = {
        sim: '👍 Compraria',
        'mais-ou-menos': '🤔 Talvez',
        nao: '👎 Não'
      };
      const vereditoTxt = vereditoMap[b.avaliacao?.veredito] || '';

      return `
        <article class="bebida-card">
          <img src="${foto}" alt="${escapeHtml(b.nome)}" class="bebida-thumb">
          <div class="bebida-info">
            <h3>${favIcon}${escapeHtml(b.nome)}</h3>
            <p class="bebida-meta">
              ${escapeHtml(b.marca || 'Marca não inf.')} • ${escapeHtml(b.categoria.toUpperCase())}
              ${abvTxt ? ' • ' + abvTxt : ''}
              ${precoTxt ? ' • ' + precoTxt : ''}
            </p>
            <div class="bebida-tags">
              <span class="tag">★ ${estrelas}/5</span>
              <span class="tag">${escapeHtml(b.fichaTecnica?.dulcor || 'dry')}</span>
              ${vereditoTxt ? `<span class="tag">${vereditoTxt}</span>` : ''}
              <span class="tag">🛒 ${compras}x</span>
            </div>
            ${
              comAcoes
                ? `<div style="display:flex; gap:8px; margin-top:10px;">
                    <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem;" onclick="incrementarCompra('${b.id}')">+1 Compra</button>
                    <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem;" onclick="abrirEdicaoBebida('${b.id}')">✏️ Editar</button>
                    <button type="button" class="btn-secundario" style="min-height:38px; padding:6px 10px; font-size:0.85rem; color:#ff6b6b;" onclick="removerBebida('${b.id}')">🗑️</button>
                  </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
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
// 6. BUSCA POR SUGESTÃO E MODO "SURPREENDA-ME"
// ==========================================================================
function filtrarCandidatas() {
  const cat = document.getElementById('filtro-categoria').value;
  const dulcor = document.getElementById('filtro-dulcor').value;
  const precoMax = parseFloat(document.getElementById('filtro-preco-max').value);
  const jaTomou = document.getElementById('filtro-ja-tomou').value;
  const bloqueados = (perfilCache.nuncaSugerir || []).map((t) => t.toLowerCase());

  return catalogoCache.filter((b) => {
    // Bloqueia termos da lista "Nunca Sugerir"
    const textoCompleto = `${b.nome} ${b.marca} ${b.categoria} ${b.fichaTecnica?.variacaoSabor || ''}`.toLowerCase();
    if (bloqueados.some((termo) => termo && textoCompleto.includes(termo))) {
      return false;
    }

    if (cat !== 'todas' && b.categoria !== cat) return false;
    if (dulcor !== 'todos' && b.fichaTecnica?.dulcor !== dulcor) return false;
    if (!isNaN(precoMax) && b.precoPago && b.precoPago > precoMax) return false;
    if (jaTomou === 'sim' && !b.interacao?.jaTomou) return false;
    if (jaTomou === 'nao' && b.interacao?.jaTomou) return false;

    return true;
  });
}

function configurarEventosSugestao() {
  document.getElementById('btn-filtrar').addEventListener('click', () => {
    const resultados = filtrarCandidatas().sort(
      (a, b) => (b.avaliacao?.estrelasPessoais || 0) - (a.avaliacao?.estrelasPessoais || 0)
    );
    renderizarCards(resultados, 'resultado-sugestoes', false);
  });

  document.getElementById('btn-surpreenda').addEventListener('click', () => {
    const candidatas = filtrarCandidatas().filter(
      (b) => b.avaliacao?.veredito !== 'nao'
    );

    if (!candidatas.length) {
      renderizarCards([], 'resultado-sugestoes', false);
      return;
    }

    const sorteada = candidatas[Math.floor(Math.random() * candidatas.length)];
    renderizarCards([sorteada], 'resultado-sugestoes', false);
  });

  document.getElementById('btn-ia-match').addEventListener('click', () => {
    alert('🧠 O cálculo de Match de Paladar com IA está disponível no Sommeli-eh Pro!');
  });
}

// ==========================================================================
// 7. PERFIL E PREFERÊNCIAS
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

  document.getElementById('btn-simular-upgrade').addEventListener('click', () => {
    alert(
      '🚀 Sommeli-eh Pro:\n' +
      '• Backup e sincronização na nuvem\n' +
      '• Leitura de rótulos pela câmera (OCR IA)\n' +
      '• Match inteligente de paladar e pesquisa de preços'
    );
  });
}
