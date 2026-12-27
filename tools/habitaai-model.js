// ============================================================================
// HABITA AI - Modelo de previsão executado no navegador
// Mesma conta de backend/util.py: regressão linear com coeficientes exportados
// do modelo scikit-learn (tools/habitaai-model.json, gerado por
// scripts/build_frontend_model.py). Paridade conferida por
// scripts/check_frontend_parity.py.
// ============================================================================

(function (root) {
  // Primeiras 3 colunas: total_sqft, bath, bhk; as demais são as localizações (one-hot).
  function locationNames(model) {
    return model.data_columns.slice(3);
  }

  function estimatePrice(model, location, sqft, bhk, bath) {
    var columns = model.data_columns;
    var x = new Array(columns.length).fill(0);
    x[0] = sqft;
    x[1] = bath;
    x[2] = bhk;
    var locIndex = columns.indexOf(String(location).trim().toLowerCase());
    if (locIndex >= 0) x[locIndex] = 1;

    var total = model.intercept;
    for (var i = 0; i < columns.length; i++) total += model.coefficients[i] * x[i];
    // toFixed arredonda pelo valor binário exato, como round(valor, 2) no Python.
    return Number(total.toFixed(2));
  }

  var api = { locationNames: locationNames, estimatePrice: estimatePrice };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HabitaAIModel = api;
})(this);
