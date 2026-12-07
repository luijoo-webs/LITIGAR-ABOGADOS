/* Panel administrativo de Litigar. Dos modos con la misma interfaz:
   - Conectado: sesión real de Supabase Auth; lee y escribe en Supabase y los permisos los impone RLS.
   - Demostración: datos ficticios en localStorage; nunca toca Supabase. */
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
  let modo = null, db = null, ses = null, yo = null; // modo: 'real' | 'demo'
  const guardar = () => { if (modo === 'demo') L.store.guardar(db); };

  // Permisos por rol (mismo criterio que las políticas RLS de la base de datos).
  const PERMISOS = {
    admin: ['resumen', 'solicitudes', 'casos', 'clientes', 'supervisar', 'finanzas', 'equipo', 'actividad', 'asignar', 'tomar', 'convertir', 'crear'],
    asistente: ['solicitudes', 'clientes', 'asignar', 'convertir'],
    abogado: ['solicitudes', 'casos', 'clientes', 'tomar', 'convertir'],
  };
  const inicio = () => (yo.rol === 'admin' ? 'resumen' : 'solicitudes');
  const saludo = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
  const primerNombre = (n) => String(n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
  const puede = (p) => PERMISOS[yo.rol].includes(p);
  const quien = (id) => (db.equipo.find((u) => u.id === id) || {}).nombre || 'Sin asignar';
  const abogados = () => db.equipo.filter((u) => u.rol === 'abogado' || u.rol === 'admin');
  // En modo conectado la actividad la escriben los triggers de la base de datos.
  const auditar = (accion, tabla = '') => { if (modo === 'demo') db.auditoria.unshift({ fecha: new Date().toISOString(), quien: yo.nombre, quienId: yo.id, accion, tabla }); };

  // Como en la base de datos: el abogado ve las suyas y las que siguen libres en la bandeja
  const misCitas = () => db.citas.filter((c) => yo.rol !== 'abogado' || c.asignado === yo.id || !c.asignado);
  const porTomar = () => db.citas.filter((c) => !c.asignado && ABIERTAS.includes(c.estado)).sort((a, b) => a.creada.localeCompare(b.creada));
  // El asistente no ve casos (en la base de datos RLS tampoco se los entrega)
  const misCasos = () => (puede('casos') ? db.casos.filter((c) => yo.rol !== 'abogado' || c.responsable === yo.id) : []);
  const clienteDe = (caso) => db.clientes.find((x) => x.id === caso.cliente) || {};
  const clientesVisibles = () => { const ids = yo.rol === 'abogado' ? new Set(misCasos().map((c) => c.cliente)) : null; return db.clientes.filter((c) => !ids || ids.has(c.id)); };
  const pendientes = (casos) => casos.filter((c) => c.estado !== 'cerrado').flatMap((c) => c.actividades.filter((a) => !a.hecha).map((a) => Object.assign({ caso: c }, a)));
  const servCita = (c) => (c.servicios && c.servicios.length ? c.servicios.join(', ') : (c.areas || []).map(areaNombre).join(', '));
  const nombreCita = (c) => `${c.nombre} ${c.apellido || ''}`.trim();

  /* ===== Utilidades de interfaz ===== */
  const SVG = {
    resumen: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    solicitudes: 'M3 13l2.5-7h13L21 13v6H3zM3 13h5l1.5 2h5L16 13h5',
    agenda: 'M4 5h16v15H4zM4 9.5h16M8.5 3v4M15.5 3v4',
    casos: 'M3 6.5h6.5l2 2H21V19H3zM3 10.5h18',
    clientes: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.8 2.6 3 5.2',
    supervisar: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    finanzas: 'M3 6h18v13H3zM3 10h18M7 15h4',
    equipo: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.6-4 3.6-6.5 7.5-6.5s6.9 2.5 7.5 6.5',
    actividad: 'M3 12h4l3-7 4 14 3-7h4',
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
  const kpi = (t, v, sub, tono) => `<div class="kpi${tono ? ' t-' + tono : ''}"><span class="kpi-t">${t}</span><span class="kpi-v">${v}</span>${sub ? `<span class="kpi-s">${sub}</span>` : ''}</div>`;
  const chipCita = (e) => `<span class="chip cita-${e}">${ESTADOS_CITA[e] || esc(e)}</span>`;
  const chipCaso = (e) => `<span class="chip caso-${e}">${ESTADOS_CASO[e] || esc(e)}</span>`;
  const vacio = (t) => `<p class="vacio">${t}</p>`;
  const opciones = (obj, sel) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const opcPersonas = (lista, sel, nada = 'Sin asignar') => `<option value="">${nada}</option>` + lista.map((u) => `<option value="${esc(u.id)}" ${u.id === sel ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('');
  // Barras horizontales: [[etiqueta, valor, texto opcional]]
  const hbarras = (filas) => { const max = Math.max(1, ...filas.map((f) => f[1])); return filas.length ? `<div class="hbarras">${filas.map(([t, n, txt]) =>
    `<div class="hb"><span class="hb-t">${esc(t)}</span><span class="hb-b"><i style="width:${(n / max) * 100}%"></i></span><span class="hb-n">${txt ?? n}</span></div>`).join('')}</div>` : vacio('Sin datos en el periodo.'); };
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

  // Frase legible para cada registro de auditoría (lo escriben triggers; aquí solo se interpreta).
  const TABLAS = { citas: 'la solicitud', casos: 'el caso', clientes: 'el cliente', finanzas: 'el movimiento', perfiles: 'el perfil de', solicitudes: 'la solicitud',
    especialidades: 'el área', articulos: 'el artículo', contenido_sitio: 'el contenido', preguntas_frecuentes: 'la pregunta frecuente', documentos: 'el documento', reglas_clasificacion: 'las reglas' };
  const etq = (e) => ESTADOS_CITA[e] || ESTADOS_CASO[e] || e;
  function frase(a) {
    const t = TABLAS[a.tabla] || a.tabla, ref = a.cod || a.cod0 || a.con || a.con0 || a.nom || a.nom0 || '';
    if (a.accion === 'INSERT') return a.tabla === 'citas' && !a.actor_id ? `Llegó una solicitud del sitio · ${ref}` : `Registró ${t} ${ref}`;
    if (a.accion === 'DELETE') return `Eliminó ${t} ${ref}`;
    if (a.est && a.est0 && a.est !== a.est0) return `Cambió ${t} ${ref}: ${etq(a.est0)} → ${etq(a.est)}`;
    return `Actualizó ${t} ${ref}`;
  }

  // Trae lo que RLS deja ver a este usuario y lo deja con la misma forma que los datos de demostración.
  async function cargar() {
    const admin = yo.rol === 'admin';
    const rutas = ['perfiles?select=id,nombre,correo,rol&rol=not.is.null&activo=is.true', 'perfil_especialidades?select=*',
      'clientes?select=*&order=creado.desc', 'casos?select=*&order=abierto.desc', 'actividades_caso?select=*&order=fecha',
      'movimientos_caso?select=*&order=creado', 'citas?select=*&order=creada.desc'];
    if (admin) rutas.push('finanzas?select=*&order=fecha.desc,creado.desc',
      'auditoria?select=fecha,tabla,accion,actor_id,cod:despues->>codigo,cod0:antes->>codigo,est:despues->>estado,est0:antes->>estado,con:despues->>concepto,con0:antes->>concepto,nom:despues->>nombre,nom0:antes->>nombre&order=fecha.desc&limit=300');
    let sinFinanzas = false;
    // Si la tabla de finanzas aún no existe (migración sin aplicar) el resto del panel sigue funcionando.
    const [perf, pesp, clis, casos, acts, movs, citas, fin = [], aud = []] = await Promise.all(rutas.map((r) =>
      api(r).catch((e) => { if (r.startsWith('finanzas')) { sinFinanzas = true; return []; } if (r.startsWith('auditoria')) return []; throw e; })));
    const equipo = perf.map((p) => ({ id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol,
      areas: pesp.filter((x) => x.perfil_id === p.id).map((x) => x.especialidad_id) }));
    const nombre = (id) => !id ? 'Sitio web' : (equipo.find((u) => u.id === id) || {}).nombre || 'Usuario inactivo';
    const codCli = Object.fromEntries(clis.map((c) => [c.id, c.codigo]));
    const codCaso = Object.fromEntries(casos.map((c) => [c.id, c.codigo]));
    db = {
      equipo, sinFinanzas,
      clientes: clis.map((c) => ({ id: c.codigo, uuid: c.id, nombre: c.nombre, tipo: c.tipo, documento: c.documento || '', telefono: c.telefono || '',
        correo: c.correo || '', ciudad: c.ciudad || '', desde: c.creado, observaciones: c.observaciones || '' })),
      casos: casos.map((c) => ({ id: c.codigo, uuid: c.id, cliente: codCli[c.cliente_id], responsable: c.responsable_id, area: c.especialidad_id,
        titulo: c.titulo, estado: c.estado, abierto: c.abierto, cerrado: c.cerrado,
        actividades: acts.filter((a) => a.caso_id === c.id).map((a) => ({ uuid: a.id, fecha: a.fecha, texto: a.texto, hecha: a.hecha })),
        movimientos: movs.filter((m) => m.caso_id === c.id).map((m) => ({ fecha: m.creado, texto: m.texto })) })),
      citas: citas.map((c) => Object.assign({}, c, { id: c.codigo, uuid: c.id, asignado: c.asignado_a,
        caso: c.caso_id ? codCaso[c.caso_id] || 'abierto' : null })),
      finanzas: fin.map((f) => ({ id: f.id, uuid: f.id, tipo: f.tipo, caso: codCaso[f.caso_id] || null, concepto: f.concepto, valor: +f.valor,
        fecha: f.fecha, vence: f.vence, medio: f.medio, referencia: f.referencia, creado: f.creado })),
      auditoria: aud.map((a) => ({ fecha: a.fecha, quien: nombre(a.actor_id), quienId: a.actor_id, tabla: a.tabla, accion: frase(a) })),
    };
  }

  // Ejecuta un cambio en el modo activo, recarga si es real y vuelve a pintar.
  async function hacer(ok, demo, real, despues) {
    let r;
    if (modo === 'real') {
      try { r = await real(); } catch (e) { toast('No se guardó: ' + e.message); if (despues) despues(); return; }
      try { await cargar(); } catch (e) { toast('Guardado, pero no se pudo recargar: ' + e.message); return; }
    } else { r = demo(); guardar(); }
    enFicha = false; nav(); pintarVista(); toast(typeof ok === 'function' ? ok(r) : ok); if (despues) despues(r);
  }

  /* ===== Navegación ===== */
  const MODULOS = [
    ['solicitudes', 'Solicitudes', 'dia', 'Lo que llega desde el sitio: tome una, confirme la cita y abra el caso'],
    ['casos', 'Casos', 'dia', 'Expedientes en curso, sus actividades y su responsable'],
    ['clientes', 'Clientes', 'dia', 'Personas y empresas que representa la firma'],
    ['resumen', 'Resumen', 'adm', 'Cómo va la firma en el periodo'],
    ['finanzas', 'Finanzas', 'adm', 'Honorarios, pagos recibidos, gastos y lo que falta por cobrar'],
    ['supervisar', 'Supervisar', 'adm', 'Qué tiene cada integrante y qué falta por asignar'],
    ['equipo', 'Equipo', 'adm', 'Personas con acceso al panel'], ['actividad', 'Actividad', 'adm', 'Todo lo que se hace en el panel, por día'],
  ];
  const GRUPOS = { dia: 'Día a día', adm: 'Administración' };
  let actual = 'solicitudes';

  function nav() {
    const cuentas = { solicitudes: porTomar().length + misCitas().filter((c) => c.asignado === yo.id && ABIERTAS.includes(c.estado)).length,
      casos: pendientes(misCasos()).filter((a) => a.fecha < dia()).length };
    const visibles = MODULOS.filter(([k]) => puede(k));
    $('#nav').innerHTML = Object.entries(GRUPOS).map(([g, gt]) => { const ms = visibles.filter((m) => m[2] === g); return ms.length ? `<p class="nav-grupo">${gt}</p>` +
      ms.map(([k, t]) => `<button data-mod="${k}" ${k === actual ? 'aria-current="page"' : ''}>${ico(k)}<span>${t}</span>${cuentas[k] ? `<span class="cuenta${k === 'casos' ? ' roja' : ''}" title="${k === 'casos' ? 'Actividades vencidas' : 'Solicitudes por atender'}">${cuentas[k]}</span>` : ''}</button>`).join('') : ''; }).join('')
      + (puede('finanzas') && !db.sinFinanzas ? `<button class="nav-accion" data-accion="pago">${ico('mas')}<span>Registrar pago</span></button>` : '');
  }
  function pintarVista() { VISTAS[actual]($('#vista')); }
  function ir(mod) {
    if (!VISTAS[mod] || !puede(mod)) mod = inicio();
    actual = mod; nav();
    const m = MODULOS.find((x) => x[0] === mod);
    $('#titulo').textContent = m[1]; $('#bajada').textContent = m[3];
    $('#eyebrow').textContent = mod === inicio() ? `${saludo()}, ${primerNombre(yo.nombre)}` : GRUPOS[m[2]];
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null;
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
    const v = $('#vista'); v.onclick = null; v.onchange = null; v.oninput = null;
    const m = MODULOS.find((x) => x[0] === actual);
    $('#titulo').textContent = m[1]; $('#bajada').textContent = m[3];
    v.innerHTML = `<div class="ficha"><button type="button" class="volver" id="volver">${ico('volver')}Volver a ${m[1].toLowerCase()}</button>${html}</div>`;
    $('#volver').onclick = cerrar; enFicha = true; scrollTo(0, 0);
  }
  function cerrar() { if (!enFicha) return; enFicha = false; ir(actual); }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!bres.hidden) cerrarBusqueda(); else cerrar(); } });
  // Cualquier elemento con data-abrir="tipo:id" abre su ficha (salvo enlaces y controles dentro de la fila)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-abrir]'); if (!a || e.target.closest('a[href], input, select, textarea, label.check')) return;
    const [t, id] = a.dataset.abrir.split(':'); ({ cita: detalleCita, caso: detalleCaso, cliente: detalleCliente })[t](id);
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

  // Columnas por día (o por semana / mes si el periodo es largo)
  function columnas(fechas) {
    const paso = periodo <= 31 ? 1 : periodo <= 120 ? 7 : 30, n = Math.ceil(periodo / paso);
    const cols = Array.from({ length: n }, (_, i) => ({ desde: Date.now() - (n - i) * paso * 864e5, n: 0 }));
    fechas.forEach((f) => { const i = Math.floor((fecha(f) - (Date.now() - n * paso * 864e5)) / (paso * 864e5)); if (i >= 0 && i < n) cols[i].n++; });
    const max = Math.max(1, ...cols.map((c) => c.n));
    const et = (c) => new Date(c.desde + paso * 864e5 - 1).toLocaleDateString('es-CO', paso === 30 ? { month: 'short' } : { day: 'numeric', month: 'short' });
    const cada = Math.ceil(n / 7);
    return `<div class="columnas" style="--n:${n}">${cols.map((c, i) => `<div class="col" title="${et(c)}: ${c.n}"><i style="height:${(c.n / max) * 100}%"></i>${(n - 1 - i) % cada === 0 ? `<span>${et(c)}</span>` : ''}</div>`).join('')}</div>`;
  }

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

  VISTAS.resumen = (v) => {
    const citas = misCitas(), casos = misCasos(), admin = yo.rol === 'admin', equipoVe = yo.rol !== 'abogado';
    const recibidas = citas.filter((c) => enPeriodo(c.creada));
    const porConfirmar = citas.filter((c) => ABIERTAS.includes(c.estado));
    const sinAsignar = citas.filter((c) => !c.asignado && ABIERTAS.includes(c.estado));
    const activos = casos.filter((c) => c.estado !== 'cerrado');
    const pend = pendientes(casos), vencidas = pend.filter((a) => a.fecha < dia());
    const fin = admin ? db.finanzas.filter((f) => enPeriodo(f.fecha)) : [];
    const recaudo = fin.filter((f) => f.tipo === 'pago').reduce((s, f) => s + f.valor, 0);
    const cart = admin ? cartera() : [], porCobrar = cart.reduce((s, x) => s + Math.max(0, x.saldo), 0);
    const atendidas = recibidas.filter((c) => ['confirmada', 'atendida'].includes(c.estado)).length;

    // Lo urgente: solicitudes sin respuesta hace más de 48 h, actividades vencidas y cartera vencida.
    const urg = [
      ...porConfirmar.filter((c) => Date.now() - fecha(c.creada) > 1728e5).map((c) => [c.creada, `<strong>${esc(nombreCita(c))}</strong> espera respuesta ${hace(c.creada)}`, `Solicitud ${esc(c.id)} · ${esc(quien(c.asignado))}`, `cita:${esc(c.id)}`]),
      ...vencidas.map((a) => [a.fecha, `<strong>${esc(a.texto)}</strong> venció el ${fd(a.fecha)}`, `Caso ${esc(a.caso.id)} · ${esc(quien(a.caso.responsable))}`, `caso:${esc(a.caso.id)}`]),
      ...cart.filter((x) => x.vencido).map((x) => [x.vence, `<strong>${cop(x.saldo)}</strong> por cobrar, vencido el ${fd(x.vence)}`, `Caso ${esc(x.caso.id)} · ${esc(clienteDe(x.caso).nombre || '')}`, `caso:${esc(x.caso.id)}`]),
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));

    const porArea = {}; recibidas.forEach((c) => (c.areas && c.areas.length ? c.areas : ['']).forEach((a) => (porArea[a] = (porArea[a] || 0) + 1)));
    const filasArea = Object.entries(porArea).sort((a, b) => b[1] - a[1]).map(([a, n]) => [a ? areaCorta(a) : 'Sin área indicada', n]);
    const proximos = [
      ...pend.filter((a) => a.fecha >= dia() && a.fecha <= dia(7)).map((a) => [a.fecha, esc(a.texto), a.caso.id, `caso:${esc(a.caso.id)}`]),
      ...citas.filter((c) => c.estado === 'confirmada' && c.fecha_confirmada && c.fecha_confirmada.slice(0, 10) >= dia() && c.fecha_confirmada.slice(0, 10) <= dia(7))
        .map((c) => [c.fecha_confirmada, `Cita con ${esc(nombreCita(c))} · ${hora(c.fecha_confirmada)}`, c.id, `cita:${esc(c.id)}`]),
    ].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 7);

    v.innerHTML = `<div class="barra-vista">${selPeriodo()}<span class="nota-vista">${yo.rol === 'abogado' ? 'Solo sus solicitudes y casos asignados.' : `Actualizado a las ${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`}</span></div>
      <div class="kpis">
        ${kpi('Solicitudes recibidas', recibidas.length, `${atendidas} confirmadas o atendidas`)}
        ${kpi('Por confirmar', porConfirmar.length, equipoVe ? `${sinAsignar.length} sin asignar` : 'asignadas a usted', porConfirmar.length ? 'aviso' : '')}
        ${puede('casos') ? kpi('Casos activos', activos.length, `${casos.filter((c) => enPeriodo(c.abierto)).length} abiertos en el periodo`) : ''}
        ${puede('casos') ? kpi('Actividades vencidas', vencidas.length, `${pend.filter((a) => a.fecha >= dia() && a.fecha <= dia(7)).length} en los próximos 7 días`, vencidas.length ? 'alerta' : '') : ''}
        ${admin && !db.sinFinanzas ? kpi('Recaudado', cop(recaudo), `${plural(fin.filter((f) => f.tipo === 'pago').length, 'pago')} en el periodo`) + kpi('Por cobrar', cop(porCobrar), `${plural(cart.filter((x) => x.vencido).length, 'caso')} con saldo vencido`, cart.some((x) => x.vencido) ? 'alerta' : '') : ''}
      </div>
      <div class="rejilla">
        <section class="tarjeta"><header><h2>Requiere atención</h2><span class="nota-vista">${urg.length ? plural(urg.length, 'pendiente') : 'Nada pendiente'}</span></header>
          ${urg.length ? `<ul class="lista">${urg.slice(0, 8).map(([, t, s, ab]) => `<li data-abrir="${ab}" tabindex="0"><span>${t}<small>${s}</small></span></li>`).join('')}</ul>` : vacio('Todo al día: no hay solicitudes demoradas ni actividades vencidas.')}</section>
        <section class="tarjeta"><header><h2>Próximos 7 días</h2><button class="enlace" data-ir="casos">Ver casos</button></header>
          ${proximos.length ? `<ul class="lista">${proximos.map(([f, t, s, ab]) => `<li data-abrir="${ab}" tabindex="0"><time>${fecha(f).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' })}</time><span>${t}<small class="cod">${esc(s)}</small></span></li>`).join('')}</ul>` : vacio('Sin citas ni actividades programadas.')}</section>
        <section class="tarjeta"><header><h2>Solicitudes recibidas</h2><span class="nota-vista">${plural(recibidas.length, 'solicitud', 'solicitudes')}</span></header>${columnas(recibidas.map((c) => c.creada))}</section>
        <section class="tarjeta"><header><h2>Por área</h2></header>${hbarras(filasArea)}</section>
      </div>
      ${equipoVe ? `<section class="tarjeta" style="margin-top:18px"><header><h2>Por integrante</h2>${puede('supervisar') ? '<button class="enlace" data-ir="supervisar">Supervisar</button>' : ''}</header>
        <div class="tabla-envoltura plana"><table><thead><tr><th>Integrante</th><th class="num">Solicitudes</th><th class="num">Por confirmar</th>${puede('casos') ? '<th class="num">Casos activos</th><th class="num">Vencidas</th>' : ''}${admin && !db.sinFinanzas ? '<th class="num">Recaudado</th>' : ''}</tr></thead><tbody>
        ${abogados().map((u) => { const cu = db.citas.filter((c) => c.asignado === u.id), ca = db.casos.filter((c) => c.responsable === u.id && c.estado !== 'cerrado');
          const rec = db.finanzas.filter((f) => f.tipo === 'pago' && enPeriodo(f.fecha) && (db.casos.find((c) => c.id === f.caso) || {}).responsable === u.id).reduce((s, f) => s + f.valor, 0);
          return `<tr class="fija"><td><span class="persona-linea"><span class="avatar mini">${iniciales(u.nombre)}</span>${esc(u.nombre)}</span></td><td class="num">${cu.filter((c) => enPeriodo(c.creada)).length}</td><td class="num">${cu.filter((c) => ABIERTAS.includes(c.estado)).length}</td>
          ${puede('casos') ? `<td class="num">${ca.length}</td><td class="num">${pendientes(ca).filter((a) => a.fecha < dia()).length}</td>` : ''}${admin && !db.sinFinanzas ? `<td class="num">${cop(rec)}</td>` : ''}</tr>`; }).join('')}
        </tbody></table></div></section>` : ''}`;
    alCambiarPeriodo(v);
    v.onclick = (e) => { const b = e.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); };
  };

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
    v.innerHTML = `<div class="seg-barra"><div class="segmento" role="tablist" aria-label="Vista de solicitudes">${[['bandeja', 'Bandeja'], ['todas', 'Buscar en todas']].map(([k, t]) =>
      `<button type="button" role="tab" data-modo="${k}" aria-selected="${modoSol === k}" aria-pressed="${modoSol === k}">${t}</button>`).join('')}</div></div><div id="solZona"></div>`;
    v.onclick = (e) => {
      const b = e.target.closest('[data-modo]'); if (b) { modoSol = b.dataset.modo; pintarVista(); return; }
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
  const fCaso = { q: '', quien: '', area: '', vista: 'lista' };
  function marcarHecha(caso, a, despues) {
    hacer('Actividad cumplida', () => { a.hecha = true; caso.movimientos.push({ fecha: new Date().toISOString(), texto: `Actividad cumplida: ${a.texto}` }); auditar(`Cumplió una actividad del caso ${caso.id}`, 'casos'); },
      async () => { await editar('actividades_caso', a.uuid, { hecha: true }); await crear('movimientos_caso', { caso_id: caso.uuid, texto: `Actividad cumplida: ${a.texto}` }); }, despues);
  }
  const refAct = (caso, a) => `${esc(caso.id)}|${esc(a.uuid || a.texto)}|${a.fecha}`;
  const buscarAct = (ref) => { const [cid, r, f] = ref.split('|'), caso = db.casos.find((k) => k.id === cid); return [caso, caso && caso.actividades.find((x) => (x.uuid || x.texto) === r && x.fecha === f)]; };

  VISTAS.casos = (v) => {
    const admin = yo.rol === 'admin', casos = misCasos(), activos = casos.filter((c) => c.estado !== 'cerrado');
    const pend = pendientes(casos).sort((a, b) => a.fecha.localeCompare(b.fecha)), vencidas = pend.filter((a) => a.fecha < dia()), semana = pend.filter((a) => a.fecha >= dia() && a.fecha <= dia(7));
    const filaAct = (a) => `<li class="${a.fecha < dia() ? 'vencida' : ''}"><label class="check" title="Marcar como hecha"><input type="checkbox" data-hecha="${refAct(a.caso, a)}"><span class="sr">Marcar como hecha</span></label>
      <span data-abrir="caso:${esc(a.caso.id)}" tabindex="0"><strong>${esc(a.texto)}</strong><small>${esc(a.caso.titulo)}${admin ? ' · ' + esc(quien(a.caso.responsable)) : ''}</small></span>
      <time>${a.fecha < dia() ? 'Venció ' + fd(a.fecha) : a.fecha === dia() ? 'Hoy' : a.fecha === dia(1) ? 'Mañana' : fdia(a.fecha)}</time></li>`;
    const lista = [...vencidas, ...semana];
    v.innerHTML = `<div class="stats">${stat(activos.length, 'Casos activos', 'casos')}${stat(vencidas.length, 'Actividades vencidas', 'alerta', vencidas.length ? 'alerta' : '')}${stat(semana.length, 'Para esta semana', 'agenda')}${stat(casos.filter((c) => c.estado === 'en_espera').length, 'En espera', 'reloj')}</div>
      <section class="bloque"><div class="bloque-cab"><h2>Qué hay que hacer</h2><span class="nota-vista">Vencidas y próximos 7 días · marque la casilla cuando lo haga</span></div>
        ${lista.length ? `<ul class="tareas">${lista.map(filaAct).join('')}</ul>` : '<div class="vacio-caja">Nada pendiente esta semana. Las actividades se agregan desde cada caso.</div>'}</section>
      <section class="bloque"><div class="bloque-cab"><h2>${admin ? 'Todos los casos' : 'Mis casos'}</h2>${puede('crear') ? `<button class="btn btn-primario" id="kNuevo">${ico('mas')}Nuevo caso</button>` : ''}</div>
      <div class="herramientas">
        <span class="campo-buscar">${ico('buscar')}<input type="search" id="kq" placeholder="Título, código o cliente" value="${esc(fCaso.q)}" aria-label="Buscar caso"></span>
        ${admin ? `<select id="kQuien" aria-label="Responsable"><option value="">Todos los responsables</option><option value="-">Sin responsable</option>${abogados().map((u) => `<option value="${esc(u.id)}">${esc(u.nombre)}</option>`).join('')}</select>` : ''}
        <div class="segmento" role="group" aria-label="Vista"><button type="button" data-vista="lista" aria-pressed="${fCaso.vista === 'lista'}">Lista</button><button type="button" data-vista="tablero" aria-pressed="${fCaso.vista === 'tablero'}">Tablero</button></div></div>
      <div id="kCuerpo"></div></section>`;
    if (admin) $('#kQuien').value = fCaso.quien;
    const pintar = () => {
      const q = fCaso.q.toLowerCase();
      const cs = casos.filter((c) => (!fCaso.quien || (fCaso.quien === '-' ? !c.responsable : c.responsable === fCaso.quien))
        && (!q || [c.titulo, c.id, clienteDe(c).nombre].some((x) => String(x || '').toLowerCase().includes(q))));
      const prox = (c) => c.actividades.filter((a) => !a.hecha).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
      const tarjeta = (c) => { const p = prox(c); return `<article class="caso" data-abrir="caso:${esc(c.id)}" tabindex="0"><span class="cod">${esc(c.id)}</span><strong>${esc(c.titulo)}</strong>
        <span class="sub-linea">${esc(clienteDe(c).nombre || '')} · ${esc(areaCorta(c.area))}</span>
        ${p && c.estado !== 'cerrado' ? `<span class="prox${p.fecha < dia() ? ' vencida' : ''}">${p.fecha < dia() ? 'Vencida' : 'Próxima'}: ${fd(p.fecha)}</span>` : ''}
        <div class="meta"><span class="persona-linea"><span class="avatar mini">${c.responsable ? iniciales(quien(c.responsable)) : '–'}</span>${c.responsable ? esc(quien(c.responsable)) : '<span class="tenue">Sin responsable</span>'}</span></div></article>`; };
      $('#kCuerpo').innerHTML = !cs.length ? '<div class="vacio-caja">Sin casos con estos filtros.</div>' : fCaso.vista === 'tablero'
        ? `<div class="tablero">${Object.entries(ESTADOS_CASO).map(([k, t]) => { const l = cs.filter((c) => c.estado === k); return `<div class="columna"><h3>${t}<span>${l.length}</span></h3>${l.map(tarjeta).join('') || '<p class="vacio">Sin casos</p>'}</div>`; }).join('')}</div>`
        : `<div class="tabla-envoltura"><table><thead><tr><th>Caso</th><th class="ocultar-movil">Cliente</th>${admin ? '<th>Responsable</th>' : ''}<th>Estado</th><th class="ocultar-movil">Próxima actividad</th></tr></thead><tbody>
          ${cs.map((c) => { const p = prox(c); return `<tr data-abrir="caso:${esc(c.id)}" tabindex="0"><td><span class="nombre">${esc(c.titulo)}</span><span class="sub-linea"><span class="cod">${esc(c.id)}</span> · ${esc(areaCorta(c.area))}</span></td><td class="ocultar-movil">${esc(clienteDe(c).nombre || '')}</td>
          ${admin ? `<td>${c.responsable ? esc(quien(c.responsable)) : '<span class="tenue">Sin responsable</span>'}</td>` : ''}<td>${chipCaso(c.estado)}</td>
          <td class="ocultar-movil">${p && c.estado !== 'cerrado' ? `<span class="${p.fecha < dia() ? 'rojo' : ''}">${fd(p.fecha)}</span> · ${esc(p.texto)}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
    };
    $('#kq').addEventListener('input', (e) => { fCaso.q = e.target.value; pintar(); });
    const kq = $('#kQuien'); if (kq) kq.addEventListener('change', (e) => { fCaso.quien = e.target.value; pintar(); });
    v.onclick = (e) => {
      const b = e.target.closest('[data-vista]'); if (b) { fCaso.vista = b.dataset.vista; $$('[data-vista]', v).forEach((x) => x.setAttribute('aria-pressed', x === b)); pintar(); }
      if (e.target.closest('#kNuevo')) nuevoCaso();
    };
    v.onchange = (e) => { const ch = e.target.closest('[data-hecha]'); if (!ch) return; const [caso, a] = buscarAct(ch.dataset.hecha); if (!a) return; ch.disabled = true; marcarHecha(caso, a); };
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
    const acts = [...c.actividades].sort((a, b) => Number(a.hecha) - Number(b.hecha) || a.fecha.localeCompare(b.fecha));
    const sigEstado = { activo: 'en_tramite', en_tramite: 'en_espera', en_espera: 'activo' }[c.estado];
    abrir(`<section class="hero hero-caso">
        <div class="hero-top"><p class="hero-eyebrow">${esc(c.id)} · ${esc(areaNombre(c.area))} · abierto el ${fd(c.abierto)}</p>${chipCaso(c.estado)}</div>
        <h2>${esc(c.titulo)}</h2>
        <p class="hero-meta">Cliente: ${cli.id ? `<button class="enlace-claro" data-abrir="cliente:${esc(cli.id)}">${esc(cli.nombre)}</button>` : '—'} · ${c.responsable ? `A cargo de ${c.responsable === yo.id ? 'usted' : esc(quien(c.responsable))}` : 'Sin responsable'}</p>
        <div class="hero-acciones">${c.estado === 'cerrado' ? B('data-acc="reabrir"', 'Reabrir caso', 'btn-blanco')
          : B('data-acc="actividad"', ico('mas') + 'Agregar actividad') + (admin && !db.sinFinanzas ? B('data-acc="pago"', ico('dinero') + 'Registrar pago', 'btn-blanco') : '')
            + B(`data-acc="estado" data-estado="${sigEstado}"`, `Pasar a ${ESTADOS_CASO[sigEstado].toLowerCase()}`, 'btn-blanco') + B('data-acc="cerrar"', 'Cerrar caso', 'btn-fantasma')}</div></section>
      <div class="ficha-cuerpo"><div class="ficha-principal">
        <h3 class="sub-titulo">Actividades</h3>
        ${acts.length ? `<ul class="tareas">${acts.map((a) => `<li class="${a.hecha ? 'hecha' : a.fecha < dia() ? 'vencida' : ''}">${a.hecha ? `<span class="hecha-ico">${ico('check')}</span>` : `<label class="check" title="Marcar como hecha"><input type="checkbox" data-hecha="${refAct(c, a)}"><span class="sr">Marcar como hecha</span></label>`}
          <span><strong>${esc(a.texto)}</strong></span><time>${a.hecha ? 'Hecha' : a.fecha < dia() ? 'Venció ' + fd(a.fecha) : fd(a.fecha)}</time></li>`).join('')}</ul>` : '<div class="vacio-caja">Sin actividades. Use "Agregar actividad" para programar audiencias, términos o tareas.</div>'}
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
      const a = e.target.closest('[data-acc]'); if (!a) return;
      const acc = a.dataset.acc;
      if (acc === 'actividad') dialogo(esc(c.id), 'Agregar actividad', `<label class="campo">¿Qué hay que hacer?<input name="t" required maxlength="200" placeholder="Ej.: Audiencia inicial, radicar memorial"></label>
        <label class="campo">¿Para cuándo?<input type="date" name="f" required value="${dia(1)}"></label>`, 'Agregar', (d) => {
        const tx = $('[name=t]', d).value.trim(), f = $('[name=f]', d).value;
        hacer('Actividad agregada', () => { c.actividades.push({ fecha: f, texto: tx, hecha: false }); c.movimientos.push({ fecha: new Date().toISOString(), texto: `Actividad programada: ${tx}` }); auditar(`Programó una actividad en el caso ${c.id}`, 'casos'); },
          async () => { await crear('actividades_caso', { caso_id: c.uuid, fecha: f, texto: tx }); await crear('movimientos_caso', { caso_id: c.uuid, texto: `Actividad programada: ${tx}` }); }, tras);
      });
      if (acc === 'pago' || acc === 'honorario') formFinanzas(acc, c.id, tras);
      if (acc === 'estado') estado(a.dataset.estado);
      if (acc === 'reabrir') estado('activo');
      if (acc === 'cerrar') dialogo(esc(c.id), '¿Cerrar el caso?', '<p class="explica">Sale de la lista de casos activos. Se puede reabrir después.</p>', 'Cerrar caso', () => estado('cerrado'));
    };
    v.onchange = (e) => {
      if (e.target.id === 'cEstado') return estado(e.target.value);
      if (e.target.id === 'cResp') { const n = e.target.value || null; return hacer('Responsable actualizado', () => { c.responsable = n; c.movimientos.push({ fecha: new Date().toISOString(), texto: `Responsable: ${quien(n)}` }); auditar(`Asignó el caso ${c.id} a ${quien(n)}`, 'casos'); },
        () => editar('casos', c.uuid, { responsable_id: n }), tras); }
      const ch = e.target.closest('[data-hecha]'); if (ch) { const [caso, a] = buscarAct(ch.dataset.hecha); if (a) { ch.disabled = true; marcarHecha(caso, a, tras); } }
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

  // Supervisar: carga de cada integrante y lo que falta asignar
  VISTAS.supervisar = (v) => {
    const sinCita = db.citas.filter((c) => !c.asignado && ABIERTAS.includes(c.estado));
    const sinCaso = db.casos.filter((c) => !c.responsable && c.estado !== 'cerrado');
    const vencidasTot = pendientes(db.casos).filter((a) => a.fecha < dia()).length;
    const datos = db.equipo.map((u) => {
      const cit = db.citas.filter((c) => c.asignado === u.id), cas = db.casos.filter((c) => c.responsable === u.id), act = cas.filter((c) => c.estado !== 'cerrado'), p = pendientes(act);
      const ult = [...cas.flatMap((c) => c.movimientos.map((m) => m.fecha)), ...db.auditoria.filter((a) => a.quienId === u.id).map((a) => a.fecha)].sort().pop();
      return { u, porConf: cit.filter((c) => ABIERTAS.includes(c.estado)).length, act, venc: p.filter((a) => a.fecha < dia()).length, semana: p.filter((a) => a.fecha >= dia() && a.fecha <= dia(7)).length,
        cerr: cas.filter((c) => c.cerrado && enPeriodo(c.cerrado)).length, ult };
    });
    const maxCarga = Math.max(1, ...datos.map((d) => d.act.length + d.porConf));
    v.innerHTML = `<div class="kpis">${kpi('Integrantes activos', db.equipo.length)}${kpi('Solicitudes sin asignar', sinCita.length, 'por confirmar o reprogramar', sinCita.length ? 'aviso' : '')}
      ${kpi('Casos sin responsable', sinCaso.length, 'activos', sinCaso.length ? 'aviso' : '')}${kpi('Actividades vencidas', vencidasTot, 'en todo el equipo', vencidasTot ? 'alerta' : '')}</div>
      ${sinCita.length || sinCaso.length ? `<section class="tarjeta"><header><h2>Pendiente de asignar</h2><span class="nota-vista">Elija a quién le corresponde</span></header><div class="tabla-envoltura plana"><table><tbody>
        ${sinCita.map((c) => `<tr class="fija"><td class="estrecha"><span class="chip">Solicitud</span></td><td><button class="enlace" data-abrir="cita:${esc(c.id)}">${esc(nombreCita(c))}</button><span class="sub-linea">${esc(servCita(c)) || TIPO_CITA[c.tipo || 'cita']} · ${hace(c.creada)}</span></td>
          <td class="derecha"><select data-asig-cita="${esc(c.id)}" aria-label="Asignar solicitud de ${esc(nombreCita(c))}">${opcPersonas(abogados(), '', 'Asignar a…')}</select></td></tr>`).join('')}
        ${sinCaso.map((c) => `<tr class="fija"><td class="estrecha"><span class="chip">Caso</span></td><td><button class="enlace" data-abrir="caso:${esc(c.id)}">${esc(c.titulo)}</button><span class="sub-linea">${esc(c.id)} · ${esc(areaCorta(c.area))}</span></td>
          <td class="derecha"><select data-asig-caso="${esc(c.id)}" aria-label="Asignar responsable del caso ${esc(c.id)}">${opcPersonas(abogados(), '', 'Asignar a…')}</select></td></tr>`).join('')}
        </tbody></table></div></section>` : ''}
      <div class="barra-vista" style="margin-top:22px">${selPeriodo()}<span class="nota-vista">El periodo aplica a "Cerrados".</span></div>
      <div class="supervisar">${datos.map((d) => `<article class="sup">
        <header><span class="avatar">${iniciales(d.u.nombre)}</span><div><h3>${esc(d.u.nombre)}</h3><span>${ROLES[d.u.rol]}${d.u.areas.length ? ' · ' + d.u.areas.map(areaCorta).map(esc).join(', ') : ''}</span></div></header>
        <div class="sup-carga" title="Carga: casos activos y solicitudes por confirmar"><i style="width:${((d.act.length + d.porConf) / maxCarga) * 100}%"></i></div>
        <dl><div><dt>Por confirmar</dt><dd>${d.porConf}</dd></div><div><dt>Casos activos</dt><dd>${d.act.length}</dd></div><div class="${d.venc ? 'rojo' : ''}"><dt>Vencidas</dt><dd>${d.venc}</dd></div><div><dt>Esta semana</dt><dd>${d.semana}</dd></div><div><dt>Cerrados</dt><dd>${d.cerr}</dd></div></dl>
        ${d.act.length ? `<div class="sup-casos">${d.act.slice(0, 6).map((c) => `<button class="mini-caso caso-${c.estado}" data-abrir="caso:${esc(c.id)}" title="${esc(c.titulo)}">${esc(c.id.replace(/^CAS-\d{4}-/, ''))}</button>`).join('')}${d.act.length > 6 ? `<span class="tenue">+${d.act.length - 6}</span>` : ''}</div>` : ''}
        <footer>${d.ult ? `Último movimiento ${hace(d.ult)}` : 'Sin movimientos registrados'}</footer></article>`).join('')}</div>`;
    alCambiarPeriodo(v);
    const periodoCambia = v.onchange;
    v.onchange = (e) => {
      const sc = e.target.closest('[data-asig-cita]'), sk = e.target.closest('[data-asig-caso]');
      if (!sc && !sk) return periodoCambia(e);
      const u = e.target.value; if (!u) return; e.target.disabled = true;
      if (sc) { const c = db.citas.find((x) => x.id === sc.dataset.asigCita);
        hacer(`Solicitud asignada a ${quien(u)}`, () => { c.asignado = u; auditar(`Asignó la solicitud ${c.id} a ${quien(u)}`, 'citas'); }, () => editar('citas', c.uuid, { asignado_a: u })); }
      else { const c = db.casos.find((x) => x.id === sk.dataset.asigCaso);
        hacer(`Caso asignado a ${quien(u)}`, () => { c.responsable = u; c.movimientos.push({ fecha: new Date().toISOString(), texto: `Responsable: ${quien(u)}` }); auditar(`Asignó el caso ${c.id} a ${quien(u)}`, 'casos'); }, () => editar('casos', c.uuid, { responsable_id: u })); }
    };
  };

  // Finanzas
  const fFin = { pestana: 'cartera', tipo: '', q: '' };
  VISTAS.finanzas = (v) => {
    if (db.sinFinanzas) { v.innerHTML = '<p class="aviso oro">El módulo de finanzas necesita la migración <code>20261207000001_finanzas_y_conversion_citas.sql</code> en Supabase. Cuando se aplique, aparecerá aquí.</p>'; return; }
    const per = db.finanzas.filter((f) => enPeriodo(f.fecha)), suma = (t) => per.filter((f) => f.tipo === t).reduce((s, f) => s + f.valor, 0);
    const cart = cartera(), porCobrar = cart.reduce((s, x) => s + Math.max(0, x.saldo), 0), vencido = cart.filter((x) => x.vencido).reduce((s, x) => s + x.saldo, 0);
    const agrupar = (clave) => { const r = {}; per.filter((f) => f.tipo === 'pago').forEach((f) => { const k = (db.casos.find((c) => c.id === f.caso) || {})[clave] || ''; r[k] = (r[k] || 0) + f.valor; }); return Object.entries(r).sort((a, b) => b[1] - a[1]); };
    v.innerHTML = `<div class="barra-vista">${selPeriodo()}<button class="btn btn-primario" id="finNuevo">${ico('mas')}Registrar movimiento</button></div>
      <div class="kpis">${kpi('Recaudado', cop(suma('pago')), 'pagos recibidos en el periodo')}${kpi('Honorarios pactados', cop(suma('honorario')), 'en el periodo')}${kpi('Gastos', cop(suma('gasto')), 'en el periodo')}
        ${kpi('Por cobrar', cop(porCobrar), plural(cart.filter((x) => x.saldo > 0).length, 'caso') + ' con saldo')}${kpi('Vencido', cop(vencido), plural(cart.filter((x) => x.vencido).length, 'caso'), vencido ? 'alerta' : '')}</div>
      <div class="rejilla"><section class="tarjeta"><header><h2>Recaudo por responsable</h2></header>${hbarras(agrupar('responsable').map(([k, n]) => [k ? quien(k) : 'Sin responsable', n, cop(n)]))}</section>
        <section class="tarjeta"><header><h2>Recaudo por área</h2></header>${hbarras(agrupar('area').map(([k, n]) => [k ? areaCorta(k) : 'Sin área', n, cop(n)]))}</section></div>
      <div class="pestanas" role="tablist" style="margin-top:22px"><button role="tab" data-tab="cartera" aria-selected="${fFin.pestana === 'cartera'}">Cartera por caso</button><button role="tab" data-tab="movimientos" aria-selected="${fFin.pestana === 'movimientos'}">Movimientos</button></div>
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
      if (!f || !confirm(`¿Eliminar este movimiento?\n\n${TIPO_FIN[f.tipo]} · ${f.concepto} · ${cop(f.valor)}\n\nQueda constancia en Actividad, pero el movimiento no se puede recuperar.`)) return;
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

  // Equipo
  VISTAS.equipo = (v) => {
    const filasPerm = [['Solicitudes y clientes', 'solicitudes'], ['Tomar solicitudes de la bandeja', 'tomar'], ['Asignar solicitudes a otros', 'asignar'], ['Abrir caso desde una solicitud', 'convertir'], ['Ver y gestionar casos', 'casos'],
      ['Crear clientes y casos directamente', 'crear'], ['Supervisar al equipo', 'supervisar'], ['Finanzas', 'finanzas'], ['Gestionar equipo', 'equipo'], ['Resumen y actividad', 'actividad']];
    const admins = db.equipo.filter((u) => u.rol === 'admin').length;
    // Nunca uno mismo ni el último administrador: el panel quedaría sin quien lo gestione
    const quitable = (u) => puede('equipo') && u.id !== yo.id && !(u.rol === 'admin' && admins < 2);
    v.innerHTML = `<div class="personas">${db.equipo.map((u) => `<article class="persona"><span class="avatar">${iniciales(u.nombre)}</span><div><h3>${esc(u.nombre)}</h3><p>${esc(u.correo)}</p>
      <div class="etiquetas"><span class="rol-${u.rol}">${ROLES[u.rol]}</span>${u.areas.map((a) => `<span>${esc(areaCorta(a))}</span>`).join('')}</div>
      ${quitable(u) ? `<button type="button" class="btn-quitar" data-quitar-u="${esc(u.id)}">Quitar del equipo</button>` : ''}</div></article>`).join('')}</div>
      <div class="rejilla" style="margin-top:18px">
        <section class="tarjeta"><header><h2>Añadir integrante</h2></header>${modo === 'real'
          ? `<p class="explica" style="margin-top:0">Invitar desde el panel necesita una función del servidor (Edge Function) que todavía no está implementada. Por ahora:</p>
          <ol class="explica"><li>Invite a la persona en Supabase → Authentication → Users.</li><li>Asígnele el rol en el editor SQL:<br><code>update public.perfiles set rol = 'abogado', activo = true where correo = '…';</code></li></ol>`
          : `<p class="explica" style="margin-top:0">En la demostración solo se añade a la lista local de este navegador.</p>
          <form class="form-grid" id="uForm"><label>Nombre<input id="uNombre" required maxlength="80"></label><label>Correo<input id="uCorreo" type="email" required maxlength="120"></label>
          <label>Rol<select id="uRol">${opciones({ abogado: 'Abogado', asistente: 'Asistente', admin: 'Administrador' })}</select></label>
          <div class="ancho"><span class="etq">Especialidades</span><div class="areas-check">${L.areas.map((a) => `<label><input type="checkbox" value="${a.id}"> ${esc(a.corto)}</label>`).join('')}</div></div>
          <button class="btn btn-primario ancho">Añadir</button></form>`}</section>
        <section class="tarjeta"><header><h2>Permisos por rol</h2></header><div class="tabla-envoltura plana"><table class="permisos"><thead><tr><th>Permiso</th><th>Admin.</th><th>Abogado</th><th>Asistente</th></tr></thead><tbody>
          ${filasPerm.map(([t, k]) => `<tr class="fija"><td>${t}</td>${['admin', 'abogado', 'asistente'].map((r) => PERMISOS[r].includes(k) ? '<td class="si">Sí</td>' : '<td class="no">—</td>').join('')}</tr>`).join('')}</tbody></table></div>
          <p class="explica">Los abogados solo ven sus solicitudes y casos asignados. Estas reglas se aplican en la base de datos (RLS), no solo en la interfaz.</p></section>
      </div>`;
    $('.personas', v).addEventListener('click', (e) => {
      const b = e.target.closest('[data-quitar-u]'); if (!b) return;
      const u = db.equipo.find((x) => x.id === b.dataset.quitarU); if (!u || !quitable(u)) return;
      if (!confirm(`¿Quitar a ${u.nombre} del equipo?\n\nPierde el acceso al panel de inmediato. Sus solicitudes, citas y casos se conservan; reasígnelos desde Supervisar.${modo === 'real' ? '\n\nSu cuenta no se borra: se desactiva y se puede reactivar desde Supabase.' : ''}`)) return;
      b.disabled = true;
      hacer(`${u.nombre} ya no tiene acceso al panel`,
        () => { db.equipo = db.equipo.filter((x) => x.id !== u.id); auditar(`Quitó a ${u.nombre} del equipo`, 'perfiles'); if (modo === 'demo') llenarVerComo(); },
        () => editar('perfiles', u.id, { activo: false }));
    });
    if (modo === 'demo') $('#uForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const u = { id: 'u' + Date.now(), nombre: $('#uNombre').value.trim(), correo: $('#uCorreo').value.trim(), rol: $('#uRol').value, areas: $$('.areas-check input:checked', e.target).map((i) => i.value) };
      hacer('Integrante añadido (solo en la demostración)', () => { db.equipo.push(u); auditar(`Añadió a ${u.nombre} como ${ROLES[u.rol].toLowerCase()}`, 'perfiles'); llenarVerComo(); });
    });
  };

  // Actividad: lo que se hace en el panel, agrupado por día
  const fAct = { quien: '', tabla: '', q: '' };
  VISTAS.actividad = (v) => {
    const personas = [...new Map(db.auditoria.map((a) => [a.quienId || a.quien, a.quien])).entries()];
    const tablas = [...new Set(db.auditoria.map((a) => a.tabla).filter(Boolean))];
    const NOMBRE_T = { citas: 'Solicitudes', casos: 'Casos', clientes: 'Clientes', finanzas: 'Finanzas', perfiles: 'Equipo' };
    v.innerHTML = `<div class="herramientas"><span class="campo-buscar">${ico('buscar')}<input type="search" id="aq" placeholder="Buscar en la actividad" value="${esc(fAct.q)}" aria-label="Buscar en la actividad"></span>
      <select id="aQuien" aria-label="Persona"><option value="">Todas las personas</option>${personas.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select>
      <select id="aTabla" aria-label="Módulo"><option value="">Todos los módulos</option>${tablas.map((t) => `<option value="${esc(t)}">${esc(NOMBRE_T[t] || t)}</option>`).join('')}</select></div>
      <p class="resultado">${modo === 'real' ? 'Lo escribe automáticamente la base de datos; nadie puede editarlo ni borrarlo. Se muestran los 300 registros más recientes.' : 'En la demostración se guarda en este navegador.'}</p>
      <div id="aCuerpo"></div>`;
    $('#aQuien').value = fAct.quien; $('#aTabla').value = fAct.tabla;
    const pintar = () => {
      const q = fAct.q.toLowerCase();
      const lista = db.auditoria.filter((a) => (!fAct.quien || (a.quienId || a.quien) === fAct.quien) && (!fAct.tabla || a.tabla === fAct.tabla) && (!q || (a.accion + ' ' + a.quien).toLowerCase().includes(q)));
      const dias = {}; lista.forEach((a) => { const d = new Date(a.fecha); const k = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); (dias[k] = dias[k] || []).push(a); });
      $('#aCuerpo').innerHTML = Object.keys(dias).length ? Object.entries(dias).map(([d, xs]) => `<section class="dia-actividad"><h3>${d === dia() ? 'Hoy' : d === dia(-1) ? 'Ayer' : fdia(d)}</h3><ol>
        ${xs.map((a) => `<li><time>${hora(a.fecha)}</time><span class="avatar mini${a.quienId ? '' : ' sitio'}">${a.quienId ? iniciales(a.quien) : 'SW'}</span><span><strong>${esc(a.quien)}</strong> · ${esc(a.accion)}</span></li>`).join('')}</ol></section>`).join('')
        : `<section class="tarjeta">${vacio('Sin actividad con estos filtros.')}</section>`;
    };
    $('#aq').addEventListener('input', (e) => { fAct.q = e.target.value; pintar(); });
    $('#aQuien').addEventListener('change', (e) => { fAct.quien = e.target.value; pintar(); });
    $('#aTabla').addEventListener('change', (e) => { fAct.tabla = e.target.value; pintar(); });
    pintar();
  };

  /* ===== Datos de demostración (todos ficticios) ===== */
  function completarDemo() {
    db.citas = db.citas || []; db.finanzas = db.finanzas || []; db.auditoria = db.auditoria || [];
    // Compatibilidad con datos guardados por versiones anteriores del panel
    db.clientes.forEach((c) => {
      if (c.contacto !== undefined) { const correo = /@/.test(c.contacto); c.telefono = c.telefono || (correo ? '' : c.contacto); c.correo = c.correo || (correo ? c.contacto : ''); delete c.contacto; }
      if (c.documento === 'Por registrar') c.documento = '';
    });
    db.casos.forEach((c) => c.actividades.forEach((a) => (a.hecha = !!a.hecha)));
    db.citas.forEach((c) => { if (c.caso === undefined) c.caso = null; });
    if (db.v2) return;
    const H = (d, h = 0) => new Date(Date.now() - (d * 24 + h) * 36e5).toISOString();
    const cita = (n, o) => Object.assign({ id: `CIT-2026-${String(n).padStart(5, '0')}`, nombre: 'Persona', apellido: `de ejemplo ${n}`, correo: `ejemplo${n}@correo.test`, telefono: `300 000 00${String(n).padStart(2, '0')}`,
      tipo: 'cita', areas: [], servicios: [], modalidad: 'videollamada', fecha_preferida: null, franja: '', mensaje: 'Dato ficticio de demostración.', estado: 'pendiente', creada: H(0), notas: '', asignado: null, caso: null }, o);
    [
      cita(3, { areas: ['familia'], servicios: ['Familia · Cuotas alimentarias'], creada: H(0, 3), fecha_preferida: dia(2), franja: 'manana' }),
      cita(4, { areas: ['laboral'], servicios: ['Laboral · Liquidación y prestaciones'], creada: H(1, 5), asignado: 'u3', estado: 'confirmada', fecha_confirmada: dia(1) + 'T14:30:00', modalidad: 'presencial' }),
      cita(5, { tipo: 'cotizacion', areas: ['tributario'], servicios: ['Contable · Declaración de renta'], modalidad: null, creada: H(3), asignado: 'u4' }),
      cita(6, { areas: ['penal'], servicios: ['Penal · Defensa en proceso penal'], creada: H(4), estado: 'reprogramar', asignado: 'u2', modalidad: 'llamada' }),
      cita(7, { areas: ['civil'], servicios: ['Civil · Contratos e incumplimientos'], creada: H(9), estado: 'atendida', asignado: 'u2' }),
      cita(8, { areas: ['seguridad-social'], servicios: ['Seguridad social · Pensión'], creada: H(16), estado: 'atendida', asignado: 'u3' }),
      cita(9, { areas: ['familia'], servicios: ['Familia · Divorcio'], creada: H(22), estado: 'cancelada' }),
      cita(10, { areas: ['laboral'], creada: H(33), estado: 'atendida', asignado: 'u3' }),
    ].forEach((c) => { if (!db.citas.some((x) => x.id === c.id)) db.citas.push(c); });
    db.citas.sort((a, b) => b.creada.localeCompare(a.creada));
    if (!db.clientes.some((c) => c.id === 'CLI-0003')) db.clientes.push(
      { id: 'CLI-0003', nombre: 'Cliente Ejemplo 3', tipo: 'natural', documento: 'CC de ejemplo', telefono: '300 000 0020', correo: 'cliente3@ejemplo.test', ciudad: 'Ciudad de ejemplo', desde: H(70), observaciones: 'Cliente ficticio para la demostración.' },
      { id: 'CLI-0004', nombre: 'Comercializadora Ejemplo S.A.S.', tipo: 'empresa', documento: 'NIT de ejemplo', telefono: '', correo: 'gerencia@ejemplo.test', ciudad: 'Ciudad de ejemplo', desde: H(90), observaciones: 'Cliente ficticio para la demostración.' });
    if (!db.casos.some((c) => c.id === 'CAS-2026-0005')) db.casos.push(
      { id: 'CAS-2026-0005', cliente: 'CLI-0003', responsable: 'u3', area: 'seguridad-social', titulo: 'Reclamación de pensión (ejemplo)', estado: 'en_espera', abierto: H(62),
        actividades: [{ fecha: dia(-2), texto: 'Radicar derecho de petición (ejemplo)', hecha: false }, { fecha: dia(9), texto: 'Revisar respuesta del fondo (ejemplo)', hecha: false }],
        movimientos: [{ fecha: H(62), texto: 'Caso abierto' }, { fecha: H(30), texto: 'Estado: Activo → En espera' }] },
      { id: 'CAS-2026-0003', cliente: 'CLI-0004', responsable: 'u4', area: 'tributario', titulo: 'Respuesta a requerimiento tributario (ejemplo)', estado: 'cerrado', abierto: H(85), cerrado: H(12),
        actividades: [{ fecha: dia(-20), texto: 'Radicar respuesta (ejemplo)', hecha: true }], movimientos: [{ fecha: H(85), texto: 'Caso abierto' }, { fecha: H(12), texto: 'Estado: Activo → Cerrado' }] },
      { id: 'CAS-2026-0013', cliente: 'CLI-0003', responsable: null, area: 'civil', titulo: 'Revisión de contrato de arrendamiento (ejemplo)', estado: 'activo', abierto: H(2),
        actividades: [], movimientos: [{ fecha: H(2), texto: 'Caso abierto' }] });
    const F = (tipo, caso, concepto, valor, d, o) => Object.assign({ id: `f${tipo[0]}${d}-${valor}`, tipo, caso, concepto, valor, fecha: dia(-d), vence: null, medio: null, referencia: '', creado: H(d) }, o);
    db.finanzas = [
      F('honorario', 'CAS-2026-0008', 'Honorarios del proceso (ejemplo)', 3500000, 38, { vence: dia(-8) }),
      F('pago', 'CAS-2026-0008', 'Primer pago (ejemplo)', 1500000, 36, { medio: 'transferencia' }),
      F('pago', 'CAS-2026-0008', 'Segundo pago (ejemplo)', 800000, 10, { medio: 'efectivo' }),
      F('gasto', 'CAS-2026-0008', 'Copias y certificaciones (ejemplo)', 85000, 30, { medio: 'efectivo' }),
      F('honorario', 'CAS-2026-0012', 'Honorarios de la revisión (ejemplo)', 2400000, 5, { vence: dia(25) }),
      F('pago', 'CAS-2026-0012', 'Anticipo (ejemplo)', 1200000, 4, { medio: 'transferencia' }),
      F('honorario', 'CAS-2026-0005', 'Honorarios de la reclamación (ejemplo)', 1800000, 60, { vence: dia(-30) }),
      F('pago', 'CAS-2026-0005', 'Pago parcial (ejemplo)', 900000, 55, { medio: 'consignacion' }),
      F('honorario', 'CAS-2026-0003', 'Honorarios (ejemplo)', 2000000, 85),
      F('pago', 'CAS-2026-0003', 'Pago total (ejemplo)', 2000000, 20, { medio: 'transferencia' }),
      F('gasto', null, 'Papelería de la oficina (ejemplo)', 140000, 14, { medio: 'tarjeta' }),
    ];
    db.auditoria.forEach((a) => { if (a.quienId === undefined) a.quienId = (db.equipo.find((u) => u.nombre === a.quien) || {}).id || null; });
    db.auditoria.push(
      { fecha: H(0, 3), quien: 'Sitio web', quienId: null, tabla: 'citas', accion: 'Llegó una solicitud del sitio · CIT-2026-00003' },
      { fecha: H(1, 2), quien: 'Asistente D (demo)', quienId: 'u5', tabla: 'citas', accion: 'Asignó la solicitud CIT-2026-00004 a Abogada B (demo)' },
      { fecha: H(4), quien: 'Administrador (demo)', quienId: 'u1', tabla: 'finanzas', accion: 'Registró pago recibido de $ 1.200.000 en el caso CAS-2026-0012' },
      { fecha: H(10), quien: 'Administrador (demo)', quienId: 'u1', tabla: 'finanzas', accion: 'Registró pago recibido de $ 800.000 en el caso CAS-2026-0008' });
    db.auditoria.sort((a, b) => b.fecha.localeCompare(a.fecha));
    db.v2 = true;
  }

  /* ===== Arranque ===== */
  function llenarVerComo() { $('#rol').innerHTML = db.equipo.map((u) => `<option value="${esc(u.id)}" ${u.id === yo.id ? 'selected' : ''}>${esc(u.nombre)} · ${ROLES[u.rol]}</option>`).join(''); }
  function pintarYo() { $('#yoNombre').textContent = yo.nombre; $('#yoRol').textContent = ROLES[yo.rol]; $('#yoIni').textContent = iniciales(yo.nombre); }
  function mostrarApp() {
    const demo = modo === 'demo';
    $('#acceso').hidden = true; $('#app').hidden = false;
    $('#verComo').hidden = !demo; $('#reiniciar').hidden = !demo;
    if (demo) llenarVerComo();
    pintarYo();
    const ins = $('#insignia');
    ins.textContent = demo ? 'Demostración · datos ficticios' : 'Conectado';
    ins.className = 'insignia ' + (demo ? 'demo' : 'real');
    ins.title = demo ? 'Datos ficticios guardados solo en este navegador' : 'Datos reales de Supabase; los permisos los aplica la base de datos';
    let mod = location.hash.slice(1);
    if (!VISTAS[mod]) { try { mod = sessionStorage.getItem('litigar-mod') || inicio(); } catch (e) { mod = inicio(); } }
    ir(mod);
  }
  function entrarDemo() {
    modo = 'demo'; db = L.store.leer(); if (!db) db = L.semilla();
    completarDemo(); guardar();
    yo = (yo && db.equipo.find((u) => u.id === yo.id)) || db.equipo[0];
    try { sessionStorage.setItem('litigar-demo', '1'); } catch (e) {}
    mostrarApp();
  }
  // Exige un perfil con rol y activo: una cuenta de Auth sin rol no entra al panel.
  async function abrirSesion() {
    const [p] = await api(`perfiles?id=eq.${ses.user.id}&select=id,nombre,correo,rol,activo`);
    if (!p || !p.rol || !p.activo) throw new Error('Su cuenta existe, pero un administrador todavía no le ha asignado un rol en el panel.');
    yo = { id: p.id, nombre: p.nombre || p.correo, correo: p.correo, rol: p.rol, areas: [] };
    modo = 'real'; await cargar(); mostrarApp();
  }
  const olvidarSesion = () => { ses = null; try { sessionStorage.removeItem(SES); } catch (e) {} };

  const fa = $('#formAcceso'), msj = $('#accesoMsj');
  if (!CONFIGURADO) {
    msj.textContent = 'El inicio de sesión real no está configurado (falta config.js). Solo está disponible el modo demostración.';
  } else {
    $$('input, button', fa).forEach((el) => (el.disabled = false));
    fa.addEventListener('submit', async (e) => {
      e.preventDefault(); const b = $('button', fa); b.disabled = true; msj.textContent = 'Verificando…';
      try {
        await auth('password', { email: $('#correo').value.trim(), password: $('#clave').value });
        await abrirSesion(); fa.reset(); msj.textContent = '';
      } catch (err) {
        olvidarSesion(); modo = null;
        msj.textContent = /invalid login|invalid_grant/i.test(err.message) ? 'Correo o contraseña incorrectos.' : err.message;
      }
      b.disabled = false;
    });
  }
  $('#entrarDemo').addEventListener('click', entrarDemo);
  $('#salir').addEventListener('click', () => {
    if (modo === 'real' && ses) pedir('/auth/v1/logout', { method: 'POST' }, ses.access_token).catch(() => {});
    olvidarSesion(); modo = null; db = null; yo = null; cerrar();
    try { sessionStorage.removeItem('litigar-demo'); } catch (e) {}
    history.replaceState(null, '', location.pathname);
    $('#app').hidden = true; $('#acceso').hidden = false;
  });
  $('#rol').addEventListener('change', (e) => {
    yo = db.equipo.find((u) => u.id === e.target.value) || db.equipo[0];
    pintarYo(); cerrar(); toast(`Viendo el panel como ${yo.nombre}`); ir(actual);
  });
  $('#reiniciar').addEventListener('click', () => {
    if (!confirm('¿Restablecer los datos de demostración? Se borran los cambios hechos en este navegador.')) return;
    db = L.semilla(); completarDemo(); guardar(); yo = db.equipo[0]; llenarVerComo(); pintarYo(); cerrar(); ir(inicio()); toast('Datos de demostración restablecidos');
  });
  $('#menuMovil').addEventListener('click', () => $('#lateral').classList.toggle('abierto'));

  // Enlaces de invitación y recuperación: Supabase vuelve con la sesión en el hash (#access_token=…&type=invite).
  const h = new URLSearchParams(location.hash.slice(1));
  if (CONFIGURADO && (h.get('access_token') || h.get('error_code'))) {
    history.replaceState(null, '', location.pathname); // no dejar el token en la barra de direcciones
    if (h.get('error_code')) {
      msj.textContent = h.get('error_code') === 'otp_expired' ? 'El enlace venció o ya se usó. Pida uno nuevo con "¿Olvidó su contraseña?".' : 'El enlace no es válido: ' + (h.get('error_description') || h.get('error_code'));
    } else {
      ses = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: Math.floor(Date.now() / 1000) + (+h.get('expires_in') || 3600) };
      pedir('/auth/v1/user', {}, ses.access_token).then((u) => {
        ses.user = u; try { sessionStorage.setItem(SES, JSON.stringify(ses)); } catch (e) {}
        if (!['invite', 'recovery', 'signup'].includes(h.get('type'))) return abrirSesion();
        // Pantalla para crear la contraseña (la escribe solo la persona; nunca se guarda en el navegador)
        fa.innerHTML = `<p style="margin:0;text-align:left"><strong>${h.get('type') === 'recovery' ? 'Nueva contraseña' : 'Cree su contraseña'}</strong><br><small>${esc(u.email)}</small></p>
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
      }).catch(() => { olvidarSesion(); msj.textContent = 'El enlace venció o ya se usó. Pida uno nuevo con "¿Olvidó su contraseña?".'; });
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
        msj.textContent = 'Si el correo pertenece a una cuenta, le llegará un enlace para crear una contraseña nueva.';
      } catch (err) { msj.textContent = 'No se pudo enviar el enlace: ' + err.message; }
    });
  }

  addEventListener('hashchange', () => { const m = location.hash.slice(1); if (yo && VISTAS[m] && m !== actual) ir(m); });

  let guardada = null; try { guardada = JSON.parse(sessionStorage.getItem(SES)); } catch (e) {}
  if (h.get('access_token')) { /* lo maneja el bloque anterior */ } else if (CONFIGURADO && guardada) { ses = guardada; abrirSesion().catch((err) => { olvidarSesion(); modo = null; msj.textContent = err.message; }); }
  else { try { if (sessionStorage.getItem('litigar-demo')) entrarDemo(); } catch (e) {} }
})();
