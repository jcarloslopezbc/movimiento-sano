import { HeadsetIcon, MailIcon, MessageCircleIcon } from "lucide-react";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { SupportActions } from "../domain/support-card";

export function SupportCard({ actions }: { actions: SupportActions }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-xl">
          <HeadsetIcon aria-hidden="true" className="size-5" />
          Ayuda y soporte
        </h2>
        <p className="text-muted-foreground">
          ¿Tienes dudas con tu acceso, un pago o algún video? Escríbenos de lunes a viernes de 9:00 a 18:00 h (CDMX).
        </p>
        <div className="flex flex-wrap gap-3">
          {actions.whatsappHref ? (
            <a
              href={actions.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "soft", size: "touch", className: "flex-1" })}
            >
              <MessageCircleIcon aria-hidden="true" data-icon="inline-start" />
              WhatsApp
            </a>
          ) : null}
          {actions.emailHref ? (
            <a href={actions.emailHref} className={buttonVariants({ variant: "soft", size: "touch", className: "flex-1" })}>
              <MailIcon aria-hidden="true" data-icon="inline-start" />
              Correo
            </a>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
