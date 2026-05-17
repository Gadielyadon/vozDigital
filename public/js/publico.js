// Tracking de shares
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-share]');
  if (!btn) return;

  const tipo = btn.dataset.share;
  const noticiaId = btn.dataset.noticia;

  // Si es "copiar link"
  if (tipo === 'copy') {
    e.preventDefault();
    const url = btn.dataset.url;
    try {
      await navigator.clipboard.writeText(url);
      const original = btn.textContent;
      btn.textContent = '✓ Copiado!';
      setTimeout(() => { btn.textContent = original; }, 2000);
    } catch (err) {
      console.error('Error copiando:', err);
    }
  }

  // Registrar el evento (no esperamos respuesta)
  if (noticiaId) {
    fetch('/api/eventos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'share',
        noticia_id: parseInt(noticiaId),
        origen: tipo,
      }),
    }).catch(() => {});
  }
});
