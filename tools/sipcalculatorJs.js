// ============================================================================
// HABITA AI - Previsão de Preços de Imóveis
// Modelo: regressão linear (scikit-learn) executada no navegador por
// habitaai-model.js com os coeficientes de habitaai-model.json. A API Flask do
// diretório backend/ faz a mesma conta; ver scripts/check_frontend_parity.py.
// ============================================================================

const MODEL_URL = "habitaai-model.json";
const RUPEES_TO_BRL_RATE = 0.06; // Conversão INR → BRL (taxa aproximada, fixa)
// O dataset de Bangalore registra o preço em lakhs: 1 lakh = 100.000 rúpias.
const RUPEES_PER_LAKH = 100000;

let modelPromise = null;

// Baixa o modelo uma vez (≈9 KB) e reutiliza nas previsões seguintes.
function loadModel() {
  if (!modelPromise) {
    modelPromise = fetch(MODEL_URL, { headers: { 'Accept': 'application/json' } }).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      return response.json();
    });
    modelPromise.catch(() => { modelPromise = null; });
  }
  return modelPromise;
}

// Classificação de preços
const priceClassification = {
  under: {
    text: "subprecificado",
    icon: "💰",
    style: "color: #1abc9c; font-weight: bold;"
  },
  average: {
    text: "preço justo",
    icon: "✓",
    style: "color: #2ecc71; font-weight: bold;"
  },
  over: {
    text: "sobreprecificado",
    icon: "⚠️",
    style: "color: #e74c3c; font-weight: bold;"
  }
};

// ===== Funções Utilitárias =====

function showToast(message, type = 'success', duration = 3000) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.style.display = 'block';
  
  // Cor baseada no tipo
  const colors = {
    success: '#1abc9c',
    error: '#e74c3c',
    warning: '#f39c12',
    info: '#3498db'
  };
  
  toast.style.background = colors[type] || colors.success;
  
  setTimeout(() => {
    toast.style.display = 'none';
  }, duration);
}

function disableButton(disabled = true) {
  const btn = document.getElementById('btn-predict');
  btn.disabled = disabled;
  if (disabled) {
    btn.innerHTML = '⏳ Calculando...';
  } else {
    btn.innerHTML = '💰 Calcular Preço';
  }
}

function showLoading() {
  const responseDiv = document.getElementById("response");
  responseDiv.innerHTML = `
    <div style="text-align: center; padding: 40px;">
      <div class="spinner"></div>
      <p style="color: #999; margin-top: 15px;">Analisando dados...</p>
    </div>
  `;
}

// Carregar lista de localizações ao iniciar página
document.addEventListener('DOMContentLoaded', () => {
  console.log('🟢 DOMContentLoaded - Iniciando carregamento de localizações');
  loadLocations();
});

// Remover preloader quando tudo carregar
function hidePreloader() {
  const preloader = document.querySelector('.preloader');
  if (preloader) {
    preloader.classList.add('hidden');
    setTimeout(() => {
      preloader.style.display = 'none';
    }, 400);
  }
}

async function loadLocations() {
  try {
    const model = await loadModel();
    const data = { locations: HabitaAIModel.locationNames(model) };
    console.log('✅ Dados recebidos:', data.locations?.length, 'localizações');
    
    const locationSelect = document.getElementById("location");
    
    if (data.locations && Array.isArray(data.locations)) {
      locationSelect.innerHTML = '<option value="">Selecionar localização...</option>';
      data.locations.forEach(location => {
        const option = document.createElement("option");
        option.value = location;
        option.textContent = location.charAt(0).toUpperCase() + location.slice(1);
        locationSelect.appendChild(option);
      });
      console.log('✅ Dropdown preenchido com sucesso');
      showToast(`✓ ${data.locations.length} localizações carregadas`, 'success', 2000);
      
      // REMOVER PRELOADER QUANDO TUDO ESTÁ PRONTO
      hidePreloader();
    }
  } catch (error) {
    console.error('❌ Erro ao carregar localizações:', error.name, error.message);
    const locationSelect = document.getElementById("location");
    
    locationSelect.innerHTML = '<option value="">Erro ao carregar o modelo</option>';
    showToast('❌ Não foi possível carregar o modelo. Recarregue a página.', 'error', 5000);

    // REMOVER PRELOADER MESMO COM ERRO
    hidePreloader();
  }
}

function convertMetersToSquareFeet(meters) {
  return parseFloat(meters) * 10.764;
}

function convertLakhsToBRL(lakhs) {
  return parseFloat(lakhs) * RUPEES_PER_LAKH * RUPEES_TO_BRL_RATE;
}

function formatCurrency(value, currency = "BRL") {
  const formatter = currency === "BRL" 
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  return formatter.format(value);
}

function generatePriceRange(price) {
  const margin = 0.15; // ±15% variação
  return {
    min: price * (1 - margin),
    max: price * (1 + margin)
  };
}

function classifyPrice(priceRange, actualPrice) {
  if (actualPrice >= priceRange.min && actualPrice <= priceRange.max) {
    return "average";
  } else if (actualPrice < priceRange.min) {
    return "under";
  } else {
    return "over";
  }
}

// ===== Função Principal de Previsão =====

handlePredict = async () => {
  const responseDiv = document.getElementById("response");
  const areaInSquareMeters = document.getElementById("area").value;
  const roomsNumber = document.getElementById("rooms").value;
  const bathroomsNumber = document.getElementById("bathrooms").value;
  const location = document.getElementById("location").value;

  // Validação robusta
  if (!areaInSquareMeters || areaInSquareMeters <= 0) {
    showToast('⚠️ Insira uma área válida', 'warning');
    document.getElementById("area").focus();
    return;
  }
  
  if (!location) {
    showToast('⚠️ Selecione uma localização', 'warning');
    document.getElementById("location").focus();
    return;
  }
  
  if (!roomsNumber || roomsNumber < 1 || roomsNumber > 5) {
    showToast('⚠️ Número de quartos deve estar entre 1 e 5', 'warning');
    return;
  }
  
  if (!bathroomsNumber || bathroomsNumber < 1 || bathroomsNumber > 5) {
    showToast('⚠️ Número de banheiros deve estar entre 1 e 5', 'warning');
    return;
  }

  disableButton(true);
  showLoading();

  try {
    const areaInSqft = convertMetersToSquareFeet(areaInSquareMeters);
    
    const model = await loadModel();
    const result = {
      estimated_price: HabitaAIModel.estimatePrice(
        model, location, areaInSqft, parseInt(roomsNumber, 10), parseInt(bathroomsNumber, 10)
      )
    };

    if (!result.estimated_price) {
      throw new Error("Preço estimado não foi retornado");
    }

    const estimatedPriceLakhs = parseFloat(result.estimated_price);
    const estimatedPriceBRL = convertLakhsToBRL(estimatedPriceLakhs);
    
    // Validação do preço
    if (isNaN(estimatedPriceBRL) || estimatedPriceBRL <= 0) {
      throw new Error("Preço inválido calculado pelo modelo");
    }

    const priceRange = generatePriceRange(estimatedPriceBRL);
    const classification = classifyPrice(priceRange, estimatedPriceBRL);
    const classLabel = priceClassification[classification];

    const formattedPrice = formatCurrency(estimatedPriceBRL, "BRL");
    const formattedMin = formatCurrency(priceRange.min, "BRL");
    const formattedMax = formatCurrency(priceRange.max, "BRL");

    // Resultado com animação
    responseDiv.innerHTML = `
      <div class="slide-in prediction-result" style="
        background: linear-gradient(135deg, #1e1e2e, #2a2a3e);
        border-radius: 12px;
        border-left: 4px solid #f76b45;
        box-shadow: 0 8px 25px rgba(247, 107, 69, 0.2);
      ">
        <div style="text-align: center;">
          <p style="color: #999; font-size: 0.9em; margin: 0 0 15px 0;">
            Previsão para ${location}
          </p>
          
          <h2 class="prediction-price" style="
            margin: 15px 0;
            ${classLabel.style}
          ">
            ${formattedPrice}
          </h2>
          
          <p style="
            font-size: 1.2em;
            ${classLabel.style}
            margin: 10px 0 20px 0;
          ">
            ${classLabel.icon} ${classLabel.text}
          </p>

          <div style="
            background: rgba(247, 107, 69, 0.1);
            padding: 15px;
            border-radius: 8px;
            margin: 20px 0;
            border-left: 3px solid #f76b45;
          ">
            <p style="color: #999; margin: 0 0 8px 0; font-size: 0.9em;">
              <strong>Intervalo estimado (±15%):</strong>
            </p>
            <p style="color: #ecf0f1; margin: 0; font-size: 1.1em;">
              ${formattedMin} → ${formattedMax}
            </p>
          </div>

          <p style="color: #999; font-size: 0.85em; margin-top: 15px;">
            Valor original do modelo: ₹ ${estimatedPriceLakhs.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} lakhs
            (convertido a R$ ${RUPEES_TO_BRL_RATE.toLocaleString("pt-BR")} por rúpia)
          </p>
          <p style="color: #666; font-size: 0.85em; margin-top: 6px;">
            Modelo: Linear Regression | Acurácia: ~82% | Dataset: Bangalore, Índia
          </p>
        </div>
      </div>
    `;

    showToast(`✓ Previsão calculada: ${formattedPrice}`, 'success');

  } catch (error) {
    console.error("Erro na previsão:", error);
    
    let errorMessage = '❌ Erro desconhecido';
    
    if (error.message.includes('HTTP') || error.message.includes('Failed to fetch')) {
      errorMessage = '❌ Não foi possível carregar o modelo. Recarregue a página.';
    } else {
      errorMessage = `❌ ${error.message}`;
    }

    responseDiv.innerHTML = `
      <div style="
        background: linear-gradient(135deg, rgba(231, 76, 60, 0.1), rgba(192, 57, 43, 0.1));
        border-left: 4px solid #e74c3c;
        padding: 20px;
        border-radius: 8px;
        text-align: center;
      ">
        <p style="color: #e74c3c; font-size: 1.1em; margin: 0 0 10px 0;">
          ${errorMessage}
        </p>
      </div>
    `;

    showToast(errorMessage, 'error', 5000);

  } finally {
    disableButton(false);
  }
};

currencyChange = () => {
  let selectedValue = currency.value;
  document.getElementById("currency-change-1").innerHTML = selectedValue;
  document.getElementById("currency-change-2").innerHTML = selectedValue;
  document.getElementById("currency-change-3").innerHTML = selectedValue;
};

commas = (x) => {
  let amount = document.getElementById("investment").value;
  let temp = amount.split(" ");
  if (temp.includes("Rs")) {
    amount = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  } else {
    amount = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    document.getElementById("investment").value = amount
      .concat(" ")
      .concat("Rs");
  }
};
percentage = (x) => {
  let value = document.getElementById("return-rate").value;
  let temp = value.split(" ");
  if (temp.length < 2)
    document.getElementById("return-rate").value = value
      .concat(" ")
      .concat("%");
};
