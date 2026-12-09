/* Panel administrativo de Litigar: sesión de Supabase Auth; lee y escribe en Supabase y los permisos los impone RLS. */
(function () {
  const L = window.LITIGAR;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  const fh = (iso) => fecha(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fd = (iso) => fecha(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  const fdia = (iso) => fecha(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  const hora = (iso) => fecha(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
  // Fecha local AAAA-MM-DD (toISOString daría la de UTC y cambia de día a las 7 p. m. en Colombia)
  const dia = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const hace = (iso) => { const m = Math.round((Date.now() - fecha(iso)) / 6e4); return m < 60 ? `hace ${Math.max(m, 1)} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
  const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format;
  const iniciales = (n) => String(n || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p || s + 's'}`;
  const areaNombre = (id) => (L.areas.find((a) => a.id === id) || {}).nombre || (id ? id : 'Sin área');
  const areaCorta = (id) => (L.areas.find((a) => a.id === id) || {}).corto || (id ? id : 'Sin área');

  const ESTADOS_CASO = { activo: 'Activo', en_tramite: 'En trámite', en_espera: 'En espera', cerrado: 'Cerrado' };
  const ESTADOS_CITA = { pendiente: 'Por confirmar', confirmada: 'Confirmada', reprogramar: 'Reprogramar', atendida: 'Atendida', cancelada: 'Cancelada' };
  const MODALIDAD = { presencial: 'Presencial', videollamada: 'Videollamada', llamada: 'Llamada' };
  const TIPO_CITA = { cita: 'Cita', cotizacion: 'Cotización' };
  const TIPO_FIN = { honorario: 'Honorario', pago: 'Pago recibido', gasto: 'Gasto' };
  const MEDIOS = { transferencia: 'Transferencia', consignacion: 'Consignación', efectivo: 'Efectivo', tarjeta: 'Tarjeta', otro: 'Otro' };
  const ROLES = { admin: 'Administrador', abogado: 'Abogado', asistente: 'Asistente' };
  const ABIERTAS = ['pendiente', 'reprogramar'];

  const C = window.LITIGAR_CONFIG || {};
  const CONFIGURADO = !!(C.supabaseUrl && C.supabaseKey);
  let db = null, ses = null, yo = null;

  // Permisos por rol (mismo criterio que las políticas RLS de la base de datos).
  const PERMISOS = {
    admin: ['tareas', 'agenda', 'solicitudes', 'casos', 'clientes', 'articulos', 'finanzas', 'equipo', 'asignar', 'tomar', 'convertir', 'crear'],
    asistente: ['tareas', 'agenda', 'solicitudes', 'clientes', 'articulos', 'asignar', 'convertir'],
    abogado: ['tareas', 'agenda', 'solicitudes', 'casos', 'clientes', 'tomar', 'convertir'],
  };
  const inicio = () => 'solicitudes';
  const saludo = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
  const primerNombre = (n) => String(n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
  const puede = (p) => PERMISOS[yo.rol].includes(p);
  const quien = (id) => (db.equipo.find((u) => u.id === id) || {}).nombre || 'Sin asignar';
  const abogados = () => db.equipo.filter((u) => u.rol === 'abogado' || u.rol === 'admin');
  // La actividad la escriben los triggers de la base de datos; esto queda solo como marca en el código de cada cambio.
  const auditar = () => {};

  // Como en la base de datos: el abogado ve las suyas y las que siguen libres en la bandeja
  const misCitas = () => db.citas.filter((c) => yo.rol !== 'abogado' || c.asignado === yo.id || !c.asignado);
  const porTomar = () => db.citas.filter((c) => !c.asignado && ABIERTAS.includes(c.estado)).sort((a, b) => a.creada.localeCompare(b.creada));
  // El asistente no ve casos (en la base de datos RLS tampoco se los entrega)
  const misCasos = () => (puede('casos') ? db.casos.filter((c) => yo.rol !== 'abogado' || c.responsable === yo.id) : []);
  const clienteDe = (caso) => db.clientes.find((x) => x.id === caso.cliente) || {};
  const clientesVisibles = () => { const ids = yo.rol === 'abogado' ? new Set(misCasos().map((c) => c.cliente)) : null; return db.clientes.filter((c) => !ids || ids.has(c.id)); };
  const servCita = (c) => (c.servicios && c.servicios.length ? c.servicios.join(', ') : (c.areas || []).map(areaNombre).join(', '));
  const nombreCita = (c) => `${c.nombre} ${c.apellido || ''}`.trim();

  /* ===== Utilidades de interfaz ===== */
  const SVG = {
    tareas: 'M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L8 4.5M3.5 12l1.5 1.5L8 10.5M3.5 18l1.5 1.5L8 16.5',
    solicitudes: 'M3 13l2.5-7h13L21 13v6H3zM3 13h5l1.5 2h5L16 13h5',
    agenda: 'M4 5h16v15H4zM4 9.5h16M8.5 3v4M15.5 3v4',
    casos: 'M3 6.5h6.5l2 2H21V19H3zM3 10.5h18',
    clientes: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.8 2.6 3 5.2',
    supervisar: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    finanzas: 'M3 6h18v13H3zM3 10h18M7 15h4',
    equipo: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.6-4 3.6-6.5 7.5-6.5s6.9 2.5 7.5 6.5',
    actividad: 'M3 12h4l3-7 4 14 3-7h4',
    articulos: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
    contenido: 'M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17zM14.5 7.5l3 3',
    buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5 16 16',
    wa: 'M4 20l1.3-3.9A8 8 0 1 1 8 19zM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z',
    tel: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
    correo: 'M3 5.5h18v13H3zM3 6l9 7 9-7',
    descargar: 'M12 4v11M7 10.5l5 5 5-5M4 20h16',
    mas: 'M12 5v14M5 12h14',
    rayo: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
    reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    flecha: 'M5 12h14M13 6l6 6-6 6',
    volver: 'M19 12H5M11 18l-6-6 6-6',
    check: 'M5 12.5l4.5 4.5L19 7',
    alerta: 'M12 4 2.5 20h19zM12 10v4.5M12 17.5v.01',
    usuario: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20.5c.7-3.6 3.5-5.5 7-5.5s6.3 1.9 7 5.5',
    dinero: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6.5 9v.01M17.5 15v.01',
  };
  // Cifra grande con icono, como las del panel de RG
  const stat = (n, t, icono, tono) => `<div class="stat${tono ? ' t-' + tono : ''}">${ico(icono)}<div><b>${n}</b><span>${t}</span></div></div>`;
  // Ventana modal sencilla: devuelve el <dialog>; alEnviar(d) devuelve false para dejarla abierta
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
  const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${SVG[k]}"/></svg>`;
  const chipCita = (e) => `<span class="chip cita-${e}">${ESTADOS_CITA[e] || esc(e)}</span>`;
  const chipCaso = (e) => `<span class="chip caso-${e}">${ESTADOS_CASO[e] || esc(e)}</span>`;
  const vacio = (t) => `<p class="vacio">${t}</p>`;
  const opciones = (obj, sel) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const opcPersonas = (lista, sel, nada = 'Sin asignar') => `<option value="">${nada}</option>` + lista.map((u) => `<option value="${esc(u.id)}" ${u.id === sel ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('');
  const wa = (t) => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 10 && d[0] === '3') d = '57' + d; return d.length >= 10 ? 'https://wa.me/' + d : null; };
  const telHref = (t) => 'tel:' + esc(String(t || '').replace(/[^+\d]/g, ''));
  const contacto = (tel, correo) => `<span class="contacto">${wa(tel) ? `<a class="ic" href="${wa(tel)}" target="_blank" rel="noopener" title="WhatsApp" aria-label="Escribir por WhatsApp">${ico('wa')}</a>` : ''}${tel ? `<a class="ic" href="${telHref(tel)}" title="Llamar" aria-label="Llamar">${ico('tel')}</a>` : ''}${correo ? `<a class="ic" href="mailto:${esc(correo)}" title="Correo" aria-label="Enviar correo">${ico('correo')}</a>` : ''}</span>`;

  // CSV para Excel (separador ; y BOM). Neutraliza fórmulas: los datos vienen de formularios públicos.
  function csv(nombre, cab, filas) {
    const c = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const txt = '﻿' + [cab, ...filas].map((f) => f.map(c).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = `${nombre}-${dia()}.csv`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('ver'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('ver'), 2800); }

  /* ===== Supabase (modo conectado). Solo la clave publicable; los permisos los decide RLS. ===== */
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
  async function api(ruta, opt) {
    if (ses.expires_at * 1000 < Date.now() + 60000) await auth('refresh_token', { refresh_token: ses.refresh_token });
    return pedir('/rest/v1/' + ruta, opt, ses.access_token);
  }
  const REP = { Prefer: 'return=representation' };
  async function editar(tabla, id, cambios) {
    const r = await api(`${tabla}?id=eq.${id}`, { method: 'PATCH', headers: REP, body: JSON.stringify(cambios) });
    if (!r || !r.length) throw new Error('su rol no tiene permiso para modificar este registro'); // RLS filtra en silencio
  }
  const crear = (tabla, fila) => api(tabla, { method: 'POST', headers: REP, body: JSON.stringify(fila) });
  async function borrar(tabla, id) {
    const r = await api(`${tabla}?id=eq.${id}`, { method: 'DELETE', headers: REP });
    if (!r || !r.length) throw new Error('su rol no tiene permiso para eliminar este registro');
  }
  const rpc = (fn, args) => api('rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });

  // Trae lo que RLS deja ver a este usuario y lo deja con la misma forma que los datos de demostración.
  async function cargar() {
    const admin = yo.rol === 'admin';
    const rutas = ['perfiles?select=id,nombre,correo,rol&rol=not.is.null&activo=is.true', 'perfil_especialidades?select=*',
      'clientes?select=*&order=creado.desc', 'casos?select=*&order=abierto.desc', 'tareas?select=*&order=creado',
      'movimientos_caso?select=*&order=creado', 'citas?select=*&order=creada.desc'];
    if (admin) rutas.push('finanzas?select=*&order=fecha.desc,creado.desc');
    let sinFinanzas = false, sinTareas = false;
    // Si una tabla aún no existe (migración sin aplicar) el resto del panel sigue funcionando.
    const [perf, pesp, clis, casos, tar, movs, citas, fin = []] = await Promise.all(rutas.map((r) =>
      api(r).catch((e) => { if (r.startsWith('finanzas')) { sinFinanzas = true; return []; } if (r.startsWith('tareas')) { sinTareas = true; return []; } throw e; })));
    // La agenda es opcional: si su migración no se ha aplicado, el resto del panel funciona igual
    const ag = await api('agenda?select=*&order=inicio').catch(() => null);
    const [arts, cats] = puede('articulos') ? await Promise.all([api('articulos?select=*&order=actualizado.desc'), api('categorias_articulo?select=*')]) : [[], []];
    const equipo = perf.map((p) => ({ id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol,
      areas: pesp.filter((x) => x.perfil_id === p.id).map((x) => x.especialidad_id) }));
    const codCli = Object.fromEntries(clis.map((c) => [c.id, c.codigo]));
    const codCaso = Object.fromEntries(casos.map((c) => [c.id, c.codigo]));
    db = {
      equipo, sinFinanzas, sinTareas, articulos: arts, categorias: cats, sinAgenda: !ag,
      agenda: (ag || []).map((a) => Object.assign({}, a, { caso: a.caso_id ? codCaso[a.caso_id] || null : null })),
      clientes: clis.map((c) => ({ id: c.codigo, uuid: c.id, nombre: c.nombre, tipo: c.tipo, documento: c.documento || '', telefono: c.telefono || '',
        correo: c.correo || '', ciudad: c.ciudad || '', desde: c.creado, observaciones: c.observaciones || '' })),
      casos: casos.map((c) => ({ id: c.codigo, uuid: c.id, cliente: codCli[c.cliente_id], responsable: c.responsable_id, area: c.especialidad_id,
        titulo: c.titulo, estado: c.estado, abierto: c.abierto, cerrado: c.cerrado,
        movimientos: movs.filter((m) => m.caso_id === c.id).map((m) => ({ fecha: m.creado, texto: m.texto })) })),
      citas: citas.map((c) => Object.assign({}, c, { id: c.codigo, uuid: c.id, asignado: c.asignado_a,
        caso: c.caso_id ? codCaso[c.caso_id] || 'abierto' : null })),
      finanzas: fin.map((f) => ({ id: f.id, uuid: f.id, tipo: f.tipo, caso: codCaso[f.caso_id] || null, concepto: f.concepto, valor: +f.valor,
        fecha: f.fecha, vence: f.vence, medio: f.medio, referencia: f.referencia, creado: f.creado })),
      tareas: tar.map((t) => ({ id: t.id, titulo: t.titulo, detalle: t.detalle || '', tipo: t.tipo, caso: t.caso_id ? codCaso[t.caso_id] || null : null,
        asignado: t.asignado_a, creadoPor: t.creado_por, vence: t.vence, urgente: t.urgente, hecha: t.hecha, hechaEn: t.hecha_en, creado: t.creado })),
    };
  }

  // Guarda un cambio en Supabase, recarga los datos y vuelve a pintar.
  // shortcut: el segundo argumento (cambio local) quedó de la antigua demostración y no se usa; borrarlo de cada llamada si se toca este código.
  async function hacer(ok, _local, real, despues) {
    let r;
    try { r = await real(); } catch (e) { toast('No se guardó: ' + e.message); if (despues) despues(); return; }
    try { await cargar(); } catch (e) { toast('Guardado, pero no se pudo recargar: ' + e.message); return; }
    enFicha = false; nav(); pintarVista(); toast(typeof ok === 'function' ? ok(r) : ok); if (despues) despues(r);
  }

  /* ===== Navegación ===== */
  const MODULOS = [
    ['solicitudes', 'Solicitudes', 'Personas que pidieron una cita desde el sitio web'],
    ['tareas', 'Tareas', 'Su día: avisos, la semana y lo que hay pendiente'],
    ['agenda', 'Agenda', 'Citas, audiencias y reuniones del equipo, con su hora y duración'],
    ['casos', 'Casos', 'Los procesos de la firma y lo que falta hacer en cada uno'],
    ['clientes', 'Clientes', 'Datos de las personas y empresas que representa la firma'],
    ['articulos', 'Artículos', 'Lo que se publica en la sección Conocimiento del sitio web'],
    ['finanzas', 'Finanzas', 'Honorarios, pagos recibidos, gastos y lo que falta por cobrar'],
    ['equipo', 'Equipo', 'Quién está en la firma y qué hace cada uno. Invite a alguien nuevo con un enlace'],
  ];
  let actual = 'solicitudes';

  function nav() {
    const cuentas = { solicitudes: porTomar().length + misCitas().filter((c) => c.asignado === yo.id && ABIERTAS.includes(c.estado)).length,
      tareas: db.sinTareas ? 0 : avisos().length + db.tareas.filter((t) => !t.hecha && t.asignado === yo.id && t.vence && t.vence <= dia()).length };
    const visibles = MODULOS.filter(([k]) => puede(k));
    $('#nav').innerHTML = visibles.map(([k, t]) => `<button data-mod="${k}" ${k === actual ? 'aria-current="page"' : ''}>${ico(k)}<span>${t}</span>${cuentas[k] ? `<span class="cuenta${k === 'tareas' ? ' roja' : ''}" title="${k === 'tareas' ? 'Avisos y tareas para hoy' : 'Solicitudes por atender'}">${cuentas[k]}</span>` : ''}</button>`).join('')
      + (puede('finanzas') && !db.sinFinanzas ? `<button class="nav-accion" data-accion="pago">${ico('mas')}<span>Registrar pago</span></button>` : '');
  }
  function pintarVista() { VISTAS[actual]($('#vista')); }
  function ir(mod) {
    if (!VISTAS[mod] || !puede(mod)) mod = inicio();
    actual = mod; nav();
    const m = MODULOS.find((x) => x[0] === mod);
    $('#titulo').textContent = m[1]; $('#bajada').textContent = m[2];
    $('#eyebrow').textContent = mod === inicio() ? `${saludo()}, ${primerNombre(yo.nombre)}` : 'Panel Litigar';
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null; $('#barraExtra').innerHTML = '';
    pintarVista();
    v.focus({ preventScroll: true }); scrollTo(0, 0);
    $('#lateral').classList.remove('abierto');
    try { sessionStorage.setItem('litigar-mod', mod); } catch (e) {}
    if (location.hash !== '#' + mod) history.replaceState(null, '', '#' + mod);
  }
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mod]'); if (b) ir(b.dataset.mod);
    if (e.target.closest('[data-accion="pago"]')) { $('#lateral').classList.remove('abierto'); formFinanzas('pago'); }
  });

  // La ficha de una solicitud, caso o cliente se abre en la misma página, con "Volver" (como en RG)
  let enFicha = false;
  function abrir(html) {
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null; $('#barraExtra').innerHTML = '';
    const m = MODULOS.find((x) => x[0] === actual);
    $('#titulo').textContent = m[1]; $('#bajada').textContent = m[2];
    v.innerHTML = `<div class="ficha"><button type="button" class="volver" id="volver">${ico('volver')}Volver a ${m[1].toLowerCase()}</button>${html}</div>`;
    $('#volver').onclick = cerrar; enFicha = true; scrollTo(0, 0);
  }
  function cerrar() { if (!enFicha) return; enFicha = false; ir(actual); }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!bres.hidden) cerrarBusqueda(); else cerrar(); } });
  // Cualquier elemento con data-abrir="tipo:id" abre su ficha (salvo enlaces y controles dentro de la fila)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-abrir]'); if (!a || e.target.closest('a[href], input, select, textarea, label.check')) return;
    const [t, id] = a.dataset.abrir.split(':'); ({ cita: detalleCita, caso: detalleCaso, cliente: detalleCliente, articulo: detalleArticulo })[t](id);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-abrir][tabindex]')) e.target.click(); });

  /* ===== Búsqueda global (tecla /) ===== */
  const bq = $('#buscar'), bres = $('#buscarRes');
  function cerrarBusqueda() { bres.hidden = true; }
  bq.addEventListener('input', () => {
    const q = bq.value.trim().toLowerCase();
    if (q.length < 2) { cerrarBusqueda(); return; }
    const en = (...xs) => xs.some((x) => String(x || '').toLowerCase().includes(q));
    const res = [
      ...misCitas().filter((c) => en(nombreCita(c), c.id, c.correo, c.telefono)).slice(0, 5).map((c) => ['cita', c.id, nombreCita(c), `Solicitud · ${ESTADOS_CITA[c.estado]}`]),
      ...(puede('casos') ? misCasos().filter((c) => en(c.titulo, c.id)).slice(0, 5).map((c) => ['caso', c.id, c.titulo, `Caso · ${ESTADOS_CASO[c.estado]}`]) : []),
      ...clientesVisibles().filter((c) => en(c.nombre, c.id, c.correo, c.telefono, c.documento)).slice(0, 5).map((c) => ['cliente', c.id, c.nombre, 'Cliente']),
    ];
    bres.innerHTML = res.length ? res.map(([t, id, n, s]) => `<button type="button" data-abrir="${t}:${esc(id)}"><strong>${esc(n)}</strong><span>${esc(s)} · <span class="cod">${esc(id)}</span></span></button>`).join('')
      : vacio('Sin resultados.');
    bres.hidden = false;
  });
  bres.addEventListener('click', (e) => { if (e.target.closest('[data-abrir]')) { cerrarBusqueda(); bq.value = ''; } });
  document.addEventListener('click', (e) => { if (!e.target.closest('.buscador')) cerrarBusqueda(); });
  addEventListener('keydown', (e) => {
    if (e.key === '/' && !$('#app').hidden && !e.target.closest('input, textarea, select')) { e.preventDefault(); bq.focus(); }
  });

  /* ===== Vistas ===== */
  const VISTAS = {};
  let periodo = 30;
  const selPeriodo = () => `<label class="periodo">Periodo <select data-periodo>${[[7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [90, 'Últimos 90 días'], [365, 'Último año']].map(([d, t]) => `<option value="${d}" ${d === periodo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const enPeriodo = (iso) => iso && fecha(iso) >= Date.now() - periodo * 864e5;
  const alCambiarPeriodo = (v) => { v.onchange = (e) => { if (e.target.matches('[data-periodo]')) { periodo = +e.target.value; pintarVista(); } }; };

  // Cartera: lo pactado, lo pagado y el saldo de cada caso
  function cartera() {
    return db.casos.map((c) => {
      const f = db.finanzas.filter((x) => x.caso === c.id);
      const suma = (t) => f.filter((x) => x.tipo === t).reduce((s, x) => s + x.valor, 0);
      const hon = suma('honorario'), pag = suma('pago'), gas = suma('gasto'), saldo = hon - pag;
      const vence = f.filter((x) => x.tipo === 'honorario' && x.vence).map((x) => x.vence).sort()[0] || null;
      return { caso: c, hon, pag, gas, saldo, vence, vencido: saldo > 0 && !!vence && vence < dia() };
    }).filter((x) => x.hon || x.pag || x.gas);
  }

  // ===== Tareas: pendientes de casos, de oficina y de lo que sea, en carriles por fecha =====
  let fTar = 'mias';
  const rapida = { para: null, cuando: 'hoy', sobre: 'oficina', urg: false };
  const CUANDO = { hoy: 'Hoy', manana: 'Mañana', semana: 'Esta semana', sin: 'Sin fecha' };
  const fechaCuando = (k) => (k === 'hoy' ? dia() : k === 'manana' ? dia(1) : k === 'semana' ? dia((5 - new Date().getDay() + 7) % 7) : null);
  const CARRILES = [['atras', 'Atrasadas'], ['hoy', 'Hoy'], ['semana', 'Próximos 7 días'], ['luego', 'Más adelante'], ['sin', 'Sin fecha']];
  const carril = (t) => (!t.vence ? 'sin' : t.vence < dia() ? 'atras' : t.vence === dia() ? 'hoy' : t.vence <= dia(7) ? 'semana' : 'luego');
  const TIPO_T = { caso: 'Caso', oficina: 'Oficina', otro: 'Otra cosa' };
  const diaLocal = (iso) => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const cuandoTxt = (t) => (t.vence === dia() ? 'Hoy' : t.vence === dia(1) ? 'Mañana' : t.vence === dia(-1) ? 'Ayer' : fecha(t.vence).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }));
  const opcPara = (sel) => `<option value="${esc(yo.id)}" ${sel === yo.id ? 'selected' : ''}>Yo</option>`
    + db.equipo.filter((u) => u.id !== yo.id).map((u) => `<option value="${esc(u.id)}" ${u.id === sel ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')
    + `<option value="" ${!sel ? 'selected' : ''}>Cualquiera del equipo</option>`;
  const opcSobre = (sel) => `<option value="oficina" ${sel === 'oficina' ? 'selected' : ''}>Oficina</option><option value="otro" ${sel === 'otro' ? 'selected' : ''}>Otra cosa</option>`
    + (misCasos().length ? `<optgroup label="Un caso">${misCasos().filter((c) => c.estado !== 'cerrado' || 'caso:' + c.id === sel).map((c) => `<option value="caso:${esc(c.id)}" ${'caso:' + c.id === sel ? 'selected' : ''}>${esc(c.titulo)}</option>`).join('')}</optgroup>` : '');
  const filaTarea = (tit, para, vence, sobre, urg) => { const caso = sobre.startsWith('caso:') ? db.casos.find((c) => c.id === sobre.slice(5)) : null;
    return { titulo: tit.trim(), asignado_a: para || null, vence: vence || null, tipo: caso ? 'caso' : sobre, caso_id: caso ? caso.uuid : null, urgente: !!urg }; };
  const puedeBorrarT = (t) => yo.rol === 'admin' || t.creadoPor === yo.id;
  const tarjeta = (t) => `<article class="t-card t-${t.tipo}${t.urgente ? ' urgente' : ''}${t.hecha ? ' hecha' : ''}">
      <button type="button" class="t-check" data-hecho="${esc(t.id)}" aria-label="${t.hecha ? 'Volver a pendiente' : 'Marcar como hecha'}: ${esc(t.titulo)}">${ico('check')}</button>
      <button type="button" class="t-cuerpo" data-editar-t="${esc(t.id)}"><span class="t-tit">${esc(t.titulo)}</span>
        <span class="t-meta"><span class="t-tag">${t.caso ? 'Caso ' + esc(t.caso) : TIPO_T[t.tipo]}</span>${t.urgente ? '<span class="t-urg">Urgente</span>' : ''}${t.vence ? `<span>${cuandoTxt(t)}</span>` : ''}${t.detalle ? '<span title="Tiene detalle">···</span>' : ''}</span></button>
      <span class="avatar mini${t.asignado ? '' : ' libre'}" title="${t.asignado ? 'Para ' + esc(quien(t.asignado)) : 'Cualquiera del equipo'}">${t.asignado ? iniciales(quien(t.asignado)) : '?'}</span></article>`;

  // Avisos: lo que pide atención, calculado con los datos (no hay que configurar nada)
  function avisos() {
    const xs = [], ahora = Date.now(), admin = yo.rol === 'admin';
    const ver = (ab) => `<button type="button" class="btn btn-borde btn-sm" data-abrir="${ab}">Ver</button>`;
    const cola = porTomar();
    if (cola.length && (puede('tomar') || puede('asignar'))) xs.push({ tono: 'oro', ico: 'solicitudes', texto: `${plural(cola.length, 'solicitud nueva', 'solicitudes nuevas')} en la bandeja`,
      sub: `La más antigua llegó ${hace(cola[0].creada)}`, accion: '<button type="button" class="btn btn-oro btn-sm" data-ir="solicitudes">Ver bandeja</button>' });
    db.citas.filter((c) => c.asignado === yo.id && ABIERTAS.includes(c.estado) && ahora - fecha(c.creada) > 864e5).forEach((c) =>
      xs.push({ tono: 'rojo', ico: 'reloj', texto: `${esc(nombreCita(c))} espera su llamada`, sub: `Solicitud ${esc(c.id)} · recibida ${hace(c.creada)}`, accion: ver(`cita:${esc(c.id)}`) }));
    (admin ? db.citas : db.citas.filter((c) => c.asignado === yo.id)).filter((c) => c.estado === 'confirmada' && c.fecha_confirmada && [dia(), dia(1)].includes(diaLocal(c.fecha_confirmada)))
      .forEach((c) => xs.push({ tono: 'azul', ico: 'agenda', texto: `Cita ${diaLocal(c.fecha_confirmada) === dia() ? 'hoy' : 'mañana'} a las ${hora(c.fecha_confirmada)}`,
        sub: `${esc(nombreCita(c))}${admin && c.asignado && c.asignado !== yo.id ? ' · con ' + esc(quien(c.asignado)) : ''}`, accion: ver(`cita:${esc(c.id)}`) }));
    db.tareas.filter((t) => !t.hecha && t.asignado === yo.id && t.creadoPor && t.creadoPor !== yo.id && ahora - fecha(t.creado) < 3 * 864e5).forEach((t) =>
      xs.push({ tono: 'azul', ico: 'tareas', texto: `${esc(primerNombre(quien(t.creadoPor)))} le asignó una tarea`, sub: esc(t.titulo), accion: `<button type="button" class="btn btn-borde btn-sm" data-editar-t="${esc(t.id)}">Ver</button>` }));
    const misAtras = db.tareas.filter((t) => !t.hecha && t.asignado === yo.id && t.vence && t.vence < dia()).length;
    if (misAtras) xs.push({ tono: 'rojo', ico: 'alerta', texto: `Tiene ${plural(misAtras, 'tarea atrasada', 'tareas atrasadas')}`, sub: 'Aparecen primero en sus pendientes', accion: '' });
    if (puede('convertir')) db.citas.filter((c) => c.estado === 'atendida' && !c.caso && (admin || c.asignado === yo.id)).forEach((c) =>
      xs.push({ tono: 'oro', ico: 'casos', texto: `¿${esc(nombreCita(c))} contrató a la firma?`, sub: 'Ya fue atendida y no tiene caso abierto', accion: ver(`cita:${esc(c.id)}`) }));
    if (admin) {
      const sinResp = db.casos.filter((c) => !c.responsable && c.estado !== 'cerrado').length;
      if (sinResp) xs.push({ tono: 'oro', ico: 'casos', texto: `${plural(sinResp, 'caso')} sin responsable`, sub: 'Elija quién lo lleva desde la ficha del caso', accion: '<button type="button" class="btn btn-borde btn-sm" data-ir="casos">Ver casos</button>' });
      if (!db.sinFinanzas) { const venc = cartera().filter((x) => x.vencido);
        if (venc.length) xs.push({ tono: 'rojo', ico: 'dinero', texto: `${cop(venc.reduce((s, x) => s + x.saldo, 0))} en cobros vencidos`, sub: plural(venc.length, 'caso'), accion: '<button type="button" class="btn btn-borde btn-sm" data-ir="finanzas">Ver</button>' }); }
    }
    return xs;
  }
  // Citas confirmadas de un día (las propias; el administrador ve todas)
  const citasDia = (f) => db.citas.filter((c) => c.estado === 'confirmada' && c.fecha_confirmada && diaLocal(c.fecha_confirmada) === f && (yo.rol === 'admin' || c.asignado === yo.id))
    .sort((a, b) => a.fecha_confirmada.localeCompare(b.fecha_confirmada));

  VISTAS.tareas = (v) => {
    if (db.sinTareas) { v.innerHTML = '<p class="aviso oro">Las tareas necesitan la migración <code>20261209000001_tareas.sql</code> en Supabase. Cuando se aplique, aparecerán aquí.</p>'; return; }
    const filtro = { mias: (t) => t.asignado === yo.id, asigne: (t) => t.creadoPor === yo.id && t.asignado !== yo.id, todas: () => true }[fTar];
    const vis = db.tareas.filter(filtro), pend = vis.filter((t) => !t.hecha);
    const hechasHoy = vis.filter((t) => t.hecha && t.hechaEn && diaLocal(t.hechaEn) === dia()).length;
    const hechas7 = vis.filter((t) => t.hecha && t.hechaEn && diaLocal(t.hechaEn) >= dia(-6)).length;
    const paraHoy = pend.filter((t) => t.vence && t.vence <= dia()).length, atras = pend.filter((t) => carril(t) === 'atras').length;
    const semana = pend.filter((t) => t.vence && t.vence > dia() && t.vence <= dia(7)).length;
    const total = hechasHoy + paraHoy, pct = total ? Math.round((hechasHoy / total) * 100) : 0;
    const av = avisos();
    const orden = (a, b) => Number(b.urgente) - Number(a.urgente) || String(a.vence).localeCompare(String(b.vence)) || a.creado.localeCompare(b.creado);
    const grupos = CARRILES.map(([k, n]) => [k, n, pend.filter((t) => carril(t) === k).sort(orden)]).filter(([, , xs]) => xs.length);
    const hechas = vis.filter((t) => t.hecha).sort((a, b) => String(b.hechaEn).localeCompare(String(a.hechaEn))).slice(0, 12);
    const dias = [0, 1, 2, 3, 4, 5, 6].map((n) => { const f = dia(n); return { f, n, ts: pend.filter((t) => t.vence === f), cs: citasDia(f) }; });
    const nomDia = (d) => (d.n === 0 ? 'Hoy' : d.n === 1 ? 'Mañana' : fecha(d.f).toLocaleDateString('es-CO', { weekday: 'long' }));
    const frase = av.length ? `${plural(av.length, 'aviso')} y ${plural(paraHoy, 'tarea')} para hoy` : paraHoy ? `${plural(paraHoy, 'tarea')} para hoy` : 'Todo al día';
    v.innerHTML = `<section class="t-hero"><div><p class="t-fecha">${fdia(dia())}</p><h2>${frase}</h2>
        <p class="t-sub">${atras ? `Empiece por ${atras === 1 ? 'la tarea atrasada' : `las ${atras} tareas atrasadas`}.` : av.length ? 'Revise los avisos de la derecha.' : 'No hay nada urgente. Buen momento para adelantar la semana.'}</p></div>
        <div class="t-anillo" style="--p:${pct}" role="img" aria-label="${hechasHoy} de ${total} tareas de hoy hechas"><b>${hechasHoy}<small>/${total}</small></b><span>hechas hoy</span></div></section>
      <div class="t-resumen">
        <div class="tr ${paraHoy ? 'tr-oro' : ''}"><b>${paraHoy}</b><span>Para hoy</span></div>
        <div class="tr ${atras ? 'tr-rojo' : ''}"><b>${atras}</b><span>Atrasadas</span></div>
        <div class="tr"><b>${semana}</b><span>Próximos 7 días</span></div>
        <div class="tr tr-verde"><b>${hechas7}</b><span>Hechas en 7 días</span></div></div>
      <section class="t-semana" aria-label="Su semana"><div class="t-semana-cab"><h2>Su semana</h2><span class="nota-vista">Citas confirmadas y tareas con fecha</span></div>
        <div class="semana">${dias.map((d) => { const items = [...d.cs.map((c) => `<li class="s-cita" data-abrir="cita:${esc(c.id)}">${hora(c.fecha_confirmada)} · ${esc(nombreCita(c))}</li>`),
          ...d.ts.map((t) => `<li class="s-tarea${t.urgente ? ' urg' : ''}" data-editar-t="${esc(t.id)}">${esc(t.titulo)}</li>`)];
          return `<div class="sdia${d.n === 0 ? ' hoy' : ''}${items.length ? '' : ' libre'}"><p class="sdia-nom">${nomDia(d)}</p><b class="sdia-num">${fecha(d.f).getDate()}</b>
            ${items.length ? `<ul>${items.slice(0, 3).join('')}</ul>${items.length > 3 ? `<span class="sdia-mas">+${items.length - 3} más</span>` : ''}` : '<span class="sdia-vacio">Libre</span>'}</div>`; }).join('')}</div></section>
      <div class="t-cuerpo-grid"><div class="t-principal">
        <form class="t-rapida" id="tRapida"><span class="t-mas">${ico('mas')}</span><input id="tNueva" required minlength="2" maxlength="200" placeholder="Escriba una tarea y pulse Enter" aria-label="Nueva tarea" autocomplete="off">
          <div class="t-opciones">
            <label class="t-pill" title="Para quién">${ico('usuario')}<select id="tPara" aria-label="Para quién">${opcPara(rapida.para ?? yo.id)}</select></label>
            <label class="t-pill" title="Para cuándo">${ico('agenda')}<select id="tCuando" aria-label="Para cuándo">${opciones(CUANDO, rapida.cuando)}</select></label>
            <label class="t-pill" title="Sobre qué">${ico('casos')}<select id="tSobre" aria-label="Sobre qué">${opcSobre(rapida.sobre)}</select></label>
            <button type="button" class="t-pill t-urg-btn" id="tUrg" aria-pressed="${rapida.urg}">${ico('rayo')}Urgente</button>
            <button class="btn btn-oro">Agregar</button></div></form>
        <div class="t-barra"><div class="segmento" role="tablist" aria-label="Qué tareas ver">${[['mias', 'Mías'], ['asigne', 'Las que asigné'], ['todas', yo.rol === 'admin' ? 'Todo el equipo' : 'Todas']].map(([k, t]) =>
          `<button type="button" role="tab" data-ft="${k}" aria-selected="${fTar === k}" aria-pressed="${fTar === k}">${t}</button>`).join('')}</div>
          <button type="button" class="enlace" id="tDetalle">Tarea con detalle y fecha exacta</button></div>
        ${grupos.length ? grupos.map(([k, n, xs]) => `<section class="t-grupo c-${k}"><header><h3>${n}</h3><b>${xs.length}</b></header><div class="t-tarjetas">${xs.map(tarjeta).join('')}</div></section>`).join('')
          : `<div class="vacio-caja">${fTar === 'mias' ? 'No tiene tareas pendientes.' : 'No hay tareas pendientes en esta vista.'} Escriba una arriba y pulse Enter.</div>`}
        ${hechas.length ? `<details class="t-hechas"><summary>Hechas hace poco <b>${hechas.length}</b></summary><div class="t-tarjetas">${hechas.map(tarjeta).join('')}</div></details>` : ''}
      </div>
      <aside class="t-avisos" aria-label="Avisos"><header><h2>${ico('alerta')}Avisos</h2>${av.length ? `<b>${av.length}</b>` : ''}</header>
        ${av.length ? `<ul>${av.map((a) => `<li class="av av-${a.tono}"><span class="av-ico">${ico(a.ico)}</span><div><p>${a.texto}</p><small>${a.sub}</small></div>${a.accion}</li>`).join('')}</ul>`
          : `<div class="av-vacio">${ico('check')}<p>Sin avisos.<br>Aquí aparecen solicitudes nuevas, citas de hoy y mañana, tareas que le asignen y cobros vencidos.</p></div>`}</aside></div>`;
    $('#tRapida').addEventListener('submit', (e) => {
      e.preventDefault(); const n = $('#tNueva'), tit = n.value.trim(); if (tit.length < 2) return;
      n.disabled = true;
      hacer('Tarea agregada', null, () => crear('tareas', filaTarea(tit, rapida.para ?? yo.id, fechaCuando(rapida.cuando), rapida.sobre, rapida.urg)),
        () => { const m = $('#tNueva'); if (m) { m.disabled = false; m.focus(); } });
    });
    v.onchange = (e) => { const id = e.target.id; if (id === 'tPara') rapida.para = e.target.value; if (id === 'tCuando') rapida.cuando = e.target.value; if (id === 'tSobre') rapida.sobre = e.target.value; };
    v.onclick = (e) => {
      const irA = e.target.closest('[data-ir]'); if (irA) { ir(irA.dataset.ir); return; }
      const f = e.target.closest('[data-ft]'); if (f) { fTar = f.dataset.ft; pintarVista(); return; }
      const u = e.target.closest('#tUrg'); if (u) { rapida.urg = !rapida.urg; u.setAttribute('aria-pressed', rapida.urg); return; }
      if (e.target.closest('#tDetalle')) { formTarea({ asignado: rapida.para ?? yo.id, tipo: rapida.sobre.startsWith('caso:') ? 'caso' : rapida.sobre, caso: rapida.sobre.startsWith('caso:') ? rapida.sobre.slice(5) : null, vence: fechaCuando(rapida.cuando) }); return; }
      const h = e.target.closest('[data-hecho]');
      if (h) { const t = db.tareas.find((x) => x.id === h.dataset.hecho); if (!t) return; h.disabled = true; h.closest('.t-card').classList.add('saliendo');
        setTimeout(() => hacer(t.hecha ? 'La tarea volvió a pendientes' : '¡Hecha!', null, () => editar('tareas', t.id, { hecha: !t.hecha })), 320); return; }
      const ed = e.target.closest('[data-editar-t]'); if (ed) formTarea(db.tareas.find((x) => x.id === ed.dataset.editarT));
    };
  };

  // Ventana para crear o editar una tarea con todos sus datos
  function formTarea(t, despues) {
    const nueva = !t.id;
    const d = dialogo(nueva ? 'Tareas' : 'Tarea', nueva ? 'Nueva tarea' : 'Editar tarea', `
      <label class="campo">¿Qué hay que hacer?<input name="tit" required minlength="2" maxlength="200" value="${esc(t.titulo || '')}" placeholder="Ej.: Llamar al juzgado, comprar papelería"></label>
      <label class="campo"><span>Detalle <span class="tenue">(opcional)</span></span><textarea name="det" rows="3" maxlength="2000">${esc(t.detalle || '')}</textarea></label>
      <div class="modal-fila"><label class="campo">Para<select name="para">${opcPara(nueva ? t.asignado ?? yo.id : t.asignado)}</select></label>
        <label class="campo">Para cuándo<input type="date" name="vence" value="${esc(t.vence || '')}"></label></div>
      <label class="campo">Sobre<select name="sobre">${opcSobre(t.caso ? 'caso:' + t.caso : t.tipo || 'oficina')}</select></label>
      <label class="check-linea"><input type="checkbox" name="urg" ${t.urgente ? 'checked' : ''}> Es urgente</label>
      ${!nueva && puedeBorrarT(t) ? '<button type="button" class="enlace rojo" data-borrar-t>Eliminar esta tarea</button>' : ''}`, nueva ? 'Agregar tarea' : 'Guardar', () => {
      const fila = Object.assign(filaTarea(f('tit').value, f('para').value, f('vence').value, f('sobre').value, f('urg').checked), { detalle: f('det').value.trim() });
      hacer(nueva ? 'Tarea agregada' : 'Tarea guardada', null, () => (nueva ? crear('tareas', fila) : editar('tareas', t.id, fila)), despues);
    });
    const f = (n) => $(`[name=${n}]`, d);
    const b = $('[data-borrar-t]', d);
    if (b) b.onclick = () => { if (!confirm('¿Eliminar esta tarea? No se puede recuperar.')) return; d.close(); hacer('Tarea eliminada', null, () => borrar('tareas', t.id), despues); };
  }

  // ===== Solicitudes: bandeja para tomar y búsqueda en todas (mismo flujo que el panel de RG) =====
  let modoSol = 'bandeja';
  const fSol = { q: '', estado: 'abiertas', tipo: '', quien: '' };
  const preferencia = (c) => c.fecha_preferida ? `${fd(c.fecha_preferida)}${c.franja ? ` · ${c.franja === 'manana' ? 'mañana' : 'tarde'}` : ''}` : 'Sin preferencia';
  const local = (iso) => { if (!iso) return ''; const d = fecha(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const esperaClase = (iso) => { const h = (Date.now() - fecha(iso)) / 36e5; return h >= 24 ? ' q-critica' : h >= 2 ? ' q-urgente' : ''; };
  const chipsServ = (c) => `<div class="chips">${((c.servicios && c.servicios.length) ? c.servicios : (c.areas || []).map(areaCorta)).map((s) => `<span class="chip-serv">${esc(s)}</span>`).join('') || '<span class="chip-serv">Consulta general</span>'}</div>`;
  const EN_CURSO = [...ABIERTAS, 'confirmada'];

  function tomar(id) {
    const c = db.citas.find((x) => x.id === id); if (!c) return;
    hacer((r) => (r === false ? 'Otra persona la tomó primero' : 'Listo: la solicitud ahora está a su cargo'),
      () => { c.asignado = yo.id; auditar(`Tomó la solicitud ${c.id}`, 'citas'); return true; },
      () => rpc('tomar_cita', { p_cita: c.uuid }), () => detalleCita(id));
  }
  function asignarCita(c, u, despues) {
    hacer(u ? `Solicitud asignada a ${quien(u)}` : 'Solicitud devuelta a la bandeja', () => { c.asignado = u; auditar(u ? `Asignó la solicitud ${c.id} a ${quien(u)}` : `Devolvió la solicitud ${c.id} a la bandeja`, 'citas'); },
      () => editar('citas', c.uuid, { asignado_a: u }), despues);
  }
  function tablaCitas(lista, conQuien) {
    return `<div class="tabla-envoltura"><table><thead><tr><th>Solicitante</th><th class="ocultar-movil">Servicios</th><th>Estado</th>${conQuien ? '<th class="ocultar-movil">A cargo de</th>' : ''}<th class="ocultar-movil">Recibida</th></tr></thead><tbody>
      ${lista.map((c) => `<tr data-abrir="cita:${esc(c.id)}" tabindex="0"><td><span class="nombre">${esc(nombreCita(c))}</span><span class="sub-linea cod">${esc(c.id)}</span></td><td class="ocultar-movil recorte">${esc(servCita(c)) || 'Consulta general'}</td>
      <td>${chipCita(c.estado)}${c.estado === 'confirmada' && c.fecha_confirmada ? `<span class="sub-linea">${fh(c.fecha_confirmada)}</span>` : ''}</td>${conQuien ? `<td class="ocultar-movil">${esc(quien(c.asignado))}</td>` : ''}<td class="ocultar-movil">${hace(c.creada)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  VISTAS.solicitudes = (v) => {
    const ex = $('#barraExtra');
    ex.innerHTML = `<div class="segmento" role="tablist" aria-label="Vista de solicitudes">${[['bandeja', 'Bandeja'], ['todas', 'Buscar en todas']].map(([k, t]) =>
      `<button type="button" role="tab" data-modo="${k}" aria-selected="${modoSol === k}" aria-pressed="${modoSol === k}">${t}</button>`).join('')}</div>`;
    ex.onclick = (e) => { const b = e.target.closest('[data-modo]'); if (b) { modoSol = b.dataset.modo; pintarVista(); } };
    v.innerHTML = '<div id="solZona"></div>';
    v.onclick = (e) => {
      const t = e.target.closest('[data-tomar]'); if (t) { t.disabled = true; tomar(t.dataset.tomar); }
    };
    v.onchange = (e) => { const s = e.target.closest('[data-asig-cita]'); if (!s || !s.value) return; s.disabled = true; asignarCita(db.citas.find((x) => x.id === s.dataset.asigCita), s.value); };
    (modoSol === 'bandeja' ? bandeja : todas)($('#solZona'));
  };

  function bandeja(z) {
    const cola = porTomar(), toma = puede('tomar');
    const mias = db.citas.filter((c) => c.asignado === yo.id);
    const pendMias = mias.filter((c) => ABIERTAS.includes(c.estado)).sort((a, b) => a.creada.localeCompare(b.creada));
    const confirmadas = mias.filter((c) => c.estado === 'confirmada').sort((a, b) => String(a.fecha_confirmada).localeCompare(String(b.fecha_confirmada)));
    const sinCaso = mias.filter((c) => c.estado === 'atendida' && !c.caso);
    const equipo = puede('asignar') ? db.citas.filter((c) => c.asignado && c.asignado !== yo.id && EN_CURSO.includes(c.estado)) : [];
    const sig = pendMias[0];
    const hero = sig
      ? `<section class="activo"><div><p class="activo-eyebrow">Su siguiente paso · ${esc(sig.id)}</p><h2>Confirmar la cita con ${esc(nombreCita(sig))}</h2>${chipsServ(sig)}
          <p class="activo-meta">Recibida ${hace(sig.creada)}. Comuníquese con la persona y acuerde la fecha.</p></div><button class="btn btn-oro btn-grande" data-abrir="cita:${esc(sig.id)}">Continuar ${ico('flecha')}</button></section>`
      : toma ? `<section class="activo libre"><div><p class="activo-eyebrow">No tiene solicitudes pendientes</p><h2>${cola.length ? 'Tome la siguiente solicitud' : 'La bandeja está al día'}</h2>
          <p class="activo-meta">${cola.length ? `Se le asigna la que lleva más tiempo esperando: ${esc(cola[0].id)}, recibida ${hace(cola[0].creada)}.` : 'Cuando llegue una solicitud nueva desde el sitio aparecerá aquí.'}</p></div>
          <button class="btn btn-oro btn-grande" ${cola.length ? `data-tomar="${esc(cola[0].id)}"` : 'disabled'}>${ico('rayo')}Tomar siguiente</button></section>`
      : `<section class="activo libre"><div><p class="activo-eyebrow">Bandeja</p><h2>${cola.length ? `${plural(cola.length, 'solicitud nueva', 'solicitudes nuevas')} por asignar` : 'La bandeja está al día'}</h2>
          <p class="activo-meta">${cola.length ? 'Elija en cada tarjeta quién la atiende.' : 'Cuando llegue una solicitud nueva desde el sitio aparecerá aquí.'}</p></div></section>`;
    z.innerHTML = `<div class="stats">${stat(cola.length, 'Por tomar en la bandeja', 'solicitudes', cola.length ? 'aviso' : '')}${toma ? stat(pendMias.length, 'A su cargo, por confirmar', 'usuario') + stat(confirmadas.length, 'Citas confirmadas', 'agenda') : ''}
        ${puede('asignar') ? stat(equipo.length, 'En manos del equipo', 'supervisar') : stat(sinCaso.length, 'Atendidas sin caso abierto', 'casos')}</div>
      ${hero}
      <section class="bloque"><div class="bloque-cab"><h2>Bandeja por tomar</h2><span class="nota-vista">${cola.length ? 'La más antigua primero' : ''}</span></div>
        <div class="qgrid">${cola.map((c) => `<article class="q${esperaClase(c.creada)}"><div class="q-top"><b class="cod">${esc(c.id)}</b><span class="q-espera" title="Tiempo esperando">${ico('reloj')}${hace(c.creada).replace('hace ', '')}</span></div>
          <h3>${esc(nombreCita(c))}</h3>${chipsServ(c)}<p class="q-tipo">${TIPO_CITA[c.tipo || 'cita']}${c.modalidad ? ' · ' + MODALIDAD[c.modalidad] : ''}</p>
          ${c.mensaje ? `<p class="q-msg">“${esc(c.mensaje.slice(0, 160))}${c.mensaje.length > 160 ? '…' : ''}”</p>` : ''}
          <div class="q-acciones">${toma ? `<button class="btn btn-primario btn-sm" data-tomar="${esc(c.id)}">Tomar</button>` : ''}${puede('asignar') ? `<select data-asig-cita="${esc(c.id)}" aria-label="Asignar la solicitud de ${esc(nombreCita(c))}">${opcPersonas(abogados(), '', 'Asignar a…')}</select>` : ''}
          <button class="btn btn-borde btn-sm" data-abrir="cita:${esc(c.id)}">Ver</button></div></article>`).join('') || '<div class="vacio-caja">No hay solicitudes por tomar.</div>'}</div></section>
      ${pendMias.length || confirmadas.length ? `<section class="bloque"><div class="bloque-cab"><h2>A su cargo</h2></div>${tablaCitas([...pendMias, ...confirmadas], false)}</section>` : ''}
      ${sinCaso.length && puede('convertir') ? `<section class="bloque"><div class="bloque-cab"><h2>Atendidas: ¿abrimos caso?</h2><span class="nota-vista">Si la persona contrató a la firma, abra su caso desde la solicitud</span></div>${tablaCitas(sinCaso, false)}</section>` : ''}
      ${equipo.length ? `<section class="bloque"><div class="bloque-cab"><h2>En manos del equipo</h2></div>${tablaCitas(equipo, true)}</section>` : ''}`;
  }

  function todas(z) {
    const equipoVe = yo.rol !== 'abogado';
    z.innerHTML = `<div class="herramientas">
      <span class="campo-buscar">${ico('buscar')}<input type="search" id="sq" placeholder="Nombre, correo, teléfono o código" value="${esc(fSol.q)}" aria-label="Buscar solicitud"></span>
      <select id="sEstado" aria-label="Estado"><option value="abiertas">Por confirmar</option><option value="">Todos los estados</option>${opciones(ESTADOS_CITA)}</select>
      ${equipoVe ? `<select id="sQuien" aria-label="Responsable"><option value="">Todo el equipo</option><option value="-">En la bandeja</option>${abogados().map((u) => `<option value="${esc(u.id)}">${esc(u.nombre)}</option>`).join('')}</select>` : ''}
      <button class="btn btn-borde" id="sCsv">${ico('descargar')}Exportar a Excel</button></div>
      <p class="resultado" id="sRes"></p><div id="sTabla"></div>`;
    $('#sEstado').value = fSol.estado; if (equipoVe) $('#sQuien').value = fSol.quien;
    const filtrar = () => {
      const q = fSol.q.toLowerCase();
      return misCitas().filter((c) => (!fSol.estado || (fSol.estado === 'abiertas' ? ABIERTAS.includes(c.estado) : c.estado === fSol.estado))
        && (!fSol.quien || (fSol.quien === '-' ? !c.asignado : c.asignado === fSol.quien))
        && (!q || [nombreCita(c), c.id, c.correo, c.telefono].some((x) => String(x || '').toLowerCase().includes(q))));
    };
    const pintar = () => {
      const filas = filtrar();
      $('#sRes').textContent = plural(filas.length, 'solicitud', 'solicitudes');
      $('#sTabla').innerHTML = filas.length ? tablaCitas(filas, true) : '<div class="vacio-caja">No hay solicitudes con estos filtros.</div>';
    };
    $('#sq').addEventListener('input', (e) => { fSol.q = e.target.value; pintar(); });
    [['sEstado', 'estado'], ['sQuien', 'quien']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', (e) => { fSol[k] = e.target.value; pintar(); }); });
    $('#sCsv').addEventListener('click', () => csv('solicitudes', ['Código', 'Fecha', 'Nombre', 'Correo', 'Teléfono', 'Tipo', 'Servicios', 'Modalidad', 'Preferencia', 'Estado', 'A cargo de'],
      filtrar().map((c) => [c.id, fh(c.creada), nombreCita(c), c.correo, c.telefono, TIPO_CITA[c.tipo || 'cita'], servCita(c), MODALIDAD[c.modalidad] || '', preferencia(c), ESTADOS_CITA[c.estado], c.asignado ? quien(c.asignado) : ''])));
    pintar();
  }

  // Pasos de una solicitud: se ve de un vistazo en qué va
  const PASOS_CITA = [['pendiente', 'Recibida'], ['confirmada', 'Cita confirmada'], ['atendida', 'Atendida'], ['caso', 'Caso abierto']];
  function pasos(lista, actualP, rotulo) {
    let llegado = true;
    return `<ol class="pasos">${lista.map(([k, t]) => { const cls = k === actualP ? 'actual' : llegado ? 'hecho' : ''; if (k === actualP) llegado = false;
      return `<li class="${cls}"><i>${cls === 'hecho' ? ico('check') : ''}</i><span>${k === actualP && rotulo ? rotulo : t}</span></li>`; }).join('')}</ol>`;
  }
  const B = (attr, txt, cls = 'btn-oro') => `<button type="button" class="btn ${cls}" ${attr}>${txt}</button>`;

  function detalleCita(id) {
    const c = db.citas.find((x) => x.id === id); if (!c) return;
    const mia = c.asignado === yo.id, gestiono = puede('asignar') || mia;
    const texto = `Hola ${c.nombre}, le escribe ${primerNombre(yo.nombre)} de Litigar Group sobre su solicitud ${c.id}.`;
    let acciones = '';
    if (!c.asignado && ABIERTAS.includes(c.estado)) {
      acciones = puede('tomar') ? B(`data-tomar="${esc(c.id)}"`, ico('rayo') + 'Tomar esta solicitud', 'btn-oro btn-grande') : '<p class="hero-nota">Asígnela en "A cargo de" a la persona que la atenderá.</p>';
    } else if (gestiono) {
      if (ABIERTAS.includes(c.estado)) acciones = B('data-acc="confirmar"', ico('agenda') + 'Confirmar cita') + B('data-acc="atendida"', 'Ya la atendí', 'btn-blanco') + B('data-acc="cancelar"', 'Cancelar', 'btn-fantasma');
      else if (c.estado === 'confirmada') acciones = B('data-acc="atendida"', ico('check') + 'Marcar como atendida') + B('data-acc="confirmar"', 'Cambiar fecha', 'btn-blanco') + B('data-acc="cancelar"', 'Cancelar', 'btn-fantasma');
      else if (c.estado === 'atendida' && !c.caso && puede('convertir')) acciones = B('data-acc="caso"', ico('casos') + 'Abrir caso') + '<p class="hero-nota">¿La persona contrató a la firma? Abra su caso para hacerle seguimiento.</p>';
      else if (c.estado === 'cancelada') acciones = B('data-acc="reabrir"', 'Reabrir solicitud', 'btn-blanco');
      if (EN_CURSO.includes(c.estado)) acciones += `<button type="button" class="enlace-claro" data-acc="soltar">Devolver a la bandeja</button>`;
    }
    // Solo se borran las que no terminaron en caso (spam, pruebas, quien no contrató)
    if (!c.caso && (puede('asignar') || mia)) acciones += `<button type="button" class="enlace-claro" data-acc="borrar">Eliminar solicitud</button>`;
    if (c.caso && puede('casos') && db.casos.some((k) => k.id === c.caso)) acciones += B(`data-abrir="caso:${esc(c.caso)}"`, `Ver el caso ${esc(c.caso)} ${ico('flecha')}`, 'btn-blanco');
    const cuando = c.estado === 'confirmada' && c.fecha_confirmada ? `Cita el ${fdia(c.fecha_confirmada)} a las ${hora(c.fecha_confirmada)}` : '';
    const actualP = c.caso ? 'caso' : ABIERTAS.includes(c.estado) ? 'pendiente' : c.estado;
    abrir(`<section class="hero hero-${c.estado}">
        <div class="hero-top"><p class="hero-eyebrow">${esc(c.id)} · ${TIPO_CITA[c.tipo || 'cita']} · recibida ${fh(c.creada)}</p>${chipCita(c.estado)}</div>
        <h2>${esc(nombreCita(c))}</h2>${chipsServ(c)}
        <p class="hero-meta">${c.asignado ? `A cargo de ${mia ? 'usted' : esc(quien(c.asignado))}` : `En la bandeja · esperando ${hace(c.creada).replace('hace ', '')}`}${cuando ? ` · <strong>${cuando}</strong>` : ''}</p>
        ${c.estado === 'cancelada' ? '<p class="hero-meta">Solicitud cancelada.</p>' : pasos(PASOS_CITA, actualP, c.estado === 'reprogramar' ? 'Por reprogramar' : '')}
        <div class="hero-acciones">${acciones}</div></section>
      <div class="ficha-cuerpo"><div class="ficha-principal">
        <div class="botonera">${wa(c.telefono) ? `<a class="btn btn-wa" href="${wa(c.telefono)}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">${ico('wa')}WhatsApp</a>` : ''}<a class="btn btn-borde" href="${telHref(c.telefono)}">${ico('tel')}Llamar</a>
          <a class="btn btn-borde" href="mailto:${esc(c.correo)}?subject=${encodeURIComponent('Su solicitud ' + c.id + ' · Litigar Group')}&amp;body=${encodeURIComponent(texto)}">${ico('correo')}Correo</a></div>
        <h3 class="sub-titulo">Lo que nos escribió</h3><div class="det-texto">${c.mensaje ? esc(c.mensaje) : '<span class="tenue">No dejó mensaje.</span>'}</div>
        <h3 class="sub-titulo">Notas internas</h3><form class="nota-form" id="ctNotasForm"><textarea id="ctNotas" maxlength="2000" rows="3" placeholder="Solo las ve el equipo">${esc(c.notas || '')}</textarea><button class="btn btn-borde">Guardar nota</button></form>
      </div><aside class="tarjeta datos"><h3 class="sub-titulo">Datos</h3>
        <dl><div><dt>Teléfono</dt><dd>${esc(c.telefono)}</dd></div><div><dt>Correo</dt><dd>${esc(c.correo)}</dd></div><div><dt>Modalidad</dt><dd>${MODALIDAD[c.modalidad] || '—'}</dd></div>
        <div><dt>Fecha que prefiere</dt><dd>${preferencia(c)}</dd></div><div><dt>Servicios</dt><dd>${esc(servCita(c)) || 'Consulta general'}</dd></div></dl>
        ${puede('asignar') ? `<label class="campo">A cargo de<select id="ctAsig">${opcPersonas(abogados(), c.asignado, 'En la bandeja (sin asignar)')}</select></label>` : ''}
      </aside></div>`);
    const tras = () => detalleCita(id);
    const cambiar = (msj, cambios, aud) => hacer(msj, () => { Object.assign(c, cambios); auditar(aud, 'citas'); }, () => editar('citas', c.uuid, cambios), tras);
    const sub = `${esc(c.id)} · ${esc(nombreCita(c))}`;
    $('#vista').onclick = (e) => {
      const t = e.target.closest('[data-tomar]'); if (t) { t.disabled = true; tomar(id); return; }
      const a = e.target.closest('[data-acc]'); if (!a) return;
      const acc = a.dataset.acc;
      if (acc === 'confirmar') dialogo(sub, c.estado === 'confirmada' ? 'Cambiar la fecha de la cita' : 'Confirmar la cita',
        `<label class="campo">Fecha y hora acordadas con la persona<input type="datetime-local" name="f" required value="${local(c.fecha_confirmada)}"></label>
         <p class="explica">Prefiere: ${preferencia(c)} · ${MODALIDAD[c.modalidad] || 'sin modalidad indicada'}</p>`, 'Confirmar cita',
        (d) => { const f = new Date($('[name=f]', d).value).toISOString(); cambiar('Cita confirmada', { estado: 'confirmada', fecha_confirmada: f }, `Confirmó la cita ${c.id} para el ${fh(f)}`); });
      if (acc === 'atendida') cambiar('Marcada como atendida', { estado: 'atendida' }, `Atendió la solicitud ${c.id}`);
      if (acc === 'cancelar') dialogo(sub, '¿Cancelar esta solicitud?', '<p class="explica">Queda cancelada y sale de la bandeja. Se puede reabrir después.</p>', 'Sí, cancelar',
        () => cambiar('Solicitud cancelada', { estado: 'cancelada' }, `Canceló la solicitud ${c.id}`));
      if (acc === 'reabrir') cambiar('Solicitud reabierta', { estado: 'pendiente' }, `Reabrió la solicitud ${c.id}`);
      if (acc === 'soltar') dialogo(sub, '¿Devolver a la bandeja?', '<p class="explica">Otra persona del equipo podrá tomarla.</p>', 'Devolver',
        () => hacer('Solicitud devuelta a la bandeja', () => { c.asignado = null; auditar(`Devolvió la solicitud ${c.id} a la bandeja`, 'citas'); }, () => rpc('soltar_cita', { p_cita: c.uuid }), tras));
      if (acc === 'caso') abrirCasoDesde(c);
      if (acc === 'borrar') dialogo(sub, '¿Eliminar esta solicitud?', '<p class="explica">Se borra del panel para siempre: datos de contacto, mensaje y notas. Úselo para pruebas, mensajes basura o personas que no siguieron. No se puede deshacer.</p>', 'Sí, eliminar',
        () => hacer('Solicitud eliminada', null, () => borrar('citas', c.uuid)));
    };
    $('#ctNotasForm').addEventListener('submit', (e) => { e.preventDefault(); cambiar('Nota guardada', { notas: $('#ctNotas').value.trim() }, `Actualizó las notas de ${c.id}`); });
    const as = $('#ctAsig'); if (as) as.addEventListener('change', () => asignarCita(c, as.value || null, tras));
  }

  function abrirCasoDesde(c) {
    const area0 = (c.areas || [])[0] || '';
    dialogo(`${esc(c.id)} · ${esc(nombreCita(c))}`, 'Abrir caso',
      `<label class="campo">¿De qué se trata el caso?<input name="titulo" required minlength="3" maxlength="200" placeholder="Ej.: Proceso de cuota alimentaria"></label>
       <label class="campo">Área<select name="area">${L.areas.map((a) => `<option value="${a.id}" ${a.id === area0 ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>
       ${puede('asignar') ? `<label class="campo">Responsable<select name="resp" required>${opcPersonas(abogados(), c.asignado || '', 'Elija…')}</select></label>` : ''}
       <p class="explica">Se crea la ficha del cliente con sus datos de contacto (o se usa la que ya existe con el mismo correo).</p>`, 'Abrir caso', (d) => {
      const titulo = $('[name=titulo]', d).value.trim(), area = $('[name=area]', d).value, resp = puede('asignar') ? $('[name=resp]', d).value : (c.asignado || yo.id);
      hacer((cod) => `Caso ${cod} abierto`, () => {
        let cli = db.clientes.find((x) => x.correo && x.correo.toLowerCase() === c.correo.toLowerCase());
        if (!cli) { cli = { id: `CLI-${String(db.clientes.length + 1).padStart(4, '0')}`, nombre: nombreCita(c), tipo: 'natural', documento: '', telefono: c.telefono, correo: c.correo, ciudad: '', desde: new Date().toISOString(), observaciones: '' }; db.clientes.unshift(cli); }
        const caso = { id: `CAS-${new Date().getFullYear()}-${String(db.casos.length + 14).padStart(4, '0')}`, cliente: cli.id, responsable: resp, area, titulo, estado: 'activo', abierto: new Date().toISOString(),
          actividades: [], movimientos: [{ fecha: new Date().toISOString(), texto: `Caso abierto desde la solicitud ${c.id}` }] };
        db.casos.unshift(caso); c.caso = caso.id; if (c.estado !== 'cancelada') c.estado = 'atendida';
        auditar(`Abrió el caso ${caso.id} desde la solicitud ${c.id}`, 'casos'); return caso.id;
      }, () => rpc('convertir_cita', { p_cita: c.uuid, p_titulo: titulo, p_area: area, p_responsable: puede('asignar') ? resp : null }),
      (cod) => { if (cod && puede('casos') && db.casos.some((k) => k.id === cod)) { actual = 'casos'; nav(); detalleCaso(cod); } else detalleCita(c.id); });
    });
  }

  // ===== Casos: lo que hay que hacer esta semana arriba, la lista debajo =====
  const fCaso = { q: '', quien: '' };
  VISTAS.casos = (v) => {
    const admin = yo.rol === 'admin', casos = misCasos(), activos = casos.filter((c) => c.estado !== 'cerrado'), ids = new Set(casos.map((c) => c.id));
    const venc = db.tareas.filter((t) => !t.hecha && t.caso && ids.has(t.caso) && t.vence && t.vence < dia()).length;
    v.innerHTML = `<div class="stats">${stat(activos.length, 'Casos activos', 'casos')}${stat(venc, 'Tareas de casos atrasadas', 'alerta', venc ? 'alerta' : '')}${stat(casos.filter((c) => c.estado === 'en_espera').length, 'En espera', 'reloj')}</div>
      <section class="bloque"><div class="bloque-cab"><h2>${admin ? 'Todos los casos' : 'Mis casos'}</h2>${puede('crear') ? `<button class="btn btn-primario" id="kNuevo">${ico('mas')}Nuevo caso</button>` : ''}</div>
      <div class="herramientas">
        <span class="campo-buscar">${ico('buscar')}<input type="search" id="kq" placeholder="Título, código o cliente" value="${esc(fCaso.q)}" aria-label="Buscar caso"></span>
        ${admin ? `<select id="kQuien" aria-label="Responsable"><option value="">Todos los responsables</option><option value="-">Sin responsable</option>${abogados().map((u) => `<option value="${esc(u.id)}">${esc(u.nombre)}</option>`).join('')}</select>` : ''}</div>
      <div id="kCuerpo"></div></section>`;
    if (admin) $('#kQuien').value = fCaso.quien;
    const pintar = () => {
      const q = fCaso.q.toLowerCase();
      const cs = casos.filter((c) => (!fCaso.quien || (fCaso.quien === '-' ? !c.responsable : c.responsable === fCaso.quien))
        && (!q || [c.titulo, c.id, clienteDe(c).nombre].some((x) => String(x || '').toLowerCase().includes(q))));
      const prox = (c) => db.tareas.filter((t) => t.caso === c.id && !t.hecha && t.vence).sort((a, b) => a.vence.localeCompare(b.vence))[0];
      $('#kCuerpo').innerHTML = !cs.length ? '<div class="vacio-caja">Sin casos con estos filtros.</div>'
        : `<div class="tabla-envoltura"><table><thead><tr><th>Caso</th><th class="ocultar-movil">Cliente</th>${admin ? '<th>Responsable</th>' : ''}<th>Estado</th><th class="ocultar-movil">Próxima tarea</th></tr></thead><tbody>
          ${cs.map((c) => { const p = prox(c); return `<tr data-abrir="caso:${esc(c.id)}" tabindex="0"><td><span class="nombre">${esc(c.titulo)}</span><span class="sub-linea"><span class="cod">${esc(c.id)}</span> · ${esc(areaCorta(c.area))}</span></td><td class="ocultar-movil">${esc(clienteDe(c).nombre || '')}</td>
          ${admin ? `<td>${c.responsable ? esc(quien(c.responsable)) : '<span class="tenue">Sin responsable</span>'}</td>` : ''}<td>${chipCaso(c.estado)}</td>
          <td class="ocultar-movil">${p && c.estado !== 'cerrado' ? `<span class="${p.vence < dia() ? 'rojo' : ''}">${fd(p.vence)}</span> · ${esc(p.titulo)}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
    };
    $('#kq').addEventListener('input', (e) => { fCaso.q = e.target.value; pintar(); });
    const kq = $('#kQuien'); if (kq) kq.addEventListener('change', (e) => { fCaso.quien = e.target.value; pintar(); });
    v.onclick = (e) => {
      if (e.target.closest('#kNuevo')) nuevoCaso();
    };
    pintar();
  };

  function nuevoCaso(cliente) {
    if (!db.clientes.length) { toast('Primero registre al cliente en Clientes'); return; }
    dialogo('Casos', 'Nuevo caso',
      `<label class="campo">Cliente<select name="cli" required><option value="">Elija…</option>${db.clientes.map((c) => `<option value="${esc(c.id)}" ${c.id === cliente ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
       <label class="campo">¿De qué se trata?<input name="titulo" required minlength="3" maxlength="200" placeholder="Ej.: Revisión de contrato"></label>
       <label class="campo">Área<select name="area">${L.areas.map((a) => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('')}</select></label>
       <label class="campo">Responsable<select name="resp" required>${opcPersonas(abogados(), '', 'Elija…')}</select></label>
       <p class="explica">Si llegó por el sitio, mejor ábralo desde la solicitud: así queda enlazado.</p>`, 'Abrir caso', (d) => {
      const cli = db.clientes.find((c) => c.id === $('[name=cli]', d).value), titulo = $('[name=titulo]', d).value.trim(), area = $('[name=area]', d).value, resp = $('[name=resp]', d).value;
      hacer((cod) => `Caso ${cod} abierto`, () => {
        const caso = { id: `CAS-${new Date().getFullYear()}-${String(db.casos.length + 14).padStart(4, '0')}`, cliente: cli.id, responsable: resp, area, titulo, estado: 'activo', abierto: new Date().toISOString(),
          actividades: [], movimientos: [{ fecha: new Date().toISOString(), texto: 'Caso abierto' }] };
        db.casos.unshift(caso); auditar(`Abrió el caso ${caso.id} para ${cli.nombre}`, 'casos'); return caso.id;
      }, async () => {
        const [k] = await crear('casos', { cliente_id: cli.uuid, responsable_id: resp, especialidad_id: area, titulo, descripcion: '' });
        await crear('movimientos_caso', { caso_id: k.id, texto: 'Caso abierto' }); return k.codigo;
      }, (cod) => { if (cod) { actual = 'casos'; nav(); detalleCaso(cod); } });
    });
  }

  const PASOS_CASO = [['activo', 'Activo'], ['en_tramite', 'En trámite'], ['en_espera', 'En espera'], ['cerrado', 'Cerrado']];
  function detalleCaso(id) {
    const c = db.casos.find((x) => x.id === id); if (!c) return;
    const cli = clienteDe(c), admin = yo.rol === 'admin';
    const cart = admin && !db.sinFinanzas ? cartera().find((x) => x.caso === c) : null;
    const movsFin = admin ? db.finanzas.filter((f) => f.caso === c.id) : [];
    const tareas = db.tareas.filter((t) => t.caso === c.id).sort((a, b) => Number(a.hecha) - Number(b.hecha) || String(a.vence || '9').localeCompare(String(b.vence || '9')));
    const sigEstado = { activo: 'en_tramite', en_tramite: 'en_espera', en_espera: 'activo' }[c.estado];
    abrir(`<section class="hero hero-caso">
        <div class="hero-top"><p class="hero-eyebrow">${esc(c.id)} · ${esc(areaNombre(c.area))} · abierto el ${fd(c.abierto)}</p>${chipCaso(c.estado)}</div>
        <h2>${esc(c.titulo)}</h2>
        <p class="hero-meta">Cliente: ${cli.id ? `<button class="enlace-claro" data-abrir="cliente:${esc(cli.id)}">${esc(cli.nombre)}</button>` : '—'} · ${c.responsable ? `A cargo de ${c.responsable === yo.id ? 'usted' : esc(quien(c.responsable))}` : 'Sin responsable'}</p>
        <div class="hero-acciones">${c.estado === 'cerrado' ? B('data-acc="reabrir"', 'Reabrir caso', 'btn-blanco')
          : B('data-acc="tarea"', ico('mas') + 'Agregar tarea') + (admin && !db.sinFinanzas ? B('data-acc="pago"', ico('dinero') + 'Registrar pago', 'btn-blanco') : '')
            + B(`data-acc="estado" data-estado="${sigEstado}"`, `Pasar a ${ESTADOS_CASO[sigEstado].toLowerCase()}`, 'btn-blanco') + B('data-acc="cerrar"', 'Cerrar caso', 'btn-fantasma')}</div></section>
      <div class="ficha-cuerpo"><div class="ficha-principal">
        <h3 class="sub-titulo">Tareas del caso</h3>
        ${tareas.length ? `<ul class="tareas">${tareas.map((t) => `<li class="${t.hecha ? 'hecha' : t.vence && t.vence < dia() ? 'vencida' : ''}"><label class="check" title="${t.hecha ? 'Volver a pendiente' : 'Marcar como hecha'}"><input type="checkbox" data-hecha-t="${esc(t.id)}" ${t.hecha ? 'checked' : ''}><span class="sr">Hecha</span></label>
          <span data-editar-t="${esc(t.id)}" tabindex="0" role="button"><strong>${esc(t.titulo)}</strong><small>${t.asignado ? 'Para ' + esc(quien(t.asignado)) : 'Cualquiera del equipo'}${t.urgente ? ' · urgente' : ''}</small></span>
          <time>${t.hecha ? 'Hecha' : t.vence ? (t.vence < dia() ? 'Venció ' : '') + fd(t.vence) : 'Sin fecha'}</time></li>`).join('')}</ul>`
          : '<div class="vacio-caja">Sin tareas. Use «Agregar tarea» para audiencias, términos o pendientes; también aparecen en Tareas.</div>'}
        <h3 class="sub-titulo">Historial</h3><ul class="linea-tiempo">${[...c.movimientos].reverse().map((m) => `<li><time>${fh(m.fecha)}</time>${esc(m.texto)}</li>`).join('')}</ul>
      </div><aside class="tarjeta datos"><h3 class="sub-titulo">Datos</h3>
        <dl><div><dt>Cliente</dt><dd>${esc(cli.nombre || '—')}</dd></div><div><dt>Contacto</dt><dd>${contacto(cli.telefono, cli.correo) || '—'}</dd></div></dl>
        <label class="campo">Estado<select id="cEstado">${opciones(ESTADOS_CASO, c.estado)}</select></label>
        ${admin ? `<label class="campo">Responsable<select id="cResp">${opcPersonas(abogados(), c.responsable, 'Sin responsable')}</select></label>` : ''}
        ${admin && !db.sinFinanzas ? `<h3 class="sub-titulo">Honorarios</h3><div class="mini-kpis"><div><span>Pactado</span><strong>${cop(cart ? cart.hon : 0)}</strong></div><div><span>Pagado</span><strong>${cop(cart ? cart.pag : 0)}</strong></div>
          <div class="${cart && cart.vencido ? 'rojo' : ''}"><span>Saldo</span><strong>${cop(cart ? cart.saldo : 0)}</strong></div></div>
          ${movsFin.length ? `<ul class="lista compacta">${movsFin.map((f) => `<li><time>${fd(f.fecha)}</time><span>${TIPO_FIN[f.tipo]}</span><strong class="num">${cop(f.valor)}</strong></li>`).join('')}</ul>` : ''}
          <button type="button" class="enlace" data-acc="honorario">Registrar honorario pactado</button>` : ''}
      </aside></div>`);
    const tras = () => detalleCaso(id);
    const estado = (n) => { const a = c.estado; hacer(`Caso ${ESTADOS_CASO[n].toLowerCase()}`, () => {
      c.estado = n; if (n === 'cerrado') c.cerrado = new Date().toISOString();
      c.movimientos.push({ fecha: new Date().toISOString(), texto: `Estado: ${ESTADOS_CASO[a]} → ${ESTADOS_CASO[n]} (${yo.nombre})` }); auditar(`Cambió el caso ${c.id}: ${ESTADOS_CASO[a]} → ${ESTADOS_CASO[n]}`, 'casos');
    }, () => editar('casos', c.uuid, { estado: n }), tras); };
    const v = $('#vista');
    v.onclick = (e) => {
      const et = e.target.closest('[data-editar-t]'); if (et) { formTarea(db.tareas.find((x) => x.id === et.dataset.editarT), tras); return; }
      const a = e.target.closest('[data-acc]'); if (!a) return;
      const acc = a.dataset.acc;
      if (acc === 'tarea') formTarea({ tipo: 'caso', caso: c.id, asignado: c.responsable || yo.id }, tras);
      if (acc === 'pago' || acc === 'honorario') formFinanzas(acc, c.id, tras);
      if (acc === 'estado') estado(a.dataset.estado);
      if (acc === 'reabrir') estado('activo');
      if (acc === 'cerrar') dialogo(esc(c.id), '¿Cerrar el caso?', '<p class="explica">Sale de la lista de casos activos. Se puede reabrir después.</p>', 'Cerrar caso', () => estado('cerrado'));
    };
    v.onchange = (e) => {
      if (e.target.id === 'cEstado') return estado(e.target.value);
      if (e.target.id === 'cResp') { const n = e.target.value || null; return hacer('Responsable actualizado', () => { c.responsable = n; c.movimientos.push({ fecha: new Date().toISOString(), texto: `Responsable: ${quien(n)}` }); auditar(`Asignó el caso ${c.id} a ${quien(n)}`, 'casos'); },
        () => editar('casos', c.uuid, { responsable_id: n }), tras); }
      const ch = e.target.closest('[data-hecha-t]'); if (ch) { ch.disabled = true; hacer(ch.checked ? '¡Hecha!' : 'La tarea volvió a pendientes', null, () => editar('tareas', ch.dataset.hechaT, { hecha: ch.checked }), tras); }
    };
  }

  // Clientes
  const fCli = { q: '', tipo: '' };
  VISTAS.clientes = (v) => {
    v.innerHTML = `<div class="herramientas"><span class="campo-buscar">${ico('buscar')}<input type="search" id="cq" placeholder="Nombre, documento, correo o teléfono" value="${esc(fCli.q)}" aria-label="Buscar cliente"></span>
      <select id="cTipo" aria-label="Tipo"><option value="">Personas y empresas</option><option value="natural">Personas naturales</option><option value="empresa">Empresas</option></select>
      <button class="btn btn-borde" id="cCsv">${ico('descargar')}Exportar</button>${puede('crear') ? `<button class="btn btn-primario" id="cNuevo">${ico('mas')}Nuevo cliente</button>` : ''}</div>
      <p class="resultado" id="cRes"></p>
      <div class="tabla-envoltura"><table><thead><tr><th>Cliente</th><th class="ocultar-movil">Documento</th><th class="ocultar-movil">Teléfono</th><th class="ocultar-movil">Correo</th><th class="num">Casos</th><th class="ocultar-movil">Desde</th><th><span class="sr">Contacto</span></th></tr></thead><tbody id="cFilas"></tbody></table></div>`;
    $('#cTipo').value = fCli.tipo;
    const filtrar = () => { const q = fCli.q.toLowerCase(); return clientesVisibles().filter((c) => (!fCli.tipo || c.tipo === fCli.tipo) && (!q || [c.nombre, c.id, c.documento, c.correo, c.telefono].some((x) => String(x || '').toLowerCase().includes(q)))); };
    const pintar = () => {
      const filas = filtrar(); $('#cRes').textContent = plural(filas.length, 'cliente');
      $('#cFilas').innerHTML = filas.map((c) => { const n = db.casos.filter((k) => k.cliente === c.id), act = n.filter((k) => k.estado !== 'cerrado').length;
        return `<tr data-abrir="cliente:${esc(c.id)}" tabindex="0"><td><span class="nombre">${esc(c.nombre)}</span><span class="sub-linea"><span class="cod">${esc(c.id)}</span> · ${c.tipo === 'empresa' ? 'Empresa' : 'Persona natural'}</span></td>
        <td class="ocultar-movil">${esc(c.documento) || '<span class="tenue">Por registrar</span>'}</td><td class="ocultar-movil">${esc(c.telefono) || '—'}</td><td class="ocultar-movil">${esc(c.correo) || '—'}</td>
        <td class="num">${n.length}${act ? `<span class="sub-linea">${act} activo${act === 1 ? '' : 's'}</span>` : ''}</td><td class="ocultar-movil">${fd(c.desde)}</td><td>${contacto(c.telefono, c.correo)}</td></tr>`; }).join('')
        || `<tr class="fija"><td colspan="7">${vacio('Sin clientes con estos filtros.')}</td></tr>`;
    };
    $('#cq').addEventListener('input', (e) => { fCli.q = e.target.value; pintar(); });
    $('#cTipo').addEventListener('change', (e) => { fCli.tipo = e.target.value; pintar(); });
    $('#cCsv').addEventListener('click', () => csv('clientes', ['Código', 'Nombre', 'Tipo', 'Documento', 'Teléfono', 'Correo', 'Ciudad', 'Casos', 'Cliente desde'],
      filtrar().map((c) => [c.id, c.nombre, c.tipo === 'empresa' ? 'Empresa' : 'Persona natural', c.documento, c.telefono, c.correo, c.ciudad, db.casos.filter((k) => k.cliente === c.id).length, fd(c.desde)])));
    const n = $('#cNuevo'); if (n) n.addEventListener('click', () => detalleCliente(null));
    pintar();
  };

  function formCliente(c) {
    const nuevo = !c; c = c || { nombre: '', tipo: 'natural', documento: '', telefono: '', correo: '', ciudad: '', observaciones: '' };
    return `<form class="form-grid" id="cliForm">
      ${nuevo ? `<label class="ancho">Nombre o razón social<input id="clNombre" required minlength="2" maxlength="160"></label><label>Tipo<select id="clTipo"><option value="natural">Persona natural</option><option value="empresa">Empresa</option></select></label>` : ''}
      <label>Documento<input id="clDoc" maxlength="40" value="${esc(c.documento)}" placeholder="CC o NIT"></label>
      <label>Teléfono<input id="clTel" maxlength="20" value="${esc(c.telefono)}" inputmode="tel" pattern="[0-9+ \\(\\)\\-]{7,20}"></label>
      <label>Correo<input id="clCorreo" type="email" maxlength="120" value="${esc(c.correo)}"></label>
      <label>Ciudad<input id="clCiudad" maxlength="80" value="${esc(c.ciudad)}"></label>
      <label class="ancho">Observaciones<textarea id="clObs" rows="3" maxlength="2000">${esc(c.observaciones)}</textarea></label>
      <button class="btn btn-primario ancho">${nuevo ? 'Registrar cliente' : 'Guardar datos'}</button></form>`;
  }
  const datosCliente = () => ({ documento: $('#clDoc').value.trim(), telefono: $('#clTel').value.trim(), correo: $('#clCorreo').value.trim(), ciudad: $('#clCiudad').value.trim(), observaciones: $('#clObs').value.trim() });
  const nulos = (d) => Object.assign({}, d, { documento: d.documento || null, telefono: d.telefono || null, correo: d.correo || null, ciudad: d.ciudad || null });

  function detalleCliente(id) {
    if (!id) { // alta
      abrir(`<div class="det-cabeza"><span class="cod">Nuevo cliente</span><h2>Registrar cliente</h2></div>${formCliente()}`);
      $('#cliForm').addEventListener('submit', (e) => {
        e.preventDefault(); const d = Object.assign({ nombre: $('#clNombre').value.trim(), tipo: $('#clTipo').value }, datosCliente());
        $('button', e.target).disabled = true;
        hacer((cod) => `Cliente ${cod} registrado`, () => {
          const cli = Object.assign({ id: `CLI-${String(db.clientes.length + 1).padStart(4, '0')}`, desde: new Date().toISOString() }, d);
          db.clientes.unshift(cli); auditar(`Registró al cliente ${cli.id}`, 'clientes'); return cli.id;
        }, async () => (await crear('clientes', nulos(d)))[0].codigo, (cod) => (cod ? detalleCliente(cod) : null));
      });
      return;
    }
    const c = db.clientes.find((x) => x.id === id);
    if (!c) return;
    const casos = db.casos.filter((k) => k.cliente === id), sols = db.citas.filter((s) => c.correo && s.correo && s.correo.toLowerCase() === c.correo.toLowerCase());
    const saldo = yo.rol === 'admin' && !db.sinFinanzas ? cartera().filter((x) => x.caso.cliente === id).reduce((s, x) => s + x.saldo, 0) : 0;
    abrir(`<div class="det-cabeza"><span class="cod">${esc(c.id)} · cliente desde ${fd(c.desde)}</span><h2>${esc(c.nombre)}</h2><span class="chip">${c.tipo === 'empresa' ? 'Empresa' : 'Persona natural'}</span>${saldo > 0 ? ` <span class="chip saldo">Saldo ${cop(saldo)}</span>` : ''}</div>
      <div class="botonera">${wa(c.telefono) ? `<a class="btn btn-borde" href="${wa(c.telefono)}" target="_blank" rel="noopener">${ico('wa')}WhatsApp</a>` : ''}${c.telefono ? `<a class="btn btn-borde" href="${telHref(c.telefono)}">${ico('tel')}Llamar</a>` : ''}${c.correo ? `<a class="btn btn-borde" href="mailto:${esc(c.correo)}">${ico('correo')}Correo</a>` : ''}</div>
      <div class="det-seccion"><h3>Casos</h3>${casos.length ? `<ul class="lista compacta">${casos.map((k) => `<li data-abrir="caso:${esc(k.id)}" tabindex="0"><span class="cod">${esc(k.id)}</span><span>${esc(k.titulo)}</span>${chipCaso(k.estado)}</li>`).join('')}</ul>` : vacio('Sin casos.')}
        ${puede('crear') ? `<button class="btn btn-borde" id="clCaso">${ico('mas')}Abrir caso para este cliente</button>` : ''}</div>
      ${sols.length ? `<div class="det-seccion"><h3>Solicitudes desde el sitio</h3><ul class="lista compacta">${sols.map((s) => `<li data-abrir="cita:${esc(s.id)}" tabindex="0"><time>${fd(s.creada)}</time><span>${esc(servCita(s)) || TIPO_CITA[s.tipo || 'cita']}</span>${chipCita(s.estado)}</li>`).join('')}</ul></div>` : ''}
      <div class="det-seccion"><h3>Datos</h3>${formCliente(c)}</div>`);
    const b = $('#clCaso'); if (b) b.addEventListener('click', () => nuevoCaso(id));
    $('#cliForm').addEventListener('submit', (e) => {
      e.preventDefault(); const d = datosCliente();
      hacer('Datos del cliente guardados', () => { Object.assign(c, d); auditar(`Actualizó los datos del cliente ${c.id}`, 'clientes'); },
        () => editar('clientes', c.uuid, nulos(d)), () => detalleCliente(id));
    });
  }

  // Finanzas
  const fFin = { pestana: 'cartera', tipo: '', q: '' };
  VISTAS.finanzas = (v) => {
    if (db.sinFinanzas) { v.innerHTML = '<p class="aviso oro">El módulo de finanzas necesita la migración <code>20261207000001_finanzas_y_conversion_citas.sql</code> en Supabase. Cuando se aplique, aparecerá aquí.</p>'; return; }
    const per = db.finanzas.filter((f) => enPeriodo(f.fecha)), suma = (t) => per.filter((f) => f.tipo === t).reduce((s, f) => s + f.valor, 0);
    const cart = cartera(), porCobrar = cart.reduce((s, x) => s + Math.max(0, x.saldo), 0), vencido = cart.filter((x) => x.vencido).reduce((s, x) => s + x.saldo, 0);
    v.innerHTML = `<div class="barra-vista">${selPeriodo()}<button class="btn btn-primario" id="finNuevo">${ico('mas')}Registrar movimiento</button></div>
      <div class="stats">${stat(cop(suma('pago')), 'Recaudado en el periodo', 'dinero')}${stat(cop(porCobrar), 'Por cobrar', 'reloj')}${stat(cop(vencido), 'Vencido', 'alerta', vencido ? 'alerta' : '')}</div>
      <div class="pestanas" role="tablist"><button role="tab" data-tab="cartera" aria-selected="${fFin.pestana === 'cartera'}">Cartera por caso</button><button role="tab" data-tab="movimientos" aria-selected="${fFin.pestana === 'movimientos'}">Movimientos</button></div>
      <div id="finCuerpo"></div>`;
    const pintar = () => {
      if (fFin.pestana === 'cartera') {
        const filas = cart.sort((a, b) => (b.vencido - a.vencido) || b.saldo - a.saldo);
        $('#finCuerpo').innerHTML = `<div class="herramientas"><span class="resultado">${plural(filas.length, 'caso')} con movimientos · saldo = honorarios pactados − pagos recibidos</span><button class="btn btn-borde" id="finCsv">${ico('descargar')}Exportar</button></div>
          <div class="tabla-envoltura"><table><thead><tr><th>Caso</th><th class="ocultar-movil">Responsable</th><th class="num">Pactado</th><th class="num">Pagado</th><th class="num">Saldo</th><th class="ocultar-movil">Vence</th></tr></thead><tbody>
          ${filas.map((x) => `<tr data-abrir="caso:${esc(x.caso.id)}" tabindex="0"><td><span class="nombre">${esc(clienteDe(x.caso).nombre || '')}</span><span class="sub-linea"><span class="cod">${esc(x.caso.id)}</span> · ${esc(x.caso.titulo)}</span></td>
            <td class="ocultar-movil">${esc(quien(x.caso.responsable))}</td><td class="num">${cop(x.hon)}</td><td class="num">${cop(x.pag)}</td><td class="num"><strong class="${x.vencido ? 'rojo' : x.saldo <= 0 ? 'verde' : ''}">${cop(x.saldo)}</strong></td>
            <td class="ocultar-movil">${x.vence ? `<span class="${x.vencido ? 'rojo' : ''}">${fd(x.vence)}</span>` : '—'}</td></tr>`).join('') || `<tr class="fija"><td colspan="6">${vacio('Aún no hay honorarios ni pagos registrados.')}</td></tr>`}</tbody></table></div>`;
        $('#finCsv').addEventListener('click', () => csv('cartera', ['Caso', 'Cliente', 'Título', 'Responsable', 'Pactado', 'Pagado', 'Saldo', 'Vence'],
          filas.map((x) => [x.caso.id, clienteDe(x.caso).nombre, x.caso.titulo, quien(x.caso.responsable), x.hon, x.pag, x.saldo, x.vence || ''])));
      } else {
        const q = fFin.q.toLowerCase(), casoDe = (f) => db.casos.find((c) => c.id === f.caso);
        const filas = per.filter((f) => (!fFin.tipo || f.tipo === fFin.tipo) && (!q || [f.concepto, f.caso, f.referencia, casoDe(f) && clienteDe(casoDe(f)).nombre].some((x) => String(x || '').toLowerCase().includes(q))))
          .sort((a, b) => b.fecha.localeCompare(a.fecha));
        $('#finCuerpo').innerHTML = `<div class="herramientas"><span class="campo-buscar">${ico('buscar')}<input type="search" id="fq" placeholder="Concepto, caso, cliente o referencia" value="${esc(fFin.q)}" aria-label="Buscar movimiento"></span>
          <select id="fTipoF" aria-label="Tipo"><option value="">Todos los tipos</option>${opciones(TIPO_FIN, fFin.tipo)}</select><button class="btn btn-borde" id="finCsv">${ico('descargar')}Exportar</button></div>
          <div class="tabla-envoltura"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="ocultar-movil">Caso</th><th class="ocultar-movil">Medio</th><th class="num">Valor</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>
          ${filas.map((f) => `<tr class="fija"><td class="nowrap">${fd(f.fecha)}</td><td><span class="chip fin-${f.tipo}">${TIPO_FIN[f.tipo]}</span> ${esc(f.concepto)}${f.referencia ? `<span class="sub-linea">Ref. ${esc(f.referencia)}</span>` : ''}</td>
            <td class="ocultar-movil">${f.caso ? `<button class="enlace" data-abrir="caso:${esc(f.caso)}">${esc(f.caso)}</button>` : '<span class="tenue">General</span>'}</td><td class="ocultar-movil">${MEDIOS[f.medio] || '—'}</td>
            <td class="num ${f.tipo === 'pago' ? 'verde' : f.tipo === 'gasto' ? 'rojo' : ''}">${f.tipo === 'gasto' ? '−' : ''}${cop(f.valor)}</td><td class="derecha"><button class="btn-x" data-borrar-fin="${esc(f.id)}" title="Eliminar movimiento" aria-label="Eliminar movimiento">×</button></td></tr>`).join('')
            || `<tr class="fija"><td colspan="6">${vacio('Sin movimientos en el periodo.')}</td></tr>`}</tbody></table></div>`;
        $('#fq').addEventListener('input', (e) => { fFin.q = e.target.value; const p = e.target.selectionStart; pintar(); const n = $('#fq'); n.focus(); n.setSelectionRange(p, p); });
        $('#fTipoF').addEventListener('change', (e) => { fFin.tipo = e.target.value; pintar(); });
        $('#finCsv').addEventListener('click', () => csv('movimientos', ['Fecha', 'Tipo', 'Concepto', 'Caso', 'Cliente', 'Medio', 'Referencia', 'Valor'],
          filas.map((f) => { const k = casoDe(f); return [f.fecha, TIPO_FIN[f.tipo], f.concepto, f.caso || 'General', k ? clienteDe(k).nombre : '', MEDIOS[f.medio] || '', f.referencia, f.tipo === 'gasto' ? -f.valor : f.valor]; })));
      }
    };
    alCambiarPeriodo(v);
    v.onclick = (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { fFin.pestana = t.dataset.tab; $$('[data-tab]', v).forEach((x) => x.setAttribute('aria-selected', x === t)); pintar(); }
      if (e.target.closest('#finNuevo')) formFinanzas('pago');
      const b = e.target.closest('[data-borrar-fin]'); if (!b) return;
      const f = db.finanzas.find((x) => x.id === b.dataset.borrarFin);
      if (!f || !confirm(`¿Eliminar este movimiento?\n\n${TIPO_FIN[f.tipo]} · ${f.concepto} · ${cop(f.valor)}\n\nEl movimiento no se puede recuperar.`)) return;
      hacer('Movimiento eliminado', () => { db.finanzas = db.finanzas.filter((x) => x !== f); auditar(`Eliminó el movimiento ${f.concepto} (${cop(f.valor)})`, 'finanzas'); }, () => borrar('finanzas', f.uuid));
    };
    pintar();
  };

  function formFinanzas(tipo, caso, despues) {
    const ayuda = { pago: 'Dinero que el cliente ya pagó. Reduce el saldo del caso.', honorario: 'Lo que se pactó cobrar por el caso. Aumenta el saldo por cobrar.', gasto: 'Pagos que hizo la firma (copias, aranceles, desplazamientos). Si no es de un caso, deje "Gasto general de la oficina".' };
    const d = dialogo('Finanzas', 'Registrar movimiento', `
      <label class="campo">Tipo<select name="tipo">${opciones({ pago: 'Pago recibido', honorario: 'Honorario pactado', gasto: 'Gasto' }, tipo)}</select></label>
      <label class="campo">Caso<select name="caso"><option value="">Gasto general de la oficina</option>${db.casos.map((c) => `<option value="${esc(c.id)}" ${c.id === caso ? 'selected' : ''}>${esc(c.id)} · ${esc(clienteDe(c).nombre || '')} · ${esc(c.titulo)}</option>`).join('')}</select></label>
      <label class="campo">Concepto<input name="concepto" required minlength="2" maxlength="200" placeholder="Ej.: Anticipo de honorarios"></label>
      <div class="modal-fila"><label class="campo">Valor en pesos<input name="valor" required inputmode="numeric" placeholder="0" autocomplete="off"></label>
        <label class="campo">Fecha<input type="date" name="fecha" value="${dia()}" required></label></div>
      <label class="campo" data-solo="honorario">Fecha límite de pago<input type="date" name="vence"></label>
      <label class="campo" data-solo="pago gasto">Medio<select name="medio">${opciones(MEDIOS, 'transferencia')}</select></label>
      <label class="campo">Referencia<input name="ref" maxlength="120" placeholder="N.º de factura, comprobante o transferencia"></label>
      <p class="explica" data-ayuda></p>`, 'Guardar', () => {
      const t = f('tipo').value, k = f('caso').value || null, valor = +f('valor').value.replace(/\D/g, '');
      if (!valor) { toast('Escriba el valor'); f('valor').focus(); return false; }
      if (t !== 'gasto' && !k) { toast('Elija el caso'); return false; }
      const fila = { tipo: t, concepto: f('concepto').value.trim(), valor, fecha: f('fecha').value, vence: t === 'honorario' ? f('vence').value || null : null,
        medio: t === 'honorario' ? null : f('medio').value, referencia: f('ref').value.trim() };
      hacer(`${TIPO_FIN[t]} registrado: ${cop(valor)}`, () => {
        db.finanzas.unshift(Object.assign({ id: 'f' + Date.now(), caso: k, creado: new Date().toISOString() }, fila)); auditar(`Registró ${TIPO_FIN[t].toLowerCase()} de ${cop(valor)}${k ? ' en el caso ' + k : ''}`, 'finanzas');
      }, () => crear('finanzas', Object.assign({ caso_id: k ? db.casos.find((c) => c.id === k).uuid : null }, fila)), despues);
    });
    const f = (n) => $(`[name=${n}]`, d);
    const ajustar = () => { const t = f('tipo').value; $$('[data-solo]', d).forEach((l) => (l.hidden = !l.dataset.solo.split(' ').includes(t))); $('[data-ayuda]', d).textContent = ayuda[t];
      f('caso').required = t !== 'gasto'; f('caso').options[0].textContent = t === 'gasto' ? 'Gasto general de la oficina' : 'Elija el caso…'; };
    f('tipo').addEventListener('change', ajustar); ajustar();
    f('valor').addEventListener('input', (e) => { const n = e.target.value.replace(/\D/g, '').slice(0, 12); e.target.value = n ? (+n).toLocaleString('es-CO') : ''; });
  }

  // ===== Equipo: quién está, qué rol tiene, e invitar con un enlace (como en el panel de RG) =====
  const MOTIVOS_INV = { ya_existe: 'Ese correo ya tiene una cuenta. Si la persona ya está en la lista, use «Nuevo enlace».', datos: 'Revise el nombre y el correo.',
    no_autorizado: 'Solo un administrador puede invitar.', no_existe: 'Esa persona ya no está en el equipo.', sin_sesion: 'Su sesión venció: vuelva a entrar.' };
  // La función "invitar" vive en Supabase (allí está la clave de servicio, nunca en el navegador) y devuelve un código de un solo uso
  async function pedirEnlace(cuerpo) {
    if (ses.expires_at * 1000 < Date.now() + 60000) await auth('refresh_token', { refresh_token: ses.refresh_token });
    let r;
    try {
      r = await fetch(C.supabaseUrl + '/functions/v1/invitar', { method: 'POST', body: JSON.stringify(cuerpo),
        headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + ses.access_token, 'Content-Type': 'application/json' } });
    } catch (e) { throw new Error('No se pudo conectar con el servidor. Intente de nuevo.'); }
    const d = await r.json().catch(() => ({}));
    // 401 sin "motivo" lo da Supabase antes de llegar a la función (verificación JWT antigua activada)
    if (!d.ok && r.status === 401 && !d.motivo) throw new Error('Supabase rechazó la sesión: en Edge Functions → invitar → Settings, desactive «Verify JWT with legacy secret».');
    if (!d.ok) throw new Error(MOTIVOS_INV[d.motivo] || 'No se pudo crear el enlace. Intente de nuevo.');
    return { email: d.email, url: location.origin + location.pathname + '#activar=' + d.tipo + ':' + d.codigo };
  }
  function mostrarEnlace(en, nombre) {
    const texto = `Hola${nombre ? ' ' + primerNombre(nombre) : ''}, este es su acceso al panel de Litigar Group. Ábralo para crear su contraseña: ${en.url}`;
    const d = dialogo('Enlace listo', `Enlace para ${esc(en.email)}`, `<p class="explica">Envíeselo solo a esta persona. Sirve una sola vez: al abrirlo crea su contraseña y entra. Si se vence, genere otro con «Nuevo enlace».</p>
      <input class="enlace-caja" readonly value="${esc(en.url)}" aria-label="Enlace de acceso">
      <div class="botonera"><button type="button" class="btn btn-primario" data-copiar>Copiar enlace</button><a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(texto)}">${ico('wa')}Enviar por WhatsApp</a></div>`, 'Listo', () => {});
    $('[data-cancelar]', d).hidden = true;
    $('[data-copiar]', d).onclick = (e) => (navigator.clipboard ? navigator.clipboard.writeText(en.url) : Promise.reject()).then(() => { e.target.textContent = '¡Copiado!'; },
      () => { $('.enlace-caja', d).select(); toast('Selecciónelo y cópielo con Ctrl+C'); });
  }
  function modalInvitar() {
    const d = dialogo('Equipo', 'Invitar a alguien', `
      <label class="campo">Nombre y apellido<input name="nombre" required minlength="2" maxlength="120" autocomplete="off"></label>
      <label class="campo">Correo<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
      <fieldset class="roles-elegir"><legend>¿Qué hará en el panel?</legend>
        ${[['abogado', 'Abogado', 'Toma solicitudes y lleva sus casos y tareas.'], ['asistente', 'Asistente', 'Reparte solicitudes, registra clientes y publica artículos.'], ['admin', 'Administrador', 'Todo, incluso finanzas y el equipo.']]
          .map(([k, t, s], i) => `<label><input type="radio" name="rol" value="${k}" ${i === 0 ? 'checked' : ''}><span><strong>${t}</strong><small>${s}</small></span></label>`).join('')}</fieldset>`, 'Crear enlace', () => {
      const nombre = $('[name=nombre]', d).value.trim(), btn = $('.modal-acciones .btn-oro', d);
      btn.disabled = true; btn.textContent = 'Creando…';
      pedirEnlace({ nombre, email: $('[name=email]', d).value.trim(), rol: $('[name=rol]:checked', d).value })
        .then((en) => { d.close(); mostrarEnlace(en, nombre); return cargar().then(() => { nav(); if (!enFicha) pintarVista(); }); })
        .catch((e) => { toast(e.message); btn.disabled = false; btn.textContent = 'Crear enlace'; });
      return false;
    });
  }

  VISTAS.equipo = (v) => {
    const admin = puede('equipo'), admins = db.equipo.filter((u) => u.rol === 'admin').length;
    // Nunca uno mismo ni el último administrador: el panel quedaría sin quien lo gestione
    const quitable = (u) => admin && u.id !== yo.id && !(u.rol === 'admin' && admins < 2);
    const sinNombre = (u) => !u.nombre || u.nombre === u.correo;
    const nT = (u) => db.tareas.filter((t) => !t.hecha && t.asignado === u.id).length, nC = (u) => db.casos.filter((c) => c.responsable === u.id && c.estado !== 'cerrado').length;
    const nS = (u) => db.citas.filter((c) => c.asignado === u.id && EN_CURSO.includes(c.estado)).length;
    v.innerHTML = `${admin ? `<section class="eq-invitar"><div><h2>¿Alguien nuevo en la firma?</h2><p>Escriba su nombre, su correo y qué hará. El panel le da un enlace para enviárselo por WhatsApp: con él crea su contraseña y entra.</p></div>
        <button type="button" class="btn btn-oro btn-grande" id="eqInvitar">${ico('mas')}Invitar a alguien</button></section>` : ''}
      <div class="eq-grid">${db.equipo.map((u) => `<article class="eq-card">
        <div class="eq-top"><span class="avatar">${iniciales(sinNombre(u) ? u.correo : u.nombre)}</span><div class="eq-quien">
          <strong>${sinNombre(u) ? '<span class="tenue">Sin nombre</span>' : esc(u.nombre)}${u.id === yo.id ? ' <span class="eq-usted">usted</span>' : ''}</strong><small>${esc(u.correo)}</small></div></div>
        <div class="eq-stats"><span><b>${nS(u)}</b>solicitudes</span><span><b>${nC(u)}</b>casos</span><span><b>${nT(u)}</b>tareas</span></div>
        <div class="eq-pie">${admin && u.id !== yo.id ? `<select data-rol="${esc(u.id)}" aria-label="Rol de ${esc(u.correo)}">${opciones(ROLES, u.rol)}</select>` : `<span class="etq-rol rol-${u.rol}">${ROLES[u.rol]}</span>`}
          <span class="eq-acc">${admin || u.id === yo.id ? `<button type="button" class="btn btn-borde btn-sm" data-nombre="${esc(u.id)}">${sinNombre(u) ? 'Poner nombre' : 'Cambiar nombre'}</button>` : ''}
          ${admin && u.id !== yo.id ? `<button type="button" class="btn btn-borde btn-sm" data-enlace="${esc(u.id)}" title="Para quien olvidó su contraseña o no alcanzó a usar su enlace">Nuevo enlace</button>` : ''}
          ${quitable(u) ? `<button type="button" class="btn-x" data-quitar-u="${esc(u.id)}" title="Quitar del equipo" aria-label="Quitar a ${esc(u.correo)} del equipo">×</button>` : ''}</span></div>
      </article>`).join('')}</div>`;
    v.onchange = (e) => {
      const s = e.target.closest('[data-rol]'); if (!s) return;
      const u = db.equipo.find((x) => x.id === s.dataset.rol);
      if (u.rol === 'admin' && admins < 2) { toast('Debe quedar al menos un administrador'); s.value = u.rol; return; }
      s.disabled = true;
      hacer(`${sinNombre(u) ? u.correo : u.nombre} ahora es ${ROLES[s.value].toLowerCase()}`, null, () => editar('perfiles', u.id, { rol: s.value }));
    };
    v.onclick = (e) => {
      if (e.target.closest('#eqInvitar')) { modalInvitar(); return; }
      const nb = e.target.closest('[data-nombre]');
      if (nb) { const u = db.equipo.find((x) => x.id === nb.dataset.nombre);
        dialogo('Equipo', 'Nombre que verá el equipo', `<label class="campo">Nombre y apellido<input name="n" required minlength="2" maxlength="120" value="${sinNombre(u) ? '' : esc(u.nombre)}"></label>
          <p class="explica">${esc(u.correo)}</p>`, 'Guardar', (d) => { const n = $('[name=n]', d).value.trim();
          hacer('Nombre guardado', null, async () => { await editar('perfiles', u.id, { nombre: n }); return true; }, (r) => { if (r && u.id === yo.id) { yo.nombre = n; pintarYo(); } }); });
        return; }
      const en = e.target.closest('[data-enlace]');
      if (en) { const u = db.equipo.find((x) => x.id === en.dataset.enlace); en.disabled = true;
        pedirEnlace({ usuario_id: u.id }).then((r) => mostrarEnlace(r, sinNombre(u) ? '' : u.nombre), (err) => toast(err.message)).finally(() => { en.disabled = false; }); return; }
      const b = e.target.closest('[data-quitar-u]'); if (!b) return;
      const u = db.equipo.find((x) => x.id === b.dataset.quitarU); if (!u || !quitable(u)) return;
      if (!confirm(`¿Quitar a ${sinNombre(u) ? u.correo : u.nombre} del equipo?\n\nPierde el acceso al panel de inmediato. Sus solicitudes, casos y tareas se conservan; reasígnelos desde cada ficha.`)) return;
      b.disabled = true;
      hacer('Ya no tiene acceso al panel', null, () => editar('perfiles', u.id, { activo: false }));
    };
  };

  // ===== Agenda: calendario del equipo (como Google Calendar) con un formulario corto =====
  const TIPOS_AG = { cita: 'Cita', audiencia: 'Audiencia', reunion: 'Reunión', otro: 'Otro' };
  const MODOS_AG = { presencial: 'Presencial', videollamada: 'Videollamada', llamada: 'Llamada' };
  const DURACIONES = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']];
  const H0 = 7, H1 = 20, ALTO = 52; // horas visibles y píxeles por hora
  let agVista = innerWidth < 760 ? 'dia' : 'semana', agFecha = dia(), agPersona = '';
  const sumaDias = (f, n) => { const d = fecha(f); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const lunes = (f) => sumaDias(f, -((fecha(f).getDay() + 6) % 7));
  const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const hora12 = (min) => { const h = Math.floor(min / 60), m = min % 60; return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
  const minDelDia = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
  // Eventos de un día: los de la agenda más las solicitudes con cita confirmada
  function eventosDia(f) {
    const xs = db.agenda.filter((a) => diaLocal(a.inicio) === f).map((a) => ({ id: a.id, ini: minDelDia(a.inicio), min: a.minutos, titulo: a.titulo,
      sub: a.con_quien, tipo: a.tipo, para: a.para, src: a }));
    db.citas.filter((c) => c.estado === 'confirmada' && c.fecha_confirmada && diaLocal(c.fecha_confirmada) === f).forEach((c) =>
      xs.push({ id: c.id, ini: minDelDia(c.fecha_confirmada), min: 60, titulo: nombreCita(c), sub: 'Solicitud ' + c.id, tipo: 'solicitud', para: c.asignado, cita: c }));
    return xs.filter((e) => !agPersona || e.para === agPersona).sort((a, b) => a.ini - b.ini || b.min - a.min);
  }
  // Reparte en columnas los eventos que se cruzan, como hace Google Calendar
  function columnas(xs) {
    const grupos = []; let g = [], fin = -1;
    xs.forEach((e) => { if (e.ini >= fin && g.length) { grupos.push(g); g = []; } g.push(e); fin = Math.max(fin, e.ini + e.min); });
    if (g.length) grupos.push(g);
    grupos.forEach((gr) => { const cols = []; gr.forEach((e) => { let i = cols.findIndex((f) => f <= e.ini); if (i < 0) { i = cols.length; cols.push(0); } cols[i] = e.ini + e.min; e.col = i; });
      gr.forEach((e) => { e.cols = cols.length; }); });
    return xs;
  }
  const evento = (e) => {
    const top = Math.max(0, (e.ini - H0 * 60) / 60 * ALTO), alto = Math.max(22, e.min / 60 * ALTO - 3), corto = e.min < 45;
    const abre = e.cita ? `data-abrir="cita:${esc(e.id)}"` : `data-ag="${esc(e.id)}"`;
    return `<button type="button" class="ev ev-${e.tipo}${corto ? ' corto' : ''}" ${abre} style="top:${top}px;height:${alto}px;left:calc(${(e.col / e.cols) * 100}% + 2px);width:calc(${100 / e.cols}% - 4px)"
      title="${esc(e.titulo)} · ${hora12(e.ini)} – ${hora12(e.ini + e.min)}"><b>${esc(e.titulo)}</b><span>${hora12(e.ini)}${corto ? '' : ' – ' + hora12(e.ini + e.min)}${e.sub && !corto ? ' · ' + esc(e.sub) : ''}</span>
      ${!agPersona && e.para && db.equipo.length > 1 && !corto ? `<i class="ev-quien">${esc(iniciales(quien(e.para)))}</i>` : ''}</button>`;
  };

  VISTAS.agenda = (v) => {
    if (db.sinAgenda) { v.innerHTML = '<p class="aviso oro">La agenda necesita la migración <code>20261209000002_agenda.sql</code> en Supabase. Cuando se aplique, aparecerá aquí.</p>'; return; }
    const dias = agVista === 'dia' ? [agFecha] : agVista === 'semana' ? [0, 1, 2, 3, 4, 5, 6].map((n) => sumaDias(lunes(agFecha), n)) : null;
    const mes = fecha(agFecha).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    const titulo = agVista === 'dia' ? fdia(agFecha) : agVista === 'semana'
      ? `${fecha(dias[0]).getDate()} – ${fecha(dias[6]).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} · ${fecha(dias[6]).getFullYear()}` : mes;
    const hoyN = db.agenda.filter((a) => diaLocal(a.inicio) === dia()).length + db.citas.filter((c) => c.estado === 'confirmada' && c.fecha_confirmada && diaLocal(c.fecha_confirmada) === dia()).length;
    const prox = [...db.agenda.map((a) => ({ t: a.inicio, n: a.titulo, id: a.id })), ...db.citas.filter((c) => c.estado === 'confirmada' && c.fecha_confirmada).map((c) => ({ t: c.fecha_confirmada, n: nombreCita(c), cita: c.id }))]
      .filter((x) => new Date(x.t) > new Date()).sort((a, b) => a.t.localeCompare(b.t))[0];
    let cuerpo;
    if (dias) {
      const ahora = new Date(), minAhora = ahora.getHours() * 60 + ahora.getMinutes();
      const horas = Array.from({ length: H1 - H0 }, (_, i) => H0 + i);
      cuerpo = `<div class="cal" style="--cols:${dias.length};--alto:${ALTO}px">
        <div class="cal-cab"><span></span>${dias.map((f) => `<button type="button" class="cal-dia${f === dia() ? ' hoy' : ''}" data-ag-dia="${f}"><small>${fecha(f).toLocaleDateString('es-CO', { weekday: 'short' })}</small><b>${fecha(f).getDate()}</b></button>`).join('')}</div>
        <div class="cal-cuerpo"><div class="cal-horas">${horas.map((h) => `<span>${hora12(h * 60)}</span>`).join('')}</div>
          ${dias.map((f) => `<div class="cal-col${f === dia() ? ' hoy' : ''}" data-ag-col="${f}" style="height:${(H1 - H0) * ALTO}px">
            ${columnas(eventosDia(f)).map(evento).join('')}
            ${f === dia() && minAhora >= H0 * 60 && minAhora < H1 * 60 ? `<i class="cal-ahora" style="top:${(minAhora - H0 * 60) / 60 * ALTO}px"></i>` : ''}</div>`).join('')}</div></div>`;
    } else {
      const ini = lunes(sumaDias(agFecha, 1 - fecha(agFecha).getDate())), m = fecha(agFecha).getMonth();
      cuerpo = `<div class="mes"><div class="mes-cab">${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => `<span>${d}</span>`).join('')}</div><div class="mes-grid">${Array.from({ length: 42 }, (_, i) => {
        const f = sumaDias(ini, i), xs = eventosDia(f);
        return `<button type="button" class="mes-dia${fecha(f).getMonth() !== m ? ' fuera' : ''}${f === dia() ? ' hoy' : ''}" data-ag-dia="${f}"><b>${fecha(f).getDate()}</b>
          ${xs.slice(0, 3).map((e) => `<span class="mes-ev ev-${e.tipo}">${hora12(e.ini)} ${esc(e.titulo)}</span>`).join('')}${xs.length > 3 ? `<span class="mes-mas">+${xs.length - 3} más</span>` : ''}</button>`; }).join('')}</div></div>`;
    }
    v.innerHTML = `<div class="ag-barra">
        <div class="ag-nav"><button type="button" class="btn btn-borde btn-sm" data-ag-mover="0">Hoy</button>
          <button type="button" class="ag-flecha" data-ag-mover="-1" aria-label="Anterior">‹</button><button type="button" class="ag-flecha" data-ag-mover="1" aria-label="Siguiente">›</button>
          <h2>${titulo}</h2></div>
        <div class="ag-der"><div class="segmento" role="tablist" aria-label="Vista">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']].map(([k, t]) => `<button type="button" role="tab" data-ag-vista="${k}" aria-selected="${agVista === k}" aria-pressed="${agVista === k}">${t}</button>`).join('')}</div>
          ${db.equipo.length > 1 ? `<select id="agPersona" aria-label="Agenda de quién"><option value="">Todo el equipo</option>${db.equipo.map((u) => `<option value="${esc(u.id)}" ${u.id === agPersona ? 'selected' : ''}>${u.id === yo.id ? 'Solo la mía' : esc(u.nombre)}</option>`).join('')}</select>` : ''}
          <button type="button" class="btn btn-oro" id="agNueva">${ico('mas')}Nueva cita</button></div></div>
      <p class="ag-resumen">${hoyN ? `Hoy hay <b>${plural(hoyN, 'cita')}</b>.` : 'Hoy no hay citas.'} ${prox ? `La próxima: <b>${esc(prox.n)}</b>, ${fdia(prox.t)} a las ${hora(prox.t)}` : ''} <span class="tenue">Toque una hora libre para agendar ahí.</span></p>
      ${cuerpo}
      <p class="ag-leyenda">${Object.entries(TIPOS_AG).map(([k, t]) => `<span class="ev-${k}">${t}</span>`).join('')}<span class="ev-solicitud">Solicitud confirmada</span></p>`;
    const cuerpoCal = $('.cal-cuerpo', v); if (cuerpoCal && !VISTAS.agenda.scrolled) { cuerpoCal.scrollTop = Math.max(0, ((new Date().getHours() - 1 - H0) * ALTO)); }
    v.onchange = (e) => { if (e.target.id === 'agPersona') { agPersona = e.target.value; pintarVista(); } };
    v.onclick = (e) => {
      const t = e.target;
      const mv = t.closest('[data-ag-mover]'); if (mv) { const n = +mv.dataset.agMover;
        agFecha = n === 0 ? dia() : agVista === 'mes' ? (() => { const d = fecha(agFecha); d.setDate(1); d.setMonth(d.getMonth() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); })()
          : sumaDias(agFecha, n * (agVista === 'dia' ? 1 : 7)); pintarVista(); return; }
      const vs = t.closest('[data-ag-vista]'); if (vs) { agVista = vs.dataset.agVista; pintarVista(); return; }
      const dd = t.closest('[data-ag-dia]'); if (dd && !t.closest('[data-ag]')) { agFecha = dd.dataset.agDia; agVista = 'dia'; pintarVista(); return; }
      if (t.closest('#agNueva')) { formAgenda({ fecha: agVista === 'mes' || agFecha < dia() ? dia() : agFecha }); return; }
      const ev = t.closest('[data-ag]'); if (ev) { formAgenda(db.agenda.find((a) => a.id === ev.dataset.ag)); return; }
      const col = t.closest('[data-ag-col]');
      if (col && t === col) { const y = e.clientY - col.getBoundingClientRect().top, min = H0 * 60 + Math.floor((y / ALTO) * 2) * 30;
        formAgenda({ fecha: col.dataset.agCol, ini: min }); }
    };
  };

  // Formulario corto, como el de una barbería: qué, con quién, día, hora y cuánto dura
  function formAgenda(a) {
    const nueva = !a.id, ini = nueva ? a.ini ?? Math.min(H1 * 60 - 60, Math.max(H0 * 60, Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 30) * 30 + 30)) : minDelDia(a.inicio);
    const f0 = nueva ? a.fecha : diaLocal(a.inicio), dur = nueva ? 60 : a.minutos;
    const puedeBorrar = !nueva && (yo.rol === 'admin' || a.creado_por === yo.id || a.para === yo.id);
    const misCasos = db.casos.filter((c) => c.estado !== 'cerrado' && (yo.rol === 'admin' || c.responsable === yo.id));
    const d = dialogo('Agenda', nueva ? 'Nueva cita' : 'Editar cita', `
      <div class="ag-tipos" role="radiogroup" aria-label="Tipo">${Object.entries(TIPOS_AG).map(([k, t]) => `<label class="ag-tipo ev-${k}"><input type="radio" name="tipo" value="${k}" ${k === (a.tipo || 'cita') ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <label class="campo">¿Qué es?<input name="tit" required minlength="2" maxlength="160" value="${esc(a.titulo || '')}" placeholder="Ej.: Consulta laboral, audiencia de conciliación"></label>
      <div class="modal-fila"><label class="campo"><span>Con quién <span class="tenue">(opcional)</span></span><input name="con" maxlength="160" value="${esc(a.con_quien || '')}" placeholder="Nombre del cliente"></label>
        <label class="campo"><span>Teléfono <span class="tenue">(opcional)</span></span><input name="tel" type="tel" maxlength="40" value="${esc(a.telefono || '')}"></label></div>
      <div class="modal-fila"><label class="campo">Día<input type="date" name="fecha" required value="${f0}"></label>
        <label class="campo">Hora<input type="time" name="hora" required step="300" value="${hhmm(ini)}"></label></div>
      <div class="campo">¿Cuánto dura?<div class="ag-durs" role="radiogroup" aria-label="Duración">${DURACIONES.map(([m, t]) => `<label class="ag-dur"><input type="radio" name="dur" value="${m}" ${m === dur ? 'checked' : ''}><span>${t}</span></label>`).join('')}
        ${DURACIONES.some(([m]) => m === dur) ? '' : `<label class="ag-dur"><input type="radio" name="dur" value="${dur}" checked><span>${dur} min</span></label>`}</div></div>
      <p class="ag-fin" id="agFin"></p>
      <div class="modal-fila"><label class="campo">Para<select name="para">${db.equipo.map((u) => `<option value="${esc(u.id)}" ${u.id === (a.para ?? yo.id) ? 'selected' : ''}>${u.id === yo.id ? 'Yo' : esc(u.nombre)}</option>`).join('')}</select></label>
        <label class="campo">Cómo<select name="modo">${opciones(MODOS_AG, a.modalidad || 'presencial')}</select></label></div>
      <label class="campo"><span>Lugar o enlace <span class="tenue">(opcional)</span></span><input name="lugar" maxlength="300" value="${esc(a.lugar || '')}" placeholder="Oficina, juzgado, enlace de la videollamada…"></label>
      ${misCasos.length ? `<label class="campo"><span>Caso <span class="tenue">(opcional)</span></span><select name="caso"><option value="">Ninguno</option>${misCasos.map((c) => `<option value="${esc(c.uuid)}" ${c.id === a.caso ? 'selected' : ''}>${esc(c.id)} · ${esc(c.titulo)}</option>`).join('')}</select></label>` : ''}
      <label class="campo"><span>Notas <span class="tenue">(opcional)</span></span><textarea name="notas" rows="2" maxlength="2000">${esc(a.notas || '')}</textarea></label>
      ${puedeBorrar ? '<button type="button" class="enlace rojo" data-borrar-ag>Eliminar esta cita</button>' : ''}`, nueva ? 'Agendar' : 'Guardar', () => {
      const [h, m] = val('hora').split(':').map(Number), inicio = new Date(`${val('fecha')}T${hhmm(h * 60 + m)}:00`);
      if (isNaN(inicio)) { toast('Revise el día y la hora'); return false; }
      const fila = { titulo: val('tit').trim(), tipo: $('[name=tipo]:checked', d).value, con_quien: val('con').trim(), telefono: val('tel').trim(), inicio: inicio.toISOString(),
        minutos: +$('[name=dur]:checked', d).value, para: val('para') || null, modalidad: val('modo'), lugar: val('lugar').trim(), notas: val('notas').trim(),
        caso_id: $('[name=caso]', d) ? val('caso') || null : (a.caso_id ?? null) };
      agFecha = val('fecha');
      hacer(nueva ? `Agendada: ${fdia(fila.inicio)} a las ${hora(fila.inicio)}` : 'Cita guardada', null, () => (nueva ? crear('agenda', fila) : editar('agenda', a.id, fila)));
    });
    const val = (n) => $(`[name=${n}]`, d).value;
    // Muestra a qué hora termina y si se cruza con otra cita de la misma persona
    const fin = () => {
      const p = $('#agFin', d); if (!val('hora') || !val('fecha')) { p.textContent = ''; return; }
      const [h, m] = val('hora').split(':').map(Number), i0 = h * 60 + m, i1 = i0 + +$('[name=dur]:checked', d).value;
      const choque = db.agenda.find((x) => x.id !== a.id && (x.para || '') === val('para') && diaLocal(x.inicio) === val('fecha') && minDelDia(x.inicio) < i1 && minDelDia(x.inicio) + x.minutos > i0);
      p.innerHTML = `Termina a las <b>${hora12(i1)}</b>${choque ? ` · <span class="rojo">se cruza con «${esc(choque.titulo)}» (${hora12(minDelDia(choque.inicio))})</span>` : ''}`;
    };
    d.addEventListener('input', fin); d.addEventListener('change', fin); fin();
    const b = $('[data-borrar-ag]', d);
    if (b) b.onclick = () => { if (!confirm('¿Eliminar esta cita de la agenda? No se puede recuperar.')) return; d.close(); hacer('Cita eliminada', null, () => borrar('agenda', a.id)); };
  }

  // ===== Artículos: se escriben aquí y salen en la sección Conocimiento del sitio =====
  const TEMAS_ART = [...L.areas.map((a) => a.corto), 'General'];
  const temaDe = (a) => (db.categorias.find((c) => c.id === a.categoria_id) || {}).nombre || 'General';
  const aSlug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  const chipArt = (a) => `<b class="chip ${a.publicado ? 'art-pub' : 'art-borrador'}">${a.publicado ? 'En el sitio' : 'Borrador'}</b>`;

  VISTAS.articulos = (v) => {
    const arts = db.articulos, pub = arts.filter((a) => a.publicado).length;
    v.innerHTML = `<div class="stats">${stat(pub, 'Publicados en el sitio', 'articulos')}${stat(arts.length - pub, 'Borradores sin publicar', 'contenido')}</div>
      <section class="bloque"><div class="bloque-cab"><h2>Sus artículos</h2><button class="btn btn-oro" id="aNuevo">${ico('mas')}Escribir artículo</button></div>
      ${arts.length ? `<ul class="tareas">${arts.map((a) => `<li><span data-abrir="articulo:${esc(a.id)}" tabindex="0"><strong>${esc(a.titulo)}</strong><small>${esc(temaDe(a))} · ${a.publicado ? 'publicado el ' + fd(a.publicado_en || a.actualizado) : 'editado ' + hace(a.actualizado)}</small></span>${chipArt(a)}</li>`).join('')}</ul>`
        : `<div class="vacio-caja">Aún no hay artículos. Pulse <strong>Escribir artículo</strong>, escriba el título y el texto, y con un clic queda publicado en el sitio.<br>Mientras no publique ninguno, el sitio sigue mostrando los temas que tiene hoy.</div>`}</section>`;
    v.onclick = (e) => { if (e.target.closest('#aNuevo')) detalleArticulo(null); };
  };

  function detalleArticulo(id) {
    const a = id ? db.articulos.find((x) => x.id === id) : null; if (id && !a) return;
    const tema = a ? temaDe(a) : '';
    abrir(`<section class="hero"><div class="hero-top"><p class="hero-eyebrow">${a ? (a.publicado ? 'Publicado en el sitio' : 'Borrador · solo lo ve el equipo') : 'Artículo nuevo'}</p>${a ? chipArt(a) : ''}</div>
        <h2>${a ? esc(a.titulo) : 'Escribir artículo'}</h2>
        <p class="hero-meta">${a && a.publicado ? 'Lo que cambie aquí se ve en el sitio en cuanto pulse «Guardar cambios».' : 'Escriba el título y el texto. Cuando esté listo, pulse «Publicar en el sitio».'}</p></section>
      <form class="ficha-principal form-grid" id="artForm" novalidate>
        <label class="ancho">Título<input id="arTit" required minlength="5" maxlength="160" value="${esc(a ? a.titulo : '')}" placeholder="Ej.: ¿Qué hacer si no le pagan la liquidación?"></label>
        <label>Tema<select id="arTema">${TEMAS_ART.map((t) => `<option ${t === tema ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="ancho">Resumen <span class="tenue">(una o dos frases que invitan a leerlo)</span><textarea id="arRes" rows="2" maxlength="300">${esc(a ? a.resumen : '')}</textarea></label>
        <label class="ancho">Texto del artículo <span class="tenue">(deje una línea en blanco entre párrafos)</span><textarea id="arTxt" rows="16" required minlength="20">${esc(a ? a.contenido : '')}</textarea></label>
        <div class="ancho botonera">${a && a.publicado ? B('data-guardar="publicar"', ico('check') + 'Guardar cambios') + B('data-guardar="ocultar"', 'Quitar del sitio', 'btn-borde')
          : B('data-guardar="publicar"', ico('check') + 'Publicar en el sitio') + B('data-guardar="borrador"', 'Guardar sin publicar', 'btn-borde')}
          ${a ? B('data-borrar-art', 'Eliminar', 'btn-borde btn-peligro') : ''}${a && a.publicado ? '<a class="btn btn-borde" href="../#conocimiento" target="_blank" rel="noopener">Ver en el sitio</a>' : ''}</div>
      </form>`);
    const form = $('#artForm'), botones = () => $$('[data-guardar], [data-borrar-art]', form);
    $('#vista').onclick = (e) => {
      const g = e.target.closest('[data-guardar]');
      if (g) {
        // reportValidity muestra el aviso del navegador en el campo que falta
        if (!form.reportValidity()) return;
        botones().forEach((b) => (b.disabled = true));
        guardarArticulo(a, g.dataset.guardar, () => botones().forEach((b) => (b.disabled = false)));
        return;
      }
      if (e.target.closest('[data-borrar-art]')) dialogo(esc(a.titulo), '¿Eliminar este artículo?', '<p class="explica">Se borra del panel y del sitio, y no se puede recuperar. Si solo quiere ocultarlo, use «Quitar del sitio».</p>', 'Sí, eliminar',
        () => hacer('Artículo eliminado', null, () => borrar('articulos', a.id)));
    };
  }

  function guardarArticulo(a, modo, alFallar) {
    const titulo = $('#arTit').value.trim(), tema = $('#arTema').value;
    const fila = { titulo, resumen: $('#arRes').value.trim(), contenido: $('#arTxt').value.trim(), publicado: modo === 'publicar' };
    if (modo === 'publicar' && !(a && a.publicado_en)) fila.publicado_en = new Date().toISOString();
    const msj = modo === 'publicar' ? (a && a.publicado ? 'Cambios guardados: ya se ven en el sitio' : 'Publicado: ya aparece en el sitio') : modo === 'ocultar' ? 'Quitado del sitio: queda como borrador' : 'Guardado sin publicar';
    hacer(msj, null, async () => {
      let cat = db.categorias.find((c) => c.nombre === tema);
      if (!cat) [cat] = await crear('categorias_articulo', { nombre: tema, slug: aSlug(tema) });
      fila.categoria_id = cat.id;
      if (a) { await editar('articulos', a.id, fila); return a.id; }
      const [n] = await crear('articulos', Object.assign({ slug: `${aSlug(titulo) || 'articulo'}-${Date.now().toString(36)}`, autor_id: yo.id }, fila));
      return n.id;
    }, (nid) => (nid ? detalleArticulo(nid) : alFallar()));
  }

  /* ===== Arranque ===== */
  function pintarYo() { $('#yoNombre').textContent = yo.nombre; $('#yoRol').textContent = ROLES[yo.rol]; $('#yoIni').textContent = iniciales(yo.nombre); }
  function mostrarApp() {
    $('#acceso').hidden = true; $('#app').hidden = false;
    pintarYo();
    let mod = location.hash.slice(1);
    if (!VISTAS[mod]) { try { mod = sessionStorage.getItem('litigar-mod') || inicio(); } catch (e) { mod = inicio(); } }
    ir(mod);
  }
  // Exige un perfil con rol y activo: una cuenta de Auth sin rol no entra al panel.
  async function abrirSesion() {
    const [p] = await api(`perfiles?id=eq.${ses.user.id}&select=id,nombre,correo,rol,activo`);
    if (!p || !p.rol || !p.activo) throw new Error('Su cuenta existe, pero un administrador todavía no le ha asignado un rol en el panel.');
    yo = { id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol, areas: [] };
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
    fa.innerHTML = `<p style="margin:0;text-align:left"><strong>${tipo === 'recovery' ? 'Cree una contraseña nueva' : 'Bienvenido al panel: cree su contraseña'}</strong><br><small>${esc(u.email)}</small></p>
      <label>Contraseña<input type="password" id="clave1" required minlength="8" autocomplete="new-password"></label>
      <label>Repita la contraseña<input type="password" id="clave2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn btn-primario" type="submit">Guardar contraseña y entrar</button><p class="acceso-msj" id="accesoMsj" role="alert"></p>`;
    const m2 = $('#accesoMsj', fa);
    fa.addEventListener('submit', async (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      const p1 = $('#clave1').value, p2 = $('#clave2').value;
      if (p1.length < 8) { m2.textContent = 'Use al menos 8 caracteres.'; return; }
      if (p1 !== p2) { m2.textContent = 'Las contraseñas no coinciden.'; return; }
      try {
        await pedir('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: p1 }) }, ses.access_token);
        fa.reset(); await abrirSesion();
      } catch (err) { m2.textContent = err.message; }
    }, true);
  }
  const guardarSes = () => { try { sessionStorage.setItem(SES, JSON.stringify(ses)); } catch (e) {} };
  const vencido = 'El enlace venció o ya se usó. Pida uno nuevo a quien administra el panel.';
  const h = new URLSearchParams(location.hash.slice(1));
  // Enlace creado en Equipo → Invitar: #activar=invite:código o #activar=recovery:código
  const act = /^#activar=(invite|recovery):([\w-]+)$/.exec(location.hash);
  if (CONFIGURADO && act) {
    history.replaceState(null, '', location.pathname); // no dejar el código en la barra de direcciones
    msj.textContent = 'Abriendo su enlace…'; msj.classList.add('info');
    pedir('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: act[1], token_hash: act[2] }) }).then((s) => {
      ses = Object.assign({}, s, { expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (+s.expires_in || 3600) }); guardarSes();
      msj.textContent = ''; pantallaClave(act[1], s.user);
    }).catch(() => { olvidarSesion(); msj.classList.remove('info'); msj.textContent = vencido; });
  } else if (CONFIGURADO && (h.get('access_token') || h.get('error_code'))) {
    // Enlaces que envía Supabase por correo ("¿Olvidó su contraseña?"): vuelven con la sesión en el hash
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
    olvido.type = 'button'; olvido.className = 'olvido'; olvido.textContent = '¿Olvidó su contraseña?';
    fa.after(olvido);
    olvido.addEventListener('click', async () => {
      const correo = ($('#correo') || {}).value?.trim();
      if (!correo) { msj.textContent = 'Escriba su correo arriba y vuelva a pulsar "¿Olvidó su contraseña?".'; return; }
      try {
        await pedir('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', body: JSON.stringify({ email: correo }) });
        msj.classList.add('info'); msj.textContent = 'Si el correo pertenece a una cuenta, le llegará un enlace para crear una contraseña nueva.';
      } catch (err) { msj.classList.remove('info'); msj.textContent = 'No se pudo enviar el enlace: ' + err.message; }
    });
  }

  addEventListener('hashchange', () => { const m = location.hash.slice(1); if (yo && VISTAS[m] && m !== actual) ir(m); });

  let guardada = null; try { guardada = JSON.parse(sessionStorage.getItem(SES)); } catch (e) {}
  if (h.get('access_token') || act) { /* lo maneja el bloque anterior */ } else if (CONFIGURADO && guardada) { ses = guardada; abrirSesion().catch((err) => { olvidarSesion(); msj.textContent = err.message; }); }
})();
