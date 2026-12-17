/* Contenido por defecto del sitio. Lo que se edita en el panel vive en Supabase (contenido_sitio y especialidades)
   y reemplaza a esto al cargar la página; si Supabase no responde, el sitio se ve igual con estos datos. */
(function () {
  const contacto = {
    whatsapp: '573150506085', // número que recibe los mensajes (con 57 delante); se cambia en el panel → Contacto
    mensaje: 'Hola, quiero recibir información sobre los servicios de Litigar.',
    telefonos: ['315 050 6085', '318 239 1588'],
    correo: 'info@litigar.co',
    ciudad: 'Sede en Valledupar · virtual en todo el país',
    direccion: '', // la firma prefiere no publicar dirección
    horario: '',
    instagram: 'https://www.instagram.com/litigar.abogados/',
    facebook: '', tiktok: '', linkedin: '',
  };

  // Servicios según el cuestionario respondido por la firma (2026-11). El orden pone primero lo que la firma quiere impulsar.
  const areas = [
    { id: 'familia', nombre: 'Derecho de Familia', corto: 'Familia', palabra: 'familia', grupo: 'Abogados', icono: 'familia',
      resumen: 'Defendemos a madres y padres que no reciben la cuota de sus hijos, y protegemos el patrimonio de quienes enfrentan un divorcio o una herencia.',
      temas: ['Cuota de alimentos', 'Divorcio', 'Protección del patrimonio en un divorcio', 'Herencias y sucesiones'] },
    { id: 'laboral', nombre: 'Derecho Laboral', corto: 'Laboral', palabra: 'trabajo', grupo: 'Abogados', icono: 'laboral',
      resumen: 'Recuperamos las prestaciones sociales y las acreencias laborales que se le deben al trabajador.',
      temas: ['Recuperación de prestaciones sociales', 'Liquidación no pagada', 'Años trabajados sin pago de prestaciones'] },
    { id: 'tributario', nombre: 'Contable y Tributario', corto: 'Contable', palabra: 'empresa', grupo: 'Contadores', icono: 'tributario',
      resumen: 'Contadores especialistas en declaraciones de renta de persona natural y jurídica, revisoría fiscal y asesoría en impuestos.',
      temas: ['Declaración de renta (persona natural y jurídica)', 'Declaraciones tributarias', 'Revisoría fiscal', 'Facturación electrónica: resolución e implementación',
        'Creación y liquidación de empresas', 'Renovación de Cámara de Comercio, Industria y Comercio y RUP', 'Información exógena', 'Asesoría financiera y tributaria'] },
    { id: 'penal', nombre: 'Derecho Penal', corto: 'Penal', palabra: 'libertad', grupo: 'Abogados', icono: 'penal',
      resumen: 'Defensa en todo tipo de delitos. Defendemos la inocencia de las personas.', temas: ['Defensa penal'] },
    { id: 'civil', nombre: 'Derecho Civil', corto: 'Civil', palabra: 'patrimonio', grupo: 'Abogados', icono: 'civil',
      resumen: 'Nos especializamos en contratos, obligaciones entre partes y cobro coactivo de cartera.', temas: ['Contratos', 'Obligaciones entre partes', 'Cobro de cartera'] },
    { id: 'seguridad-social', nombre: 'Seguridad Social y Pensiones', corto: 'Seguridad social', palabra: 'pensión', grupo: 'Abogados', icono: 'seguridad-social',
      resumen: 'Asesoría en pensiones y seguridad social.', temas: ['Pensiones'] },
  ];

  // Textos de la firma (panel → La firma). Misión y visión se muestran solo cuando la firma las escriba.
  const firma = {
    titulo: 'Abogados y contadores en un mismo equipo.',
    texto: 'Fundada por el Dr. Gustavo Andrés Chaves Calderón y el contador Luis David Mieles Castilla. Tu caso jurídico y contable en un solo lugar, con un servicio humano y el respaldo de la marca Litigar Group.',
    cita: 'Te explicamos con franqueza tus posibilidades.',
    casos: '200', // «+200 casos exitosos» en Litigar en cifras (dato de la firma, 2026-12-13)
    mision: '', vision: '', valores: [],
    diferenciales: [
      { t: 'Abogados y contadores', d: 'Lo jurídico y lo contable, resueltos por el mismo equipo.' },
      { t: 'Servicio humano', d: 'Te escuchamos y te decimos tus posibilidades antes de empezar.' },
      { t: 'Atención virtual permanente', d: 'Desde Valledupar, para clientes de todo el país.' },
    ],
    cinta: ['Respuesta rápida y sin compromiso', 'Valledupar · Cesar', 'Asesoría personalizada', 'Abogados y contadores en un mismo equipo',
      'Acompañamiento en todo tu proceso', 'Atención virtual en todo el país', 'Te decimos con franqueza tus posibilidades'],
  };

  // Pasos que pidió la firma (2026-12).
  const pasos = [
    { t: 'Nos cuentas tu caso', d: 'Por WhatsApp, por teléfono o en nuestra oficina de Valledupar.' },
    { t: 'Estudiamos todas las opciones', d: 'Antes de empezar te decimos con franqueza tus posibilidades. Los honorarios parten de esa evaluación.' },
    { t: 'Te acompañamos en tu mejor decisión', d: 'Atención virtual permanente para clientes nuevos y antiguos.' },
  ];

  // Fotos y textos de portada (panel → Fotos y portada). Las fotos de la sesión de la firma están en assets/img/fotos.
  const F = 'assets/img/fotos/';
  const portada = {
    sello: 'Abogados & Contadores · Valledupar',
    bajada: '', // vacío = la portada no muestra texto bajo el título
    columnas: [F + 'daniel-lado.jpg', F + 'gustavo-frente.jpg', F + 'luis-frente.jpg'], // portada: izquierda, centro, derecha
    // Se reparten en tres columnas: 1.ª, 4.ª, 7.ª izquierda; 2.ª, 5.ª, 8.ª centro; 3.ª, 6.ª, 9.ª derecha
    fotos: [F + 'daniel-lado.jpg', F + 'gustavo-frente.jpg', F + 'luis-frente.jpg', F + 'daniel-llamada.jpg', F + 'gustavo-llamada.jpg', F + 'luis-lado.jpg',
      F + 'daniel-frente.jpg', F + 'gustavo-brazos.jpg', F + 'luis-llamada.jpg'],
    foto_cifras: F + 'oficina-reunion.jpg',
    foto_firma: F + 'equipo-tres.jpg',
    foto_servicios: F + 'oficina-escritorio.jpg',
    foto_articulos: F + 'gustavo-lectura.jpg',
    fotos_contacto: [F + 'gustavo-llamada.jpg', F + 'daniel-llamada.jpg', F + 'luis-llamada.jpg'],
  };

  // Equipo según el cuestionario (panel → Equipo de la firma). Sin foto se muestra una silueta: nunca fotos de stock.
  const equipo = [
    { nombre: 'Gustavo Andrés Chaves Calderón', cargo: 'Abogado · Socio fundador',
      especialidad: ['Abogado Especialista en Derecho Civil y de Familia', 'Abogado Especialista en Derecho Laboral y Seguridad Social'],
      bio: 'Fundó Litigar con un servicio de atención personalizada.', foto: F + 'gustavo-frente.jpg' },
    { nombre: 'Luis David Mieles Castilla', cargo: 'Contador · Socio directivo', especialidad: ['Contador Especialista en Revisoría Fiscal y Auditoría Forense'],
      bio: 'Se unió al socio fundador para ofrecer una firma de abogados y contadores que no deja de lado la humanización del servicio.', foto: F + 'luis-frente.jpg' },
    { nombre: 'Daniel David Castro De Armas', cargo: 'Abogado', especialidad: ['Abogado Especialista en Derecho Penal – Universidad Externado de Colombia'], bio: '', foto: F + 'daniel-frente.jpg' },
    { nombre: 'Laura Patricia Barros Córdoba', cargo: 'Abogada auxiliar asociada', especialidad: [], bio: '', foto: F + 'laura-frente.jpg' },
    { nombre: 'Yamith Enrique Bornachera Arrieta', cargo: 'Marketing jurídico', especialidad: [], bio: '', foto: F + 'yamith-frente.jpg' },
  ];

  // Temas de ejemplo (basados en el Instagram de la firma) mientras no se publique ningún artículo desde el panel.
  const articulos = [
    { titulo: '¿Qué diferencia hay entre imputado y acusado?', cat: 'Penal', fecha: '2026-12-17', contenido: 'Es la etapa del proceso. Eres imputado desde que la Fiscalía te comunica formalmente, ante un juez, que te investiga por un delito, o desde la captura si ocurre antes. Eres acusado cuando la Fiscalía presenta la acusación para llevar el caso a juicio. En ambos casos se presume tu inocencia.' },
    { titulo: '¿Puede una persona ser capturada sin orden judicial?', cat: 'Penal', fecha: '2026-12-17', contenido: 'Sí, pero es la excepción. Ocurre sobre todo en flagrancia: cuando alguien es sorprendido cometiendo un delito o capturado inmediatamente después. También, en casos excepcionales, la Fiscalía puede ordenar la captura por escrito si no hay un juez disponible. En todo caso, la persona debe quedar a disposición de un juez a más tardar dentro de las 36 horas siguientes.' },
    { titulo: '¿Qué diferencia hay entre allanamiento a cargos y preacuerdo?', cat: 'Penal', fecha: '2026-12-17', contenido: 'En el allanamiento a cargos aceptas los cargos tal como los formula la Fiscalía, y la ley prevé una rebaja de pena según el momento en que lo hagas. En el preacuerdo, tu defensa y la Fiscalía negocian los términos, por ejemplo los cargos o la pena. Ambos los revisa un juez y retractarse después es muy difícil, así que asesórate antes de aceptar.' },
    { titulo: 'Si me capturan, ¿qué debo hacer?', cat: 'Penal', fecha: '2026-12-17', contenido: 'Mantén la calma y no te resistas. Pregunta por qué te capturan y quién lo ordenó, pide que le avisen a un familiar o a quien tú indiques y solicita hablar con un abogado. Tienes derecho a guardar silencio: lo que digas puede usarse en tu contra. Si no tienes abogado, el Estado debe asignarte un defensor público.' },
    { titulo: '¿Pueden allanar mi casa sin orden previa de un juez?', cat: 'Penal', fecha: '2026-12-17', contenido: 'Sí. En Colombia el allanamiento lo ordena normalmente un fiscal, por escrito y con motivos fundados, y un juez revisa después si fue legal. Solo puede hacerse sin esa orden en casos excepcionales, como la flagrancia, una emergencia o si tú lo autorizas de forma expresa y libre. Puedes pedir que te muestren la orden y dejar tus desacuerdos en el acta.' },
    { titulo: '¿Cuánto es la cuota alimentaria que le corresponde a mi hijo?', cat: 'Familia', fecha: '2026-12-17', contenido: 'No hay una cifra única: se fija según las necesidades del menor y la capacidad económica de quien debe pagarla, por acuerdo entre los padres o por decisión de un juez. Revisamos tu caso y te orientamos para solicitarla o hacerla cumplir.' },
    { titulo: 'Me quiero divorciar y no me dan la firma', cat: 'Familia', fecha: '2026-12-17', contenido: 'Si no hay acuerdo, el divorcio puede tramitarse ante un juez por las causales que establece la ley, sin la firma de la otra persona. Te explicamos cuál aplica en tu caso.' },
    { titulo: 'No me pagaron la liquidación, o trabajé años y no me pagaron nada. ¿Qué hago?', cat: 'Laboral', fecha: '2026-12-17', contenido: 'Reúne lo que tengas (contrato, desprendibles de pago, mensajes, certificados) y escríbenos. Nos especializamos en recuperar prestaciones sociales: revisamos qué se te debe y cómo reclamarlo. Estos derechos tienen plazos para reclamarse, así que conviene no esperar.' },
    { titulo: 'Tengo una sanción de la DIAN y no sé qué hacer', cat: 'Contable', fecha: '2026-12-17', contenido: 'Revisa la fecha en que te notificaron: los plazos para responder son cortos. Nuestros contadores revisan el acto y te orientan para responder o corregir.' },
    { titulo: '¿Cómo hago mi declaración de renta?', cat: 'Contable', fecha: '2026-12-17', contenido: 'Te ayudamos a revisar si estás obligado a declarar, a reunir los documentos y a presentarla, tanto para personas naturales como para empresas.' },
    { titulo: '¿Declaras renta? Lo que conviene revisar antes de presentar', cat: 'Contable', fecha: '2026-11-18',
      resumen: 'Quiénes deben declarar, qué documentos reunir y qué hacer si ya presentaste con errores.' },
    { titulo: 'La inasistencia alimentaria también es un delito', cat: 'Familia', fecha: '2026-11-10', resumen: 'Sobre las consecuencias de no cumplir la cuota alimentaria.' },
    { titulo: '¿Conoces el despido indirecto?', cat: 'Laboral', fecha: '2026-11-02', resumen: 'Cuándo el trabajador puede terminar el contrato por causas atribuibles al empleador.' },
    { titulo: '¿A los 18 o a los 25 años se quita la cuota de alimentos?', cat: 'Familia', fecha: '2026-10-25', resumen: 'Sobre la duración de la obligación alimentaria con hijos mayores de edad.' },
    { titulo: 'Un accidente antes de entrar al trabajo, ¿puede ser laboral?', cat: 'Laboral', fecha: '2026-10-15', resumen: 'Sobre un pronunciamiento de la Corte Suprema de Justicia.' },
    { titulo: 'Impugnación de paternidad: plazos y pruebas', cat: 'Familia', fecha: '2026-10-05', resumen: 'Sobre el proceso y la prueba de ADN.' },
  ];

  const faqs = [
    { p: '¿La primera consulta tiene costo?', r: 'Depende del caso. Cuéntanos tu situación y te diremos desde el inicio si la consulta tiene costo.' },
    { p: '¿Atienden de forma virtual?', r: 'Sí. Tenemos sede presencial en Valledupar y atendemos de forma virtual en todo el país.' },
    { p: '¿Escribirles me compromete a algo?', r: 'No. Escribirnos solo nos permite revisar tu situación. Ni tú ni la firma adquieren un compromiso por hacerlo.' },
    { p: '¿Qué pasa con la información que les envío?', r: 'Se trata de forma confidencial y solo para atenderte, conforme a la política de tratamiento de datos personales.' },
  ];

  window.LITIGAR = { contacto, areas, firma, pasos, portada, equipo, articulos, faqs };
})();
