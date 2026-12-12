-- Sitio corporativo: el panel solo edita el contenido público de la página (servicios, textos, contacto, fotos, equipo, artículos).
-- No borra ninguna tabla: las de solicitudes, casos, clientes, finanzas, tareas y agenda quedan intactas pero sin uso.
begin;

-- Cualquier persona activa del panel puede editar el contenido; solo el administrador maneja los accesos (Edge Function invitar).
create or replace function public.edita_sitio() returns boolean language sql stable set search_path = public as $$ select public.es_staff() $$;

-- Servicios: datos visuales y mensaje de WhatsApp propios
alter table public.especialidades
  add column if not exists palabra text not null default '',
  add column if not exists grupo text not null default 'Abogados',
  add column if not exists icono text not null default '',
  add column if not exists imagen text not null default '',
  add column if not exists mensaje_wa text not null default '';

drop policy if exists edit_especialidades on public.especialidades;
create policy edit_especialidades on public.especialidades for all to authenticated using (public.edita_sitio()) with check (public.edita_sitio());
drop policy if exists edit_contenido on public.contenido_sitio;
create policy edit_contenido on public.contenido_sitio for all to authenticated using (public.edita_sitio()) with check (public.edita_sitio());
drop policy if exists edit_articulos on public.articulos;
create policy edit_articulos on public.articulos for all to authenticated using (public.edita_sitio()) with check (public.edita_sitio());
drop policy if exists edit_categorias on public.categorias_articulo;
create policy edit_categorias on public.categorias_articulo for all to authenticated using (public.edita_sitio()) with check (public.edita_sitio());
drop policy if exists sitio_escribir on storage.objects;
create policy sitio_escribir on storage.objects for insert to authenticated with check (bucket_id = 'sitio' and public.edita_sitio());
drop policy if exists sitio_editar on storage.objects;
create policy sitio_editar on storage.objects for update to authenticated using (bucket_id = 'sitio' and public.edita_sitio());
drop policy if exists sitio_borrar on storage.objects;
create policy sitio_borrar on storage.objects for delete to authenticated using (bucket_id = 'sitio' and public.edita_sitio());

-- La página ya no recibe solicitudes: el público deja de poder llamar a estas funciones
revoke execute on function public.solicitar_cita(jsonb) from public, anon, authenticated;
revoke execute on function public.crear_solicitud(jsonb) from public, anon, authenticated;

-- Servicios que muestra hoy la página
insert into public.especialidades (id, nombre, corto, resumen, temas, orden, publicada, palabra, grupo, icono) values
  ('familia', 'Derecho de Familia', 'Familia', 'Defendemos a madres y padres que no reciben la cuota de sus hijos, y protegemos el patrimonio de quienes enfrentan un divorcio o una herencia.', array['Cuota de alimentos', 'Divorcio', 'Protección del patrimonio en un divorcio', 'Herencias y sucesiones']::text[], 1, true, 'familia', 'Abogados', 'familia'),
  ('laboral', 'Derecho Laboral', 'Laboral', 'Recuperamos las prestaciones sociales y las acreencias laborales que se le deben al trabajador.', array['Recuperación de prestaciones sociales', 'Liquidación no pagada', 'Años trabajados sin pago de prestaciones']::text[], 2, true, 'trabajo', 'Abogados', 'laboral'),
  ('tributario', 'Contable y Tributario', 'Contable', 'Contadores especialistas en declaraciones de renta de persona natural y jurídica, revisoría fiscal y asesoría en impuestos.', array['Declaración de renta (persona natural y jurídica)', 'Declaraciones tributarias', 'Revisoría fiscal', 'Facturación electrónica: resolución e implementación', 'Creación y liquidación de empresas', 'Renovación de Cámara de Comercio, Industria y Comercio y RUP', 'Información exógena', 'Asesoría financiera y tributaria']::text[], 3, true, 'empresa', 'Contadores', 'tributario'),
  ('penal', 'Derecho Penal', 'Penal', 'Defensa en todo tipo de delitos. Defendemos la inocencia de las personas.', array['Defensa penal']::text[], 4, true, 'libertad', 'Abogados', 'penal'),
  ('civil', 'Derecho Civil', 'Civil', 'Nos especializamos en contratos, obligaciones entre partes y cobro coactivo de cartera.', array['Contratos', 'Obligaciones entre partes', 'Cobro de cartera']::text[], 5, true, 'patrimonio', 'Abogados', 'civil'),
  ('seguridad-social', 'Seguridad Social y Pensiones', 'Seguridad social', 'Asesoría en pensiones y seguridad social.', array['Pensiones']::text[], 6, true, 'pensión', 'Abogados', 'seguridad-social')
on conflict (id) do update set nombre = excluded.nombre, corto = excluded.corto, resumen = excluded.resumen, temas = excluded.temas,
  orden = excluded.orden, publicada = true, palabra = excluded.palabra, grupo = excluded.grupo, icono = excluded.icono;

-- Textos, contacto, fotos y equipo que muestra hoy la página
insert into public.contenido_sitio (clave, valor) values
  ('contacto', '{"whatsapp":"573150506085","mensaje":"Hola, quiero recibir información sobre los servicios de Litigar.","telefonos":["315 050 6085","318 239 1588"],"correo":"info@litigar.co","ciudad":"Sede en Valledupar · virtual en todo el país","direccion":"","horario":"","instagram":"https://www.instagram.com/litigar.abogados/","facebook":"","tiktok":"","linkedin":""}'::jsonb),
  ('firma', '{"titulo":"Abogados y contadores en un mismo equipo.","texto":"Fundada por el Dr. Gustavo Andrés Chaves Calderón y el contador Luis David Mieles Castilla. Tu caso jurídico y contable en un solo lugar, con un servicio humano y el respaldo de la marca Litigar Group.","cita":"Te explicamos con franqueza tus posibilidades.","mision":"","vision":"","valores":[],"diferenciales":[{"t":"Abogados y contadores","d":"Lo jurídico y lo contable, resueltos por el mismo equipo."},{"t":"Servicio humano","d":"Te escuchamos y te decimos tus posibilidades antes de empezar."},{"t":"Atención virtual permanente","d":"Desde Valledupar, para clientes de todo el país."}],"cinta":["Respuesta rápida y sin compromiso","Valledupar · Cesar","Asesoría personalizada","Abogados y contadores en un mismo equipo","Acompañamiento en todo tu proceso","Atención virtual en todo el país","Te decimos con franqueza tus posibilidades"]}'::jsonb),
  ('pasos', '[{"t":"Nos cuentas tu caso","d":"Por WhatsApp, por teléfono o en nuestra oficina de Valledupar."},{"t":"Estudiamos todas las opciones","d":"Antes de empezar te decimos con franqueza tus posibilidades. Los honorarios parten de esa evaluación."},{"t":"Te acompañamos en tu mejor decisión","d":"Atención virtual permanente para clientes nuevos y antiguos."}]'::jsonb),
  ('portada', '{"sello":"Litigar Group · Abogados & Contadores","bajada":"Derecho y finanzas en un mismo equipo. Te decimos con franqueza tus posibilidades antes de empezar.","fotos":["assets/img/fotos/gustavo-frente.jpg","assets/img/fotos/daniel-lado.jpg","assets/img/fotos/luis-frente.jpg","assets/img/fotos/gustavo-llamada.jpg","assets/img/fotos/daniel-frente.jpg","assets/img/fotos/luis-lado.jpg"],"foto_cifras":"assets/img/fotos/oficina-reunion.jpg","foto_firma":"assets/img/fotos/equipo-tres.jpg","foto_servicios":"assets/img/fotos/oficina-escritorio.jpg","foto_articulos":"assets/img/fotos/gustavo-lectura.jpg","fotos_contacto":["assets/img/fotos/gustavo-llamada.jpg","assets/img/fotos/daniel-llamada.jpg","assets/img/fotos/luis-llamada.jpg"]}'::jsonb),
  ('equipo', '[{"nombre":"Gustavo Andrés Chaves Calderón","cargo":"Abogado · Socio fundador","especialidad":["Abogado Especialista en Derecho Civil y de Familia","Abogado Especialista en Derecho Laboral y Seguridad Social"],"bio":"Fundó Litigar con un servicio de atención personalizada.","foto":"assets/img/fotos/gustavo-frente.jpg"},{"nombre":"Luis David Mieles Castilla","cargo":"Contador · Socio directivo","especialidad":["Contador Especialista en Revisoría Fiscal y Auditoría Forense"],"bio":"Se unió al socio fundador para ofrecer una firma de abogados y contadores que no deja de lado la humanización del servicio.","foto":"assets/img/fotos/luis-frente.jpg"},{"nombre":"Daniel David Castro De Armas","cargo":"Abogado","especialidad":["Abogado Especialista en Derecho Penal – Universidad Externado de Colombia"],"bio":"","foto":"assets/img/fotos/daniel-frente.jpg"},{"nombre":"Laura Patricia Barros Córdoba","cargo":"Abogada auxiliar asociada","especialidad":[],"bio":"","foto":""},{"nombre":"Alexandra Manosalva","cargo":"Auxiliar jurídico","especialidad":[],"bio":"","foto":""},{"nombre":"Yamith Enrique Bornachera Arrieta","cargo":"Marketing jurídico","especialidad":[],"bio":"","foto":"assets/img/fotos/yamith-frente.jpg"}]'::jsonb),
  ('faqs', '[{"p":"¿La primera consulta tiene costo?","r":"Depende del caso. Cuéntanos tu situación y te diremos desde el inicio si la consulta tiene costo."},{"p":"¿Atienden de forma virtual?","r":"Sí. Tenemos sede presencial en Valledupar y atendemos de forma virtual en todo el país."},{"p":"¿Cuánto es la cuota alimentaria que le corresponde a mi hijo?","r":"No hay una cifra única: se fija según las necesidades del menor y la capacidad económica de quien debe pagarla, por acuerdo entre los padres o por decisión de un juez. Revisamos tu caso y te orientamos para solicitarla o hacerla cumplir."},{"p":"No me pagaron la liquidación, o trabajé años y no me pagaron nada. ¿Qué hago?","r":"Reúne lo que tengas (contrato, desprendibles de pago, mensajes, certificados) y escríbenos. Nos especializamos en recuperar prestaciones sociales: revisamos qué se te debe y cómo reclamarlo. Estos derechos tienen plazos para reclamarse, así que conviene no esperar."},{"p":"Me quiero divorciar y no me dan la firma","r":"Si no hay acuerdo, el divorcio puede tramitarse ante un juez por las causales que establece la ley, sin la firma de la otra persona. Te explicamos cuál aplica en tu caso."},{"p":"Tengo una sanción de la DIAN y no sé qué hacer","r":"Revisa la fecha en que te notificaron: los plazos para responder son cortos. Nuestros contadores revisan el acto y te orientan para responder o corregir."},{"p":"¿Cómo hago mi declaración de renta?","r":"Te ayudamos a revisar si estás obligado a declarar, a reunir los documentos y a presentarla, tanto para personas naturales como para empresas."},{"p":"¿Escribirles me compromete a algo?","r":"No. Escribirnos solo nos permite revisar tu situación. Ni tú ni la firma adquieren un compromiso por hacerlo."},{"p":"¿Qué pasa con la información que les envío?","r":"Se trata de forma confidencial y solo para atenderte, conforme a la política de tratamiento de datos personales."}]'::jsonb)
on conflict (clave) do update set valor = excluded.valor, actualizado = now();

commit;
