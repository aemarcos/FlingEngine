# Robad: seguridad infantil y privacidad

## Controles incluidos en la versión 0.5.51

- El registro solicita la edad en años. No se solicita ni almacena la fecha completa de nacimiento.
- El servidor rechaza registros declarados por debajo de 13 años. Robad no crea cuentas infantiles hasta integrar un proceso real de consentimiento parental verificable.
- Las edades declaradas de 13 a 17 se guardan como grupo adolescente.
- Una edad declarada de 18 o más se guarda como `adult-pending`: ese perfil queda separado de adolescentes y no obtiene voz. Solo una verificación de edad confiable, realizada fuera de la autodeclaración, puede habilitar el grupo adulto.
- Las cuentas sin grupo de edad previo se tratan como adolescentes por defecto.
- El servidor separa los chats de juego, privados y de grupo por grupo de edad; aplica controles de bloqueo y filtra a usuarios bloqueados.
- El chat de voz está desactivado para adolescentes, invitados y adultos pendientes de verificación.
- Los filtros del servidor bloquean amenazas, solicitudes sexuales, intentos de sacar a menores fuera de Robad, datos de contacto y enlaces en los chats.
- Los usuarios pueden bloquear y denunciar cuentas. Las denuncias se guardan para revisión administrativa; los informes resueltos caducan después de 180 días.
- El sistema evita suspender una cuenta por una detección de teléfono, correo o enlace: el mensaje se bloquea y se informa al usuario.

## Límite importante: consentimiento parental y COPPA

Este código **no afirma que Robad ya cumpla COPPA ni que esté legalmente certificado**. El rechazo de menores de 13 y la edad autodeclarada no sustituyen una verificación de edad confiable ni el consentimiento parental verificable que puede exigirse a un servicio cubierto por COPPA.

Antes de permitir cuentas de menores de 13 o anunciar Robad como un servicio seguro/conforme con COPPA, hace falta integrar y auditar un método de consentimiento parental verificable aceptable, avisos directos a padres, acceso y eliminación de datos por parte de padres, controles de retención, procedimientos de escalamiento y revisión humana de denuncias. También hace falta revisar las leyes estatales aplicables y el público al que se dirige Robad con un abogado estadounidense especializado en privacidad infantil.

No se debe pedir a un menor que escriba la dirección, teléfono, correo, documento de identidad o datos bancarios de sus padres dentro del chat. No se recopilan esos datos en esta versión.

## Retención y datos

Robad almacena el grupo de edad, no el día, mes o año de nacimiento. Los datos de las denuncias se limitan al identificador de cuenta, categoría, una descripción breve y fechas de creación/revisión. Las denuncias abiertas se conservan hasta revisión; las cerradas caducan a los 180 días. Las credenciales siguen almacenándose mediante el sistema de hash de contraseñas existente y los tokens de sesión se almacenan como hashes.
