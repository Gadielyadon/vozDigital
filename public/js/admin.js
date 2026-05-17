// Menú hamburguesa móvil
const btn = document.getElementById('mobileMenuBtn');
const sidebar = document.getElementById('sidebar');
const overlay = document.getElementById('sidebarOverlay');

if (btn && sidebar && overlay) {
  btn.addEventListener('click', () => {
    sidebar.classList.toggle('abierto');
    overlay.classList.toggle('activo');
  });
  overlay.addEventListener('click', () => {
    sidebar.classList.remove('abierto');
    overlay.classList.remove('activo');
  });
}
