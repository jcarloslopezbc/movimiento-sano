// The welcome questionnaire screen (Stitch "Onboarding de Salud y Consentimiento"): the brand's
// rainbow line, the heading and what the answers are for, then the questionnaire.
export function OnboardingScreen({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-8">
      <header className="flex flex-col gap-2">
        <div aria-hidden="true" className="rainbow-bar h-1.5 w-full" />
        <p className="eyebrow">Bienvenida</p>
        <h1 className="text-[1.75rem] text-balance">Cuéntanos de ti</h1>
        <p className="text-sm text-pretty text-muted-foreground">Con tus respuestas te mostramos primero la versión de la rutina para tu lugar de entrenamiento y tu nivel. Solo te lo preguntamos una vez.</p>
      </header>
      {children}
    </main>
  );
}
