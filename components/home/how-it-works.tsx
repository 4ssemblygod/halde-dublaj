const STEPS = [
  {
    title: "Klibini seç",
    body: "Galeriden bir sahne seç ya da kendi .mp4 / .webm klibini yükleyip replikleri zamanla.",
  },
  {
    title: "Mikrofonunu hazırla",
    body: "Stüdyoda mikrofon izni ver, ses seviyeni canlı göstergeden kontrol et.",
  },
  {
    title: "Replikleri kaydet",
    body: "Orijinali dinle, “Hazırım” de, 3-2-1 sonrası sahne akarken repliğini seslendir.",
  },
  {
    title: "Birleştir ve paylaş",
    body: "Tüm replikler bitince sesin videoyla otomatik birleşir. İndir, linki kopyala, paylaş.",
  },
];

export function HowItWorks() {
  return (
    <section id="nasil-calisir" className="scroll-mt-16 border-t border-border bg-card/40">
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-16 sm:px-6">
        <h2 className="font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Nasıl Çalışır?</h2>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6">
              <span className="font-heading text-sm font-bold text-muted-foreground tabular-nums">
                Adım {i + 1}
              </span>
              <h3 className="font-heading text-xl font-bold">{step.title}</h3>
              <p className="leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
