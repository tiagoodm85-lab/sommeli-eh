<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Sommeli-eh | Catálogo & Paladar</title>
  <link rel="manifest" href="manifest.json">
  <link rel="stylesheet" href="style.css">
</head>
<body>

  <!-- CABEÇALHO FIXO -->
  <header class="app-header">
    <div class="header-title">
      <h1>🍷 Sommeli-eh</h1>
      <span id="badge-plano" class="badge-free">Plano Free (Local)</span>
    </div>
    <button id="btn-perfil" class="btn-icon" aria-label="Preferências e Perfil">⚙️</button>
  </header>

  <!-- CONTEÚDO PRINCIPAL (COLUNA ÚNICA MOBILE-FIRST) -->
  <main class="app-container">

    <!-- TELA 1: MEU CATÁLOGO -->
    <section id="tela-catalogo" class="tela ativa">
      <div class="barra-busca">
        <input type="search" id="input-busca-rapida" placeholder="Buscar por nome, marca ou categoria...">
      </div>

      <div class="resumo-stats">
        <span>Total: <strong id="stat-total">0</strong></span>
        <span>Favoritos: <strong id="stat-favoritos">0</strong></span>
      </div>

      <div id="lista-bebidas" class="cards-grid">
        <p class="estado-vazio">Nenhuma bebida cadastrada ainda. Toque em "+ Adicionar" para começar!</p>
      </div>
    </section>

    <!-- TELA 2: CADASTRAR / EDITAR BEBIDA -->
    <section id="tela-cadastro" class="tela oculta">
      <h2 id="titulo-form">Nova Bebida</h2>
      
      <form id="form-bebida">
        <input type="hidden" id="bebida-id">

        <!-- Foto do Rótulo -->
        <div class="campo-grupo">
          <label for="input-foto">Foto do Rótulo</label>
          <input type="file" id="input-foto" accept="image/*" capture="environment">
          <div id="preview-container" class="preview-box oculta">
            <img id="img-preview" src="" alt="Prévia do rótulo">
          </div>
          <button type="button" id="btn-ler-rotulo-ia" class="btn-pro-locked">
            ✨ Ler Rótulo com IA (Versão Pro)
          </button>
        </div>

        <!-- Identificação Básica -->
        <div class="campo-grupo">
          <label for="nome">Nome da Bebida *</label>
          <input type="text" id="nome" required placeholder="Ex: Casillero del Diablo Cabernet">
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="marca">Marca</label>
            <input type="text" id="marca" placeholder="Ex: Concha y Toro">
          </div>
          <div class="campo-grupo">
            <label for="categoria">Categoria *</label>
            <select id="categoria" required>
              <option value="vinho">Vinho</option>
              <option value="cerveja">Cerveja</option>
              <option value="destilado">Destilado</option>
              <option value="espumante">Espumante</option>
              <option value="licor">Licor</option>
              <option value="outro">Outro</option>
            </select>
          </div>
        </div>

        <!-- Ficha Técnica -->
        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="abv">ABV (% Álcool)</label>
            <input type="number" id="abv" step="0.1" min="0" max="100" placeholder="Ex: 13.5">
          </div>
          <div class="campo-grupo">
            <label for="dulcor">Nível de Dulçor</label>
            <select id="dulcor">
              <option value="dry">Dry (Seco)</option>
              <option value="semi-dry">Semi-dry (Meio-seco)</option>
              <option value="sweet">Sweet (Suave/Doce)</option>
            </select>
          </div>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="acucar">Açúcar (mg ou g/L)</label>
            <input type="number" id="acucar" step="0.1" min="0" placeholder="Ex: 3.2">
          </div>
          <div class="campo-grupo">
            <label for="preco">Preço Pago ($)</label>
            <input type="number" id="preco" step="0.01" min="0" placeholder="Ex: 18.99">
          </div>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="tamanho">Tamanho (ml)</label>
            <input type="number" id="tamanho" placeholder="Ex: 750">
          </div>
          <div class="campo-grupo">
            <label for="variacao">Variação / Sabor</label>
            <input type="text" id="variacao" placeholder="Ex: Reserva Especial">
          </div>
        </div>

        <!-- Avaliação Pessoal -->
        <div class="campo-grupo">
          <label for="veredito">Você compraria de novo?</label>
          <select id="veredito">
            <option value="sim">👍 Sim (Aprovado)</option>
            <option value="mais-ou-menos">🤔 Mais ou menos</option>
            <option value="nao">👎 Não</option>
          </select>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="estrelas">Sua Nota (0 a 5)</label>
            <input type="number" id="estrelas" step="0.5" min="0" max="5" value="4">
          </div>
          <div class="campo-grupo">
            <label for="vezes-comprado">Vezes Comprado</label>
            <input type="number" id="vezes-comprado" min="0" value="1">
          </div>
        </div>

        <div class="campo-checkboxes">
          <label><input type="checkbox" id="favorito"> ⭐ Marcar como Favorito</label>
          <label><input type="checkbox" id="ja-tomou" checked> ✅ Já experimentei</label>
        </div>

        <div class="campo-grupo">
          <label for="review">Seu Review / Notas de Degustação</label>
          <textarea id="review" rows="3" placeholder="O que achou do aroma, sabor, harmonização..."></textarea>
        </div>

        <!-- Anotações Privadas -->
        <div class="campo-grupo">
          <label for="anotacoes-privadas">Anotações Privadas (Só você vê)</label>
          <textarea id="anotacoes-privadas" rows="2" placeholder="Ex: Comprei na LCBO em promoção, ótimo para presentear..."></textarea>
        </div>

        <div class="acoes-form">
          <button type="submit" class="btn-primario">Salvar Bebida</button>
          <button type="button" id="btn-cancelar-form" class="btn-secundario">Cancelar</button>
        </div>
      </form>
    </section>

    <!-- TELA 3: BUSCA POR SUGESTÃO (FASE 3 - FILTROS ANALÍTICOS COMPLETOS) -->
    <section id="tela-sugestao" class="tela oculta">
      <h2>O que beber hoje?</h2>

      <div class="filtros-box">
        <div class="campo-grupo">
          <label for="filtro-palavras-chave">Palavras-chave (separe por vírgula)</label>
          <input type="search" id="filtro-palavras-chave" placeholder="Ex: carnes, sobremesa, LCBO, inverno">
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="filtro-categoria">Categoria</label>
            <select id="filtro-categoria">
              <option value="todas">Todas</option>
              <option value="vinho">Vinho</option>
              <option value="cerveja">Cerveja</option>
              <option value="destilado">Destilado</option>
              <option value="espumante">Espumante</option>
              <option value="licor">Licor</option>
              <option value="outro">Outro</option>
            </select>
          </div>
          <div class="campo-grupo">
            <label for="filtro-dulcor">Dulçor</label>
            <select id="filtro-dulcor">
              <option value="todos">Qualquer</option>
              <option value="dry">Dry (Seco)</option>
              <option value="semi-dry">Semi-dry (Meio-seco)</option>
              <option value="sweet">Sweet (Suave/Doce)</option>
            </select>
          </div>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="filtro-abv-min">ABV Mínimo (%)</label>
            <input type="number" id="filtro-abv-min" step="0.1" min="0" max="100" placeholder="Ex: 4.0">
          </div>
          <div class="campo-grupo">
            <label for="filtro-abv-max">ABV Máximo (%)</label>
            <input type="number" id="filtro-abv-max" step="0.1" min="0" max="100" placeholder="Ex: 14.5">
          </div>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="filtro-acucar-min">Açúcar Mín. (mg/g)</label>
            <input type="number" id="filtro-acucar-min" step="0.1" min="0" placeholder="Ex: 10">
          </div>
          <div class="campo-grupo">
            <label for="filtro-acucar-max">Açúcar Máx. (mg/g)</label>
            <input type="number" id="filtro-acucar-max" step="0.1" min="0" placeholder="Ex: 25">
          </div>
        </div>

        <div class="campo-duplo">
          <div class="campo-grupo">
            <label for="filtro-preco-max">Preço Máximo ($)</label>
            <input type="number" id="filtro-preco-max" step="0.01" min="0" placeholder="Ex: 30">
          </div>
          <div class="campo-grupo">
            <label for="filtro-ja-tomou">Histórico</label>
            <select id="filtro-ja-tomou">
              <option value="todos">Todas</option>
              <option value="sim">Já tomei</option>
              <option value="nao">Ainda não tomei</option>
            </select>
          </div>
        </div>

        <div class="acoes-sugestao">
          <button type="button" id="btn-filtrar" class="btn-primario">🔍 Filtrar Sugestões</button>
          <button type="button" id="btn-surpreenda" class="btn-destaque">🎲 Surpreenda-me</button>
        </div>

        <button type="button" id="btn-limpar-filtros" class="btn-secundario" style="margin-top: 10px;">
          🧹 Limpar Filtros
        </button>

        <button type="button" id="btn-ia-match" class="btn-pro-locked">
          🧠 Consultar IA de Match de Paladar (Versão Pro)
        </button>
      </div>

      <div id="resultado-sugestoes"></div>
    </section>

    <!-- TELA 4: PERFIL E PREFERÊNCIAS -->
    <section id="tela-perfil" class="tela oculta">
      <h2>Preferências & Plano</h2>
      
      <div class="campo-grupo">
        <label for="nunca-sugerir">Nunca Sugerir (separe por vírgula)</label>
        <input type="text" id="nunca-sugerir" placeholder="Ex: licor, absinto, cerveja ipa">
      </div>

      <button type="button" id="btn-salvar-perfil" class="btn-primario">Salvar Preferências</button>

      <!-- Botão para popular exemplos de teste -->
      <div class="card-upgrade" style="border-color: var(--borda-sutil);">
        <h3 style="color: var(--texto-principal);">🧪 Ambiente de Testes</h3>
        <p>Quer visualizar o catálogo funcionando agora? Adicione 4 bebidas de exemplo ao seu banco local com um toque.</p>
        <button type="button" id="btn-popular-demo" class="btn-secundario">Carregar Bebidas de Exemplo</button>
      </div>

      <div class="card-upgrade">
        <h3>🚀 Sommeli-eh Pro</h3>
        <p>Sincronize na nuvem, leia rótulos automaticamente pela câmera, compare preços online e receba notas de Match com Inteligência Artificial.</p>
        <button type="button" id="btn-simular-upgrade" class="btn-destaque">Conhecer Versão Pro</button>
      </div>
    </section>

  </main>

  <!-- MODAL DE FICHA COMPLETA DA BEBIDA -->
  <div id="modal-detalhes" class="modal-overlay oculta" role="dialog" aria-modal="true">
    <div class="modal-conteudo">
      <div class="modal-topo">
        <h2 id="detalhe-titulo" style="margin-bottom: 0;">Ficha Técnica</h2>
        <button type="button" id="btn-fechar-modal" class="btn-icon" aria-label="Fechar ficha">✖️</button>
      </div>
      <div id="detalhe-corpo"></div>
    </div>
  </div>

  <!-- BARRA DE NAVEGAÇÃO INFERIOR (THUMB-FRIENDLY) -->
  <nav class="bottom-nav">
    <button type="button" class="nav-btn ativa" data-alvo="tela-catalogo">📚 Catálogo</button>
    <button type="button" class="nav-btn" data-alvo="tela-cadastro">➕ Adicionar</button>
    <button type="button" class="nav-btn" data-alvo="tela-sugestao">🎯 Sugestão</button>
  </nav>

  <script src="storage.js"></script>
  <script src="app.js"></script>
</body>
</html>