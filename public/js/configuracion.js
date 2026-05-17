// Color picker en vivo
const colorInput = document.getElementById('color-input');
const colorText = document.getElementById('color-text');
const colorPreview = document.getElementById('color-preview');

function actualizarColor(valor) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(valor)) return;
  colorPreview.style.background = valor;
  document.documentElement.style.setProperty('--color-primary', valor);
}

if (colorInput) {
  colorInput.addEventListener('input', (e) => {
    colorText.value = e.target.value.toUpperCase();
    actualizarColor(e.target.value);
  });
}
if (colorText) {
  colorText.addEventListener('input', (e) => {
    let v = e.target.value.toUpperCase();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
      colorInput.value = v;
      actualizarColor(v);
    }
  });
}

// Subida de logo y foto del responsable
function configurarUpload(zonaId, fileId, hiddenId, etiquetaCambiar) {
  const zona = document.getElementById(zonaId);
  const fileInput = document.getElementById(fileId);
  const hidden = document.getElementById(hiddenId);
  if (!zona || !fileInput || !hidden) return;

  function abrirSelector() { fileInput.click(); }

  zona.addEventListener('click', (e) => {
    if (e.target.tagName === 'BUTTON') return;
    abrirSelector();
  });

  ['dragenter', 'dragover'].forEach(ev => {
    zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(ev => {
    zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('dragover'); });
  });

  zona.addEventListener('drop', (e) => {
    if (e.dataTransfer.files.length) subir(e.dataTransfer.files[0]);
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) subir(e.target.files[0]);
  });

  async function subir(file) {
    if (!file.type.startsWith('image/')) {
      alert('El archivo debe ser una imagen');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert('La imagen no puede superar los 5 MB');
      return;
    }
    const original = zona.innerHTML;
    zona.innerHTML = '<p style="font-size: 13px;">Subiendo imagen...</p>';

    const fd = new FormData();
    fd.append('imagen', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data.url) {
        hidden.value = data.url;
        zona.classList.add('tiene-imagen');
        zona.innerHTML = `
          <img src="${data.url}" alt="" class="imagen-preview">
          <button type="button" class="btn btn-sm btn-cambiar">${etiquetaCambiar}</button>
          <input type="file" id="${fileId}" accept="image/*" style="display:none;">
        `;
        // Re-bindear
        const newInput = zona.querySelector('input[type="file"]');
        newInput.addEventListener('change', (e) => {
          if (e.target.files.length) subir(e.target.files[0]);
        });
      } else {
        zona.innerHTML = original;
        alert('Error: ' + (data.error || 'No se pudo subir la imagen'));
      }
    } catch (err) {
      zona.innerHTML = original;
      alert('Error subiendo imagen: ' + err.message);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  configurarUpload('zona-logo', 'file-logo', 'logo-url', 'Cambiar logo');
  configurarUpload('zona-foto', 'file-foto', 'foto-url', 'Cambiar foto');
});