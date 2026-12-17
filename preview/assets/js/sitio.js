/* Sitio público de Litigar. Pinta el contenido de datos.js y, si Supabase responde, lo reemplaza por lo editado en el panel.
   El formulario arma el mensaje y abre WhatsApp: el sitio no guarda solicitudes ni datos de los visitantes. */
(function () {
  const L = window.LITIGAR;
  const C = window.LITIGAR_CONFIG || {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const puntero = matchMedia('(hover: hover)').matches;
  const fecha = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  const flecha = '<span class="f" aria-hidden="true">→</span>';
  const lista = (x) => (Array.isArray(x) ? x : String(x || '').split('\n')).map((s) => String(s).trim()).filter(Boolean);

  // Contenido vigente: empieza con datos.js y se completa con Supabase
  const D = { contacto: Object.assign({}, L.contacto), areas: L.areas, firma: L.firma, pasos: L.pasos, portada: L.portada, equipo: L.equipo, faqs: L.faqs };

  /* ===== WhatsApp: todos los botones abren el chat de la firma con un mensaje según desde dónde se escribe ===== */
  const numeroWa = () => String(D.contacto.whatsapp || '').replace(/\D/g, '');
  const wa = (msg) => `https://wa.me/${numeroWa()}?text=${encodeURIComponent(msg || D.contacto.mensaje || 'Hola, quiero recibir información.')}`;
  const msgServicio = (a) => a.mensaje_wa || `Hola, estoy interesado en recibir información sobre el servicio de ${a.nombre}.`;
  const icoWa = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2.2A9.8 9.8 0 0 0 3.6 17l-1.4 4.8 5-1.3A9.8 9.8 0 1 0 12 2.2Zm0 17.8a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.6.3 2.7 2.7 0 0 0-.9 2c0 1.2.9 2.3 1 2.5.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.3-.3Z"/></svg>';
  const botonWa = (msg, txt, cls = 'btn-oro') => `<a class="btn ${cls}" href="${esc(wa(msg))}" target="_blank" rel="noopener">${icoWa} ${esc(txt)}</a>`;
  const pintarWa = () => $$('[data-wa]').forEach((a) => (a.href = wa(a.dataset.wa)));
  $('#anio').textContent = new Date().getFullYear();

  /* ===== Fotos que rotan (inicio y contacto) ===== */
  const rotadores = {};
  function fotosRotando(id, fotos, alt) {
    const fig = $('#' + id), xs = lista(fotos);
    if (!fig || !xs.length) return;
    clearInterval(rotadores[id]);
    fig.innerHTML = xs.map((src, i) => `<img src="${esc(src)}" alt="${i ? '' : esc(alt)}" ${i ? 'loading="lazy" aria-hidden="true"' : 'fetchpriority="high"'} class="${i ? '' : 'activa'}">`).join('');
    if (xs.length < 2 || reducir) return;
    let i = 0; const imgs = $$('img', fig);
    rotadores[id] = setInterval(() => { imgs[i].classList.remove('activa'); i = (i + 1) % imgs.length; imgs[i].classList.add('activa'); }, 4500);
  }

  /* ===== Hero: "Defendemos tu ___" sincronizado con los servicios ===== */
  const rota = $('#rota'), rayas = $('#heroRayas');
  let iArea = -1, temp, palabrasR = [], tabs = [];
  const mostrarArea = (n) => {
    if (!palabrasR.length) return;
    palabrasR.forEach((b, j) => { b.classList.toggle('activa', j === n); b.classList.toggle('sale', j === iArea && j !== n); });
    tabs.forEach((t, j) => t.classList.toggle('activa', j === n));
    iArea = n; rota.style.width = palabrasR[n].offsetWidth + 'px';
  };
  const ciclo = () => { clearTimeout(temp); temp = setTimeout(() => { mostrarArea((iArea + 1) % palabrasR.length); ciclo(); }, 3200); };
  function pintarHero() {
    const p = D.portada, palabras = D.areas.map((a) => a.palabra || a.corto.toLowerCase());
    const t = D.portada; $('#heroSello').textContent = t.sello || ''; $('#heroBajada').textContent = t.bajada || ''; $('#heroBajada').hidden = !t.bajada;
    $('#heroTitulo').setAttribute('aria-label', 'Litigar. Defendemos ' + palabras.map((w) => 'tu ' + w).join(', '));
    rota.innerHTML = palabras.map((w) => `<b>${[...w].map((ch, i) => `<i style="--i:${i}">${esc(ch)}</i>`).join('')}</b>`).join('');
    rayas.innerHTML = palabras.map(() => '<i></i>').join('');
    palabrasR = $$('b', rota); tabs = $$('i', rayas); iArea = -1;
    mostrarArea(0); if (!reducir) ciclo();
    heroColumnas(lista(p.columnas).length ? lista(p.columnas) : lista(p.fotos).slice(0, 3));
  }
  // Portada: los tres socios en columnas fijas, como la pidió la firma (en celular, solo la del centro)
  function heroColumnas(fotos) {
    $('#heroFotos').innerHTML = fotos.map((src, i) => `<div class="hero-col${i === 1 ? ' centro' : ''}"><img src="${esc(src)}" alt="" class="activa"></div>`).join('');
  }
  const medirRota = () => { if (palabrasR[iArea]) rota.style.width = palabrasR[iArea].offsetWidth + 'px'; };
  if (document.fonts) document.fonts.ready.then(medirRota);
  addEventListener('resize', medirRota);

  /* ===== Cifras: anillo por segmentos (uno por profesional o por área); 0 = anillo continuo ===== */
  const arco = (a0, a1, r) => {
    const p = (a) => [60 + r * Math.cos((a - 90) * Math.PI / 180), 60 + r * Math.sin((a - 90) * Math.PI / 180)].map((v) => v.toFixed(2)).join(' ');
    return `M${p(a0)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
  };
  function anillo(c) {
    const n = Math.min(+c.dataset.seg, 24), hueco = n > 12 ? 5 : 9;
    const pista = n ? Array.from({ length: n }, (_, i) => arco(i * 360 / n + hueco / 2, (i + 1) * 360 / n - hueco / 2, 54)) : [];
    c.querySelector('.c3-anillo').innerHTML = `<svg viewBox="0 0 120 120"><circle class="c3-guia" cx="60" cy="60" r="44"/>
      ${n ? pista.map((d) => `<path class="c3-pista" d="${d}"/>`).join('') + pista.map((d, i) => `<path class="c3-seg" style="--k:${i}" pathLength="1" d="${d}"/>`).join('')
        : '<circle class="c3-pista" cx="60" cy="60" r="54"/><circle class="c3-total" pathLength="1" cx="60" cy="60" r="54"/>'}
      <g class="c3-orbita"><circle cx="60" cy="6" r="2.6"/></g></svg>`;
    if (reducir) c.classList.add('gira');
  }
  // Cifras tipo odómetro: cada dígito rueda hasta su valor
  function odo(el, v) {
    el.dataset.v = v; el.setAttribute('aria-label', v);
    el.innerHTML = reducir ? String(v) : [...String(v)].map((d, i) => `<span class="odo-col" aria-hidden="true" style="--d:${d};--i:${i}"><span>${'01234567890123456789'.split('').map((n) => `<i>${n}</i>`).join('')}</span></span>`).join('');
  }
  function pintarCifras() {
    const casos = String(D.firma.casos || '').replace(/\D/g, ''), cc = $('#c3Casos'); cc.hidden = !casos; anillo(cc); if (casos) odo($('.odo', cc), casos);
    const ca = $('#c3Areas'); ca.dataset.seg = D.areas.length; anillo(ca); odo($('.odo', ca), D.areas.length);
    $$('.c3:not([id])').forEach(anillo);
    if (D.portada.foto_cifras) $('#cifrasFoto').src = D.portada.foto_cifras;
  }

  /* ===== Cabecera y menú ===== */
  const cab = $('#cabecera'), menu = $('#menu'), mb = $('#menuBoton'), hero = $('.hero');
  const enlaces = $$('.menu a[href^="#"]');
  const alScroll = () => {
    const sobreHero = hero && scrollY < hero.offsetTop + hero.offsetHeight - cab.offsetHeight;
    cab.classList.toggle('sobre-oscuro', !!sobreHero && !menu.classList.contains('abierto'));
    cab.classList.toggle('con-borde', !sobreHero && scrollY > 10);
    cab.classList.toggle('velado', !!sobreHero && scrollY > 40);
    // Con el menú abierto se quita el desenfoque: backdrop-filter encierra al menú fijo dentro de la cabecera
    cab.classList.toggle('menu-abierto', menu.classList.contains('abierto'));
    if (scrollY < 200) enlaces.forEach((a) => a.classList.remove('activo'));
  };
  addEventListener('scroll', alScroll, { passive: true }); alScroll();
  const cerrarMenu = () => { menu.classList.remove('abierto'); mb.setAttribute('aria-expanded', 'false'); document.body.classList.remove('sin-scroll'); alScroll(); };
  mb.addEventListener('click', () => {
    document.documentElement.style.setProperty('--top-menu', cab.getBoundingClientRect().bottom + 'px');
    const a = menu.classList.toggle('abierto');
    mb.setAttribute('aria-expanded', a); document.body.classList.toggle('sin-scroll', a); alScroll();
  });
  $$('a', menu).forEach((a) => a.addEventListener('click', cerrarMenu));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrarMenu(); cerrarCajon(); } });
  const obsSec = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) enlaces.forEach((a) => a.classList.toggle('activo', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  enlaces.forEach((a) => { const s = $(a.getAttribute('href')); if (s) obsSec.observe(s); });

  /* ===== Revelado al hacer scroll (una vez). Las fotos usan una cortina que se retira. ===== */
  const obs = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('visible'); obs.unobserve(en.target); }
  }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  const observar = (root = document) => $$('.revelar:not(.visible), .cortina:not(.visible)', root).forEach((el, i) => { el.style.transitionDelay = (i % 4) * 80 + 'ms'; obs.observe(el); });

  /* ===== Cajón lateral (temas de un servicio y artículos) ===== */
  const cajon = $('#cajon'), velo = $('#velo');
  let focoPrevio = null;
  function abrirCajon(html, vista = '') {
    cajon.dataset.vista = vista;
    if (!cajon.classList.contains('abierto')) focoPrevio = document.activeElement;
    $('#cajonCuerpo').innerHTML = html;
    velo.hidden = false; cajon.classList.add('abierto'); cajon.setAttribute('aria-hidden', 'false');
    document.body.classList.add('sin-scroll');
    setTimeout(() => $('.cerrar', cajon).focus(), 50);
  }
  function cerrarCajon() {
    if (!cajon.classList.contains('abierto')) return;
    cajon.classList.remove('abierto'); cajon.setAttribute('aria-hidden', 'true'); velo.hidden = true;
    document.body.classList.remove('sin-scroll');
    if (focoPrevio) focoPrevio.focus();
  }
  velo.addEventListener('click', cerrarCajon);
  $('[data-cerrar]', cajon).addEventListener('click', cerrarCajon);
  cajon.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar-ir]')) cerrarCajon(); });

  /* ===== Carrito de servicios: lo que la persona agrega va en el mensaje de WhatsApp ===== */
  const CLAVE = 'litigar-solicitud';
  let carrito = [];
  try { carrito = JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) {}
  carrito = Array.isArray(carrito) ? carrito.filter((x) => x && typeof x.area === 'string' && typeof x.tema === 'string') : [];
  const llave = (area, tema) => `${area}::${tema}`;
  const enCarrito = (k) => carrito.some((x) => llave(x.area, x.tema) === k);
  const aviso = document.createElement('div'); aviso.className = 'aviso-flot'; aviso.setAttribute('role', 'status'); document.body.appendChild(aviso);
  function avisar(html) { aviso.innerHTML = html; aviso.classList.add('ver'); clearTimeout(aviso.t); aviso.t = setTimeout(() => aviso.classList.remove('ver'), 3400); }
  function guardarCarrito(xs) { carrito = xs; try { localStorage.setItem(CLAVE, JSON.stringify(xs)); } catch (e) {} pintarCarrito(); }
  function alternar(k) {
    const [area, tema] = k.split('::'), estaba = enCarrito(k);
    guardarCarrito(estaba ? carrito.filter((x) => llave(x.area, x.tema) !== k) : [...carrito, { area, tema }]);
    avisar(estaba ? `${esc(tema)} se quitó de tu solicitud` : `<strong>${esc(tema)}</strong> se agregó a tu solicitud <a href="#cita" data-cerrar-ir>Pedir →</a>`);
    if (!estaba) { const b = $('#carritoBtn'); b.classList.remove('salto'); void b.offsetWidth; b.classList.add('salto'); }
  }
  function pintarCarrito() {
    const n = carrito.length, cu = $('#ctaCuenta');
    cu.hidden = !n; cu.textContent = n;
    $('#carritoBtn').setAttribute('aria-label', n ? `Ver mi solicitud: ${n} servicio${n === 1 ? '' : 's'}` : 'Ver mi solicitud');
    $$('[data-servicio]').forEach((b) => { const si = enCarrito(b.dataset.servicio); b.setAttribute('aria-pressed', si); const m = $('.mas', b); if (m) m.textContent = si ? '✓' : '+'; });
    $('#citaServicios').innerHTML = carrito.map((x) => `<li>${esc(x.tema)}<button type="button" data-quitar="${esc(llave(x.area, x.tema))}" aria-label="Quitar ${esc(x.tema)}">×</button></li>`).join('');
    $('#citaVacio').hidden = n > 0; $('#citaCuenta').textContent = n || '';
    if (cajon.classList.contains('abierto') && cajon.dataset.vista === 'carrito') abrirCarrito();
  }
  function abrirCarrito() {
    const n = carrito.length;
    abrirCajon(`<p class="eyebrow">Mi solicitud</p><h2 id="cajonTitulo">${n ? `${n} servicio${n === 1 ? '' : 's'} de interés` : 'Aún no has agregado servicios'}</h2>
      ${n ? `<ul class="bolsa">${carrito.map((x) => `<li class="bolsa-item"><span class="bolsa-txt"><small>${esc(x.area)}</small><b>${esc(x.tema)}</b></span>
          <button type="button" class="bolsa-quitar" data-quitar="${esc(llave(x.area, x.tema))}" aria-label="Quitar ${esc(x.tema)}">×</button></li>`).join('')}</ul>
        <p class="bolsa-nota">Completa tus datos y te abrimos WhatsApp con el mensaje listo.</p>`
        : '<p>En los servicios pulsa <strong>Agregar a mi solicitud</strong> en lo que necesites, o ve directo al formulario y cuéntanos tu caso.</p>'}
      <div class="carrito-acciones"><a href="#cita" class="btn btn-oro" data-cerrar-ir>Pedir cita o cotización ${flecha}</a><a href="#areas" class="btn btn-linea" data-cerrar-ir>Seguir viendo servicios</a></div>`, 'carrito');
  }
  $('#carritoBtn').addEventListener('click', abrirCarrito);
  aviso.addEventListener('click', (e) => { if (e.target.closest('a')) cerrarCajon(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-servicio], [data-quitar]'); if (b) alternar(b.dataset.servicio || b.dataset.quitar); });

  /* ===== Servicios ===== */
  const iconos = {
    familia: '<circle cx="16" cy="12" r="4"/><circle cx="32" cy="12" r="4"/><circle cx="24" cy="24" r="3"/><path d="M8 40v-9a8 8 0 0 1 16 0M24 40v-9a8 8 0 0 1 16 0M18 40v-5a6 6 0 0 1 12 0v5"/>',
    laboral: '<rect x="6" y="15" width="36" height="24" rx="2"/><path d="M17 15v-4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M6 26h36M21 26v4h6v-4"/>',
    tributario: '<rect x="10" y="5" width="28" height="38" rx="2"/><rect x="15" y="10" width="18" height="8"/><path d="M16 25h2M23 25h2M30 25h2M16 31h2M23 31h2M30 31h2M16 37h2M23 37h2M30 37h2"/>',
    penal: '<path d="M24 6v34M14 40h20M10 12h28M10 12l-6 14a6 6 0 0 0 12 0zM38 12l-6 14a6 6 0 0 0 12 0z"/>',
    civil: '<path d="M12 5h17l9 9v29H12zM29 5v9h9M17 22h16M17 28h16M17 34h10"/>',
    'seguridad-social': '<path d="M24 5l15 6v11c0 10-6.5 17-15 21C15.5 39 9 32 9 22V11z"/><path d="M17 24l5 5 9-10"/>',
  };
  const tonos = ['azul', 'oro', 'noche', 'oro', 'noche', 'azul'];
  const gal = $('#galeria');
  function pintarServicios() {
    gal.innerHTML = D.areas.map((a, i) => `<article class="producto revelar" id="area-${esc(a.id)}">
        <button type="button" class="producto-media tono-${tonos[i % 6]}${a.imagen ? ' con-imagen' : ''}" data-area="${esc(a.id)}" aria-label="Ver temas: ${esc(a.nombre)}">
          ${a.imagen ? `<img src="${esc(a.imagen)}" alt="" loading="lazy">` : ''}
          <span class="producto-num">${String(i + 1).padStart(2, '0')}</span>
          ${a.imagen ? '' : `<svg class="producto-arte" viewBox="0 0 48 48" aria-hidden="true">${iconos[a.icono || a.id] || iconos.civil}</svg>`}
          <span class="producto-ver">Ver temas</span>
        </button>
        <div class="producto-info">
          <p class="producto-cat"><span>${esc(a.grupo || 'Abogados')}</span></p>
          <h3 class="producto-nombre">${esc(a.nombre)}</h3>
          <p class="producto-desc">${esc(a.resumen)}</p>
          ${lista(a.temas).length ? `<button type="button" class="producto-temas" data-area="${esc(a.id)}">Ver temas <span aria-hidden="true">→</span></button>` : ''}
        </div>
        <button type="button" class="producto-add" data-servicio="${esc(llave(a.corto, a.nombre))}" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2L5 8Zm4 0V6a3 3 0 0 1 6 0v2"/></svg><span class="on">Agregar a mi solicitud</span><span class="off">✓ En tu solicitud</span><i aria-hidden="true">→</i>
        </button>
        <a class="producto-wa" href="${esc(wa(msgServicio(a)))}" target="_blank" rel="noopener">${icoWa} Consultar por WhatsApp</a>
      </article>`).join('');
    if (D.portada.foto_servicios) $('#servFoto').src = D.portada.foto_servicios;
    // Inclinación 3D de las tarjetas al mover el mouse
    if (!reducir && matchMedia('(hover: hover) and (pointer: fine)').matches) $$('.producto-media', gal).forEach((t) => {
      t.classList.add('tilt');
      t.addEventListener('pointermove', (e) => {
        const r = t.getBoundingClientRect();
        t.style.setProperty('--ry', (((e.clientX - r.left) / r.width - .5) * 14).toFixed(2) + 'deg');
        t.style.setProperty('--rx', ((.5 - (e.clientY - r.top) / r.height) * 14).toFixed(2) + 'deg');
      });
      t.addEventListener('pointerleave', () => { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); });
    });
    const pal = D.areas.map((a) => `<span>${esc(a.corto)}</span><i>✦</i>`).join('');
    $('#palabras').innerHTML = pal + pal + pal;
  }
  // Temas de un servicio: cada uno se agrega a la solicitud
  function temasArea(id) {
    const a = D.areas.find((x) => x.id === id); if (!a) return;
    abrirCajon(`<p class="eyebrow">${esc(a.grupo || 'Abogados')}</p><h2 id="cajonTitulo">${esc(a.nombre)}</h2><p>${esc(a.resumen)}</p>
      ${lista(a.temas).length ? `<p class="cita-etq">Toca los temas que quieras agregar a tu solicitud</p><ul class="temas-wa">${lista(a.temas).map((t) =>
        `<li><button type="button" data-servicio="${esc(llave(a.corto, t))}" aria-pressed="false"><span>${esc(t)}</span><i class="mas" aria-hidden="true">+</i></button></li>`).join('')}</ul>` : ''}
      <div class="carrito-acciones"><a href="#cita" class="btn btn-oro" data-cerrar-ir>Pedir cita o cotización ${flecha}</a>${botonWa(msgServicio(a), 'Consultar por WhatsApp', 'btn-linea')}</div>`);
    pintarCarrito();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-area]'); if (b) { temasArea(b.dataset.area); return; }
    const p = e.target.closest('[data-ir-area]'); if (p) { const t = $('#area-' + CSS.escape(p.dataset.irArea)); if (t) { t.classList.remove('resalta'); void t.offsetWidth; t.classList.add('resalta'); } }
  });

  /* ===== La firma ===== */
  function pintarFirma() {
    const f = D.firma, tit = String(f.titulo || ''), k = tit.indexOf(' en ');
    $('#firmaTitulo').innerHTML = k > 0 ? `${esc(tit.slice(0, k))} <em>${esc(tit.slice(k + 1))}</em>` : esc(tit);
    $('#firmaTexto').textContent = f.texto || '';
    $('#firmaCita').textContent = f.cita || ''; $('#firmaCita').closest('blockquote').hidden = !f.cita;
    if (D.portada.foto_firma) $('#firmaFoto').src = D.portada.foto_firma;
    $('#pilares').innerHTML = (f.diferenciales || []).filter((x) => x && x.t).map((x, i) => `<li class="pilar revelar"><span class="pilar-n">${String(i + 1).padStart(2, '0')}</span><strong>${esc(x.t)}</strong><p>${esc(x.d)}</p></li>`).join('');
    const extra = [f.mision && ['Misión', `<p>${esc(f.mision)}</p>`], f.vision && ['Visión', `<p>${esc(f.vision)}</p>`],
      lista(f.valores).length && ['Valores', `<ul>${lista(f.valores).map((v) => `<li>${esc(v)}</li>`).join('')}</ul>`]].filter(Boolean);
    const fx = $('#firmaExtra'); fx.hidden = !extra.length;
    fx.innerHTML = extra.map(([t, h]) => `<article class="revelar"><p class="eyebrow">${t}</p>${h}</article>`).join('');
    const frases = lista(f.cinta), sep = '<span class="sep" aria-hidden="true">✦</span>';
    const bloque = frases.map((t) => `<span>${esc(t)}</span>`).join(sep) + sep;
    $('#marquesina').innerHTML = frases.length ? bloque + `<span aria-hidden="true" style="display:contents">${bloque}</span>` : '';
  }

  /* ===== Cómo trabajamos ===== */
  const icoPaso = [
    '<path d="M8 10h32a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H22l-9 7v-7H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3zM14 20h20M14 26h12"/>',
    '<circle cx="21" cy="21" r="12"/><path d="M30 30l11 11M16 21l4 4 7-8"/>',
    '<path d="M10 26v-4a14 14 0 0 1 28 0v4"/><rect x="6" y="25" width="8" height="12" rx="3"/><rect x="34" y="25" width="8" height="12" rx="3"/><path d="M38 37c0 4-4 6-10 6"/>',
  ];
  const pintarPasos = () => ($('#pasos').innerHTML = (D.pasos || []).filter((p) => p && p.t).map((p, i) => `<li class="paso-col revelar" style="--n:${i}">
      <span class="paso-icono"><svg viewBox="0 0 48 48" aria-hidden="true">${icoPaso[i % 3]}</svg></span>
      <div class="paso-card"><span class="paso-n">${String(i + 1).padStart(2, '0')}</span><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p></div></li>`).join(''));

  /* ===== Equipo: sin foto se muestra una silueta (nunca fotos de stock) ===== */
  const silueta = '<svg viewBox="0 0 120 140" aria-hidden="true"><circle cx="60" cy="48" r="24"/><path d="M14 140c2-30 22-50 46-50s44 20 46 50z"/></svg>';
  const pintarEquipo = () => ($('#equipoLista').innerHTML = D.equipo.map((m, i) => `<li class="miembro revelar">
      <div class="miembro-foto${m.foto ? ' con-foto' : ''}">${m.foto ? `<img src="${esc(m.foto)}" alt="${esc(m.nombre)}" loading="lazy">` : silueta}
        <div class="miembro-capa"><button type="button" class="btn btn-claro btn-sm" data-perfil="${i}">Ver perfil</button></div></div>
      <div class="miembro-texto"><h3>${esc(m.nombre)}</h3><p class="cargo">${esc(m.cargo)}</p>${lista(m.especialidad).map((t) => `<p class="esp">${esc(t)}</p>`).join('')}</div></li>`).join(''));
  $('#equipoLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-perfil]'); if (!b) return;
    const m = D.equipo[+b.dataset.perfil], partes = m.nombre.split(' '), esp = lista(m.especialidad);
    let corte = partes.length > 2 ? partes.length - 2 : partes.length - 1;
    if (corte > 1 && /^(de|del|la|las|los)$/i.test(partes[corte])) corte--; // "Castro De Armas" va junto
    $('#perfilBarra').textContent = 'Conoce a ' + partes[0];
    $('#perfilCuerpo').innerHTML = `<div class="perfil-top">
        <div class="perfil-foto${m.foto ? ' con-foto' : ''}">${m.foto ? `<img src="${esc(m.foto)}" alt="${esc(m.nombre)}">` : silueta}</div>
        <div class="perfil-txt">
          <p class="perfil-eyebrow">${esc(m.cargo)}</p>
          <h2 id="perfilTitulo">${esc(partes.slice(0, corte).join(' '))} <span>${esc(partes.slice(corte).join(' '))}</span></h2>
          <p class="perfil-lead">${esc(m.bio || 'Hace parte del equipo de Litigar Group – Abogados & Asociados.')}</p>
          <div class="perfil-btns">${botonWa(`Hola, quiero agendar una cita con ${partes[0]}.`, 'Escribir por WhatsApp')}</div>
        </div>
      </div>
      <div class="perfil-tarjetas">
        <article class="pt pt-azul"><p class="perfil-eyebrow">${esp.length ? 'Perfil profesional' : 'En la firma'}</p>${(esp.length ? esp : [m.cargo]).map((t) => `<h3>${esc(t)}</h3>`).join('')}<p>Abogados y contadores en un mismo equipo. Antes de empezar te decimos, con franqueza, tus posibilidades.</p></article>
        <article class="pt pt-oro"><p class="perfil-eyebrow">Atención</p><h3>Valledupar y todo el país</h3><p>Presencial, videollamada o llamada, con atención virtual permanente para clientes nuevos y antiguos.</p></article>
      </div>`;
    $('#perfil').showModal(); $('#perfilCuerpo').scrollTop = 0;
  });
  const perfil = $('#perfil');
  perfil.addEventListener('click', (e) => { if (e.target === perfil || e.target.closest('[data-cerrar-perfil]')) perfil.close(); });

  /* ===== Artículos: los publicados desde el panel; mientras no haya ninguno, los temas de datos.js ===== */
  let arts = L.articulos;
  const filtros = $('#filtros');
  function pintarFiltros() {
    filtros.innerHTML = ['Todos', ...new Set(arts.map((a) => a.cat))].map((x, i) => `<button class="pestana" aria-pressed="${i === 0}" data-cat="${esc(x)}">${esc(x)}</button>`).join('');
  }
  function articulos(cat) {
    const xs = arts.filter((a) => cat === 'Todos' || a.cat === cat).sort((a, b) => b.fecha.localeCompare(a.fecha));
    $('#articulos').innerHTML = xs.length ? xs.map((a) => `<li><button class="articulo" data-art="${esc(a.titulo)}">
      <span class="fecha">${fecha(a.fecha)}</span><span class="cat">${esc(a.cat)}</span><span class="tit">${esc(a.titulo)}</span>${flecha}</button></li>`).join('')
      : '<li class="vacio">No hay artículos en esta categoría.</li>';
  }
  filtros.addEventListener('click', (e) => {
    const b = e.target.closest('.pestana'); if (!b) return;
    $$('.pestana', filtros).forEach((x) => x.setAttribute('aria-pressed', x === b));
    articulos(b.dataset.cat);
  });
  pintarFiltros(); articulos('Todos');
  $('#articulos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-art]'); if (!b) return;
    const art = arts.find((x) => x.titulo === b.dataset.art); if (!art) return;
    const min = Math.max(1, Math.round(String(art.contenido || art.resumen || '').split(/\s+/).length / 200));
    abrirCajon(`<p class="eyebrow">${esc(art.cat)} · ${fecha(art.fecha)} · ${min} min</p><h2 id="cajonTitulo">${esc(art.titulo)}</h2>${art.resumen ? `<p><strong>${esc(art.resumen)}</strong></p>` : ''}${String(art.contenido || '').split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
      ${botonWa(`Hola, leí el artículo «${art.titulo}» y quiero asesoría.`, 'Consultar sobre este tema', 'btn-tinta')}<p class="nota-prov">Información orientativa; no reemplaza la revisión de tu caso.</p>`);
  });

  /* ===== Contacto, preguntas y pie ===== */
  const telHref = (t) => 'tel:+57' + String(t).replace(/\D/g, '').replace(/^57(?=\d{10}$)/, '');
  const verNumero = (n) => { const d = String(n).replace(/\D/g, '').replace(/^57(?=\d{10}$)/, ''); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d; };
  const redes = () => [['Instagram', D.contacto.instagram], ['Facebook', D.contacto.facebook], ['TikTok', D.contacto.tiktok], ['LinkedIn', D.contacto.linkedin]].filter(([, u]) => /^https?:\/\//.test(u || ''));
  function pintarContacto() {
    const c = D.contacto, tels = lista(c.telefonos);
    const canal = (label, valor, href, ext) => `<li><a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}><small>${label}</small><strong>${esc(valor)}</strong></a></li>`;
    const fijo = (label, valor) => `<li><div class="pend"><small>${label}</small><strong>${esc(valor)}</strong></div></li>`;
    $('#canales').innerHTML = canal('WhatsApp', verNumero(c.whatsapp) || 'Escribir ahora', wa(), true)
      + tels.map((t) => canal('Teléfono', t, telHref(t))).join('')
      + (c.correo ? canal('Correo', c.correo, 'mailto:' + c.correo) : '')
      + redes().map(([n, u]) => canal(n, n === 'Instagram' ? '@' + u.replace(/\/+$/, '').split('/').pop() : 'Ver perfil', u, true)).join('')
      + (c.direccion ? fijo('Dirección', c.direccion) : '') + (c.horario ? fijo('Horario', c.horario) : '') + (c.ciudad ? fijo('Atención', c.ciudad) : '');
    $('#faqs').innerHTML = (D.faqs || []).filter((f) => f && f.p).map((f) => `<details><summary>${esc(f.p)}</summary><p>${esc(f.r)}</p></details>`).join('');
    $('.faqs-titulo').hidden = !(D.faqs || []).length;
    $('#hablemosTel').innerHTML = tels.length ? `O llámanos: ${tels.map((t) => `<a href="${esc(telHref(t))}">${esc(t)}</a>`).join(' · ')}` : '';
    $('#pieAreas').innerHTML = D.areas.map((a) => `<li><a href="#area-${esc(a.id)}" data-ir-area="${esc(a.id)}">${esc(a.corto)}</a></li>`).join('');
    $('#pieContacto').innerHTML = `<li><a href="${esc(wa())}" target="_blank" rel="noopener">WhatsApp</a></li>` + tels.map((t) => `<li><a href="${esc(telHref(t))}">${esc(t)}</a></li>`).join('')
      + (c.correo ? `<li><a href="mailto:${esc(c.correo)}">${esc(c.correo)}</a></li>` : '') + redes().map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${n}</a></li>`).join('');
    fotosRotando('contactoFotos', D.portada.fotos_contacto, 'Equipo de Litigar atendiendo llamadas');
    if (D.portada.foto_articulos) $('#artFoto').src = D.portada.foto_articulos;
  }

  /* ===== Formulario de cita o cotización: arma el mensaje y abre WhatsApp ===== */
  const cf = $('#citaForm'), cErr = $('#citaError'), cFecha = $('#c-fecha'), hoy = new Date();
  const iso = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  cFecha.min = iso(hoy); cFecha.max = iso(new Date(+hoy + 120 * 864e5));
  const esCita = () => $('input[name=tipo]:checked', cf).value === 'cita';
  function pintarTipo() {
    $('#soloCita').hidden = !esCita(); cf.classList.toggle('es-cotizacion', !esCita());
    $('#citaNota').textContent = 'Los campos con * son obligatorios.' + (esCita() ? ' La fecha es una preferencia; la cita queda confirmada cuando el equipo te responda.' : '');
  }
  cf.addEventListener('change', (e) => { if (e.target.name === 'tipo') pintarTipo(); }); pintarTipo();
  cf.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = (id) => $('#' + id).value.trim();
    const falla = [['c-nombre', v('c-nombre').length >= 3, 'Escribe tu nombre y apellido.'],
      ['c-correo', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('c-correo')), 'Revisa el correo electrónico.'],
      ['c-tel', /^[+\d\s()-]{7,20}$/.test(v('c-tel')), 'Revisa el número de teléfono.'],
      ['c-fecha', !esCita() || cFecha.validity.valid, 'Elige una fecha desde hoy y dentro de los próximos cuatro meses.'],
      ['c-mensaje', v('c-mensaje').length >= 10, 'Cuéntanos brevemente tu caso en el mensaje.'],
      ['c-consent', $('#c-consent').checked, 'Debes autorizar el tratamiento de datos para continuar.']].find(([, ok]) => !ok);
    $$('.campo.mal', cf).forEach((x) => x.classList.remove('mal'));
    cErr.textContent = falla ? falla[2] : '';
    if (falla) { const i = $('#' + falla[0]), c = i.closest('.campo'); if (c) c.classList.add('mal'); i.focus(); return; }
    const msg = [`*Solicitud desde la página web: ${esCita() ? 'agendar cita' : 'cotización'}*`, '',
      `*Nombre:* ${v('c-nombre')}`, `*Teléfono:* ${v('c-tel')}`, `*Correo:* ${v('c-correo')}`,
      ...(carrito.length ? ['', '*Servicios de interés:*', ...carrito.map((x) => `- ${x.tema} (${x.area})`)] : []),
      ...(esCita() ? ['', `*Modalidad:* ${$('input[name=modalidad]:checked', cf).value}`, `*Fecha preferida:* ${cFecha.value ? fecha(cFecha.value) : 'Sin preferencia'}`, `*Franja:* ${v('c-franja') || 'Sin preferencia'}`] : []),
      '', '*Mi caso:*', v('c-mensaje'), '', 'Autorizo el tratamiento de mis datos personales para atender esta solicitud.'].join('\n');
    // Aquí no se sabe si la persona pulsó enviar en WhatsApp: se conserva todo y puede abrirlo de nuevo
    const listo = $('#citaListo');
    listo.innerHTML = `<svg class="check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>
      <h3 tabindex="-1">Tu mensaje está listo</h3><p>Se abrió WhatsApp con tus datos. <strong>Pulsa enviar en el chat</strong> para que nos llegue tu solicitud.</p>
      ${botonWa(msg, '¿No se abrió? Abrir WhatsApp')}<br><button type="button" class="btn btn-linea btn-sm" data-cita="volver">Corregir datos</button><button type="button" class="btn btn-linea btn-sm" data-cita="nueva">Hacer otra solicitud</button>`;
    $('#citaCuerpo').hidden = true; listo.hidden = false; $('h3', listo).focus({ preventScroll: true }); cf.scrollIntoView({ block: 'nearest' });
    const w = window.open(wa(msg), '_blank'); if (w) w.opener = null; else location.href = wa(msg);
  });
  $('#citaListo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cita]'); if (!b) return;
    if (b.dataset.cita === 'nueva') { cf.reset(); guardarCarrito([]); pintarTipo(); }
    $('#citaListo').hidden = true; $('#citaCuerpo').hidden = false; $('#c-nombre').focus();
  });

  /* ===== Ventanas legales ===== */
  const modal = $('#modal');
  const legales = () => ({
    privacidad: `<h2>Política de privacidad</h2>
      <p>Este sitio no guarda los datos que escribes en el formulario: con ellos se arma el mensaje que tú envías por WhatsApp. Los servicios que agregas a tu solicitud quedan solo en tu navegador. Cuando nos escribes por WhatsApp, por teléfono o por correo, usamos tus datos solo para atenderte. Para conocer, actualizar o suprimir tus datos escribe a ${esc(D.contacto.correo)}.</p>`,
    datos: `<h2>Tratamiento de datos personales</h2><p class="nota-prov">Ley 1581 de 2012</p>
      <p>Al escribirnos, autorizas a Litigar Group S.A.S. a tratar tus datos personales para atender tu consulta y contactarte. Puedes conocer, actualizar, rectificar y suprimir tus datos, y revocar la autorización, escribiendo a ${esc(D.contacto.correo)}.</p>`,
  });
  $('[data-cerrar]', modal).addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  document.addEventListener('click', (e) => { const m = e.target.closest('[data-modal]'); if (m) { $('#modalCuerpo').innerHTML = legales()[m.dataset.modal]; modal.showModal(); } });

  /* ===== Pintar todo (al cargar y cuando llega lo editado en el panel) ===== */
  function pintarTodo() {
    pintarWa(); pintarHero(); pintarCifras(); pintarFirma(); pintarServicios(); pintarPasos(); pintarEquipo(); pintarContacto(); pintarCarrito();
    observar(); magnetico();
  }

  /* ===== Movimiento ===== */
  const prog = $('#progreso');
  const enVista = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const paralaje = $$('[data-vel]'), palabras = $('#palabras');
  let pedido = false;
  function cuadro() {
    pedido = false;
    prog.style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`;
    if (reducir) return;
    const hf = $('#heroFotos'); if (hf && scrollY < innerHeight) hf.style.translate = `0 ${scrollY * .25}px`;
    paralaje.forEach((el) => { if (!enVista(el)) return; const r = el.getBoundingClientRect(); el.style.translate = `0 ${(r.top + r.height / 2 - innerHeight / 2) * +el.dataset.vel}px`; });
    if (enVista(palabras)) palabras.style.transform = `translateX(${-((scrollY * .35) % (palabras.scrollWidth / 3 || 1))}px)`;
  }
  addEventListener('scroll', () => { if (!pedido) { pedido = true; requestAnimationFrame(cuadro); } }, { passive: true });
  // Botones dorados con leve atracción magnética
  function magnetico() {
    if (reducir || !puntero) return;
    $$('.btn-oro:not([data-mag])').forEach((b) => {
      b.dataset.mag = '1';
      b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * .12}px ${(e.clientY - r.top - r.height / 2) * .2}px`; });
      b.addEventListener('pointerleave', () => (b.style.translate = ''));
    });
  }
  if (!reducir) {
    // Titulares que suben palabra por palabra (los que no se editan desde el panel)
    $$('h2.revelar:not([id])').forEach((h) => {
      if (h.children.length) return;
      h.classList.add('partir');
      h.innerHTML = h.textContent.trim().split(/\s+/).map((w, i) => `<span class="pal"><span style="--i:${i}">${esc(w)}</span></span>`).join(' ');
    });
    const obsOdo = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('gira'); obsOdo.unobserve(en.target); }
    }), { threshold: .5 });
    $$('.c3').forEach((el) => obsOdo.observe(el));
  }

  pintarTodo(); cuadro();

  /* ===== Lo editado en el panel (Supabase). RLS solo entrega lo público. ===== */
  if (C.supabaseUrl && C.supabaseKey) {
    const leer = (ruta) => fetch(`${C.supabaseUrl}/rest/v1/${ruta}`, { headers: { apikey: C.supabaseKey, Authorization: `Bearer ${C.supabaseKey}` } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([leer('contenido_sitio?select=clave,valor'), leer('especialidades?select=*&publicada=is.true&order=orden')]).then(([cont, esp]) => {
      let cambio = false;
      (cont || []).forEach(({ clave, valor }) => {
        if (!(clave in D) || valor == null) return;
        D[clave] = clave === 'contacto' || clave === 'portada' || clave === 'firma' ? Object.assign({}, D[clave], valor) : valor; cambio = true;
      });
      if (Array.isArray(esp) && esp.length) {
        // Lo que falte en Supabase se completa con datos.js (mismo id)
        D.areas = esp.map((a) => { const base = L.areas.find((x) => x.id === a.id) || {};
          return { id: a.id, nombre: a.nombre, corto: a.corto, resumen: a.resumen, temas: a.temas || [], palabra: a.palabra || base.palabra,
            grupo: a.grupo || base.grupo, icono: a.icono || base.icono, imagen: a.imagen || '', mensaje_wa: a.mensaje_wa || '' }; }); cambio = true;
      }
      if (cambio) pintarTodo();
    });
    leer('articulos?select=titulo,resumen,contenido,publicado_en,actualizado,categorias_articulo(nombre)&publicado=is.true&order=publicado_en.desc').then((xs) => {
      if (!Array.isArray(xs) || !xs.length) return;
      arts = xs.map((a) => { const d = new Date(a.publicado_en || a.actualizado);
        return { titulo: a.titulo, resumen: a.resumen, contenido: a.contenido, cat: (a.categorias_articulo || {}).nombre || 'General',
          fecha: new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }; });
      pintarFiltros(); articulos('Todos');
    });
  }
})();
