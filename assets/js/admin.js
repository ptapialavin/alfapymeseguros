/* ==========================================================================
   PANEL ADMIN — admin.js
   Requiere login (API con JWT). Los cambios se guardan directamente en la
   base de datos al hacer clic en "Guardar y publicar": no hay que descargar
   ni subir archivos a mano.
   ========================================================================== */
(function () {
  const TOKEN_KEY = 'alfapymes_admin_token';
  const DRAFT_KEY = 'alfapymes_cms_draft'; // mismo borrador que usa content-loader.js para la vista previa
  let state = null;
  let estadoGuardado = null; // última versión confirmada como guardada en el servidor

  // ---------- utilidades de ruta (a.b.0.c) ----------
  function obtenerValor(obj, ruta) {
    return ruta
      .split('.')
      .reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
  }

  function fijarValor(obj, ruta, valor) {
    const partes = ruta.split('.');
    let cur = obj;
    for (let i = 0; i < partes.length - 1; i++) {
      const clave = partes[i];
      if (cur[clave] === undefined) {
        // Si falta un tramo intermedio (p.ej. una sección nueva que la base
        // de datos todavía no tenía), se crea para no perder el valor en
        // silencio. Un índice siguiente es numérico -> arreglo; si no, objeto.
        const siguiente = partes[i + 1];
        cur[clave] = /^\d+$/.test(siguiente) ? [] : {};
      }
      cur = cur[clave];
    }
    cur[partes[partes.length - 1]] = valor;
  }

  // ---------- toast ----------
  function mostrarToast(mensaje, tipo) {
    const toast = document.getElementById('admin-toast');
    toast.textContent = mensaje;
    toast.classList.remove('is-error');
    if (tipo === 'error') toast.classList.add('is-error');
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  // ---------- token / sesión ----------
  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }
  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }
  function limpiarSesion() {
    localStorage.removeItem(TOKEN_KEY);
  }

  function mostrarLogin(mostrar) {
    document.getElementById('login-screen').hidden = !mostrar;
    document.getElementById('admin-app').hidden = mostrar;
  }

  // ---------- estado / badge ----------
  function actualizarBadgeEstado() {
    const badge = document.getElementById('admin-status');
    const hayBorrador = localStorage.getItem(DRAFT_KEY);
    if (hayBorrador) {
      badge.textContent = 'Cambios sin publicar (vista previa solo en este navegador)';
      badge.classList.add('is-draft');
    } else {
      badge.textContent = 'Publicado — visible para todos';
      badge.classList.remove('is-draft');
    }
  }

  function llenarFormulario() {
    document.querySelectorAll('[data-path]').forEach((input) => {
      const valor = obtenerValor(state, input.getAttribute('data-path'));
      if (valor !== undefined) input.value = valor;
      actualizarPreview(input);
    });
  }

  function actualizarPreview(input) {
    const previewId = input.getAttribute('data-preview');
    if (!previewId) return;
    const img = document.getElementById(previewId);
    if (img) img.src = input.value || '';
  }

  function leerFormularioHaciaState() {
    document.querySelectorAll('[data-path]').forEach((input) => {
      fijarValor(state, input.getAttribute('data-path'), input.value.trim());
    });
  }

  // ---------- llamadas a la API ----------
  async function apiFetch(url, opciones) {
    const headers = Object.assign({}, opciones && opciones.headers);
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, Object.assign({}, opciones, { headers }));
    if (res.status === 401) {
      limpiarSesion();
      mostrarLogin(true);
      throw new Error('Tu sesión expiró. Ingresa de nuevo.');
    }
    return res;
  }

  async function cargarContenidoPublicado() {
    const res = await apiFetch('/api/content', { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo cargar el contenido publicado.');
    return res.json();
  }

  async function cargarEstadoInicial() {
    estadoGuardado = await cargarContenidoPublicado();

    const borrador = localStorage.getItem(DRAFT_KEY);
    if (borrador) {
      try {
        state = JSON.parse(borrador);
      } catch (e) {
        localStorage.removeItem(DRAFT_KEY);
        state = JSON.parse(JSON.stringify(estadoGuardado));
      }
    } else {
      state = JSON.parse(JSON.stringify(estadoGuardado));
    }
    llenarFormulario();
    actualizarBadgeEstado();
  }

  function guardarBorrador(mensaje) {
    leerFormularioHaciaState();
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
    actualizarBadgeEstado();
    if (mensaje) mostrarToast(mensaje);
  }

  function previsualizar() {
    guardarBorrador('Borrador guardado en este navegador. Abriendo vista previa…');
    window.open('./index.html', '_blank');
  }

  async function guardarYPublicar() {
    leerFormularioHaciaState();
    const btn = document.getElementById('btn-save');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      const res = await apiFetch('/api/admin/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || 'No se pudo guardar.');
      }
      estadoGuardado = JSON.parse(JSON.stringify(state));
      localStorage.removeItem(DRAFT_KEY);
      actualizarBadgeEstado();
      mostrarToast('Cambios publicados. Ya son visibles para todos los visitantes.');
    } catch (err) {
      mostrarToast(err.message || 'Error al guardar.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Guardar y publicar';
    }
  }

  function descartarBorrador() {
    if (!confirm('¿Descartar los cambios sin publicar y volver al contenido publicado?')) return;
    localStorage.removeItem(DRAFT_KEY);
    state = JSON.parse(JSON.stringify(estadoGuardado));
    llenarFormulario();
    actualizarBadgeEstado();
    mostrarToast('Cambios descartados.');
  }

  // ---------- mensajes (mini-CRM) ----------
  const TIPO_LABEL = { cotizacion: 'Cotización', contacto: 'Contacto', inspeccion: 'Inspección' };
  const ESTADO_LABEL = { nuevo: 'Nuevo', gestion: 'En gestión', cerrado: 'Cerrado' };
  let mensajesCache = [];
  let filtroActivo = 'todos';

  function escaparHtml(valor) {
    const div = document.createElement('div');
    div.textContent = valor;
    return div.innerHTML;
  }

  function formatearFecha(iso) {
    try {
      return new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
    } catch (e) {
      return iso;
    }
  }

  function actualizarBadgeMensajes() {
    const badge = document.getElementById('mensajes-badge');
    const nuevos = mensajesCache.filter((m) => m.estado === 'nuevo').length;
    if (nuevos > 0) {
      badge.textContent = String(nuevos);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function renderizarMensajes() {
    const cont = document.getElementById('mensajes-lista');
    const lista = filtroActivo === 'todos' ? mensajesCache : mensajesCache.filter((m) => m.tipo === filtroActivo);

    if (lista.length === 0) {
      cont.innerHTML = '<p class="mensajes-vacio">No hay solicitudes en esta categoría todavía.</p>';
      return;
    }

    cont.innerHTML = lista.map((m) => {
      const filas = (m.datos || []).map(([etiqueta, valor]) =>
        `<div><dt>${escaparHtml(etiqueta)}</dt><dd>${escaparHtml(valor)}</dd></div>`
      ).join('');
      return `
        <article class="mensaje-card estado-${m.estado}" data-id="${m.id}">
          <div class="mensaje-card-header">
            <div class="mensaje-card-titulos">
              <span class="mensaje-tipo-badge">${TIPO_LABEL[m.tipo] || m.tipo}</span>
              <h3>${escaparHtml(m.asunto)}</h3>
            </div>
            <span class="mensaje-fecha">${formatearFecha(m.createdAt)}</span>
          </div>
          <dl class="mensaje-datos">${filas}</dl>
          <div class="mensaje-card-footer">
            <select class="mensaje-estado-select" data-id="${m.id}">
              <option value="nuevo"${m.estado === 'nuevo' ? ' selected' : ''}>${ESTADO_LABEL.nuevo}</option>
              <option value="gestion"${m.estado === 'gestion' ? ' selected' : ''}>${ESTADO_LABEL.gestion}</option>
              <option value="cerrado"${m.estado === 'cerrado' ? ' selected' : ''}>${ESTADO_LABEL.cerrado}</option>
            </select>
            <button type="button" class="btn btn-outline btn-sm btn-eliminar-mensaje" data-id="${m.id}">Eliminar</button>
          </div>
        </article>`;
    }).join('');
  }

  async function cargarMensajes() {
    const cont = document.getElementById('mensajes-lista');
    try {
      const res = await apiFetch('/api/admin/mensajes', { cache: 'no-store' });
      if (!res.ok) throw new Error('No se pudieron cargar las solicitudes.');
      mensajesCache = await res.json();
      actualizarBadgeMensajes();
      renderizarMensajes();
    } catch (err) {
      cont.innerHTML = `<p class="mensajes-vacio">${escaparHtml(err.message || 'Error al cargar las solicitudes.')}</p>`;
    }
  }

  async function cambiarEstadoMensaje(id, estado) {
    try {
      const res = await apiFetch(`/api/admin/mensajes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
      });
      if (!res.ok) throw new Error('No se pudo actualizar el estado.');
      const actualizado = await res.json();
      mensajesCache = mensajesCache.map((m) => (m.id === id ? actualizado : m));
      actualizarBadgeMensajes();
      renderizarMensajes();
    } catch (err) {
      mostrarToast(err.message || 'Error al actualizar.', 'error');
    }
  }

  async function eliminarMensaje(id) {
    if (!confirm('¿Eliminar esta solicitud? No se puede deshacer.')) return;
    try {
      const res = await apiFetch(`/api/admin/mensajes/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('No se pudo eliminar.');
      mensajesCache = mensajesCache.filter((m) => m.id !== id);
      actualizarBadgeMensajes();
      renderizarMensajes();
      mostrarToast('Solicitud eliminada.');
    } catch (err) {
      mostrarToast(err.message || 'Error al eliminar.', 'error');
    }
  }

  function inicializarMensajesUI() {
    document.querySelectorAll('.mensajes-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        filtroActivo = tab.getAttribute('data-filtro');
        document.querySelectorAll('.mensajes-tab').forEach((t) => t.classList.toggle('is-active', t === tab));
        renderizarMensajes();
      });
    });

    document.getElementById('btn-refrescar-mensajes').addEventListener('click', cargarMensajes);

    document.getElementById('mensajes-lista').addEventListener('change', (ev) => {
      if (ev.target.matches('.mensaje-estado-select')) {
        cambiarEstadoMensaje(ev.target.getAttribute('data-id'), ev.target.value);
      }
    });

    document.getElementById('mensajes-lista').addEventListener('click', (ev) => {
      if (ev.target.matches('.btn-eliminar-mensaje')) {
        eliminarMensaje(ev.target.getAttribute('data-id'));
      }
    });
  }

  // ---------- login ----------
  async function manejarLogin(ev) {
    ev.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');
    const btn = document.getElementById('btn-login');
    errorEl.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Ingresando…';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'No se pudo ingresar.');

      setToken(payload.token);
      await iniciarApp();
    } catch (err) {
      errorEl.textContent = err.message || 'Correo o contraseña incorrectos.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ingresar';
    }
  }

  function cerrarSesion() {
    limpiarSesion();
    mostrarLogin(true);
    document.getElementById('login-email').value = '';
    document.getElementById('login-password').value = '';
  }

  async function iniciarApp() {
    try {
      await cargarEstadoInicial();
      mostrarLogin(false);
      cargarMensajes();
    } catch (err) {
      mostrarLogin(true);
      document.getElementById('login-error').textContent =
        err.message || 'No se pudo cargar el panel. Ingresa de nuevo.';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('login-form').addEventListener('submit', manejarLogin);
    document.getElementById('btn-logout').addEventListener('click', cerrarSesion);

    const btnVer = document.getElementById('btn-ver-password');
    const inputPass = document.getElementById('login-password');
    btnVer.addEventListener('click', () => {
      const mostrar = inputPass.type === 'password';
      inputPass.type = mostrar ? 'text' : 'password';
      btnVer.classList.toggle('visible', mostrar);
      btnVer.setAttribute('aria-pressed', String(mostrar));
      btnVer.setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
    });

    document.querySelectorAll('[data-path]').forEach((input) => {
      input.addEventListener('input', () => actualizarPreview(input));
    });

    document.getElementById('btn-preview').addEventListener('click', previsualizar);
    document.getElementById('btn-save').addEventListener('click', guardarYPublicar);
    document.getElementById('btn-reset').addEventListener('click', descartarBorrador);

    inicializarMensajesUI();

    if (getToken()) {
      iniciarApp();
    } else {
      mostrarLogin(true);
    }
  });
})();
