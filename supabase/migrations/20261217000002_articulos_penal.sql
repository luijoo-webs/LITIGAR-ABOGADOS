-- Pedido (2026-12-17): las preguntas de derecho van en Artículos por categoría (nueva: Penal); en Preguntas frecuentes queda solo lo de la firma.
-- Se guardan también los seis artículos que el sitio traía por defecto: al publicar el primero en la base, esos dejan de mostrarse.
begin;
insert into public.categorias_articulo (nombre, slug) values ('Penal','penal'),('Familia','familia'),('Laboral','laboral'),('Contable','contable') on conflict do nothing;

insert into public.articulos (titulo, slug, categoria_id, resumen, contenido, publicado, publicado_en)
select v.titulo, v.slug, c.id, v.resumen, v.contenido, true, v.fecha::timestamptz
from (values
  ('¿Qué diferencia hay entre imputado y acusado?', 'que-diferencia-hay-entre-imputado-y-acusado', 'Penal', '', 'Es la etapa del proceso. Eres imputado desde que la Fiscalía te comunica formalmente, ante un juez, que te investiga por un delito, o desde la captura si ocurre antes. Eres acusado cuando la Fiscalía presenta la acusación para llevar el caso a juicio. En ambos casos se presume tu inocencia.', '2026-12-17 12:59:00-05'),
  ('¿Puede una persona ser capturada sin orden judicial?', 'puede-una-persona-ser-capturada-sin-orden-judicial', 'Penal', '', 'Sí, pero es la excepción. Ocurre sobre todo en flagrancia: cuando alguien es sorprendido cometiendo un delito o capturado inmediatamente después. También, en casos excepcionales, la Fiscalía puede ordenar la captura por escrito si no hay un juez disponible. En todo caso, la persona debe quedar a disposición de un juez a más tardar dentro de las 36 horas siguientes.', '2026-12-17 12:58:00-05'),
  ('¿Qué diferencia hay entre allanamiento a cargos y preacuerdo?', 'que-diferencia-hay-entre-allanamiento-a-cargos-y-preacuerdo', 'Penal', '', 'En el allanamiento a cargos aceptas los cargos tal como los formula la Fiscalía, y la ley prevé una rebaja de pena según el momento en que lo hagas. En el preacuerdo, tu defensa y la Fiscalía negocian los términos, por ejemplo los cargos o la pena. Ambos los revisa un juez y retractarse después es muy difícil, así que asesórate antes de aceptar.', '2026-12-17 12:57:00-05'),
  ('Si me capturan, ¿qué debo hacer?', 'si-me-capturan-que-debo-hacer', 'Penal', '', 'Mantén la calma y no te resistas. Pregunta por qué te capturan y quién lo ordenó, pide que le avisen a un familiar o a quien tú indiques y solicita hablar con un abogado. Tienes derecho a guardar silencio: lo que digas puede usarse en tu contra. Si no tienes abogado, el Estado debe asignarte un defensor público.', '2026-12-17 12:56:00-05'),
  ('¿Pueden allanar mi casa sin orden previa de un juez?', 'pueden-allanar-mi-casa-sin-orden-previa-de-un-juez', 'Penal', '', 'Sí. En Colombia el allanamiento lo ordena normalmente un fiscal, por escrito y con motivos fundados, y un juez revisa después si fue legal. Solo puede hacerse sin esa orden en casos excepcionales, como la flagrancia, una emergencia o si tú lo autorizas de forma expresa y libre. Puedes pedir que te muestren la orden y dejar tus desacuerdos en el acta.', '2026-12-17 12:55:00-05'),
  ('¿Cuánto es la cuota alimentaria que le corresponde a mi hijo?', 'cuanto-es-la-cuota-alimentaria-que-le-corresponde-a-mi-hijo', 'Familia', '', 'No hay una cifra única: se fija según las necesidades del menor y la capacidad económica de quien debe pagarla, por acuerdo entre los padres o por decisión de un juez. Revisamos tu caso y te orientamos para solicitarla o hacerla cumplir.', '2026-12-17 12:54:00-05'),
  ('Me quiero divorciar y no me dan la firma', 'me-quiero-divorciar-y-no-me-dan-la-firma', 'Familia', '', 'Si no hay acuerdo, el divorcio puede tramitarse ante un juez por las causales que establece la ley, sin la firma de la otra persona. Te explicamos cuál aplica en tu caso.', '2026-12-17 12:53:00-05'),
  ('No me pagaron la liquidación, o trabajé años y no me pagaron nada. ¿Qué hago?', 'no-me-pagaron-la-liquidacion-o-trabaje-anos-y-no-me-pagaron-nada-que-hago', 'Laboral', '', 'Reúne lo que tengas (contrato, desprendibles de pago, mensajes, certificados) y escríbenos. Nos especializamos en recuperar prestaciones sociales: revisamos qué se te debe y cómo reclamarlo. Estos derechos tienen plazos para reclamarse, así que conviene no esperar.', '2026-12-17 12:52:00-05'),
  ('Tengo una sanción de la DIAN y no sé qué hacer', 'tengo-una-sancion-de-la-dian-y-no-se-que-hacer', 'Contable', '', 'Revisa la fecha en que te notificaron: los plazos para responder son cortos. Nuestros contadores revisan el acto y te orientan para responder o corregir.', '2026-12-17 12:51:00-05'),
  ('¿Cómo hago mi declaración de renta?', 'como-hago-mi-declaracion-de-renta', 'Contable', '', 'Te ayudamos a revisar si estás obligado a declarar, a reunir los documentos y a presentarla, tanto para personas naturales como para empresas.', '2026-12-17 12:50:00-05'),
  ('¿Declaras renta? Lo que conviene revisar antes de presentar', 'declaras-renta-lo-que-conviene-revisar-antes-de-presentar', 'Contable', 'Quiénes deben declarar, qué documentos reunir y qué hacer si ya presentaste con errores.', '', '2026-11-18 12:00:00-05'),
  ('La inasistencia alimentaria también es un delito', 'la-inasistencia-alimentaria-tambien-es-un-delito', 'Familia', 'Sobre las consecuencias de no cumplir la cuota alimentaria.', '', '2026-11-10 12:00:00-05'),
  ('¿Conoces el despido indirecto?', 'conoces-el-despido-indirecto', 'Laboral', 'Cuándo el trabajador puede terminar el contrato por causas atribuibles al empleador.', '', '2026-11-02 12:00:00-05'),
  ('¿A los 18 o a los 25 años se quita la cuota de alimentos?', 'a-los-18-o-a-los-25-anos-se-quita-la-cuota-de-alimentos', 'Familia', 'Sobre la duración de la obligación alimentaria con hijos mayores de edad.', '', '2026-10-25 12:00:00-05'),
  ('Un accidente antes de entrar al trabajo, ¿puede ser laboral?', 'un-accidente-antes-de-entrar-al-trabajo-puede-ser-laboral', 'Laboral', 'Sobre un pronunciamiento de la Corte Suprema de Justicia.', '', '2026-10-15 12:00:00-05'),
  ('Impugnación de paternidad: plazos y pruebas', 'impugnacion-de-paternidad-plazos-y-pruebas', 'Familia', 'Sobre el proceso y la prueba de ADN.', '', '2026-10-05 12:00:00-05')
) as v(titulo, slug, cat, resumen, contenido, fecha)
join public.categorias_articulo c on c.nombre = v.cat
on conflict (slug) do nothing;

update public.contenido_sitio c
set valor = (select coalesce(jsonb_agg(e order by n), '[]') from jsonb_array_elements(c.valor) with ordinality as t(e, n)
             where e->>'p' not in (
  '¿Qué diferencia hay entre imputado y acusado?',
  '¿Puede una persona ser capturada sin orden judicial?',
  '¿Qué diferencia hay entre allanamiento a cargos y preacuerdo?',
  'Si me capturan, ¿qué debo hacer?',
  '¿Pueden allanar mi casa sin orden previa de un juez?',
  '¿Cuánto es la cuota alimentaria que le corresponde a mi hijo?',
  'Me quiero divorciar y no me dan la firma',
  'No me pagaron la liquidación, o trabajé años y no me pagaron nada. ¿Qué hago?',
  'Tengo una sanción de la DIAN y no sé qué hacer',
  '¿Cómo hago mi declaración de renta?')),
    actualizado = now()
where c.clave = 'faqs';
commit;
