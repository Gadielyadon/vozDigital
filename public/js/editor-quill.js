// ============================================================
// EDITOR QUILL - Inicialización
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  const editorEl = document.getElementById('quill-editor');
  const hidden = document.getElementById('contenido-hidden');
  if (!editorEl || !hidden || typeof Quill === 'undefined') {
    console.error('Quill no disponible');
    return;
  }

  // Toolbar de Quill (todo lo que necesita un periodista)
  const toolbarOptions = [
    [{ 'header': [2, 3, false] }],          // Encabezados
    ['bold', 'italic', 'underline'],        // Formato básico
    [{ 'list': 'ordered'}, { 'list': 'bullet' }],  // Listas
    ['blockquote', 'link', 'image'],        // Cita, link, imagen
    [{ 'align': [] }],                       // Alineación
    ['clean']                                // Limpiar formato
  ];

  const quill = new Quill('#quill-editor', {
    modules: {
      toolbar: {
        container: toolbarOptions,
        handlers: {
          'image': subirImagen
        }
      }
    },
    placeholder: 'Escribí el contenido de la nota acá...',
    theme: 'snow'
  });

  // Cuando cambia el contenido, sincronizar con el textarea oculto
  quill.on('text-change', () => {
    hidden.value = quill.root.innerHTML;
  });

  // También sincronizar antes de enviar el form (por si acaso)
  const form = document.getElementById('form-noticia');
  if (form) {
    form.addEventListener('submit', () => {
      hidden.value = quill.root.innerHTML;
    });
  }

  // ============================================================
  // SUBIR IMAGEN AL EDITOR
  // ============================================================
  function subirImagen() {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', 'image/*');
    input.click();

    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;

      if (file.size > 10 * 1024 * 1024) {
        alert('La imagen no puede superar los 10 MB');
        return;
      }

      // Insertar placeholder mientras sube
      const range = quill.getSelection(true);
      quill.insertText(range.index, 'Subiendo imagen...', 'italic', true);

      const fd = new FormData();
      fd.append('imagen', file);

      try {
        const res = await fetch('/api/upload', { method: 'POST', body: fd });
        const data = await res.json();

        // Borrar placeholder
        quill.deleteText(range.index, 'Subiendo imagen...'.length);

        if (data.url) {
          quill.insertEmbed(range.index, 'image', data.url);
          quill.setSelection(range.index + 1);
        } else {
          alert('Error al subir: ' + (data.error || 'Desconocido'));
        }
      } catch (err) {
        quill.deleteText(range.index, 'Subiendo imagen...'.length);
        alert('Error al subir imagen: ' + err.message);
      }
    };
  }
});
