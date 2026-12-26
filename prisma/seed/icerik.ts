import type { Mekanik, Palet } from "./oyunlar";

/** Örnek etkinliklerin uydurma içeriği. Kişiler, kurumlar ve sponsorlar gerçek değildir. */
export const ADLAR = ["Elif", "Mert", "Zeynep", "Kaan", "Ece", "Emir", "Defne", "Arda", "Nehir", "Bora", "İrem", "Çınar", "Selin", "Onur", "Derya", "Tuna", "Melis", "Umut", "Aslı", "Ozan", "Beril", "Yiğit", "Nazlı", "Kerem", "Ilgın", "Barış", "Pelin", "Doruk", "Sude", "Alp", "Gizem", "Eren", "Lara", "Cem", "Duygu", "Efe", "Yaren", "Tolga", "Hazal", "Berk"];
export const SOYADLAR = ["Yıldız", "Kaplan", "Şener", "Güneş", "Akın", "Toprak", "Çelik", "Dalkıran", "Uysal", "Bozkurt", "Ergin", "Pınar", "Sezer", "Taşkın", "Vural", "Işık", "Karaca", "Özgen", "Demirel", "Altun", "Koçak", "Sarıkaya", "Tezcan", "Ünal", "Balcı", "Erdem", "Gökçe", "Turan", "Soylu"];

export const NEDEN = [
  "Fikrimi iki günde oynanır hâle getirmek nasıl bir şey, bunu görmek istiyorum.",
  "Hep tek başıma çalıştım. Bir ekiple, bir tasarımcıyla birlikte oyun bitirmek istiyorum.",
  "Geçen dönem üç oyuna başladım, hiçbirini bitiremedim. Süre baskısı belki işe yarar.",
  "Karakter çizmeyi seviyorum ama çizdiklerim hiç hareket etmedi. Onları oyunda görmek istiyorum.",
  "Bitirme projem için oyun motoru öğreniyorum, eğitmenlerden geri bildirim almak bana çok şey katar.",
  "Kardeşim için küçük bir bulmaca yaptım, çok sevdi. Şimdi daha fazla kişi oynasın istiyorum.",
  "Ses tasarımıyla ilgileniyorum. Oyunun hissini sesin nasıl değiştirdiğini denemek istiyorum.",
  "Arkadaşlarım geçen yıl katıldı, iki gün hiç susmadan anlattılar. Bu yıl ben anlatmak istiyorum.",
];
export const DENEYIM = {
  PROGRAMMER: ["Godot ile iki küçük platform oyunu, C# ile bir envanter sistemi yazdım.", "Unity Learn yolunu bitirdim, okul için bir labirent oyunu yaptım.", "Python ve pygame ile yılan oyunu yazdım. Oyun motoru deneyimim yok.", "Web tarafındayım; JavaScript ve canvas ile iki tarayıcı oyunu yaptım."],
  DESIGNER: ["Aseprite ile piksel karakter ve karo seti çiziyorum.", "Figma ile arayüz tasarlıyorum, bir mobil oyunun menülerini yaptım.", "Blender ile düşük poligonlu sahneler hazırlıyorum.", "İllüstrasyon yapıyorum, kare kare animasyona yeni başladım."],
} as const;
export const TEKNOLOJI = { PROGRAMMER: ["Godot, GDScript, Git", "Unity, C#, Git", "Python, pygame", "TypeScript, Phaser, Git"], DESIGNER: ["Aseprite, Photoshop", "Figma, Illustrator", "Blender, Krita", "Procreate, Aseprite"] } as const;

export const KAVRAMLAR = ["deniz feneri", "yankı", "pusula", "kayıp mektup", "gölge", "tren", "saat kulesi", "zeytin", "rüzgâr", "ayna", "kumbara", "köprü", "bulut", "anahtar", "yosun", "pervane"];
export const RENKLER = ["#c4452b", "#2f6d5b", "#e0a429", "#3f6fa3", "#8b5a83", "#e07b4a", "#5b8c5a", "#d96c75", "#46788c", "#b98f5e"];
export const CUMLELER = ["Işık sönünce şehir konuşmaya başladı.", "Kimse o kapının neden mavi olduğunu sormadı.", "Son tren hep bir dakika erken gelirdi.", "Harita doğruydu, yanlış olan bizdik.", "Bir ses, denizin altından adımı söyledi.", "Saat durunca herkes gülümsedi."];

export type EgitimTanim = { baslik: string; aciklama: string; dk: number; materyal: [tur: "NOTE" | "LINK", ad: string, icerik: string][] };
export const EGITIMLER: EgitimTanim[] = [
  { baslik: "Oyun fikrinden prototipe", aciklama: "Tek cümlelik fikir, çekirdek döngü ve kâğıt prototip.", dk: 120, materyal: [["NOTE", "Çekirdek döngü şablonu", "Oyuncu ne yapar? Karşılığında ne alır? Neden bir daha yapar? Üçünü birer cümleyle yaz, sonra prototipe geç."]] },
  { baslik: "Godot ile 2B temelleri", aciklama: "Sahne, düğüm ve sinyaller; ilk hareketli karakter.", dk: 180, materyal: [["LINK", "Godot belgeleri: ilk 2B oyunun", "https://docs.godotengine.org/en/stable/getting_started/first_2d_game/index.html"], ["NOTE", "Ders özeti", "Hareket fizik adımında yapılır. Girdi okuma ile hareketi ayrı fonksiyonlarda tutarsan sonradan değiştirmek kolaylaşır."]] },
  { baslik: "Piksel sanat ve renk paleti", aciklama: "Az renkle okunur sahne, karo seti ve siluet.", dk: 150, materyal: [["NOTE", "Palet kuralları", "Önce dört renk seç: zemin, koyu, ana, vurgu. Karakter gölgeyken de tanınmalı."]] },
  { baslik: "Animasyon ve oyun hissi", aciklama: "Sıkışma, uzama, ekran sarsıntısı ve geri bildirim.", dk: 120, materyal: [["NOTE", "Oyun hissi listesi", "Zıplama öncesi 2 kare sıkış, inişte toz, vuruşta 3 kare duraksama. Hepsini aynı anda açma."]] },
  { baslik: "Ses ve müzik", aciklama: "Ücretsiz araçlarla efekt üretmek, ses dengesini kurmak.", dk: 90, materyal: [["LINK", "Audacity belgeleri", "https://support.audacityteam.org/"]] },
  { baslik: "Seviye tasarımı", aciklama: "Öğret, dene, zorla: oyuncuya metin yazmadan anlatmak.", dk: 120, materyal: [["NOTE", "Üç adım", "Yeni mekaniği güvenli yerde göster, sonra tek başına denet, en son başka bir mekanikle birleştir."]] },
  { baslik: "Git ile ekip çalışması", aciklama: "Dal, birleştirme ve jam sırasında çakışma çözme.", dk: 90, materyal: [["LINK", "GitHub belgeleri", "https://docs.github.com/en/get-started"]] },
  { baslik: "HTML5 olarak yayınlama", aciklama: "Tarayıcı derlemesi, dosya boyutu ve teslim provası.", dk: 90, materyal: [["NOTE", "Teslim kontrol listesi", "ZIP'in kökünde index.html olsun. Sesin ilk tıklamadan sonra başladığını dene. Dosyayı başka bir bilgisayarda aç."]] },
];

export type OyunTanim = { ad: string; tur: string; mekanik: Mekanik; aciklama: string; palet: Palet };
export const OYUNLAR: Record<"arsiv" | "juri" | "jam", OyunTanim[]> = {
  arsiv: [
    { ad: "Fenerci", tur: "Arcade", mekanik: "topla", palet: ["#f7f2e2", "#22303f", "#3f6fa3", "#f2b134"], aciklama: "Fenerin ışığı kıymıklara ayrıldı. Kayığınla düşen ışıkları topla, karanlık damlalardan kaç." },
    { ad: "Son Vagon", tur: "Koşu", mekanik: "kos", palet: ["#f4e8d0", "#3a2f3f", "#c4452b", "#e0a429"], aciklama: "Tren kalkıyor ve sen hâlâ peronda koşuyorsun. Valizlerin üstünden atla, son vagona yetiş." },
    { ad: "İpucu", tur: "Bulmaca", mekanik: "yilan", palet: ["#eef3ea", "#1f3b32", "#2f6d5b", "#a9c46c"], aciklama: "Labirentte kaybolmamak için arkanda ip bırakıyorsun. İp uzadıkça yol daralıyor." },
    { ad: "Renk Duvarı", tur: "Arcade", mekanik: "tugla", palet: ["#fbf3e6", "#3b2a4a", "#8b5a83", "#e07b4a"], aciklama: "Griye boyanmış duvarı tek tek açıp arkasındaki resmi ortaya çıkar." },
    { ad: "Yankı", tur: "Hafıza", mekanik: "hafiza", palet: ["#f5efe0", "#1c2c3a", "#46788c", "#f2b134"], aciklama: "Mağara sana bir melodi söylüyor. Aynı sırayla cevap verirsen yol açılır." },
    { ad: "Kıvılcım Avı", tur: "Arcade", mekanik: "topla", palet: ["#fff3e0", "#4a2618", "#c4452b", "#f7a325"], aciklama: "Ateş sönmek üzere. Rüzgârın savurduğu kıvılcımları yakala, külleri bırak." },
    { ad: "Çatı Katı", tur: "Koşu", mekanik: "kos", palet: ["#e8eef5", "#26313a", "#3f6fa3", "#f2b134"], aciklama: "Gece yarısı bir kedi, on iki çatı ve kapanmak üzere olan bir pencere." },
    { ad: "Mum", tur: "Bulmaca", mekanik: "yilan", palet: ["#fdf4dc", "#3a2a1c", "#b5651d", "#e0a429"], aciklama: "Mumun izi yalnızca birkaç adım görünüyor. Kendi ışığına basmadan ilerle." },
  ],
  juri: [
    { ad: "Boyacı", tur: "Arcade", mekanik: "tugla", palet: ["#f3f6ee", "#243b34", "#2f6d5b", "#e07b4a"], aciklama: "Kasabanın rengini çalan duvarı parçala. Her tuğla bir evin rengini geri getiriyor." },
    { ad: "Gri Kedi", tur: "Koşu", mekanik: "kos", palet: ["#f2ece4", "#33313b", "#8b5a83", "#d9a47a"], aciklama: "Rengini arayan bir kedi. Durursan gri kalırsın." },
    { ad: "Dört Ton", tur: "Hafıza", mekanik: "hafiza", palet: ["#fbf6ea", "#2a2f45", "#c4452b", "#3f9c8f"], aciklama: "Dört renk, tek sıra. Ressamın unuttuğu tabloyu hatırla." },
    { ad: "Mürekkep İzi", tur: "Bulmaca", mekanik: "yilan", palet: ["#f7f3e8", "#1b2440", "#3f6fa3", "#8fb8d8"], aciklama: "Dökülen mürekkebi topla ama kendi çizdiğin çizgiyi bozma." },
    { ad: "Gökkuşağı Postası", tur: "Arcade", mekanik: "topla", palet: ["#eef6f8", "#2b3a4a", "#d96c75", "#f2b134"], aciklama: "Bulutlardan renk yağıyor. Mektup çantanı doldur, yağmur damlalarına yakalanma." },
    { ad: "Son Fırça", tur: "Arcade", mekanik: "tugla", palet: ["#fff7ee", "#4a2b2b", "#e07b4a", "#5b8c5a"], aciklama: "Atölyede tek fırça kaldı. Onunla koca bir duvarı boyaman gerekiyor." },
  ],
  jam: [
    { ad: "Geri Sayım", tur: "Hafıza", mekanik: "hafiza", palet: ["#f1f4ea", "#20342b", "#2f6d5b", "#e0a429"], aciklama: "Sırayı sen değil, kapı hatırlıyor. Yanlış basınca baştan." },
    { ad: "Tavanda Yürüyen", tur: "Koşu", mekanik: "kos", palet: ["#f8efe2", "#3a2530", "#c4452b", "#8fb0c4"], aciklama: "Yerçekimi ters döndü. Avizelere takılmadan salonu geç." },
    { ad: "Çöpçü Balık", tur: "Arcade", mekanik: "topla", palet: ["#e6f3f1", "#17353d", "#46788c", "#f2b134"], aciklama: "Bu kez balık bizi temizliyor. Kapakları topla, ağlardan kaç." },
  ],
};

export const SORULAR = [
  ["Jam sırasında dışarıdan görsel kullanabilir miyiz?", "Lisansı izin veriyorsa evet. Oyun sayfanıza kaynağını yazın."],
  ["Kendi bilgisayarımı getirmem şart mı?", "Şart değil. İhtiyacını panelden bildir, ekipman listesinden ayıralım."],
  ["Bu ders kayıt altına alınıyor mu?", null],
] as const;
export const GERI_BILDIRIM = ["Uygulamalı olması çok iyi geldi.", "Son bölüm biraz hızlıydı, örnek dosyayı evde tekrar açtım.", "Tam ihtiyacım olan konuydu.", "Daha çok örnek olsa iyi olurdu.", null, null];
export const JURI_YORUM = [
  "Tema oyunun merkezinde, süs olarak kalmamış. İlk otuz saniye biraz daha öğretici olabilirdi.",
  "Kontroller hemen anlaşılıyor. Zorluk artışı bir noktadan sonra ani geliyor.",
  "Görsel dil tutarlı, palet çok iyi seçilmiş. Ses eksikliği hissediliyor.",
  "Küçük ama bitmiş bir oyun. Bir tur daha oynatıyor, bu en zor kısım.",
  "Fikir güçlü. Geri bildirim efektleri eklenirse oynanış çok daha canlı olur.",
];
export const DEVLOG = [
  ["İlk gece", "Fikri üç kez değiştirdik, sonunda en basitinde anlaştık. Hareket çalışıyor, sanat henüz kutulardan ibaret."],
  ["Kutular gitti", "Karakter ve zemin çizildi. Çarpışma kutusu hâlâ biraz haksız, sabaha düzelteceğiz."],
  ["Son düzlük", "Başlangıç ekranı ve skor eklendi. İki kişiye oynattık, ikisi de aynı yerde takıldı; orayı kısalttık."],
] as const;
export const GOREVLER = ["Karakter hareketi", "Çarpışma ve can sistemi", "Zemin ve arka plan çizimi", "Başlangıç ekranı", "Skor ve bitiş ekranı", "Ses efektleri", "Tarayıcı derlemesi"];
export const SPONSORLAR = [
  { name: "Örnek Yazılım A.Ş.", category: "MAIN", url: "https://example.com/yazilim", cash: 40000 },
  { name: "Mavi Kutu Stüdyo", category: "GOLD", url: "https://example.com/mavikutu", cash: 20000 },
  { name: "Zeytindalı Kafe", category: "SUPPORTER", url: null, kind: "İki gün kahve ve çay ikramı", value: 6500 },
  { name: "Kampüs Radyosu", category: "MEDIA", url: null, kind: "Duyuru ve canlı yayın desteği", value: null },
] as const;
export const SSS = [
  ["Hiç oyun yapmadım, başvurabilir miyim?", "Evet. Eğitim kampı temelden başlar; önemli olan denemeye istekli olman."],
  ["Takımımı ben mi seçiyorum?", "Hayır. Takımlar programcı ve tasarımcı dengesi korunarak rastgele kurulur."],
  ["Katılım ücretli mi?", "Ücretsiz. Yemek ve ikramlar etkinliğe dahildir."],
  ["Belge veriliyor mu?", "Devam koşulunu sağlayan ve oyununu teslim eden herkese doğrulanabilir katılım belgesi düzenlenir."],
] as const;
export const KURALLAR = "1. Oyun, jam süresi içinde yapılır; hazır kod ve görsel kullanılırsa oyun sayfasında belirtilir.\n2. Teslim süre bitmeden yapılır. Süre dolunca sistem kapanır.\n3. Eğitimlerin en az %75'ine katılım gerekir.\n4. Herkese saygılı davranılır. Rahatsız edici içerik kabul edilmez.";
