// lcbo-parser.js
// Extrator Inteligente de Ficha Técnica (LCBO / Rótulos / E-commerce / Share Target) — Sommeli-eh (Etapa 4.5)

/**
 * Extrai dados estruturados a partir de texto colado da LCBO, URL compartilhada ou descrição de bebida
 * @param {string} textoBruto
 * @returns {object} Campos preenchidos + lista de campos detectados
 */
function extrairDadosBebida(textoBruto) {
  const resultado = {
    nome: "",
    marca: "",
    lcbo_sku: "",
    categoria: "",
    dulcor: "",
    acucarGPorL: null,
    abv: null,
    volumeMl: null,
    preco: null,
    notasSensoriais: "",
    detectados: []
  };

  if (!textoBruto || typeof textoBruto !== "string") return resultado;

  const texto = textoBruto.replace(/\r/g, "").trim();
  if (!texto) return resultado;

  // 0. Extração de SKU LCBO (texto "LCBO #123456", "SKU: 123456" ou slug de URL "-123456")
  const matchSkuTexto = texto.match(/(?:lcbo|vintages|sku|item)\s*#?:?\s*(\d{5,8})/i);
  const matchSkuUrl = texto.match(/lcbo\.com\/[^\s?#]*?-(\d{5,8})(?:[/?#]|$)/i);
  if (matchSkuTexto) {
    resultado.lcbo_sku = matchSkuTexto[1];
    resultado.detectados.push(`SKU (#${resultado.lcbo_sku})`);
  } else if (matchSkuUrl) {
    resultado.lcbo_sku = matchSkuUrl[1];
    resultado.detectados.push(`SKU (#${resultado.lcbo_sku})`);
  }

  // Filtra linhas removendo URLs puras para não poluir o nome
  const linhas = texto
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^https?:\/\//i.test(l));

  // 1. Nome provável (primeira linha relevante que não seja preço/código LCBO)
  const primeiraLinhaUtil = linhas.find(
    (l) =>
      !/^(lcbo|vintages|sku|item)\s*#?:?\s*\d+/i.test(l) &&
      !/^\$?\s*\d+[.,]\d{2}$/.test(l) &&
      l.length >= 3
  );

  if (primeiraLinhaUtil) {
    resultado.nome = primeiraLinhaUtil
      .replace(/\s*\|\s*LCBO.*$/i, "")
      .replace(/\s*-\s*LCBO.*$/i, "")
      .trim()
      .slice(0, 120);
    resultado.detectados.push("Nome");
  } else {
    // Fallback: extrai nome legível a partir do slug da URL da LCBO
    const matchSlugUrl = texto.match(/lcbo\.com\/(?:en|fr)\/([a-z0-9-]+)-\d{5,8}/i);
    if (matchSlugUrl) {
      const nomeSlug = matchSlugUrl[1]
        .split("-")
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(" ");
      resultado.nome = nomeSlug.slice(0, 120);
      resultado.detectados.push("Nome (URL)");
    }
  }

  // 1.1 Marca / Produtor explícito ("By Catena", "Brand: Smirnoff", "Producer: ...")
  const matchMarca =
    texto.match(/(?:brand|producer|marca|produtor|winery|brewery)\s*:\s*([^\n|]+)/i) ||
    texto.match(/\bby\s+([A-ZÀ-Ú][A-Za-zÀ-ú0-9&'. -]{2,40})(?:\n|\||$)/);
  if (matchMarca) {
    resultado.marca = matchMarca[1].trim().slice(0, 80);
    resultado.detectados.push(`Marca (${resultado.marca})`);
  }

  // 2. Preço em CAD ($18.95, CAD 24.99)
  const matchPreco = texto.match(/(?:CAD\s*)?\$\s*(\d{1,4}(?:[.,]\d{2}))/i);
  if (matchPreco) {
    const precoNum = parseFloat(matchPreco[1].replace(",", "."));
    if (Number.isFinite(precoNum) && precoNum > 0) {
      resultado.preco = precoNum;
      resultado.detectados.push(`Preço ($${precoNum.toFixed(2)})`);
    }
  }

  // 3. Teor Alcoólico ABV (13.5%, Alcohol/Vol 12.0%, 5% alc./vol.)
  const matchAbv =
    texto.match(/(?:alcohol(?:\/vol)?|abv|alc\.?\/vol\.?)\s*:?\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*%/i) ||
    texto.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%\s*(?:alc|abv|vol)/i) ||
    texto.match(/\b(\d{1,2}[.,]\d)\s*%/);
  if (matchAbv) {
    const abvNum = parseFloat(matchAbv[1].replace(",", "."));
    if (Number.isFinite(abvNum) && abvNum >= 0 && abvNum <= 95) {
      resultado.abv = abvNum;
      resultado.detectados.push(`ABV (${abvNum}%)`);
    }
  }

  // 4. Açúcar Residual g/L (Sugar Content: 14 g/L, 18g/L)
  const matchAcucar =
    texto.match(/(?:sugar(?:\s*content)?|residual\s*sugar|a[cç][uú]car)\s*:?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*g\s*\/\s*l/i) ||
    texto.match(/(\d{1,4}(?:[.,]\d{1,2})?)\s*g\s*\/\s*l/i);
  if (matchAcucar) {
    const acucarNum = parseFloat(matchAcucar[1].replace(",", "."));
    if (Number.isFinite(acucarNum) && acucarNum >= 0) {
      resultado.acucarGPorL = acucarNum;
      resultado.detectados.push(`Açúcar (${acucarNum} g/L)`);
    }
  }

  // 5. Volume (750 mL, 473 ml, 1.5 L, 6 x 355 mL -> pega volume unitário)
  const matchMl = texto.match(/(?:\d+\s*x\s*)?(\d{2,4})\s*m[lL]\b/);
  if (matchMl) {
    const vol = parseInt(matchMl[1], 10);
    if (Number.isFinite(vol) && vol > 0) {
      resultado.volumeMl = vol;
      resultado.detectados.push(`Volume (${vol} ml)`);
    }
  } else {
    const matchLitros = texto.match(/\b(\d(?:[.,]\d{1,2})?)\s*[lL]\b(?!\/)/);
    if (matchLitros) {
      const litros = parseFloat(matchLitros[1].replace(",", "."));
      if (Number.isFinite(litros) && litros > 0 && litros <= 10) {
        resultado.volumeMl = Math.round(litros * 1000);
        resultado.detectados.push(`Volume (${resultado.volumeMl} ml)`);
      }
    }
  }

  // 6. Perfil de Dulçor (Mapeamento EN/PT -> Opções exatas do select #dulcor)
  const textoLower = texto.toLowerCase();
  if (/\b(extra[\s-]?dry|extra[\s-]?seco|brut\s*nature)\b/i.test(textoLower)) {
    resultado.dulcor = "Extra Seco";
  } else if (/\b(off[\s-]?dry|medium[\s-]?dry|semi[\s-]?dry|meio[\s-]?seco|demi[\s-]?sec)\b/i.test(textoLower)) {
    resultado.dulcor = "Meio-Seco";
  } else if (/\b(dessert\s*wine|icewine|ice\s*wine|licoroso|sobremesa)\b/i.test(textoLower)) {
    resultado.dulcor = "Licoroso / Sobremesa";
  } else if (/\b(sweet|medium[\s-]?sweet|suave|doce|dolce|moscatel|moscato)\b/i.test(textoLower)) {
    resultado.dulcor = "Suave / Doce";
  } else if (/\b(dry|seco|brut)\b/i.test(textoLower)) {
    resultado.dulcor = "Seco";
  } else if (resultado.acucarGPorL !== null) {
    if (resultado.acucarGPorL <= 4) resultado.dulcor = "Extra Seco";
    else if (resultado.acucarGPorL <= 12) resultado.dulcor = "Seco";
    else if (resultado.acucarGPorL <= 35) resultado.dulcor = "Meio-Seco";
    else if (resultado.acucarGPorL <= 80) resultado.dulcor = "Suave / Doce";
    else resultado.dulcor = "Licoroso / Sobremesa";
  }
  if (resultado.dulcor) {
    resultado.detectados.push(`Dulçor (${resultado.dulcor})`);
  }

  // 7. Categoria (Mapeamento EN/PT -> Opções exatas do select #categoria)
  if (/\b(non[\s-]?alcoholic|alcohol[\s-]?free|0\.0%|zero\s*[aá]lcool|sem\s*[aá]lcool)\b/i.test(textoLower)) {
    resultado.categoria = "Sem Álcool";
  } else if (/\b(red\s*wine|vinho\s*tinto|cabernet|malbec|merlot|pinot\s*noir|syrah|shiraz|tempranillo|sangiovese|zinfandel|bordeaux|rioja|chianti)\b/i.test(textoLower)) {
    resultado.categoria = "Vinho Tinto";
  } else if (/\b(white\s*wine|vinho\s*branco|chardonnay|sauvignon\s*blanc|pinot\s*grigio|pinot\s*gris|riesling|gewurztraminer|viognier|albari[nñ]o|verdejo)\b/i.test(textoLower)) {
    resultado.categoria = "Vinho Branco";
  } else if (/\b(ros[eé]\s*wine|vinho\s*ros[eé]|\bros[eé]\b)\b/i.test(textoLower)) {
    resultado.categoria = "Vinho Rosé";
  } else if (/\b(sparkling|champagne|prosecco|cava|espumante|cr[eé]mant|spumante)\b/i.test(textoLower)) {
    resultado.categoria = "Espumante";
  } else if (/\b(cider|sidra|cooler|hard\s*seltzer|seltzer)\b/i.test(textoLower)) {
    resultado.categoria = "Sidra / Cooler";
  } else if (/\b(ready[\s-]?to[\s-]?drink|rtd|cocktail|coquetel|caipirinha|margarita|mojito|spritz|negroni)\b/i.test(textoLower)) {
    resultado.categoria = "Coquetel Pronto (RTD)";
  } else if (/\b(beer|cerveja|lager|ipa|ale|pilsner|stout|porter|wheat\s*beer|weiss)\b/i.test(textoLower)) {
    resultado.categoria = "Cerveja";
  } else if (/\b(vodka|whisky|whiskey|bourbon|gin|rum|tequila|mezcal|liqueur|licor|cognac|brandy|cacha[cç]a|destilado)\b/i.test(textoLower)) {
    resultado.categoria = "Destilado / Licor";
  }
  if (resultado.categoria) {
    resultado.detectados.push(`Categoria (${resultado.categoria})`);
  }

  // 8. Notas sensoriais / descrição (demais linhas descritivas)
  const linhasDescricao = linhas
    .filter((l) => l !== primeiraLinhaUtil && l.length >= 15)
    .slice(0, 4);
  if (linhasDescricao.length > 0) {
    resultado.notasSensoriais = linhasDescricao.join(" ").slice(0, 600);
    resultado.detectados.push("Notas");
  }

  return resultado;
}

const LcboParser = {
  extrairDadosBebida
};

window.LcboParser = LcboParser;

export { extrairDadosBebida };
export default LcboParser;