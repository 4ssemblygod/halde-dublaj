export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <span className="font-heading font-bold text-foreground">Halde Dublaj</span> — sahne
          senin, mikrofon da.
        </p>
        <p className="text-pretty">
          Örnek klipler: Tears of Steel &amp; Sintel © Blender Foundation, CC BY 3.0.
        </p>
      </div>
    </footer>
  );
}
