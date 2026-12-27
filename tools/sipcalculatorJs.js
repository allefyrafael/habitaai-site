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

// O botão só aceita previsões depois de carregar o modelo e as opções.
let model = null;
let toastTimer;
const form = document.getElementById('prediction-form');
const predictButton = document.getElementById('btn-predict');
const buttonText = predictButton.querySelector('.btn-text');
const calculateLabel = buttonText.textContent;
const locationSelect = document.getElementById('location');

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
  
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.display = 'none';
  }, duration);
}

function setPredicting(busy) {
  predictButton.disabled = busy;
  predictButton.classList.toggle('loading', busy);
  predictButton.setAttribute('aria-busy', String(busy));
}

const validationMessages = {
  area: 'Insira uma área válida de pelo menos 1 m², com até duas casas decimais.',
  rooms: 'Informe o número de quartos entre 1 e 5, sem casas decimais.',
  bathrooms: 'Informe o número de banheiros entre 1 e 5, sem casas decimais.',
  location: 'Selecione uma localização.',
};

function validateFields() {
  let firstInvalid;
  for (const [id, message] of Object.entries(validationMessages)) {
    const field = document.getElementById(id);
    const valid = field.validity.valid;
    document.getElementById(id + '-error').textContent = valid ? '' : message;
    if (valid) {
      field.removeAttribute('aria-invalid');
    } else {
      field.setAttribute('aria-invalid', 'true');
      firstInvalid ??= field;
    }
  }
  if (!firstInvalid) return true;
  document.getElementById('toast').style.display = 'none';
  firstInvalid.focus();
  return false;
}

form.addEventListener('input', ({ target }) => {
  if (!Object.hasOwn(validationMessages, target.id)) return;
  if (target.validity.valid) {
    target.removeAttribute('aria-invalid');
    document.getElementById(target.id + '-error').textContent = '';
  }
  document.getElementById('response').replaceChildren();
  document.getElementById('toast').style.display = 'none';
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (predictButton.disabled) return;
  if (!model) {
    loadLocations();
    return;
  }
  handlePredict();
});

document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('.preloader')?.remove();
  loadLocations();
});

async function loadLocations() {
  predictButton.disabled = true;
  locationSelect.disabled = true;
  buttonText.textContent = 'Carregando localizações…';
  locationSelect.replaceChildren(new Option('Carregando localizações...', ''));
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(MODEL_URL, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    const locations = HabitaAIModel.locationNames(data);
    if (!locations.length || data.coefficients?.length !== data.data_columns.length) {
      throw new Error('Modelo incompleto');
    }
    locationSelect.replaceChildren(new Option('Selecionar localização...', ''));
    for (const location of locations) {
      locationSelect.add(new Option(location.charAt(0).toUpperCase() + location.slice(1), location));
    }
    model = data;
    locationSelect.disabled = false;
    buttonText.textContent = calculateLabel;
    document.getElementById('toast').style.display = 'none';
  } catch {
    locationSelect.replaceChildren(new Option('Localizações indisponíveis', ''));
    buttonText.textContent = 'Tentar novamente';
    showToast('Não foi possível carregar as localizações. Tente novamente.', 'error', 5000);
  } finally {
    clearTimeout(deadline);
    predictButton.disabled = false;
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

function handlePredict() {
  const responseDiv = document.getElementById('response');
  responseDiv.replaceChildren();
  if (!validateFields()) return;

  // A previsão é local. A validação nunca aciona o indicador de cálculo.
  try {
    setPredicting(true);
    const areaInSqft = convertMetersToSquareFeet(document.getElementById('area').valueAsNumber);
    const roomsNumber = document.getElementById('rooms').valueAsNumber;
    const bathroomsNumber = document.getElementById('bathrooms').valueAsNumber;
    const location = locationSelect.value;
    const estimatedPriceLakhs = HabitaAIModel.estimatePrice(
      model, location, areaInSqft, roomsNumber, bathroomsNumber
    );
    const estimatedPriceBRL = convertLakhsToBRL(estimatedPriceLakhs);
    
    // Validação do preço
    if (!Number.isFinite(estimatedPriceBRL) || estimatedPriceBRL <= 0) {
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
            Previsão para <span class="prediction-location"></span>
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

    responseDiv.querySelector('.prediction-location').textContent = location;
    showToast(`✓ Previsão calculada: ${formattedPrice}`, 'success');
  } catch {
    const message = 'Não foi possível calcular o preço. Confira os dados e tente novamente.';
    responseDiv.innerHTML = '<div class="result-error"><p></p></div>';
    responseDiv.querySelector('p').textContent = message;
    showToast(message, 'error', 5000);
  } finally {
    setPredicting(false);
  }
}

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
