/* Panel de contenido de Litigar: el equipo edita lo que muestra el sitio (servicios, textos, contacto, fotos, equipo y artículos).
   Sesión de Supabase Auth; solo la clave publicable va en el navegador y los permisos los impone RLS. */
(function () {
  const L = window.LITIGAR;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  const fd = (iso) => fecha(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  const hace = (iso) => { const m = Math.round((Date.now() - fecha(iso)) / 6e4); return m < 60 ? `hace ${Math.max(m, 1)} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
  const iniciales = (n) => String(n || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const primerNombre = (n) => String(n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
  const saludo = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
  const lineas = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const aSlug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);

  const ROLES = { admin: 'Administrador', abogado: 'Abogado', asistente: 'Asistente' };
  const C = window.LITIGAR_CONFIG || {};
  const CONFIGURADO = !!(C.supabaseUrl && C.supabaseKey);
  let db = null, ses = null, yo = null;
  // Todo el equipo edita el contenido (RLS: edita_sitio); solo el administrador maneja los accesos.
  const puede = (p) => p !== 'accesos' || yo.rol === 'admin';

  /* ===== Utilidades de interfaz ===== */
  const SVG = {
    inicio: 'M3 11l9-7 9 7v9H3zM9 20v-6h6v6',
    servicios: 'M4 7h16v12H4zM9 7V5h6v2M4 12h16',
    firma: 'M12 3l8 4v5c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V7z',
    contacto: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
    fotos: 'M3 6h18v13H3zM3 15l5-4 4 3 3-2 6 4M15.5 10a1.5 1.5 0 1 0 0-.01',
    equipo: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.8 2.6 3 5.2',
    articulos: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
    accesos: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.6-4 3.6-6.5 7.5-6.5s6.9 2.5 7.5 6.5',
    wa: 'M4 20l1.3-3.9A8 8 0 1 1 8 19zM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z',
    mas: 'M12 5v14M5 12h14',
    volver: 'M19 12H5M11 18l-6-6 6-6',
    check: 'M5 12.5l4.5 4.5L19 7',
    alerta: 'M12 4 2.5 20h19zM12 10v4.5M12 17.5v.01',
    arriba: 'M12 19V5M6 11l6-6 6 6',
    abajo: 'M12 5v14M6 13l6 6 6-6',
    ojo: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    externo: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  };
  const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${SVG[k]}"/></svg>`;
  const stat = (n, t, icono) => `<div class="stat">${ico(icono)}<div><b>${n}</b><span>${t}</span></div></div>`;
  const B = (attr, txt, cls = 'btn-oro') => `<button type="button" class="btn ${cls}" ${attr}>${txt}</button>`;
  const opciones = (obj, sel) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  // Ventana modal sencilla: alEnviar(d) devuelve false para dejarla abierta
  function dialogo(eyebrow, titulo, campos, boton, alEnviar) {
    const d = document.createElement('dialog'); d.className = 'modal';
    d.innerHTML = `<form class="modal-form"><p class="eyebrow">${eyebrow}</p><h2>${titulo}</h2><div class="modal-campos">${campos}</div>
      <div class="modal-acciones"><button type="button" class="btn btn-borde" data-cancelar>Cancelar</button><button class="btn btn-oro">${boton}</button></div></form>`;
    document.body.append(d);
    $('[data-cancelar]', d).onclick = () => d.close();
    d.addEventListener('close', () => d.remove());
    $('form', d).addEventListener('submit', (e) => { e.preventDefault(); if (alEnviar(d) !== false) d.close(); });
    d.showModal(); const f = $('input:not([type=hidden]), select, textarea', d); if (f) f.focus();
    return d;
  }
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('ver'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('ver'), 2800); }

  /* ===== Supabase. Solo la clave publicable; los permisos los decide RLS. ===== */
  const SES = 'litigar-sesion';
  async function pedir(ruta, opt = {}, token) {
    const r = await fetch(C.supabaseUrl + ruta, Object.assign({}, opt, {
      headers: Object.assign({ apikey: C.supabaseKey, Authorization: 'Bearer ' + (token || C.supabaseKey), 'Content-Type': 'application/json' }, opt.headers) }));
    const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
    if (!r.ok) throw new Error((d && (d.message || d.msg || d.error_description || d.error)) || `Error ${r.status}`);
    return d;
  }
  async function auth(tipo, cuerpo) {
    ses = await pedir('/auth/v1/token?grant_type=' + tipo, { method: 'POST', body: JSON.stringify(cuerpo) });
    try { sessionStorage.setItem(SES, JSON.stringify(ses)); } catch (e) {}
  }
  const refrescar = async () => { if (ses.expires_at * 1000 < Date.now() + 60000) await auth('refresh_token', { refresh_token: ses.refresh_token }); };
  async function api(ruta, opt) { await refrescar(); return pedir('/rest/v1/' + ruta, opt, ses.access_token); }
  const REP = { Prefer: 'return=representation' };
  async function editar(tabla, id, cambios) {
    const r = await api(`${tabla}?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: REP, body: JSON.stringify(cambios) });
    if (!r || !r.length) throw new Error('tu rol no tiene permiso para modificar esto'); // RLS filtra en silencio
  }
  const crear = (tabla, fila) => api(tabla, { method: 'POST', headers: REP, body: JSON.stringify(fila) });
  async function borrar(tabla, id) {
    const r = await api(`${tabla}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: REP });
    if (!r || !r.length) throw new Error('tu rol no tiene permiso para eliminar esto');
  }
  // Textos del sitio: una fila por clave en contenido_sitio (insertar o reemplazar)
  const guardarClave = (clave, valor) => api('contenido_sitio?on_conflict=clave', { method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }) });

  // Fotos: se achican en el navegador (máx. 1600 px) y se suben al bucket público "sitio"
  async function subirFoto(archivo, carpeta) {
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) throw new Error('usa una foto JPG, PNG o WebP');
    const img = await createImageBitmap(archivo), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
    if (blob.size > 5 * 1048576) throw new Error('la foto pesa más de 5 MB');
    const ruta = `${carpeta}/${Date.now().toString(36)}-${aSlug(archivo.name.replace(/\.\w+$/, '')) || 'foto'}.jpg`;
    await refrescar();
    const r = await fetch(`${C.supabaseUrl}/storage/v1/object/sitio/${ruta}`, { method: 'POST', body: blob,
      headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + ses.access_token, 'Content-Type': 'image/jpeg' } });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).message) || `Error ${r.status}`);
    return `${C.supabaseUrl}/storage/v1/object/public/sitio/${ruta}`;
  }
  // Las fotos de la sesión de la firma viven en el sitio (assets/img/fotos); las subidas, en Supabase
  const FOTOS_FIRMA = ['gustavo-frente', 'gustavo-llamada', 'gustavo-brazos', 'gustavo-diploma', 'gustavo-lectura', 'gustavo-libro', 'gustavo-telefono', 'daniel-frente', 'daniel-lado', 'daniel-llamada',
    'luis-frente', 'luis-lado', 'luis-llamada', 'laura-frente', 'laura-llamada', 'yamith-frente', 'equipo-tres', 'oficina-escritorio', 'oficina-reunion'].map((n) => `assets/img/fotos/${n}.jpg`);
  const ver = (p) => (/^https?:/.test(p) ? p : '../' + p);

  // Contenido vigente: lo guardado en Supabase y, para lo que aún no se ha guardado, lo que el sitio muestra por defecto (datos.js)
  const CLAVES = ['contacto', 'firma', 'pasos', 'portada', 'equipo', 'faqs'];
  async function cargar() {
    const [cont, esp, arts, cats, perf] = await Promise.all([api('contenido_sitio?select=clave,valor,actualizado'), api('especialidades?select=*&order=orden'),
      api('articulos?select=*&order=actualizado.desc'), api('categorias_articulo?select=*'),
      puede('accesos') ? api('perfiles?select=id,nombre,correo,rol&rol=not.is.null&activo=is.true') : Promise.resolve([])]);
    const c = Object.fromEntries((cont || []).map((x) => [x.clave, x]));
    db = { servicios: esp, articulos: arts, categorias: cats, actualizado: {},
      equipoPanel: perf.map((p) => ({ id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol })) };
    CLAVES.forEach((k) => {
      const v = c[k] && c[k].valor, base = L[k];
      db[k] = v == null ? JSON.parse(JSON.stringify(base)) : Array.isArray(base) ? v : Object.assign({}, base, v);
      db.actualizado[k] = c[k] ? c[k].actualizado : null;
    });
  }
  // Guarda en Supabase, recarga y vuelve a pintar
  async function hacer(ok, real, despues) {
    let r;
    try { r = await real(); } catch (e) { toast('No se guardó: ' + amable(e.message)); if (despues) despues(); return; }
    try { await cargar(); } catch (e) { toast('Guardado, pero no se pudo recargar: ' + e.message); return; }
    enFicha = false; nav(); pintarVista(); toast(ok); if (despues) despues(r);
  }
  const amable = (m) => (/foreign key|violates/i.test(m) ? 'hay información antigua de la firma ligada a esto. Ocúltalo del sitio en vez de eliminarlo.'
    : /row-level security|permission/i.test(m) ? 'tu rol no tiene permiso para esto' : m);

  /* ===== Navegación ===== */
  const MODULOS = [
    ['inicio', 'Inicio', 'Lo que muestra hoy el sitio y lo que falta completar'],
    ['servicios', 'Servicios', 'Los servicios del sitio. Cada uno lleva un botón de WhatsApp con su nombre'],
    ['firma', 'La firma', 'Quiénes son, misión, visión, valores, cómo trabajan y preguntas frecuentes'],
    ['contacto', 'Contacto', 'El WhatsApp que recibe los mensajes, teléfonos, correo, horario y redes'],
    ['fotos', 'Fotos y portada', 'Las fotos y los textos principales de cada sección del sitio'],
    ['equipo', 'Equipo', 'Las personas que aparecen en la sección Nuestro equipo'],
    ['articulos', 'Artículos', 'Lo que se publica en la sección Artículos del sitio'],
    ['accesos', 'Accesos', 'Quién puede entrar a este panel. Invita a alguien nuevo con un enlace'],
  ];
  let actual = 'inicio';
  function nav() {
    $('#nav').innerHTML = MODULOS.filter(([k]) => puede(k)).map(([k, t]) => `<button data-mod="${k}" ${k === actual ? 'aria-current="page"' : ''}>${ico(k)}<span>${t}</span></button>`).join('')
      + `<a class="nav-accion" href="../" target="_blank" rel="noopener">${ico('externo')}<span>Ver el sitio</span></a>`;
  }
  function pintarVista() { VISTAS[actual]($('#vista')); }
  function ir(mod) {
    if (!VISTAS[mod] || !puede(mod)) mod = 'inicio';
    actual = mod; enFicha = false; nav();
    const m = MODULOS.find((x) => x[0] === mod);
    $('#titulo').textContent = m[1]; $('#bajada').textContent = m[2];
    $('#eyebrow').textContent = mod === 'inicio' ? `${saludo()}, ${primerNombre(yo.nombre)}` : 'Panel Litigar';
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null; v.onsubmit = null;
    pintarVista();
    v.focus({ preventScroll: true }); scrollTo(0, 0);
    $('#lateral').classList.remove('abierto');
    try { sessionStorage.setItem('litigar-mod', mod); } catch (e) {}
    if (location.hash !== '#' + mod) history.replaceState(null, '', '#' + mod);
  }
  $('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-mod]'); if (b) ir(b.dataset.mod); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); });

  // Las fichas (un servicio, un artículo) se abren en la misma página, con "Volver"
  let enFicha = false;
  function abrir(html) {
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null; v.onsubmit = null;
    const m = MODULOS.find((x) => x[0] === actual);
    v.innerHTML = `<div class="ficha"><button type="button" class="volver" id="volver">${ico('volver')}Volver a ${m[1].toLowerCase()}</button>${html}</div>`;
    $('#volver').onclick = cerrar; enFicha = true; scrollTo(0, 0);
  }
  function cerrar() { if (!enFicha) return; ir(actual); }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) cerrar(); });

  /* ===== Piezas de formulario ===== */
  const campo = (id, label, valor, extra = '', cls = '') => `<label class="${cls}">${label}<input id="${id}" value="${esc(valor)}" ${extra}></label>`;
  const area = (id, label, valor, filas = 3, extra = '', cls = 'ancho') => `<label class="${cls}">${label}<textarea id="${id}" rows="${filas}" ${extra}>${esc(valor)}</textarea></label>`;
  const nota = (t) => ` <span class="tenue">(${t})</span>`;
  const val = (id) => $('#' + id).value.trim();
  // Filas repetibles de título + texto (diferenciales, pasos, preguntas)
  const filas = (id, items, t1, t2, max = 12) => `<div class="filas" id="${id}" data-max="${max}">${items.map((x) => fila(x[0], x[1], t1, t2)).join('')}</div>
    <button type="button" class="btn btn-borde btn-sm" data-fila="${id}" data-t1="${esc(t1)}" data-t2="${esc(t2)}">${ico('mas')}Agregar</button>`;
  const fila = (a, b, t1, t2) => `<div class="fila"><input aria-label="${esc(t1)}" placeholder="${esc(t1)}" value="${esc(a)}" maxlength="140"><textarea aria-label="${esc(t2)}" placeholder="${esc(t2)}" rows="2" maxlength="900">${esc(b)}</textarea>
    <button type="button" class="btn-x" data-quitar-fila title="Quitar" aria-label="Quitar">×</button></div>`;
  const leerFilas = (id) => $$(`#${id} .fila`).map((f) => [$('input', f).value.trim(), $('textarea', f).value.trim()]).filter(([a]) => a);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-fila]');
    if (a) { const box = $('#' + a.dataset.fila); if ($$('.fila', box).length >= +box.dataset.max) { toast('Llegaste al máximo'); return; }
      box.insertAdjacentHTML('beforeend', fila('', '', a.dataset.t1, a.dataset.t2)); $('.fila:last-child input', box).focus(); return; }
    const q = e.target.closest('[data-quitar-fila]'); if (q) q.closest('.fila').remove();
  });
  const fechaGuardado = (k) => (db.actualizado[k] ? `Guardado ${hace(db.actualizado[k])}` : 'Aún muestra el contenido inicial del sitio');
  const pie = (k, txt = 'Guardar cambios') => `<div class="ancho guardar-pie"><button class="btn btn-oro">${ico('check')}${txt}</button><span class="tenue">${fechaGuardado(k)}</span></div>`;
  function alGuardar(v, fn) {
    v.onsubmit = (e) => { e.preventDefault(); const f = e.target; if (!f.reportValidity()) return; const b = $('.guardar-pie .btn', f); b.disabled = true; fn(() => (b.disabled = false)); };
  }

  // Selector de foto: miniatura + elegir de las fotos de la firma o subir una nueva
  const foto = (k, src, etiqueta) => `<div class="foto-slot" data-foto="${k}"><div class="foto-mini">${src ? `<img src="${esc(ver(src))}" alt="">` : `<span>Sin foto</span>`}</div>
    <div><strong>${etiqueta}</strong><div class="botonera"><button type="button" class="btn btn-borde btn-sm" data-elegir="${k}">Cambiar</button>${src ? `<button type="button" class="btn btn-borde btn-sm" data-sin-foto="${k}">Quitar</button>` : ''}</div></div>
    <input type="hidden" value="${esc(src || '')}"></div>`;
  const fotoVal = (k) => $(`[data-foto="${k}"] input`).value;
  function elegirFoto(carpeta, alElegir) {
    const subidas = new Set(), todas = [...FOTOS_FIRMA];
    const d = dialogo('Fotos', 'Elegir foto', `<p class="explica">Elige una de las fotos de la sesión de la firma o sube una nueva desde tu computador o celular.</p>
      <label class="btn btn-oro subir">${ico('mas')}Subir foto<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
      <div class="galeria">${todas.map((p) => `<button type="button" data-p="${esc(p)}"><img src="${esc(ver(p))}" alt="" loading="lazy"></button>`).join('')}</div>`, 'Cerrar', () => {});
    $('.modal-acciones .btn-oro', d).hidden = true;
    $('.galeria', d).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { alElegir(b.dataset.p); d.close(); } };
    $('input[type=file]', d).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return; const lab = $('.subir', d); lab.classList.add('cargando'); lab.lastChild.textContent = '';
      try { const url = await subirFoto(f, carpeta); subidas.add(url); alElegir(url); d.close(); toast('Foto subida. Guarda los cambios para que salga en el sitio.'); }
      catch (err) { toast('No se subió: ' + err.message); lab.classList.remove('cargando'); }
    };
  }
  function ponerFoto(slot, src) {
    $('input', slot).value = src;
    $('.foto-mini', slot).innerHTML = src ? `<img src="${esc(ver(src))}" alt="">` : '<span>Sin foto</span>';
    const bot = $('.botonera', slot); const q = $('[data-sin-foto]', bot);
    if (src && !q) bot.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn-borde btn-sm" data-sin-foto="${slot.dataset.foto}">Quitar</button>`);
    if (!src && q) q.remove();
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-elegir]'); if (el) { const slot = el.closest('.foto-slot'); elegirFoto(actual, (p) => ponerFoto(slot, p)); return; }
    const q = e.target.closest('[data-sin-foto]'); if (q) ponerFoto(q.closest('.foto-slot'), '');
  });

  /* ===== Vistas ===== */
  const VISTAS = {};

  // Inicio: accesos rápidos y lo que falta para que el sitio esté completo
  VISTAS.inicio = (v) => {
    const pub = db.servicios.filter((s) => s.publicada), arts = db.articulos.filter((a) => a.publicado).length, c = db.contacto, f = db.firma;
    const faltas = [[!/^57\d{10}$/.test(String(c.whatsapp).replace(/\D/g, '')), 'El número de WhatsApp no parece un celular colombiano válido', 'contacto'],
      [!c.horario, 'Horario de atención', 'contacto'], [!c.direccion, 'Dirección de la oficina (opcional)', 'contacto'],
      [!f.mision, 'Misión', 'firma'], [!f.vision, 'Visión', 'firma'], [!(f.valores || []).length, 'Valores', 'firma'],
      ...db.equipo.filter((m) => !m.foto).map((m) => [true, `Foto de ${m.nombre}`, 'equipo']),
      ...db.equipo.filter((m) => !m.bio).map((m) => [true, `Perfil (biografía) de ${m.nombre}`, 'equipo']),
      [!arts, 'Ningún artículo publicado: el sitio muestra los temas de ejemplo', 'articulos']].filter((x) => x[0]);
    v.innerHTML = `<div class="stats">${stat(`${pub.length}/${db.servicios.length}`, 'Servicios en el sitio', 'servicios')}${stat(arts, 'Artículos publicados', 'articulos')}
        ${stat(db.equipo.length, 'Personas en Nuestro equipo', 'equipo')}${stat((db.portada.columnas || []).length, 'Fotos en la portada', 'fotos')}</div>
      <div class="ini-grid">
        <section class="bloque"><div class="bloque-cab"><h2>Editar el sitio</h2></div><div class="atajos">
          ${MODULOS.filter(([k]) => k !== 'inicio' && puede(k)).map(([k, t, s]) => `<button type="button" class="atajo" data-ir="${k}">${ico(k)}<span><strong>${t}</strong><small>${s}</small></span></button>`).join('')}</div></section>
        <section class="bloque"><div class="bloque-cab"><h2>Por completar</h2><span class="tenue">${faltas.length ? faltas.length + ' pendientes' : 'Todo completo'}</span></div>
          ${faltas.length ? `<ul class="faltas">${faltas.map(([, t, m]) => `<li><button type="button" data-ir="${m}">${ico('alerta')}<span>${esc(t)}</span></button></li>`).join('')}</ul>`
            : '<div class="vacio-caja">El sitio tiene toda la información.</div>'}
          <p class="explica">Mientras un dato no se escriba, el sitio simplemente no lo muestra.</p></section>
      </div>
      <section class="bloque"><div class="bloque-cab"><h2>WhatsApp del sitio</h2><button class="btn btn-borde btn-sm" data-ir="contacto">Cambiar número</button></div>
        <p class="explica">Todos los botones del sitio abren el chat de <strong>${esc(c.whatsapp)}</strong> con un mensaje según desde dónde se escribe.
        <a href="https://wa.me/${esc(String(c.whatsapp).replace(/\D/g, ''))}?text=${encodeURIComponent(c.mensaje || '')}" target="_blank" rel="noopener">Probar el enlace</a></p></section>`;
  };

  // Servicios: lista con orden, visibilidad y ficha de edición
  const msgServicio = (s) => s.mensaje_wa || `Hola, estoy interesado en recibir información sobre el servicio de ${s.nombre}.`;
  VISTAS.servicios = (v) => {
    const xs = db.servicios;
    v.innerHTML = `<section class="bloque"><div class="bloque-cab"><h2>${xs.filter((s) => s.publicada).length} de ${xs.length} en el sitio</h2><button class="btn btn-oro" id="sNuevo">${ico('mas')}Nuevo servicio</button></div>
      ${xs.length ? `<ul class="serv-lista">${xs.map((s, i) => `<li class="${s.publicada ? '' : 'oculto'}">
        <span class="serv-orden"><button type="button" class="btn-mini" data-mover="${i}:-1" ${i ? '' : 'disabled'} aria-label="Subir">${ico('arriba')}</button><button type="button" class="btn-mini" data-mover="${i}:1" ${i < xs.length - 1 ? '' : 'disabled'} aria-label="Bajar">${ico('abajo')}</button></span>
        <span class="serv-img">${s.imagen ? `<img src="${esc(ver(s.imagen))}" alt="">` : `<b>${String(i + 1).padStart(2, '0')}</b>`}</span>
        <button type="button" class="serv-txt" data-serv="${esc(s.id)}"><strong>${esc(s.nombre)}</strong><small>${esc(s.grupo || 'Abogados')} · ${(s.temas || []).length} temas</small></button>
        <label class="interruptor" title="${s.publicada ? 'Visible en el sitio' : 'Oculto'}"><input type="checkbox" data-pub="${esc(s.id)}" ${s.publicada ? 'checked' : ''}><span></span><small>${s.publicada ? 'En el sitio' : 'Oculto'}</small></label>
      </li>`).join('')}</ul>` : '<div class="vacio-caja">No hay servicios. Pulsa <strong>Nuevo servicio</strong>.</div>'}</section>`;
    v.onclick = (e) => {
      if (e.target.closest('#sNuevo')) { detalleServicio(null); return; }
      const s = e.target.closest('[data-serv]'); if (s) { detalleServicio(s.dataset.serv); return; }
      const m = e.target.closest('[data-mover]'); if (!m) return;
      const [i, d] = m.dataset.mover.split(':').map(Number), a = xs[i], b = xs[i + d];
      $$('[data-mover]', v).forEach((x) => (x.disabled = true));
      hacer('Orden guardado', () => Promise.all([editar('especialidades', a.id, { orden: i + d + 1 }), editar('especialidades', b.id, { orden: i + 1 })]));
    };
    v.onchange = (e) => {
      const c = e.target.closest('[data-pub]'); if (!c) return; c.disabled = true;
      hacer(c.checked ? 'Ya se ve en el sitio' : 'Oculto del sitio', () => editar('especialidades', c.dataset.pub, { publicada: c.checked, actualizado: new Date().toISOString() }));
    };
  };
  function detalleServicio(id) {
    const s = id ? db.servicios.find((x) => x.id === id) : null; if (id && !s) return;
    abrir(`<section class="hero"><p class="hero-eyebrow">${s ? (s.publicada ? 'Visible en el sitio' : 'Oculto del sitio') : 'Servicio nuevo'}</p><h2>${s ? esc(s.nombre) : 'Nuevo servicio'}</h2>
        <p class="hero-meta">Lo que guardes aquí se ve en el sitio al recargar la página.</p></section>
      <form class="ficha-principal form-grid" id="servForm" novalidate>
        ${campo('svNom', 'Nombre del servicio', s ? s.nombre : '', 'required minlength="3" maxlength="80" placeholder="Ej.: Derecho de Familia"', 'ancho')}
        ${campo('svCorto', 'Nombre corto' + nota('menú y pie de página'), s ? s.corto : '', 'required maxlength="30" placeholder="Ej.: Familia"')}
        <label>Lo atienden<select id="svGrupo">${opciones({ Abogados: 'Abogados', Contadores: 'Contadores' }, s ? s.grupo : 'Abogados')}</select></label>
        ${campo('svPal', 'Palabra de la portada' + nota('«Defendemos tu …»'), s ? s.palabra : '', 'maxlength="20" placeholder="Ej.: familia"')}
        ${campo('svOrden', 'Posición en la lista', s ? s.orden : db.servicios.length + 1, 'type="number" min="1" max="99" required')}
        ${area('svRes', 'Descripción', s ? s.resumen : '', 3, 'required minlength="10" maxlength="400"')}
        ${area('svTemas', 'Temas o detalles' + nota('uno por línea; cada uno abre WhatsApp con ese tema'), s ? (s.temas || []).join('\n') : '', 5)}
        <div class="ancho">${foto('svImg', s && s.imagen, 'Imagen de la tarjeta' + nota('opcional; sin imagen se muestra el ícono del servicio'))}</div>
        ${area('svWa', 'Mensaje de WhatsApp' + nota('vacío = mensaje automático con el nombre del servicio'), s ? s.mensaje_wa : '', 2, 'maxlength="300"')}
        <p class="explica ancho" id="svWaVer"></p>
        <label class="check ancho"><input type="checkbox" id="svPub" ${!s || s.publicada ? 'checked' : ''}> Mostrar en el sitio</label>
        <div class="ancho botonera guardar-pie"><button class="btn btn-oro">${ico('check')}${s ? 'Guardar cambios' : 'Crear servicio'}</button>
          ${s ? B('data-borrar-serv', 'Eliminar', 'btn-borde btn-peligro') : ''}<a class="btn btn-borde" href="../#areas" target="_blank" rel="noopener">Ver en el sitio</a></div>
      </form>`);
    const v = $('#vista');
    const previa = () => { const n = val('svNom') || 'el servicio', m = val('svWa') || msgServicio({ nombre: n });
      $('#svWaVer').innerHTML = `El botón abrirá WhatsApp con: <em>«${esc(m)}»</em> · <a target="_blank" rel="noopener" href="https://wa.me/${esc(String(db.contacto.whatsapp).replace(/\D/g, ''))}?text=${encodeURIComponent(m)}">Probar</a>`; };
    previa(); v.oninput = (e) => { if (e.target.matches('#svNom, #svWa')) previa(); };
    alGuardar(v, (listo) => {
      const fila = { nombre: val('svNom'), corto: val('svCorto'), grupo: val('svGrupo'), palabra: val('svPal').toLowerCase(), orden: +val('svOrden'), resumen: val('svRes'),
        temas: lineas($('#svTemas').value), imagen: fotoVal('svImg'), mensaje_wa: val('svWa'), publicada: $('#svPub').checked, actualizado: new Date().toISOString() };
      if (s) { hacer('Servicio guardado', () => editar('especialidades', s.id, fila), listo); return; }
      let nid = aSlug(fila.corto || fila.nombre) || 'servicio'; if (db.servicios.some((x) => x.id === nid)) nid += '-' + Date.now().toString(36).slice(-4);
      hacer('Servicio creado', () => crear('especialidades', Object.assign({ id: nid }, fila)), listo);
    });
    v.onclick = (e) => {
      if (!e.target.closest('[data-borrar-serv]')) return;
      dialogo(esc(s.nombre), '¿Eliminar este servicio?', '<p class="explica">Se borra del sitio y del panel y no se puede recuperar. Si solo quieres que no se vea, desmarca «Mostrar en el sitio».</p>', 'Sí, eliminar',
        () => hacer('Servicio eliminado', () => borrar('especialidades', s.id)));
    };
  }

  // La firma: textos de presentación, cómo trabajamos y preguntas frecuentes
  VISTAS.firma = (v) => {
    const f = db.firma;
    v.innerHTML = `<form class="ficha-principal form-grid" novalidate>
      <h2 class="ancho sub-titulo">Quiénes somos</h2>
      ${campo('fTit', 'Título' + nota('lo que va después de «en» sale en dorado'), f.titulo, 'required maxlength="90"', 'ancho')}
      ${area('fTxt', 'Presentación', f.texto, 4, 'required maxlength="900"')}
      ${campo('fCita', 'Frase destacada' + nota('va sobre la foto del equipo'), f.cita, 'maxlength="120"')}
      ${campo('fCasos', 'Casos exitosos' + nota('sale como «+200» en Litigar en cifras; vacío = no se muestra'), f.casos, 'inputmode="numeric" maxlength="6"')}
      ${area('fMis', 'Misión' + nota('se muestra cuando la escribas'), f.mision, 3, 'maxlength="900"', '')}
      ${area('fVis', 'Visión' + nota('se muestra cuando la escribas'), f.vision, 3, 'maxlength="900"', '')}
      ${area('fVal', 'Valores' + nota('uno por línea'), (f.valores || []).join('\n'), 3)}
      <div class="ancho"><p class="sub-titulo">Lo que nos diferencia</p>${filas('fDif', (f.diferenciales || []).map((x) => [x.t, x.d]), 'Título', 'Explicación', 6)}</div>
      ${area('fCinta', 'Frases de la cinta superior' + nota('una por línea'), (f.cinta || []).join('\n'), 4)}
      <div class="ancho"><h2 class="sub-titulo">Cómo trabajamos</h2>${filas('fPasos', db.pasos.map((x) => [x.t, x.d]), 'Paso', 'Explicación', 6)}</div>
      <div class="ancho"><h2 class="sub-titulo">Preguntas frecuentes</h2>${filas('fFaq', db.faqs.map((x) => [x.p, x.r]), 'Pregunta', 'Respuesta', 20)}</div>
      ${pie('firma')}</form>`;
    alGuardar(v, (listo) => hacer('Guardado: ya se ve en el sitio', () => Promise.all([
      guardarClave('firma', { casos: val('fCasos').replace(/\D/g, ''), titulo: val('fTit'), texto: val('fTxt'), cita: val('fCita'), mision: val('fMis'), vision: val('fVis'), valores: lineas($('#fVal').value),
        diferenciales: leerFilas('fDif').map(([t, d]) => ({ t, d })), cinta: lineas($('#fCinta').value) }),
      guardarClave('pasos', leerFilas('fPasos').map(([t, d]) => ({ t, d }))),
      guardarClave('faqs', leerFilas('fFaq').map(([p, r]) => ({ p, r })))]), listo));
  };

  // Contacto: el WhatsApp del sitio y los demás canales
  const normalizarWa = (t) => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 10 && d[0] === '3') d = '57' + d; return d; };
  VISTAS.contacto = (v) => {
    const c = db.contacto;
    v.innerHTML = `<form class="ficha-principal form-grid" novalidate>
      <h2 class="ancho sub-titulo">WhatsApp</h2>
      ${campo('cWa', 'Número que recibe los mensajes' + nota('celular, con o sin 57'), c.whatsapp, 'required inputmode="tel" maxlength="20" pattern="[+\\d\\s\\-]{10,20}"')}
      <p class="explica" id="cWaVer"></p>
      ${area('cMsj', 'Mensaje general' + nota('botones que no son de un servicio'), c.mensaje, 2, 'required maxlength="300"')}
      <h2 class="ancho sub-titulo">Otros canales</h2>
      ${area('cTel', 'Teléfonos' + nota('uno por línea'), (c.telefonos || []).join('\n'), 2, '', '')}
      ${campo('cCorreo', 'Correo', c.correo, 'type="email" maxlength="120"')}
      ${campo('cDir', 'Dirección' + nota('vacío = no se muestra'), c.direccion, 'maxlength="160"')}
      ${campo('cHor', 'Horario de atención' + nota('vacío = no se muestra'), c.horario, 'maxlength="120" placeholder="Ej.: Lunes a viernes, 8 a. m. a 6 p. m."')}
      ${campo('cCiudad', 'Cobertura', c.ciudad, 'maxlength="120"', 'ancho')}
      <h2 class="ancho sub-titulo">Redes sociales${nota('enlace completo; vacío = no se muestra')}</h2>
      ${[['cIg', 'Instagram', c.instagram], ['cFb', 'Facebook', c.facebook], ['cTk', 'TikTok', c.tiktok], ['cLi', 'LinkedIn', c.linkedin]].map(([id, t, x]) => campo(id, t, x, 'type="url" maxlength="200" placeholder="https://…"')).join('')}
      ${pie('contacto')}</form>`;
    const previa = () => { const n = normalizarWa(val('cWa')); $('#cWaVer').innerHTML = /^57\d{10}$/.test(n) ? `Se guardará como <strong>${n}</strong> · <a href="https://wa.me/${n}?text=${encodeURIComponent(val('cMsj'))}" target="_blank" rel="noopener">Probar</a>`
      : '<span class="rojo">Escribe un celular colombiano de 10 dígitos.</span>'; };
    previa(); v.oninput = (e) => { if (e.target.matches('#cWa, #cMsj')) previa(); };
    alGuardar(v, (listo) => {
      const n = normalizarWa(val('cWa'));
      if (!/^57\d{10}$/.test(n)) { toast('Revisa el número de WhatsApp'); listo(); return; }
      hacer('Contacto guardado: ya se ve en el sitio', () => guardarClave('contacto', { whatsapp: n, mensaje: val('cMsj'), telefonos: lineas($('#cTel').value), correo: val('cCorreo'),
        direccion: val('cDir'), horario: val('cHor'), ciudad: val('cCiudad'), instagram: val('cIg'), facebook: val('cFb'), tiktok: val('cTk'), linkedin: val('cLi') }), listo);
    });
  };

  // Fotos y portada: listas de fotos que rotan y fotos fijas de cada sección
  const lista = (id, fotos) => `<div class="foto-lista" id="${id}">${fotos.map((p) => `<figure data-src="${esc(p)}"><img src="${esc(ver(p))}" alt=""><button type="button" class="btn-x" data-quitar-l title="Quitar" aria-label="Quitar">×</button></figure>`).join('')}
    <button type="button" class="foto-mas" data-agregar-l="${id}">${ico('mas')}<span>Agregar</span></button></div>`;
  const leerLista = (id) => $$(`#${id} figure`).map((f) => f.dataset.src);
  VISTAS.fotos = (v) => {
    const p = db.portada;
    v.innerHTML = `<form class="ficha-principal form-grid" novalidate>
      <h2 class="ancho sub-titulo">Portada</h2>
      ${campo('pSello', 'Texto pequeño sobre «LITIGAR»', p.sello, 'maxlength="80"', 'ancho')}
      ${area('pBaj', 'Texto bajo el título' + nota('vacío = no se muestra; la portada se ve más limpia sin él'), p.bajada, 2, 'maxlength="220"')}
      <div class="ancho"><p class="sub-titulo">Fotos de la portada${nota('tres fotos fijas, una al lado de la otra; en celular sale solo la del centro')}</p>
        <div class="fotos-secciones">${['Izquierda', 'Centro', 'Derecha'].map((t, i) => foto('pCol' + i, (p.columnas || [])[i], t)).join('')}</div></div>
      <h2 class="ancho sub-titulo">Fotos de cada sección</h2>
      <div class="ancho fotos-secciones">${foto('pFirma', p.foto_firma, 'La firma')}${foto('pServ', p.foto_servicios, 'Servicios')}${foto('pCifras', p.foto_cifras, 'Cifras (fondo)')}${foto('pArt', p.foto_articulos, 'Artículos')}</div>
      <div class="ancho"><p class="sub-titulo">Fotos de Contacto${nota('van rotando')}</p>${lista('pContacto', p.fotos_contacto || [])}</div>
      ${pie('portada')}</form>`;
    let arrastrada = null;
    v.onclick = (e) => {
      const q = e.target.closest('[data-quitar-l]'); if (q) { q.closest('figure').remove(); return; }
      const a = e.target.closest('[data-agregar-l]'); if (a) elegirFoto('portada', (src) => a.insertAdjacentHTML('beforebegin',
        `<figure data-src="${esc(src)}" draggable="true"><img src="${esc(ver(src))}" alt=""><button type="button" class="btn-x" data-quitar-l title="Quitar" aria-label="Quitar">×</button></figure>`));
    };
    // Ordenar arrastrando (en celular: quitar y volver a agregar)
    v.ondragstart = (e) => { arrastrada = e.target.closest('.foto-lista figure'); };
    v.ondragover = (e) => { const f = e.target.closest('.foto-lista figure'); if (arrastrada && f && f !== arrastrada && f.parentNode === arrastrada.parentNode) { e.preventDefault();
      const r = f.getBoundingClientRect(); f.parentNode.insertBefore(arrastrada, e.clientX < r.left + r.width / 2 ? f : f.nextSibling); } };
    $$('.foto-lista figure', v).forEach((f) => (f.draggable = true));
    alGuardar(v, (listo) => {
      const columnas = [0, 1, 2].map((i) => fotoVal('pCol' + i));
      if (columnas.some((x) => !x)) { toast('La portada necesita las tres fotos'); listo(); return; }
      hacer('Fotos guardadas: ya se ven en el sitio', () => guardarClave('portada', { sello: val('pSello'), bajada: val('pBaj'), columnas, fotos: p.fotos || [], foto_firma: fotoVal('pFirma'),
        foto_servicios: fotoVal('pServ'), foto_cifras: fotoVal('pCifras'), foto_articulos: fotoVal('pArt'), fotos_contacto: leerLista('pContacto') }), listo);
    });
  };

  // Equipo del sitio: tarjetas con foto, cargo, especialidades y perfil
  VISTAS.equipo = (v) => {
    const xs = db.equipo;
    v.innerHTML = `<section class="bloque"><div class="bloque-cab"><h2>${xs.length} personas en el sitio</h2><button class="btn btn-oro" id="mNuevo">${ico('mas')}Agregar persona</button></div>
      <ul class="serv-lista">${xs.map((m, i) => `<li>
        <span class="serv-orden"><button type="button" class="btn-mini" data-mover="${i}:-1" ${i ? '' : 'disabled'} aria-label="Subir">${ico('arriba')}</button><button type="button" class="btn-mini" data-mover="${i}:1" ${i < xs.length - 1 ? '' : 'disabled'} aria-label="Bajar">${ico('abajo')}</button></span>
        <span class="serv-img redonda">${m.foto ? `<img src="${esc(ver(m.foto))}" alt="">` : `<b>${iniciales(m.nombre)}</b>`}</span>
        <button type="button" class="serv-txt" data-m="${i}"><strong>${esc(m.nombre)}</strong><small>${esc(m.cargo)}${m.bio ? '' : ' · <span class="rojo">sin perfil</span>'}</small></button>
      </li>`).join('')}</ul></section>`;
    const guardarEquipo = (lista, ok) => hacer(ok, () => guardarClave('equipo', lista));
    v.onclick = (e) => {
      if (e.target.closest('#mNuevo')) { formMiembro(null); return; }
      const b = e.target.closest('[data-m]'); if (b) { formMiembro(+b.dataset.m); return; }
      const m = e.target.closest('[data-mover]'); if (!m) return;
      const [i, d] = m.dataset.mover.split(':').map(Number), n = xs.slice(); [n[i], n[i + d]] = [n[i + d], n[i]];
      $$('[data-mover]', v).forEach((x) => (x.disabled = true)); guardarEquipo(n, 'Orden guardado');
    };
    function formMiembro(i) {
      const m = i == null ? { nombre: '', cargo: '', especialidad: [], bio: '', foto: '' } : xs[i];
      abrir(`<section class="hero"><p class="hero-eyebrow">Nuestro equipo</p><h2>${i == null ? 'Agregar persona' : esc(m.nombre)}</h2><p class="hero-meta">Usa solo fotos reales de la persona.</p></section>
        <form class="ficha-principal form-grid" novalidate>
          ${campo('mNom', 'Nombre completo', m.nombre, 'required minlength="3" maxlength="120"')}
          ${campo('mCargo', 'Cargo', m.cargo, 'required maxlength="80" placeholder="Ej.: Abogado"')}
          ${area('mEsp', 'Especialidades' + nota('una por línea'), (m.especialidad || []).join('\n'), 3)}
          ${area('mBio', 'Perfil' + nota('sale al pulsar «Ver perfil»'), m.bio, 4, 'maxlength="900"')}
          <div class="ancho">${foto('mFoto', m.foto, 'Foto')}</div>
          <div class="ancho botonera guardar-pie"><button class="btn btn-oro">${ico('check')}Guardar</button>${i == null ? '' : B('data-quitar-m', 'Quitar del sitio', 'btn-borde btn-peligro')}</div></form>`);
      const vv = $('#vista');
      alGuardar(vv, (listo) => {
        const n = xs.slice(), fila = { nombre: val('mNom'), cargo: val('mCargo'), especialidad: lineas($('#mEsp').value), bio: val('mBio'), foto: fotoVal('mFoto') };
        if (i == null) n.push(fila); else n[i] = fila;
        hacer('Equipo guardado: ya se ve en el sitio', () => guardarClave('equipo', n), listo);
      });
      vv.onclick = (e) => { if (e.target.closest('[data-quitar-m]')) dialogo(esc(m.nombre), '¿Quitar del sitio?', '<p class="explica">Deja de aparecer en Nuestro equipo. No afecta su acceso al panel.</p>', 'Sí, quitar',
        () => hacer('Quitado del sitio', () => guardarClave('equipo', xs.filter((_, k) => k !== i)))); };
    }
  };

  // ===== Artículos: se escriben aquí y salen en la sección Artículos del sitio =====
  const temasArt = () => [...new Set([...db.servicios.map((a) => a.corto), 'General'])];
  const temaDe = (a) => (db.categorias.find((c) => c.id === a.categoria_id) || {}).nombre || 'General';
  const chipArt = (a) => `<b class="chip ${a.publicado ? 'art-pub' : 'art-borrador'}">${a.publicado ? 'En el sitio' : 'Borrador'}</b>`;
  VISTAS.articulos = (v) => {
    const arts = db.articulos, pub = arts.filter((a) => a.publicado).length;
    v.innerHTML = `<div class="stats">${stat(pub, 'Publicados en el sitio', 'articulos')}${stat(arts.length - pub, 'Borradores sin publicar', 'firma')}</div>
      <section class="bloque"><div class="bloque-cab"><h2>Tus artículos</h2><button class="btn btn-oro" id="aNuevo">${ico('mas')}Escribir artículo</button></div>
      ${arts.length ? `<ul class="tareas">${arts.map((a) => `<li><span data-art="${esc(a.id)}" tabindex="0"><strong>${esc(a.titulo)}</strong><small>${esc(temaDe(a))} · ${a.publicado ? 'publicado el ' + fd(a.publicado_en || a.actualizado) : 'editado ' + hace(a.actualizado)}</small></span>${chipArt(a)}</li>`).join('')}</ul>`
        : `<div class="vacio-caja">Aún no hay artículos. Pulsa <strong>Escribir artículo</strong>, escribe el título y el texto, y con un clic queda publicado en el sitio.<br>Mientras no publiques ninguno, el sitio sigue mostrando los temas de ejemplo.</div>`}</section>`;
    v.onclick = (e) => { if (e.target.closest('#aNuevo')) detalleArticulo(null); const a = e.target.closest('[data-art]'); if (a) detalleArticulo(a.dataset.art); };
    v.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('[data-art]')) e.target.click(); };
  };
  function detalleArticulo(id) {
    const a = id ? db.articulos.find((x) => x.id === id) : null; if (id && !a) return;
    const tema = a ? temaDe(a) : '';
    abrir(`<section class="hero"><div class="hero-top"><p class="hero-eyebrow">${a ? (a.publicado ? 'Publicado en el sitio' : 'Borrador · solo lo ve el equipo') : 'Artículo nuevo'}</p>${a ? chipArt(a) : ''}</div>
        <h2>${a ? esc(a.titulo) : 'Escribir artículo'}</h2>
        <p class="hero-meta">${a && a.publicado ? 'Lo que cambies aquí se ve en el sitio en cuanto pulses «Guardar cambios».' : 'Escribe el título y el texto. Cuando esté listo, pulsa «Publicar en el sitio».'}</p></section>
      <form class="ficha-principal form-grid" id="artForm" novalidate>
        <label class="ancho">Título<input id="arTit" required minlength="5" maxlength="160" value="${esc(a ? a.titulo : '')}" placeholder="Ej.: ¿Qué hacer si no te pagan la liquidación?"></label>
        <label>Tema<select id="arTema">${temasArt().map((t) => `<option ${t === tema ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="ancho">Resumen${nota('una o dos frases que invitan a leerlo')}<textarea id="arRes" rows="2" maxlength="300">${esc(a ? a.resumen : '')}</textarea></label>
        <label class="ancho">Texto del artículo${nota('deja una línea en blanco entre párrafos')}<textarea id="arTxt" rows="16" required minlength="20">${esc(a ? a.contenido : '')}</textarea></label>
        <div class="ancho botonera">${a && a.publicado ? B('data-guardar="publicar"', ico('check') + 'Guardar cambios') + B('data-guardar="ocultar"', 'Quitar del sitio', 'btn-borde')
          : B('data-guardar="publicar"', ico('check') + 'Publicar en el sitio') + B('data-guardar="borrador"', 'Guardar sin publicar', 'btn-borde')}
          ${a ? B('data-borrar-art', 'Eliminar', 'btn-borde btn-peligro') : ''}${a && a.publicado ? '<a class="btn btn-borde" href="../#conocimiento" target="_blank" rel="noopener">Ver en el sitio</a>' : ''}</div>
      </form>`);
    const form = $('#artForm'), botones = () => $$('[data-guardar], [data-borrar-art]', form);
    $('#vista').onclick = (e) => {
      const g = e.target.closest('[data-guardar]');
      if (g) { if (!form.reportValidity()) return; botones().forEach((b) => (b.disabled = true)); guardarArticulo(a, g.dataset.guardar, () => botones().forEach((b) => (b.disabled = false))); return; }
      if (e.target.closest('[data-borrar-art]')) dialogo(esc(a.titulo), '¿Eliminar este artículo?', '<p class="explica">Se borra del panel y del sitio, y no se puede recuperar. Si solo quieres ocultarlo, usa «Quitar del sitio».</p>', 'Sí, eliminar',
        () => hacer('Artículo eliminado', () => borrar('articulos', a.id)));
    };
  }
  function guardarArticulo(a, modo, alFallar) {
    const titulo = $('#arTit').value.trim(), tema = $('#arTema').value;
    const fila = { titulo, resumen: $('#arRes').value.trim(), contenido: $('#arTxt').value.trim(), publicado: modo === 'publicar' };
    if (modo === 'publicar' && !(a && a.publicado_en)) fila.publicado_en = new Date().toISOString();
    const msj = modo === 'publicar' ? (a && a.publicado ? 'Cambios guardados: ya se ven en el sitio' : 'Publicado: ya aparece en el sitio') : modo === 'ocultar' ? 'Quitado del sitio: queda como borrador' : 'Guardado sin publicar';
    hacer(msj, async () => {
      let cat = db.categorias.find((c) => c.nombre === tema);
      if (!cat) [cat] = await crear('categorias_articulo', { nombre: tema, slug: aSlug(tema) });
      fila.categoria_id = cat.id;
      if (a) { await editar('articulos', a.id, fila); return a.id; }
      const [n] = await crear('articulos', Object.assign({ slug: `${aSlug(titulo) || 'articulo'}-${Date.now().toString(36)}`, autor_id: yo.id }, fila));
      return n.id;
    }, (nid) => (nid ? detalleArticulo(nid) : alFallar()));
  }

  // ===== Accesos: quién entra al panel e invitar con un enlace (solo administrador) =====
  const MOTIVOS_INV = { ya_existe: 'Ese correo ya tiene una cuenta. Si la persona ya está en la lista, usa «Nuevo enlace».', datos: 'Revisa el nombre y el correo.',
    no_autorizado: 'Solo un administrador puede invitar.', no_existe: 'Esa persona ya no está en el equipo.', sin_sesion: 'Tu sesión venció: vuelve a entrar.' };
  // La función "invitar" vive en Supabase (allí está la clave de servicio, nunca en el navegador) y devuelve un código de un solo uso
  async function pedirEnlace(cuerpo) {
    await refrescar();
    let r;
    try {
      r = await fetch(C.supabaseUrl + '/functions/v1/invitar', { method: 'POST', body: JSON.stringify(cuerpo),
        headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + ses.access_token, 'Content-Type': 'application/json' } });
    } catch (e) { throw new Error('No se pudo conectar con el servidor. Intenta de nuevo.'); }
    const d = await r.json().catch(() => ({}));
    // 401 sin "motivo" lo da Supabase antes de llegar a la función (verificación JWT antigua activada)
    if (!d.ok && r.status === 401 && !d.motivo) throw new Error('Supabase rechazó la sesión: en Edge Functions → invitar → Settings, desactiva «Verify JWT with legacy secret».');
    if (!d.ok) throw new Error(MOTIVOS_INV[d.motivo] || 'No se pudo crear el enlace. Intenta de nuevo.');
    return { email: d.email, url: location.origin + location.pathname + '#activar=' + d.tipo + ':' + d.codigo };
  }
  function mostrarEnlace(en, nombre) {
    const texto = `Hola${nombre ? ' ' + primerNombre(nombre) : ''}, este es tu acceso al panel de Litigar Group. Ábrelo para crear tu contraseña: ${en.url}`;
    const d = dialogo('Enlace listo', `Enlace para ${esc(en.email)}`, `<p class="explica">Envíaselo solo a esta persona. Sirve una sola vez: al abrirlo crea su contraseña y entra. Si se vence, genera otro con «Nuevo enlace».</p>
      <input class="enlace-caja" readonly value="${esc(en.url)}" aria-label="Enlace de acceso">
      <div class="botonera"><button type="button" class="btn btn-primario" data-copiar>Copiar enlace</button><a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(texto)}">${ico('wa')}Enviar por WhatsApp</a></div>`, 'Listo', () => {});
    $('[data-cancelar]', d).hidden = true;
    $('[data-copiar]', d).onclick = (e) => (navigator.clipboard ? navigator.clipboard.writeText(en.url) : Promise.reject()).then(() => { e.target.textContent = '¡Copiado!'; },
      () => { $('.enlace-caja', d).select(); toast('Selecciónalo y cópialo con Ctrl+C'); });
  }
  const DESC_ROL = [['asistente', 'Asistente', 'Edita el contenido del sitio y publica artículos.'], ['abogado', 'Abogado', 'Edita el contenido del sitio y publica artículos.'], ['admin', 'Administrador', 'Lo mismo, y además maneja los accesos al panel.']];
  function modalInvitar() {
    const d = dialogo('Accesos', 'Invitar a alguien', `
      <label class="campo">Nombre y apellido<input name="nombre" required minlength="2" maxlength="120" autocomplete="off"></label>
      <label class="campo">Correo<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
      <fieldset class="roles-elegir"><legend>¿Qué podrá hacer?</legend>
        ${DESC_ROL.map(([k, t, s], i) => `<label><input type="radio" name="rol" value="${k}" ${i === 0 ? 'checked' : ''}><span><strong>${t}</strong><small>${s}</small></span></label>`).join('')}</fieldset>`, 'Crear enlace', () => {
      const nombre = $('[name=nombre]', d).value.trim(), btn = $('.modal-acciones .btn-oro', d);
      btn.disabled = true; btn.textContent = 'Creando…';
      pedirEnlace({ nombre, email: $('[name=email]', d).value.trim(), rol: $('[name=rol]:checked', d).value })
        .then((en) => { d.close(); mostrarEnlace(en, nombre); return cargar().then(() => { nav(); if (!enFicha) pintarVista(); }); })
        .catch((e) => { toast(e.message); btn.disabled = false; btn.textContent = 'Crear enlace'; });
      return false;
    });
  }
  VISTAS.accesos = (v) => {
    const eq = db.equipoPanel, admins = eq.filter((u) => u.rol === 'admin').length;
    // Nunca uno mismo ni el último administrador: el panel quedaría sin quien lo gestione
    const quitable = (u) => u.id !== yo.id && !(u.rol === 'admin' && admins < 2);
    const sinNombre = (u) => !u.nombre || u.nombre === u.correo;
    v.innerHTML = `<section class="eq-invitar"><div><h2>¿Alguien más debe editar el sitio?</h2><p>Escribe su nombre, su correo y qué podrá hacer. El panel te da un enlace para enviárselo por WhatsApp: con él crea su contraseña y entra.</p></div>
        <button type="button" class="btn btn-oro btn-grande" id="eqInvitar">${ico('mas')}Invitar a alguien</button></section>
      <div class="eq-grid">${eq.map((u) => `<article class="eq-card">
        <div class="eq-top"><span class="avatar">${iniciales(sinNombre(u) ? u.correo : u.nombre)}</span><div class="eq-quien">
          <strong>${sinNombre(u) ? '<span class="tenue">Sin nombre</span>' : esc(u.nombre)}${u.id === yo.id ? ' <span class="eq-usted">tú</span>' : ''}</strong><small>${esc(u.correo)}</small></div></div>
        <div class="eq-pie">${u.id !== yo.id ? `<select data-rol="${esc(u.id)}" aria-label="Rol de ${esc(u.correo)}">${opciones(ROLES, u.rol)}</select>` : `<span class="etq-rol rol-${u.rol}">${ROLES[u.rol]}</span>`}
          <span class="eq-acc"><button type="button" class="btn btn-borde btn-sm" data-nombre="${esc(u.id)}">${sinNombre(u) ? 'Poner nombre' : 'Cambiar nombre'}</button>
          ${u.id !== yo.id ? `<button type="button" class="btn btn-borde btn-sm" data-enlace="${esc(u.id)}" title="Para quien olvidó su contraseña o no alcanzó a usar su enlace">Nuevo enlace</button>` : ''}
          ${quitable(u) ? `<button type="button" class="btn-x" data-quitar-u="${esc(u.id)}" title="Quitar acceso" aria-label="Quitar el acceso de ${esc(u.correo)}">×</button>` : ''}</span></div>
      </article>`).join('')}</div>`;
    v.onchange = (e) => {
      const s = e.target.closest('[data-rol]'); if (!s) return;
      const u = eq.find((x) => x.id === s.dataset.rol);
      if (u.rol === 'admin' && admins < 2) { toast('Debe quedar al menos un administrador'); s.value = u.rol; return; }
      s.disabled = true;
      hacer(`${sinNombre(u) ? u.correo : u.nombre} ahora es ${ROLES[s.value].toLowerCase()}`, () => editar('perfiles', u.id, { rol: s.value }));
    };
    v.onclick = (e) => {
      if (e.target.closest('#eqInvitar')) { modalInvitar(); return; }
      const nb = e.target.closest('[data-nombre]');
      if (nb) { const u = eq.find((x) => x.id === nb.dataset.nombre);
        dialogo('Accesos', 'Nombre que verá el equipo', `<label class="campo">Nombre y apellido<input name="n" required minlength="2" maxlength="120" value="${sinNombre(u) ? '' : esc(u.nombre)}"></label>
          <p class="explica">${esc(u.correo)}</p>`, 'Guardar', (d) => { const n = $('[name=n]', d).value.trim();
          hacer('Nombre guardado', async () => { await editar('perfiles', u.id, { nombre: n }); return true; }, (r) => { if (r && u.id === yo.id) { yo.nombre = n; pintarYo(); } }); });
        return; }
      const en = e.target.closest('[data-enlace]');
      if (en) { const u = eq.find((x) => x.id === en.dataset.enlace); en.disabled = true;
        pedirEnlace({ usuario_id: u.id }).then((r) => mostrarEnlace(r, sinNombre(u) ? '' : u.nombre), (err) => toast(err.message)).finally(() => { en.disabled = false; }); return; }
      const b = e.target.closest('[data-quitar-u]'); if (!b) return;
      const u = eq.find((x) => x.id === b.dataset.quitarU); if (!u || !quitable(u)) return;
      if (!confirm(`¿Quitar el acceso de ${sinNombre(u) ? u.correo : u.nombre}?\n\nNo podrá volver a entrar al panel.`)) return;
      b.disabled = true;
      hacer('Ya no tiene acceso al panel', () => editar('perfiles', u.id, { activo: false }));
    };
  };

  /* ===== Arranque ===== */
  function pintarYo() { $('#yoNombre').textContent = yo.nombre; $('#yoRol').textContent = ROLES[yo.rol]; $('#yoIni').textContent = iniciales(yo.nombre); }
  function mostrarApp() {
    $('#acceso').hidden = true; $('#app').hidden = false;
    pintarYo();
    let mod = location.hash.slice(1);
    if (!VISTAS[mod]) { try { mod = sessionStorage.getItem('litigar-mod') || 'inicio'; } catch (e) { mod = 'inicio'; } }
    ir(mod);
  }
  // Exige un perfil con rol y activo: una cuenta de Auth sin rol no entra al panel.
  async function abrirSesion() {
    const [p] = await api(`perfiles?id=eq.${ses.user.id}&select=id,nombre,correo,rol,activo`);
    if (!p || !p.rol || !p.activo) throw new Error('Tu cuenta existe, pero un administrador todavía no te ha dado acceso al panel.');
    yo = { id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol };
    await cargar(); mostrarApp();
  }
  const olvidarSesion = () => { ses = null; try { sessionStorage.removeItem(SES); } catch (e) {} };

  const fa = $('#formAcceso'), msj = $('#accesoMsj');
  if (!CONFIGURADO) {
    msj.textContent = 'El inicio de sesión no está configurado (falta config.js).';
  } else {
    $$('input, button', fa).forEach((el) => (el.disabled = false));
    fa.addEventListener('submit', async (e) => {
      e.preventDefault(); const b = $('button', fa); b.disabled = true; msj.textContent = 'Verificando…'; msj.classList.add('info');
      try {
        await auth('password', { email: $('#correo').value.trim(), password: $('#clave').value });
        await abrirSesion(); fa.reset(); msj.textContent = '';
      } catch (err) {
        olvidarSesion(); msj.classList.remove('info');
        msj.textContent = /invalid login|invalid_grant/i.test(err.message) ? 'Correo o contraseña incorrectos.' : err.message;
      }
      b.disabled = false;
    });
  }
  $('#salir').addEventListener('click', () => {
    if (ses) pedir('/auth/v1/logout', { method: 'POST' }, ses.access_token).catch(() => {});
    enFicha = false; olvidarSesion(); db = null; yo = null;
    history.replaceState(null, '', location.pathname);
    $('#app').hidden = true; $('#acceso').hidden = false;
  });
  $('#menuMovil').addEventListener('click', () => $('#lateral').classList.toggle('abierto'));

  // Pantalla para crear la contraseña (la escribe solo la persona; nunca se guarda en el navegador)
  function pantallaClave(tipo, u) {
    fa.innerHTML = `<p style="margin:0;text-align:left"><strong>${tipo === 'recovery' ? 'Crea una contraseña nueva' : 'Bienvenido al panel: crea tu contraseña'}</strong><br><small>${esc(u.email)}</small></p>
      <label>Contraseña<input type="password" id="clave1" required minlength="8" autocomplete="new-password"></label>
      <label>Repite la contraseña<input type="password" id="clave2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn btn-primario" type="submit">Guardar contraseña y entrar</button><p class="acceso-msj" id="accesoMsj" role="alert"></p>`;
    const m2 = $('#accesoMsj', fa);
    fa.addEventListener('submit', async (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      const p1 = $('#clave1').value, p2 = $('#clave2').value;
      if (p1.length < 8) { m2.textContent = 'Usa al menos 8 caracteres.'; return; }
      if (p1 !== p2) { m2.textContent = 'Las contraseñas no coinciden.'; return; }
      try {
        await pedir('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: p1 }) }, ses.access_token);
        fa.reset(); await abrirSesion();
      } catch (err) { m2.textContent = err.message; }
    }, true);
  }
  const guardarSes = () => { try { sessionStorage.setItem(SES, JSON.stringify(ses)); } catch (e) {} };
  const vencido = 'El enlace venció o ya se usó. Pide uno nuevo a quien administra el panel.';
  const h = new URLSearchParams(location.hash.slice(1));
  // Enlace creado en Accesos → Invitar: #activar=invite:código o #activar=recovery:código
  const act = /^#activar=(invite|recovery):([\w-]+)$/.exec(location.hash);
  if (CONFIGURADO && act) {
    history.replaceState(null, '', location.pathname); // no dejar el código en la barra de direcciones
    msj.textContent = 'Abriendo tu enlace…'; msj.classList.add('info');
    pedir('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: act[1], token_hash: act[2] }) }).then((s) => {
      ses = Object.assign({}, s, { expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (+s.expires_in || 3600) }); guardarSes();
      msj.textContent = ''; pantallaClave(act[1], s.user);
    }).catch(() => { olvidarSesion(); msj.classList.remove('info'); msj.textContent = vencido; });
  } else if (CONFIGURADO && (h.get('access_token') || h.get('error_code'))) {
    // Enlaces que envía Supabase por correo ("¿Olvidaste tu contraseña?"): vuelven con la sesión en el hash
    history.replaceState(null, '', location.pathname);
    if (h.get('error_code')) {
      msj.textContent = h.get('error_code') === 'otp_expired' ? vencido : 'El enlace no es válido: ' + (h.get('error_description') || h.get('error_code'));
    } else {
      ses = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: Math.floor(Date.now() / 1000) + (+h.get('expires_in') || 3600) };
      pedir('/auth/v1/user', {}, ses.access_token).then((u) => {
        ses.user = u; guardarSes();
        if (!['invite', 'recovery', 'signup'].includes(h.get('type'))) return abrirSesion();
        pantallaClave(h.get('type'), u);
      }).catch(() => { olvidarSesion(); msj.textContent = vencido; });
    }
  }

  // Recuperar contraseña: Supabase envía un enlace que vuelve a esta misma página.
  if (CONFIGURADO) {
    const olvido = document.createElement('button');
    olvido.type = 'button'; olvido.className = 'olvido'; olvido.textContent = '¿Olvidaste tu contraseña?';
    fa.after(olvido);
    olvido.addEventListener('click', async () => {
      const correo = ($('#correo') || {}).value?.trim();
      if (!correo) { msj.textContent = 'Escribe tu correo arriba y vuelve a pulsar «¿Olvidaste tu contraseña?».'; return; }
      try {
        await pedir('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', body: JSON.stringify({ email: correo }) });
        msj.classList.add('info'); msj.textContent = 'Si el correo pertenece a una cuenta, te llegará un enlace para crear una contraseña nueva.';
      } catch (err) { msj.classList.remove('info'); msj.textContent = 'No se pudo enviar el enlace: ' + err.message; }
    });
  }

  addEventListener('hashchange', () => { const m = location.hash.slice(1); if (yo && VISTAS[m] && m !== actual) ir(m); });

  let guardada = null; try { guardada = JSON.parse(sessionStorage.getItem(SES)); } catch (e) {}
  if (h.get('access_token') || act) { /* lo maneja el bloque anterior */ } else if (CONFIGURADO && guardada) { ses = guardada; abrirSesion().catch((err) => { olvidarSesion(); msj.textContent = err.message; }); }
})();
