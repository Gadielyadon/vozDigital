// Subida de imagen de portada (drag & drop + click)
window.addEventListener('DOMContentLoaded', () => {
  const zona = document.getElementById('zona-imagen');
  const fileInput = document.getElementById('file-imagen');
  const hidden = document.getElementById('imagen-portada-url');
  if (!zona || !fileInput || !hidden) return;

  function abrirSelector() { fileInput.click(); }

  zona.addEventListener('click', abrirSelector);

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
    zona.innerHTML = '<p style="font-size: 13px;">Subiendo...</p>';
    const fd = new FormData();
    fd.append('imagen', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data.url) {
        hidden.value = data.url;
        zona.innerHTML = `
          <img src="${data.url}" alt="" class="imagen-preview">
          <button type="button" class="btn btn-sm">Cambiar imagen</button>
          <input type="file" id="file-imagen" accept="image/*" style="display:none;">
        `;
        // Re-bindear el nuevo input
        const newInput = zona.querySelector('input[type="file"]');
        newInput.addEventListener('change', (e) => {
          if (e.target.files.length) subir(e.target.files[0]);
        });
        const btnCambiar = zona.querySelector('button');
        btnCambiar.addEventListener('click', (e) => { e.stopPropagation(); newInput.click(); });
      } else {
        alert('Error: ' + (data.error || 'No se pudo subir la imagen'));
      }
    } catch (err) {
      alert('Error subiendo imagen: ' + err.message);
    }
  }
});
