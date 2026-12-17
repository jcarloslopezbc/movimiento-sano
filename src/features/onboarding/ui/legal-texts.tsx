import { LEGAL_VERSION } from "../domain/questionnaire";

// Standard drafts of the health disclaimer and the privacy notice (odd/tasks/e4-onboarding.md
// S3), pending legal review. Bracketed fields are for the client to fill in. When either text
// changes, change LEGAL_VERSION too.

export function DraftNotice() {
  return (
    <p className="rounded-lg border-2 border-dashed border-border p-3 text-sm text-muted-foreground">
      Borrador pendiente de revisión legal (versión {LEGAL_VERSION}).
    </p>
  );
}

export function HealthDisclaimer() {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Los programas de Movimiento Sano son contenido educativo de ejercicio y no sustituyen la
        valoración, el diagnóstico ni el tratamiento de un médico, fisioterapeuta u otro profesional
        de la salud.
      </p>
      <p>
        Antes de empezar, consulta a tu médico, sobre todo si estás embarazada, tuviste un parto o
        una cesárea recientemente, o tienes alguna lesión, dolor, enfermedad cardiovascular u otra
        condición de salud.
      </p>
      <p>
        Al aceptar, declaras que estás en condiciones de hacer ejercicio físico, que lo haces de
        forma voluntaria y bajo tu responsabilidad, y que dejarás de entrenar y buscarás atención
        médica si sientes dolor, mareo, falta de aire o cualquier otro malestar.
      </p>
    </div>
  );
}

export function PrivacyNotice() {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h2 className="text-lg font-bold">Responsable</h2>
      <p>
        [Nombre o razón social del responsable], con domicilio en [domicilio], es responsable del
        tratamiento de tus datos personales conforme a la Ley Federal de Protección de Datos
        Personales en Posesión de los Particulares (LFPDPPP). Contacto: [correo de contacto].
      </p>
      <h2 className="text-lg font-bold">Datos que tratamos</h2>
      <p>
        Datos de identificación y contacto (nombre y correo), datos de tus compras y pagos, tus
        respuestas del cuestionario inicial, tus registros de entrenamiento y los datos técnicos de
        uso de la aplicación.
      </p>
      <p>
        También tratamos <strong>datos personales sensibles</strong> sobre tu salud: si estás en
        posparto y las molestias o condiciones físicas que nos indiques. Solo los tratamos con tu
        consentimiento expreso, que nos das al aceptar este aviso.
      </p>
      <h2 className="text-lg font-bold">Para qué los usamos</h2>
      <p>
        Para darte acceso a los programas que compras, mostrarte primero la versión de la rutina
        para tu lugar de entrenamiento y tu nivel, conocer tu objetivo y tus condiciones, dar
        seguimiento a tu progreso, procesar tus pagos y comunicarnos contigo sobre tu cuenta. No vendemos
        tus datos ni los usamos para publicidad de terceros.
      </p>
      <h2 className="text-lg font-bold">Con quién los compartimos</h2>
      <p>
        Solo con los proveedores que necesitamos para operar el servicio (alojamiento y base de
        datos, procesamiento de pagos con tarjeta, envío de correos y reproducción de videos), que
        los tratan por nuestra cuenta y bajo obligaciones de confidencialidad, y con las
        autoridades cuando la ley lo exija.
      </p>
      <h2 className="text-lg font-bold">Tus derechos</h2>
      <p>
        Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su tratamiento
        (derechos ARCO), así como revocar tu consentimiento, escribiendo a [correo de contacto]. Te
        responderemos en los plazos que marca la ley.
      </p>
      <h2 className="text-lg font-bold">Cambios a este aviso</h2>
      <p>
        Publicaremos cualquier cambio en esta misma página y, si cambia el tratamiento de tus datos
        sensibles, te pediremos aceptarlo de nuevo.
      </p>
    </div>
  );
}
