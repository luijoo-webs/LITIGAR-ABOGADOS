-- Pedido de la firma (2026-12-17): cinco preguntas frecuentes de derecho penal, antes de "¿Escribirles me compromete a algo?".
-- Base: Constitución arts. 28 y 32; Ley 906 de 2004 arts. 126, 219, 229, 230, 237, 286, 293, 300-303, 350-354.
-- Conserva las preguntas existentes; si ya se agregaron, no hace nada.
update public.contenido_sitio c
set valor = (
      select coalesce(jsonb_agg(e order by n) filter (where n < corte), '[]') || $faq$[
 {
  "p": "¿Qué diferencia hay entre imputado y acusado?",
  "r": "Es la etapa del proceso. Eres imputado desde que la Fiscalía te comunica formalmente, ante un juez, que te investiga por un delito, o desde la captura si ocurre antes. Eres acusado cuando la Fiscalía presenta la acusación para llevar el caso a juicio. En ambos casos se presume tu inocencia."
 },
 {
  "p": "¿Puede una persona ser capturada sin orden judicial?",
  "r": "Sí, pero es la excepción. Ocurre sobre todo en flagrancia: cuando alguien es sorprendido cometiendo un delito o capturado inmediatamente después. También, en casos excepcionales, la Fiscalía puede ordenar la captura por escrito si no hay un juez disponible. En todo caso, la persona debe quedar a disposición de un juez a más tardar dentro de las 36 horas siguientes."
 },
 {
  "p": "¿Qué diferencia hay entre allanamiento a cargos y preacuerdo?",
  "r": "En el allanamiento a cargos aceptas los cargos tal como los formula la Fiscalía, y la ley prevé una rebaja de pena según el momento en que lo hagas. En el preacuerdo, tu defensa y la Fiscalía negocian los términos, por ejemplo los cargos o la pena. Ambos los revisa un juez y retractarse después es muy difícil, así que asesórate antes de aceptar."
 },
 {
  "p": "Si me capturan, ¿qué debo hacer?",
  "r": "Mantén la calma y no te resistas. Pregunta por qué te capturan y quién lo ordenó, pide que le avisen a un familiar o a quien tú indiques y solicita hablar con un abogado. Tienes derecho a guardar silencio: lo que digas puede usarse en tu contra. Si no tienes abogado, el Estado debe asignarte un defensor público."
 },
 {
  "p": "¿Pueden allanar mi casa sin orden previa de un juez?",
  "r": "Sí. En Colombia el allanamiento lo ordena normalmente un fiscal, por escrito y con motivos fundados, y un juez revisa después si fue legal. Solo puede hacerse sin esa orden en casos excepcionales, como la flagrancia, una emergencia o si tú lo autorizas de forma expresa y libre. Puedes pedir que te muestren la orden y dejar tus desacuerdos en el acta."
 }
]$faq$::jsonb
             || coalesce(jsonb_agg(e order by n) filter (where n >= corte), '[]')
      from (select e, n, coalesce(min(n) filter (where e->>'p' like '¿Escribirles me compromete%') over (), 999) as corte
            from jsonb_array_elements(c.valor) with ordinality as t(e, n)) x
    ),
    actualizado = now()
where c.clave = 'faqs' and c.valor::text not like '%imputado y acusado%'
returning jsonb_array_length(valor) as total;
