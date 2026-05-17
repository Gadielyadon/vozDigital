// Manejo de envío de voto en encuestas
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('.encuesta-form');
  if (!form) return;

  e.preventDefault();
  const encuestaId = form.dataset.encuestaId;
  const tipo = form.dataset.tipo;
  const errorEl = form.querySelector('.encuesta-mensaje-error');
  const btnVotar = form.querySelector('.btn-votar');

  // Obtener opciones elegidas
  const inputs = form.querySelectorAll('input[name="opcion"]:checked');
  if (inputs.length === 0) {
    if (errorEl) {
      errorEl.textContent = 'Tenés que elegir una opción';
      errorEl.style.display = 'block';
    }
    return;
  }

  const opciones = Array.from(inputs).map(i => parseInt(i.value));

  if (errorEl) errorEl.style.display = 'none';
  if (btnVotar) {
    btnVotar.disabled = true;
    btnVotar.textContent = 'Enviando voto...';
  }

  try {
    const res = await fetch(`/api/encuestas/${encuestaId}/votar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opciones }),
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Error al votar');
    }

    // Reemplazar el formulario con los resultados
    mostrarResultados(form, data);

  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
    }
    if (btnVotar) {
      btnVotar.disabled = false;
      btnVotar.textContent = 'Votar';
    }
  }
});

function mostrarResultados(form, data) {
  const wrapper = form.closest('.encuesta-widget');
  if (!wrapper) return;

  let html = '<div class="encuesta-resultados">';
  data.opciones.forEach(o => {
    html += `
      <div class="resultado-publico">
        <div class="resultado-publico-top">
          <span class="resultado-publico-texto">${escapeHtml(o.texto)}</span>
          <span class="resultado-publico-pct">${o.porcentaje}%</span>
        </div>
        <div class="resultado-publico-track">
          <div class="resultado-publico-fill" style="width: ${o.porcentaje}%;"></div>
        </div>
        <div class="resultado-publico-votos">${o.votos} voto${o.votos !== 1 ? 's' : ''}</div>
      </div>
    `;
  });
  html += '</div>';
  html += '<p class="encuesta-mensaje encuesta-mensaje-ok">✓ Gracias por tu voto</p>';

  form.outerHTML = html;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
