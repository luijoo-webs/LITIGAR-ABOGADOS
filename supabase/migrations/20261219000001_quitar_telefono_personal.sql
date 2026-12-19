-- La firma solo publica el teléfono de la oficina; se quita el personal sin tocar lo demás.
update public.contenido_sitio set valor = jsonb_set(valor, '{telefonos}', (valor -> 'telefonos') - '318 239 1588')
where clave = 'contacto';

select valor -> 'telefonos' as telefonos, valor ->> 'whatsapp' as whatsapp from public.contenido_sitio where clave = 'contacto';
