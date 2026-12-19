import type { Clip } from "./types";

const TOS_CREDIT = "Tears of Steel © Blender Foundation · CC BY 3.0";
const SINTEL_CREDIT = "Sintel © Blender Foundation · CC BY 3.0";

export const SAMPLE_CLIPS: Clip[] = [
  {
    id: "kopruda-ayrilik",
    title: "Köprüde Ayrılık",
    category: "Film/Dizi",
    description: "Amsterdam'da bir köprüde, robot eli yüzünden biten bir aşkın son kavgası.",
    videoUrl: "/clips/kopruda-ayrilik.mp4",
    coverUrl: "/clips/kopruda-ayrilik.jpg",
    duration: 14,
    difficulty: "Orta",
    origin: "ornek",
    credit: TOS_CREDIT,
    lines: [
      { id: "l1", start: 0.8, end: 3.2, character: "Celia", text: "Sen tam bir bencilsin, Tom." },
      { id: "l2", start: 3.8, end: 7.4, character: "Tom", text: "Bak Celia, herkes kendi tutkusunun peşinden gitmeli." },
      { id: "l3", start: 8.0, end: 11.0, character: "Celia", text: "Neden robot elimden korktuğunu itiraf etmiyorsun?" },
      { id: "l4", start: 11.4, end: 13.6, character: "Tom", text: "Tamam! Korkuyorum, oldu mu?" },
    ],
  },
  {
    id: "beyin-lab",
    title: "Beyin Laboratuvarı",
    category: "Komedi",
    description: "Simülasyon hazır, beyin tabakta… ama bir sorun var: beyin göz kırpıyor.",
    videoUrl: "/clips/beyin-lab.mp4",
    coverUrl: "/clips/beyin-lab.jpg",
    duration: 12,
    difficulty: "Kolay",
    origin: "ornek",
    credit: TOS_CREDIT,
    lines: [
      { id: "l1", start: 0.6, end: 3.4, character: "Teknisyen", text: "Simülasyon hazır, beyni bağlıyorum." },
      { id: "l2", start: 4.2, end: 7.2, character: "Asistan", text: "Bu beyin az önce bana göz kırptı!" },
      { id: "l3", start: 8.0, end: 11.2, character: "Teknisyen", text: "Saçmalama, beyinlerin gözü olmaz." },
    ],
  },
  {
    id: "karli-zirve",
    title: "Ejderhanın Peşinde",
    category: "Anime",
    description: "Kayıp yavru ejderhasını arayan Sintel, gün batımında bir ipucu yakalar.",
    videoUrl: "/clips/karli-zirve.mp4",
    coverUrl: "/clips/karli-zirve.jpg",
    duration: 12,
    difficulty: "Zor",
    origin: "ornek",
    credit: SINTEL_CREDIT,
    lines: [
      { id: "l1", start: 0.8, end: 3.2, character: "Sintel", text: "Neredesin? Sesimi duyuyor musun?" },
      { id: "l2", start: 3.8, end: 6.4, character: "Sintel", text: "Seni bulacağım, söz veriyorum!" },
      { id: "l3", start: 6.9, end: 9.1, character: "Anlatıcı", text: "Rüzgâr, kanat seslerini uzaklara taşıdı." },
      { id: "l4", start: 9.4, end: 11.6, character: "Sintel", text: "Bu sefer kaçmana izin vermeyeceğim!" },
    ],
  },
  {
    id: "neon-sokak",
    title: "Neon Sokak Görevi",
    category: "Oyun",
    description: "Kalkanlar düşük, hedef bir sonraki köşede. Ekip son durağa giriyor.",
    videoUrl: "/clips/neon-sokak.mp4",
    coverUrl: "/clips/neon-sokak.jpg",
    duration: 12,
    difficulty: "Orta",
    origin: "ornek",
    credit: TOS_CREDIT,
    lines: [
      { id: "l1", start: 0.6, end: 3.0, character: "Kaptan", text: "Görev başladı. Hedef bir sonraki köşede." },
      { id: "l2", start: 3.6, end: 6.4, character: "Nişancı", text: "Kalkanlar yüzde kırk, acele etmeliyiz!" },
      { id: "l3", start: 7.2, end: 11.0, character: "Kaptan", text: "Bu bar son durağımız. İçeri giriyoruz." },
    ],
  },
  {
    id: "eski-dostlar",
    title: "Eski Dostlar",
    category: "Komedi",
    description: "Üç eski dost, masadaki patlamış radyonun suçunu birbirine atıyor.",
    videoUrl: "/clips/eski-dostlar.mp4",
    coverUrl: "/clips/eski-dostlar.jpg",
    duration: 12,
    difficulty: "Kolay",
    origin: "ornek",
    credit: TOS_CREDIT,
    lines: [
      { id: "l1", start: 0.5, end: 3.5, character: "Profesör", text: "Ben sana demiştim, bu plan işlemez!" },
      { id: "l2", start: 4.2, end: 7.5, character: "Barley", text: "Sakin ol hocam, her şey kontrol altında." },
      { id: "l3", start: 8.2, end: 11.4, character: "Profesör", text: "Kontrol mü? Masada patlamış bir radyo var!" },
    ],
  },
  {
    id: "son-veda",
    title: "Son Veda",
    category: "Viral",
    description: "Robot yüzlü komutan, kanal kenarındaki son yüzleşme ve neon ışıklar.",
    videoUrl: "/clips/son-veda.mp4",
    coverUrl: "/clips/son-veda.jpg",
    duration: 16,
    difficulty: "Zor",
    origin: "ornek",
    credit: TOS_CREDIT,
    lines: [
      { id: "l1", start: 0.6, end: 3.6, character: "Komutan", text: "Bu şehirde kimse benden kaçamaz." },
      { id: "l2", start: 4.2, end: 7.0, character: "Celia", text: "Kaçmıyorum. Seni bekliyordum." },
      { id: "l3", start: 7.8, end: 11.0, character: "Tom", text: "Celia, geri dönmek için hâlâ geç değil!" },
      { id: "l4", start: 11.8, end: 15.2, character: "Celia", text: "Geç olan tek şey, senin özrün Tom." },
    ],
  },
];

export function getSampleClip(id: string) {
  return SAMPLE_CLIPS.find((clip) => clip.id === id);
}
