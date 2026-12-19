// Tasarım Pasta Siparişleri — müşteri formu (tasarim-pasta.html) + ekip paneli (tasarim-pasta-paneli.html).
// Diğer panellerden BAĞIMSIZ çalışır: kendi e-tablosu, kendi Web App URL'si.
//
// KURULUM (tek seferlik, ~10 dakika):
// 1) sheets.google.com > yeni boş e-tablo > adını "Tasarım Pasta" koy.
// 2) Uzantılar > Apps Script. Editördeki her şeyi sil, bu dosyanın tamamını yapıştır, kaydet.
// 3) Fonksiyon listesinden "kurulum" seç, Çalıştır. İlk seferde yetki ister (e-tablo + Drive):
//    Gözden geçir > hesabını seç > Gelişmiş > "... projesine git" > İzin ver.
//    Sekmeleri kurar, fotoğraflar için Drive'da özel bir klasör açar, ILK_KISILER'e rastgele 6 haneli PIN verir
//    ve ekranda gösterir — PIN'leri not al (bu dosyada yazmaz; depo herkese açık).
// 4) "Ayarlar" sekmesine IBAN, hesap adı ve işletmenin WhatsApp numarasını yaz.
//    "IcMalzeme" ve "Teslimat" sekmelerine listeleri yapıştır.
// 5) Dağıt > Yeni dağıtım > tür: Web uygulaması. Yürüten: Ben. Erişimi olanlar: Herkes. URL'yi kopyala.
// 6) URL'yi tasarim-pasta.html ve tasarim-pasta-paneli.html içindeki APPS_SCRIPT_URL sabitine yapıştır, Pages'e yayınla.
//
// KOD DEĞİŞTİRDİĞİNDE: Dağıt > Dağıtımları yönet > kalem ikonu > Sürüm: "Yeni sürüm" > Dağıt. (URL aynı kalır.)

const ILK_KISILER = ["Serkan Salihoğlu"];
const ALIM_NOKTALARI = ["Nişantaşı", "Fulya", "Maslak", "Atölye", "Kireçburnu"];
const CIKIS_YERLERI = ["Atölyeden müşteriye", "Nişantaşı", "Fulya", "Maslak", "Kireçburnu"];
const ODEME_YONTEMLERI = ["Kapıda Kredi Kartı", "Kapıda Nakit", "İBAN ile ödeme", "Kredi kartı link uzaktan ödeme"];
const ODEMELER = { adres: ODEME_YONTEMLERI, mekan: ODEME_YONTEMLERI, sube: ODEME_YONTEMLERI };
const ODEME_IBAN = "İBAN ile ödeme";
// Eski kayıtlardaki ödeme adları okunurken yenisine çevrilir (2026-12-19).
const ESKI_ODEME = { "IBAN havale": "İBAN ile ödeme", "Kredi kartı linki": "Kredi kartı link uzaktan ödeme", "Kredi kartı": "Kapıda Kredi Kartı", "Nakit": "Kapıda Nakit" };
// Teslim şekilleri: sube = şubeden alım, adres = adrese teslim, mekan = mekâna (restoran, kafe) teslim (rezervasyon sahibi sorulur).
const TESLIM_SEKILLERI = ["sube", "adres", "mekan"];
function adresli(sekil) { return sekil === "adres" || sekil === "mekan"; }
function sekilOku(v) { return TESLIM_SEKILLERI.indexOf(v) >= 0 ? v : ""; }
// Fatura kuralı: şubeden alımda alınan şubeye; adrese ve mekâna teslimde Nişantaşı'na fatura edilir.
const FATURA_ADRESE_TESLIM = "Nişantaşı";
function faturaKurali(r) { return r.teslimSekli === "sube" ? (r.alimNoktasi || "") : FATURA_ADRESE_TESLIM; }
const DURUMLAR = ["Yeni", "Fiyat verildi", "Onaylandı", "Yazdırıldı", "Değişti", "Teslim edildi", "Ödendi", "İptal"];
const EN_COK_FOTO = 3;
const GUNLUK_TALEP = 2;             // aynı telefondan 24 saatte en çok form siparişi (iptaller sayılmaz)
const EN_GEC_GUN = 30;              // teslim tarihi en geç bugünden 30 gün sonra
const HATALI_DENEME = 5;
const KILIT_DAKIKA = 15;
const LISTE_GUN = 45;               // panel teslim tarihi bugünden bu kadar gün önceye kadar olanları getirir
const TZ = "Europe/Istanbul";

// Fişe basılan alanlar: yazdırıldıktan sonra bunlardan biri değişirse durum "Değişti" olur.
const FIS_ALANLARI = {
  teslimTarihi: "Teslim tarihi", teslimSaati: "Teslim saati", kisiSayisi: "Kişi sayısı", icMalzeme: "İç",
  teslimSekli: "Teslim", alimNoktasi: "Alım noktası", bolge: "Bölge", adres: "Adres", ad: "Ad", telefon: "Telefon",
  pastaYazisi: "Pasta yazısı", tasarimNotu: "Tasarım notu", ekIstek: "Ek istek", rezervasyonAdi: "Rezervasyon adı", alerji: "Alerji / özel beslenme", faturaSubesi: "Fatura şubesi", fiyat: "Fiyat",
  teslimatUcreti: "Teslimat ücreti", odeme: "Ödeme", cikisSaati: "Çıkış saati", cikisYeri: "Çıkış yeri",
  tasarimDegisikligi: "Tasarım değişikliği",
  ekipNotu: "Cengiz Ustaya Not",   // üretim fişinde ÖNEMLİ kutusunda basılır; değişince sipariş "Değişti" olur
};
// Ekibin panelde düzeltebileceği alanlar (fişe basılanların hepsi; Cengiz Ustaya Not da artık fişe basılıyor).
const DUZENLENEBILIR = Object.keys(FIS_ALANLARI);

// Sekme adı → [sütun başlığı, alan adı, tür]. Tür: m=metin, s=sayı, t=tarih (yyyy-MM-dd), b=evet/hayır
const SEKMELER = {
  Talepler: [
    ["No", "no", "m"], ["Olusturma", "olusturma", "m"], ["Durum", "durum", "m"],
    ["Ad", "ad", "m"], ["Telefon", "telefon", "m"], ["TeslimTarihi", "teslimTarihi", "t"], ["TeslimSaati", "teslimSaati", "m"],
    ["KisiSayisi", "kisiSayisi", "s"], ["IcMalzeme", "icMalzeme", "m"], ["TeslimSekli", "teslimSekli", "m"],
    ["AlimNoktasi", "alimNoktasi", "m"], ["Bolge", "bolge", "m"], ["Adres", "adres", "m"], ["TeslimatUcreti", "teslimatUcreti", "s"],
    ["Odeme", "odeme", "m"], ["PastaYazisi", "pastaYazisi", "m"], ["TasarimNotu", "tasarimNotu", "m"], ["EkIstek", "ekIstek", "m"],
    ["Fotolar", "fotolar", "m"], ["Fiyat", "fiyat", "s"], ["CikisSaati", "cikisSaati", "m"], ["CikisYeri", "cikisYeri", "m"],
    ["TasarimDegisikligi", "tasarimDegisikligi", "m"], ["EkipNotu", "ekipNotu", "m"], ["Degisiklik", "degisiklik", "m"],
    ["BaskiSayisi", "baskiSayisi", "s"], ["Yazdirilma", "yazdirilma", "m"], ["SonDegisiklik", "sonDegisiklik", "m"],
    ["SonIslemYapan", "sonIslemYapan", "m"], ["KvkkOnay", "kvkkOnay", "m"],
    ["Anahtar", "anahtar", "m"], ["OnayZamani", "onayZamani", "m"],   // sonradan eklendi: müşteri onay bağlantısı
    ["RezervasyonAdi", "rezervasyonAdi", "m"],                         // mekâna (restoran, kafe) teslimde rezervasyon sahibi
    ["Alerji", "alerji", "m"],                                         // alerji / glütensiz vb. özel beslenme notu
    ["BoyaUyarisiOnay", "boyaUyarisiOnay", "m"],                       // müşteri gıda boyası uyarısını okuduğunu onayladı (zaman)
    ["FaturaSubesi", "faturaSubesi", "m"],                             // ekip seçer; sipariş fişine basılır
    ["UretimdeGizli", "uretimdeGizli", "m"],                           // üretim fişine basılmayacak fotoğraflar (virgüllü id)
    ["OdemeAlindi", "odemeAlindi", "m"],                               // "2026-12-16 10:30 · Ad": ödeme alındı (teslimden önce de olabilir); boşsa bekliyor
  ],
  // Yetki: "Yönetici" (boş da yönetici sayılır) ya da "Görüntüleme" (yalnızca bakar, hiçbir şeyi değiştiremez).
  Kisiler: [["Ad", "ad", "m"], ["PIN", "pin", "m"], ["Aktif", "aktif", "b"], ["Yetki", "yetki", "m"]],
  Ayarlar: [["Anahtar", "anahtar", "m"], ["Deger", "deger", "m"], ["Aciklama", "aciklama", "m"]],
  IcMalzeme: [["Ad", "ad", "m"], ["Aktif", "aktif", "b"]],
  Teslimat: [["Bolge", "bolge", "m"], ["Ucret", "ucret", "s"], ["Aktif", "aktif", "b"]],
};
const AYARLAR = [
  ["isletmeWhatsapp", "", "Müşterinin 'WhatsApp'tan bildir' ile yazacağı numara (ör. 905xxxxxxxxx)"],
  ["iban", "", "Fiyat mesajında gönderilecek IBAN"],
  ["hesapAdi", "", "IBAN'ın hesap sahibi adı"],
  ["fotoKlasorId", "", "Kurulum doldurur; fotoğrafların durduğu özel Drive klasörü"],
];

// ————————————————————————————————————————————— kurulum

function kurulum() {
  const kitap = SpreadsheetApp.getActiveSpreadsheet();
  kitap.setSpreadsheetTimeZone(TZ);
  Object.keys(SEKMELER).forEach(function (ad) { sekme(ad); });

  const ayar = sekme("Ayarlar"), mevcutAyar = tumSatirlar("Ayarlar").map(function (a) { return a.anahtar; });
  AYARLAR.forEach(function (a) { if (mevcutAyar.indexOf(a[0]) < 0) ayar.appendRow(a); });
  ayar.getRange(2, 2, 50, 1).setNumberFormat("@");
  if (!ayarlar().fotoKlasorId) {
    const klasor = DriveApp.createFolder("Tasarım Pasta fotoğrafları (özel)");
    ayarYaz("fotoKlasorId", klasor.getId());
  }

  const kisiSekme = sekme("Kisiler");
  kisiSekme.getRange(2, 2, 200, 1).setNumberFormat("@");
  const mevcut = tumSatirlar("Kisiler").map(function (k) { return k.ad; });
  const eklenen = [];
  ILK_KISILER.forEach(function (ad) {
    if (mevcut.indexOf(ad) >= 0) return;
    const pin = String(100000 + Math.floor(Math.random() * 900000));
    kisiSekme.appendRow([ad, pin, "evet"]);
    eklenen.push(ad + " — PIN " + pin);
  });
  ["Kisiler", "IcMalzeme", "Teslimat"].forEach(function (ad) {
    const n = SEKMELER[ad].length;
    sekme(ad).getRange(2, n, 500, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["evet", "hayır"], true).build());
  });
  const t = sekme("Talepler");
  t.getRange(2, 1, 20000, 2).setNumberFormat("@");          // No, Olusturma
  t.getRange(2, 5, 20000, 3).setNumberFormat("@");          // Telefon, TeslimTarihi, TeslimSaati

  SpreadsheetApp.getUi().alert(
    "Kurulum tamam.\n\n" +
    (eklenen.length ? "Eklenen kişiler (PIN'leri not alın, bir daha gösterilmez):\n" + eklenen.join("\n") + "\n\n" : "") +
    "Sıradaki adımlar: Ayarlar sekmesine IBAN, hesap adı, WhatsApp numarasını yazın; IcMalzeme ve Teslimat listelerini yapıştırın; " +
    "sonra Dağıt > Yeni dağıtım > Web uygulaması."
  );
}

function sekme(ad) {
  const kitap = SpreadsheetApp.getActiveSpreadsheet();
  let s = kitap.getSheetByName(ad);
  if (!s) s = kitap.insertSheet(ad);
  const basliklar = SEKMELER[ad].map(function (x) { return x[0]; });
  if (s.getMaxColumns() < basliklar.length) s.insertColumnsAfter(s.getMaxColumns(), basliklar.length - s.getMaxColumns());
  if (s.getLastRow() === 0 || s.getRange(1, 1).getValue() !== basliklar[0] ||
      s.getRange(1, basliklar.length).getValue() !== basliklar[basliklar.length - 1]) {
    s.getRange(1, 1, 1, basliklar.length).setValues([basliklar]).setFontWeight("bold").setBackground("#f3f4f6");
    s.setFrozenRows(1);
  }
  return s;
}

// ————————————————————————————————————————————— istekler

function doGet(e) {
  return json({ ok: true, bilgi: "Tasarım Pasta servisi çalışıyor." });
}

function doPost(e) {
  try {
    const v = JSON.parse(e.postData.contents);

    // Herkese açık işlemler (müşteri formu)
    if (v.islem === "formAyar") return json(formAyar());
    if (v.islem === "talepGonder") {
      const kilit = LockService.getScriptLock();
      kilit.waitLock(25000);
      try { return json(talepGonder(v.talep || {})); } finally { kilit.releaseLock(); }
    }
    if (v.islem === "onayBilgi") return json(onayBilgi(String(v.no || ""), String(v.anahtar || "")));
    if (v.islem === "onayla") {
      const kilit = LockService.getScriptLock();
      kilit.waitLock(25000);
      try { return json(onayla(String(v.no || ""), String(v.anahtar || ""), v.bilgi || {})); } finally { kilit.releaseLock(); }
    }
    if (v.islem === "kisiListesi") return json({ ok: true, kisiler: kisiler().map(function (k) { return { ad: k.ad }; }) });

    // PIN'li işlemler (ekip paneli)
    const sonuc = dogrula(v.ad, v.pin);
    if (sonuc.kilitli) return json({ ok: false, hata: "Çok fazla hatalı deneme. " + KILIT_DAKIKA + " dakika sonra tekrar deneyin.", yenidenGiris: true });
    const kisi = sonuc.kisi;
    if (v.islem === "giris") return json(kisi ? { ok: true, kisi: { ad: kisi.ad, yetki: yetkiAdi(kisi) } } : { ok: false, hata: "Ad veya PIN hatalı." });
    if (!kisi) return json({ ok: false, hata: "Oturum geçersiz. Yeniden giriş yapın.", yenidenGiris: true });

    if (v.islem === "veri") return json(veriPaketi(kisi));
    if (v.islem === "foto") return json(foto(String(v.id || "")));
    if (v.islem === "kucukFotolar") return json(kucukFotolar(v.idler));
    // Görüntüleme yetkisi: yalnızca okuma ve kendi PIN'ini değiştirme.
    if (yetkiAdi(kisi) === "Görüntüleme" && v.islem !== "pinDegistir")
      return json({ ok: false, hata: "Görüntüleme yetkiniz var; değişiklik yapamazsınız." });

    const kilit = LockService.getScriptLock();
    kilit.waitLock(20000);
    try {
      switch (v.islem) {
        case "talepKaydet":   return json(talepKaydet(kisi, String(v.no || ""), String(v.surum || ""), v.alanlar || {}));
        case "durumDegistir": return json(durumDegistir(kisi, String(v.no || ""), String(v.durum || "")));
        case "yazdirildi":    return json(yazdirildi(kisi, String(v.no || "")));
        case "inceliyorum":   return json(inceliyorum(kisi, String(v.no || "")));
        case "talepOlustur":  return json(talepOlustur(kisi, v.talep || {}));
        case "fotoEkle":      return json(fotoEkle(kisi, String(v.no || ""), v.fotolar));
        case "fotoDuzen":     return json(fotoDuzen(kisi, String(v.no || ""), v.fotolar, v.gizli));
        case "fotoSil":       return json(fotoSil(kisi, String(v.no || ""), String(v.id || "")));
        case "odemeIsaretle": return json(odemeIsaretle(kisi, String(v.no || ""), !!v.alindi));
        case "pinDegistir":   return json(pinDegistir(kisi, String(v.yeniPin || "")));
        default:              return json({ ok: false, hata: "Bilinmeyen işlem: " + v.islem });
      }
    } finally {
      kilit.releaseLock();
    }
  } catch (hata) {
    return json({ ok: false, hata: String(hata && hata.message ? hata.message : hata) });
  }
}

function json(nesne) {
  return ContentService.createTextOutput(JSON.stringify(nesne)).setMimeType(ContentService.MimeType.JSON);
}

// ————————————————————————————————————————————— satır ↔ nesne

function hucreOku(deger, tur) {
  if (deger === "" || deger === null || deger === undefined) return tur === "b" ? true : (tur === "s" ? null : "");
  if (tur === "s") { const n = Number(deger); return isFinite(n) ? n : null; }
  if (tur === "t") {
    if (Object.prototype.toString.call(deger) === "[object Date]") return Utilities.formatDate(deger, TZ, "yyyy-MM-dd");
    return String(deger).trim().slice(0, 10);
  }
  if (tur === "b") return String(deger).trim().toLowerCase() !== "hayır";
  if (Object.prototype.toString.call(deger) === "[object Date]") {
    // Saat hücresi tarihe dönüşmüşse (ör. 13:30) yalnızca saati al.
    return deger.getFullYear() < 1901 ? Utilities.formatDate(deger, TZ, "HH:mm") : Utilities.formatDate(deger, TZ, "yyyy-MM-dd HH:mm");
  }
  return String(deger).trim();
}

function hucreYaz(deger, tur) {
  if (deger === null || deger === undefined || deger === "") return tur === "b" ? "evet" : "";
  if (tur === "s") { const n = Number(deger); return isFinite(n) ? n : ""; }
  if (tur === "b") return deger ? "evet" : "hayır";
  if (tur === "t") return /^\d{4}-\d{2}-\d{2}$/.test(String(deger)) ? String(deger) : "";
  return String(deger).slice(0, 2000);
}

function tumSatirlar(ad) {
  const s = sekme(ad), alanlar = SEKMELER[ad];
  if (s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, alanlar.length).getValues().map(function (r, i) {
    const o = { _satir: i + 2 };
    alanlar.forEach(function (a, j) { o[a[1]] = hucreOku(r[j], a[2]); });
    if (o.odeme && ESKI_ODEME[o.odeme]) o.odeme = ESKI_ODEME[o.odeme];
    return o;
  });
}

// Metin ve tarih sütunları her yazışta "düz metin" biçimine alınır; yoksa e-tablo "1129-01"i tarihe,
// "12:30"u saate, "2026-11-29 14:54:00"ı tarih-saate çevirir ve geri okurken bozulur.
function satirYaz(ad, satir, o) {
  const s = sekme(ad), alanlar = SEKMELER[ad];
  const dizi = alanlar.map(function (a) { return hucreYaz(o[a[1]], a[2]); });
  const bicim = alanlar.map(function (a) { return a[2] === "s" ? "0.##" : (a[2] === "b" ? "General" : "@"); });
  const hedef = satir || s.getLastRow() + 1;
  const aralik = s.getRange(hedef, 1, 1, dizi.length);
  aralik.setNumberFormats([bicim]);
  aralik.setValues([dizi]);
}

// ————————————————————————————————————————————— ayarlar ve listeler

function ayarlar() {
  const o = {};
  tumSatirlar("Ayarlar").forEach(function (a) { if (a.anahtar) o[a.anahtar] = a.deger || ""; });
  return o;
}

function ayarYaz(anahtar, deger) {
  const a = tumSatirlar("Ayarlar").filter(function (x) { return x.anahtar === anahtar; })[0];
  if (a) sekme("Ayarlar").getRange(a._satir, 2).setValue(deger);
  else sekme("Ayarlar").appendRow([anahtar, deger, ""]);
}

function icMalzemeler() {
  return tumSatirlar("IcMalzeme").filter(function (x) { return x.ad && x.aktif; }).map(function (x) { return x.ad; });
}

function teslimatlar() {
  return tumSatirlar("Teslimat").filter(function (x) { return x.bolge && x.aktif && x.ucret !== null; })
    .map(function (x) { return { bolge: x.bolge, ucret: x.ucret }; });
}

function formAyar() {
  return {
    ok: true, bugun: bugunStr(), icMalzemeler: icMalzemeler(), teslimatlar: teslimatlar(),
    alimNoktalari: ALIM_NOKTALARI, odemeler: ODEMELER, enCokFoto: EN_COK_FOTO,
    isletmeWhatsapp: telefonWa(ayarlar().isletmeWhatsapp),
  };
}

// ————————————————————————————————————————————— yardımcılar

function bugunStr() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"); }
function simdiStr() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm:ss"); }
function gunEkle(str, n) {
  const p = str.split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return Utilities.formatDate(d, "UTC", "yyyy-MM-dd");
}
function metin(v, uzunluk) { return String(v === null || v === undefined ? "" : v).trim().slice(0, uzunluk || 300); }

// Türkiye cep numarası → "90XXXXXXXXXX" (wa.me biçimi). Tanınmazsa yalnızca rakamlar.
function telefonWa(t) {
  let r = String(t || "").replace(/\D/g, "");
  if (r.indexOf("0090") === 0) r = r.slice(2);
  if (r.length === 11 && r[0] === "0") r = "9" + r;
  if (r.length === 10 && r[0] === "5") r = "90" + r;
  return r;
}

// ————————————————————————————————————————————— müşteri formu

// Sabit sipariş formu (WhatsApp hızlı yanıtıyla gönderilir): müşteri fiyatı sohbette kabul ettikten sonra
// tüm bilgileri kendisi girer. Fiyatı ekip panelde yazar. Talep doğrudan "Onaylandı" olarak düşer.
function talepGonder(t) {
  if (metin(t.web)) return { ok: true, no: "0000-00" };     // honeypot: robotlara başarılıymış gibi görün

  const ad = metin(t.ad, 80), telefon = telefonWa(t.telefon);
  if (!ad) return { ok: false, hata: "Adınızı soyadınızı yazın." };
  if (!/^905\d{9}$/.test(telefon)) return { ok: false, hata: "Telefon numarası 05xx xxx xx xx biçiminde olmalı." };

  const sinir = Utilities.formatDate(new Date(Date.now() - 24 * 3600 * 1000), TZ, "yyyy-MM-dd HH:mm:ss");
  const sonSiparis = tumSatirlar("Talepler").filter(function (r) {
    const o = r.olusturma instanceof Date ? Utilities.formatDate(r.olusturma, TZ, "yyyy-MM-dd HH:mm:ss") : String(r.olusturma || "");
    return telefonWa(r.telefon) === telefon && r.durum !== "İptal" && o >= sinir;
  }).length;
  if (sonSiparis >= GUNLUK_TALEP) return { ok: false, hata: "Bu numaradan bu bağlantıyla en fazla " + GUNLUK_TALEP + " sipariş verilebilir. Yeni bir sipariş için lütfen WhatsApp'tan bizden yeni bağlantı isteyin." };

  const bugun = bugunStr(), teslimTarihi = metin(t.teslimTarihi, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teslimTarihi) || teslimTarihi <= bugun) return { ok: false, hata: "Teslim tarihi en erken yarın olabilir." };
  if (teslimTarihi > gunEkle(bugun, EN_GEC_GUN)) return { ok: false, hata: "Teslim tarihi en fazla 1 ay sonrası olabilir." };
  const teslimSaati = metin(t.teslimSaati, 5);
  if (!/^\d{2}:\d{2}$/.test(teslimSaati)) return { ok: false, hata: "Teslim saatini seçin." };
  const kisiSayisi = Math.round(Number(t.kisiSayisi));
  if (!(kisiSayisi >= 1 && kisiSayisi <= 500)) return { ok: false, hata: "Kişi sayısını yazın." };
  const icMalzeme = metin(t.icMalzeme, 80);
  if (icMalzemeler().indexOf(icMalzeme) < 0) return { ok: false, hata: "İç malzemeyi listeden seçin." };

  const teslimSekli = sekilOku(t.teslimSekli);
  if (!teslimSekli) return { ok: false, hata: "Teslim şeklini seçin." };
  let alimNoktasi = "", bolge = "", adres = "", teslimatUcreti = null;
  if (teslimSekli === "sube") {
    alimNoktasi = metin(t.alimNoktasi, 40);
    if (ALIM_NOKTALARI.indexOf(alimNoktasi) < 0) return { ok: false, hata: "Alacağınız şubeyi seçin." };
  } else {
    bolge = metin(t.bolge, 60);
    const b = teslimatlar().filter(function (x) { return x.bolge === bolge; })[0];
    if (!b) return { ok: false, hata: "Teslimat ilçesini listeden seçin." };
    teslimatUcreti = b.ucret;
    adres = metin(t.adres, 400);
    if (adres.length < 10) return { ok: false, hata: teslimSekli === "mekan" ? "Mekânın adını ve adresini yazın." : "Açık adresi yazın." };
    if (teslimSekli === "mekan" && !metin(t.rezervasyonAdi)) return { ok: false, hata: "Rezervasyon sahibinin adını yazın." };
  }
  const odeme = metin(t.odeme, 40);
  if (ODEMELER[teslimSekli].indexOf(odeme) < 0) return { ok: false, hata: "Ödeme yöntemini seçin." };
  if (!t.kvkk) return { ok: false, hata: "Kişisel verilerin işlenmesine onay vermeniz gerekiyor." };
  if (!t.boyaUyarisi) return { ok: false, hata: "Gıda boyası uyarısını okuduğunuzu onaylayın." };

  const fotolar = Array.isArray(t.fotolar) ? t.fotolar.slice(0, EN_COK_FOTO) : [];
  if (!fotolar.length) return { ok: false, hata: "Pastanın fotoğrafını ekleyin." };

  const no = yeniNo();
  const idler = fotolariKaydet(no, fotolar, 0);
  const simdi = simdiStr();
  satirYaz("Talepler", null, {
    no: no, olusturma: simdi, durum: "Onaylandı", ad: ad, telefon: telefon, teslimTarihi: teslimTarihi, teslimSaati: teslimSaati,
    kisiSayisi: kisiSayisi, icMalzeme: icMalzeme, teslimSekli: teslimSekli, alimNoktasi: alimNoktasi, bolge: bolge, adres: adres,
    teslimatUcreti: teslimatUcreti, odeme: odeme, pastaYazisi: metin(t.pastaYazisi, 120), tasarimNotu: metin(t.tasarimNotu, 600),
    rezervasyonAdi: teslimSekli === "mekan" ? metin(t.rezervasyonAdi, 80) : "", alerji: metin(t.alerji, 300), boyaUyarisiOnay: simdi,
    fotolar: idler.join(","), baskiSayisi: 0, sonDegisiklik: simdi, sonIslemYapan: "Müşteri (form)",
    kvkkOnay: simdi, onayZamani: simdi, anahtar: yeniAnahtar(),
    faturaSubesi: faturaKurali({ teslimSekli: teslimSekli, alimNoktasi: alimNoktasi }),
  });
  const sonuc = { ok: true, no: no };
  if (odeme === ODEME_IBAN) { const ay = ayarlar(); sonuc.iban = ay.iban || ""; sonuc.hesapAdi = ay.hesapAdi || ""; }
  return sonuc;
}

// data:image/... adreslerini Drive'daki özel klasöre kaydeder, dosya kimliklerini döner.
function fotolariKaydet(no, fotolar, baslangic) {
  const klasor = DriveApp.getFolderById(ayarlar().fotoKlasorId);
  return fotolar.map(function (f, i) {
    const m = String(f || "").match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) throw new Error("Fotoğraf okunamadı. Lütfen başka bir fotoğraf deneyin.");
    const bayt = Utilities.base64Decode(m[2]);
    if (bayt.length > 4 * 1024 * 1024) throw new Error("Fotoğraf çok büyük.");
    const uzanti = m[1].split("/")[1].replace("jpeg", "jpg");
    return klasor.createFile(Utilities.newBlob(bayt, m[1], no + "-" + (baslangic + i + 1) + "." + uzanti)).getId();
  });
}

// Ekip, fiyatı WhatsApp'ta konuşup müşteri kabul edince talebi panelden açar (1. adım elle).
function talepOlustur(kisi, t) {
  // Telefon ve fiyat boş geçilebilir (telefonu müşteri bilgi formunda yazar, fiyatı ekip sonra girer).
  const telefon = telefonWa(t.telefon);
  if (telefon && !/^905\d{9}$/.test(telefon)) return { ok: false, hata: "Telefon numarası 05xx xxx xx xx biçiminde olmalı." };
  const teslimTarihi = metin(t.teslimTarihi, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teslimTarihi) || teslimTarihi < bugunStr()) return { ok: false, hata: "Teslim tarihini seçin (bugün ya da sonrası)." };
  const kisiSayisi = Math.round(Number(t.kisiSayisi));
  if (!(kisiSayisi >= 1 && kisiSayisi <= 500)) return { ok: false, hata: "Kişi sayısını yazın." };
  const teslimSekli = sekilOku(t.teslimSekli);
  if (!teslimSekli) return { ok: false, hata: "Teslim şeklini seçin." };
  let alimNoktasi = "", bolge = "", teslimatUcreti = null;
  if (teslimSekli === "sube") {
    alimNoktasi = metin(t.alimNoktasi, 40);
    if (ALIM_NOKTALARI.indexOf(alimNoktasi) < 0) return { ok: false, hata: "Alım noktasını seçin." };
  } else {
    bolge = metin(t.bolge, 60);
    if (!bolge) return { ok: false, hata: "İlçeyi seçin." };
    const b = teslimatlar().filter(function (x) { return x.bolge === bolge; })[0];
    teslimatUcreti = t.teslimatUcreti === "" || t.teslimatUcreti === null || t.teslimatUcreti === undefined ? (b ? b.ucret : null) : Number(t.teslimatUcreti);
  }
  const fiyat = t.fiyat === "" || t.fiyat === null || t.fiyat === undefined ? null : Number(t.fiyat);
  if (fiyat !== null && !(fiyat > 0)) return { ok: false, hata: "Fiyat geçersiz." };
  const fotolar = Array.isArray(t.fotolar) ? t.fotolar.slice(0, EN_COK_FOTO) : [];

  const no = yeniNo();
  const idler = fotolariKaydet(no, fotolar, 0);
  const simdi = simdiStr();
  const r = {
    no: no, olusturma: simdi, durum: fiyat ? "Fiyat verildi" : "Yeni", telefon: telefon, teslimTarihi: teslimTarihi,
    kisiSayisi: kisiSayisi, teslimSekli: teslimSekli, alimNoktasi: alimNoktasi, bolge: bolge, teslimatUcreti: teslimatUcreti,
    fiyat: fiyat, tasarimNotu: metin(t.tasarimNotu, 600), ekipNotu: metin(t.ekipNotu, 300), fotolar: idler.join(","),
    baskiSayisi: 0, sonDegisiklik: simdi, sonIslemYapan: kisi.ad, anahtar: yeniAnahtar(),
    faturaSubesi: faturaKurali({ teslimSekli: teslimSekli, alimNoktasi: alimNoktasi }),
  };
  satirYaz("Talepler", null, r);
  return { ok: true, talep: disTalep(bul(no)) };
}

function fotoEkle(kisi, no, fotolar) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  const mevcut = r.fotolar ? String(r.fotolar).split(",").filter(String) : [];
  const yeni = (Array.isArray(fotolar) ? fotolar : []).slice(0, Math.max(0, EN_COK_FOTO - mevcut.length));
  if (!yeni.length) return { ok: false, hata: "En fazla " + EN_COK_FOTO + " fotoğraf eklenebilir." };
  r.fotolar = mevcut.concat(fotolariKaydet(no, yeni, mevcut.length)).join(",");
  r.sonDegisiklik = simdiStr();
  r.sonIslemYapan = kisi.ad;
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

// Fotoğrafların baskı sırası ve üretim fişinde gösterilmeyecekler. Yalnızca var olan fotoğraflar yeniden dizilir;
// SonDegisiklik'e dokunulmaz (açık formu olan biri kaydederken "başkası değiştirdi" hatası almasın), "Değişti" sayılmaz.
function fotoDuzen(kisi, no, fotolar, gizli) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  const mevcut = r.fotolar ? String(r.fotolar).split(",").filter(String) : [];
  const yeni = (Array.isArray(fotolar) ? fotolar : []).map(String);
  if (yeni.length !== mevcut.length || yeni.some(function (x) { return mevcut.indexOf(x) < 0; }) ||
      mevcut.some(function (x) { return yeni.indexOf(x) < 0; })) {
    return { ok: false, hata: "Fotoğraflar bu arada değişmiş. Yenile'ye basıp tekrar deneyin." };
  }
  const g = (Array.isArray(gizli) ? gizli : []).map(String).filter(function (x) { return yeni.indexOf(x) >= 0; });
  r.fotolar = yeni.join(",");
  r.uretimdeGizli = g.join(",");
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

// Ekip bir fotoğrafı talepten çıkarır. Dosya Drive'da çöp kutusuna gider (30 gün içinde geri alınabilir).
// fotoDuzen gibi SonDegisiklik'e dokunmaz, "Değişti" saymaz.
function fotoSil(kisi, no, id) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  const mevcut = r.fotolar ? String(r.fotolar).split(",").filter(String) : [];
  if (!id || mevcut.indexOf(id) < 0) return { ok: false, hata: "Fotoğraf bu arada değişmiş. Yenile'ye basıp tekrar deneyin." };
  r.fotolar = mevcut.filter(function (x) { return x !== id; }).join(",");
  r.uretimdeGizli = String(r.uretimdeGizli || "").split(",").filter(function (x) { return x && x !== id; }).join(",");
  satirYaz("Talepler", r._satir, r);
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* dosya yoksa da talepten çıkarılmış olur */ }
  return { ok: true, talep: disTalep(r) };
}

// Onay bağlantısı için tahmin edilemeyen kod (talebe özel).
function yeniAnahtar() { return Utilities.getUuid().replace(/-/g, "").slice(0, 24); }

// ————————————————————————————————————————————— 2. adım: müşteri onay sayfası

function onayTalebi(no, anahtar) {
  if (!no || !/^[0-9a-f]{24}$/.test(anahtar)) return null;
  const r = bul(no);
  return r && r.anahtar && r.anahtar === anahtar ? r : null;
}

// Müşteri bilgi formunu doldurdu mu? Onaysız yazdırılan talepte (saat/iç/ödeme yok) form açık kalır.
function onaylandiMi(r) {
  if (r.onayZamani || ["Onaylandı", "Teslim edildi", "Ödendi"].indexOf(r.durum) >= 0) return true;
  return ["Yazdırıldı", "Değişti"].indexOf(r.durum) >= 0 && !!(r.teslimSaati && r.icMalzeme && r.odeme);
}

function onayOzeti(r, ibanGoster) {
  const ay = ayarlar(), o = {
    no: r.no, durum: r.durum, teslimTarihi: r.teslimTarihi, kisiSayisi: r.kisiSayisi, teslimSekli: r.teslimSekli,
    alimNoktasi: r.alimNoktasi, bolge: r.bolge, teslimatUcreti: r.teslimatUcreti, fiyat: r.fiyat,
    ad: r.ad, teslimSaati: r.teslimSaati, icMalzeme: r.icMalzeme, pastaYazisi: r.pastaYazisi, tasarimNotu: r.tasarimNotu,
    adres: r.adres, odeme: r.odeme, rezervasyonAdi: r.rezervasyonAdi, alerji: r.alerji, kvkkGerekli: !r.kvkkOnay, telefonGerekli: !r.telefon, onaylandi: onaylandiMi(r),
  };
  if (ibanGoster && r.odeme === ODEME_IBAN) { o.iban = ay.iban || ""; o.hesapAdi = ay.hesapAdi || ""; }
  return o;
}

function onayBilgi(no, anahtar) {
  const r = onayTalebi(no, anahtar);
  if (!r) return { ok: false, hata: "Bağlantı geçersiz. Lütfen WhatsApp'tan bize yazın." };
  const o = onayOzeti(r, true);
  return {
    ok: true, talep: o, bugun: bugunStr(), icMalzemeler: icMalzemeler(), odemeler: ODEMELER,
    isletmeWhatsapp: telefonWa(ayarlar().isletmeWhatsapp),
  };
}

function onayla(no, anahtar, b) {
  const r = onayTalebi(no, anahtar);
  if (!r) return { ok: false, hata: "Bağlantı geçersiz. Lütfen WhatsApp'tan bize yazın." };
  if (r.durum === "İptal") return { ok: false, hata: "Bu talep iptal edilmiş. Lütfen WhatsApp'tan bize yazın." };
  if (onayOzeti(r).onaylandi) return { ok: true, talep: onayOzeti(r, true), zatenOnayli: true };

  const ad = metin(b.ad, 80);
  if (!ad) return { ok: false, hata: "Adınızı soyadınızı yazın." };
  const teslimSaati = metin(b.teslimSaati, 5);
  if (!/^\d{2}:\d{2}$/.test(teslimSaati)) return { ok: false, hata: "Teslim saatini seçin." };
  const icMalzeme = metin(b.icMalzeme, 80);
  if (icMalzemeler().indexOf(icMalzeme) < 0) return { ok: false, hata: "İç malzemeyi listeden seçin." };
  let adres = "";
  if (adresli(r.teslimSekli)) {
    adres = metin(b.adres, 400);
    if (adres.length < 10) return { ok: false, hata: "Açık adresi yazın." };
  }
  const odeme = metin(b.odeme, 40);
  if ((ODEMELER[r.teslimSekli] || []).indexOf(odeme) < 0) return { ok: false, hata: "Ödeme yöntemini seçin." };
  // Ekip telefonu boş bıraktıysa müşteri bu formda yazar.
  if (!r.telefon) {
    const tel = telefonWa(b.telefon);
    if (!/^905\d{9}$/.test(tel)) return { ok: false, hata: "Telefon numarası 05xx xxx xx xx biçiminde olmalı." };
    r.telefon = tel;
  }

  r.ad = ad; r.teslimSaati = teslimSaati; r.icMalzeme = icMalzeme; r.adres = adres; r.odeme = odeme;
  r.pastaYazisi = metin(b.pastaYazisi, 120);
  if (metin(b.tasarimNotu)) r.tasarimNotu = metin(b.tasarimNotu, 600);
  r.rezervasyonAdi = r.teslimSekli === "mekan" ? metin(b.rezervasyonAdi, 80) : "";
  if (r.teslimSekli === "mekan" && !r.rezervasyonAdi) return { ok: false, hata: "Rezervasyon sahibinin adını yazın." };
  r.alerji = metin(b.alerji, 300);
  if (!b.boyaUyarisi) return { ok: false, hata: "Gıda boyası uyarısını okuduğunuzu onaylayın." };
  r.boyaUyarisiOnay = simdiStr();
  if (!b.kvkk && !r.kvkkOnay) return { ok: false, hata: "Kişisel verilerin işlenmesine onay vermeniz gerekiyor." };
  if (!r.kvkkOnay) r.kvkkOnay = simdiStr();
  // Fiş onaydan önce yazdırıldıysa atölyedeki kâğıtta saat, iç, adres yok: yeniden yazdırılmalı.
  if (Number(r.baskiSayisi || 0) > 0) {
    r.durum = "Değişti";
    r.degisiklik = (r.degisiklik ? r.degisiklik + "\n" : "") + "Müşteri onayladı: saat " + teslimSaati + ", " + icMalzeme + (adres ? ", adres eklendi" : "");
  } else {
    r.durum = "Onaylandı";
  }
  r.onayZamani = simdiStr();
  r.sonDegisiklik = r.onayZamani;
  r.sonIslemYapan = "Müşteri (onay)";
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: onayOzeti(r, true) };
}

// Talep no: AAGG-NN, oluşturma gününe göre sıra; günün ilk talebi 11'den başlar (ör. 1203-11, 1203-12).
function yeniNo() {
  const on = Utilities.formatDate(new Date(), TZ, "MMdd") + "-";
  let en = 0;
  tumSatirlar("Talepler").forEach(function (r) {
    if (String(r.no).indexOf(on) === 0) en = Math.max(en, Number(String(r.no).slice(5)) || 0);
  });
  return on + String(Math.max(en + 1, 11));
}

// ————————————————————————————————————————————— kimlik

function kisiler() {
  return tumSatirlar("Kisiler").filter(function (k) { return k.ad && k.aktif; })
    .map(function (k) { k.pin = String(k.pin || ""); return k; });
}

// Kisiler › Yetki: "Görüntüleme" (ya da "gör…" ile başlayan) salt okunur; boş ve diğer her şey Yönetici.
function yetkiAdi(k) {
  return String((k && k.yetki) || "").trim().toLocaleLowerCase("tr").indexOf("gör") === 0 ? "Görüntüleme" : "Yönetici";
}

function dogrula(ad, pin) {
  if (!ad || !pin) return { kisi: null };
  ad = String(ad).trim();
  const cache = CacheService.getScriptCache(), anahtar = "hata:" + ad;
  const hatalar = Number(cache.get(anahtar) || 0);
  if (hatalar >= HATALI_DENEME) return { kilitli: true };
  const k = kisiler().filter(function (x) { return x.ad === ad; })[0];
  if (!k || k.pin !== String(pin).trim()) {
    cache.put(anahtar, String(hatalar + 1), KILIT_DAKIKA * 60);
    return { kisi: null };
  }
  if (hatalar) cache.remove(anahtar);
  return { kisi: k };
}

function pinDegistir(kisi, yeni) {
  if (!/^\d{4,8}$/.test(yeni)) return { ok: false, hata: "PIN 4–8 rakam olmalı." };
  sekme("Kisiler").getRange(kisi._satir, 2).setValue(yeni);
  return { ok: true };
}

// ————————————————————————————————————————————— ekip paneli

function disTalep(r) {
  const o = {};
  SEKMELER.Talepler.forEach(function (a) { o[a[1]] = r[a[1]]; });
  o.fotolar = r.fotolar ? String(r.fotolar).split(",").filter(String) : [];
  o.uretimdeGizli = r.uretimdeGizli ? String(r.uretimdeGizli).split(",").filter(String) : [];
  return o;
}

function veriPaketi(kisi) {
  const alt = gunEkle(bugunStr(), -LISTE_GUN);
  const ay = ayarlar();
  const satirlar = tumSatirlar("Talepler").filter(function (r) {
    // Tarihi boş olanlar (ertelenen siparişler, tarih belirsiz) her zaman listede kalır.
    return r.no && (!r.teslimTarihi || r.teslimTarihi >= alt || r.durum === "Yeni");
  });
  // Onay bağlantısı kodu olmayan eski talepler için kod üret (sürüm değişmesin diye SonDegisiklik'e dokunmadan).
  const kodSutun = SEKMELER.Talepler.map(function (a) { return a[1]; }).indexOf("anahtar") + 1;
  satirlar.forEach(function (r) {
    if (!r.anahtar) { r.anahtar = yeniAnahtar(); sekme("Talepler").getRange(r._satir, kodSutun).setNumberFormat("@").setValue(r.anahtar); }
  });
  const talepler = satirlar.map(disTalep);
  return {
    ok: true, kisi: { ad: kisi.ad, yetki: yetkiAdi(kisi) }, bugun: bugunStr(), simdi: simdiStr(), talepler: talepler,
    durumlar: DURUMLAR, alimNoktalari: ALIM_NOKTALARI, faturaSubeleri: ALIM_NOKTALARI, cikisYerleri: CIKIS_YERLERI, odemeler: ODEMELER,
    icMalzemeler: icMalzemeler(), teslimatlar: teslimatlar(), fisAlanlari: FIS_ALANLARI,
    ayar: { iban: ay.iban || "", hesapAdi: ay.hesapAdi || "" },
  };
}

function bul(no) {
  return tumSatirlar("Talepler").filter(function (r) { return r.no === no; })[0];
}

function foto(id) {
  const r = tumSatirlar("Talepler").filter(function (x) { return String(x.fotolar || "").split(",").indexOf(id) >= 0; })[0];
  if (!id || !r) return { ok: false, hata: "Fotoğraf bulunamadı." };
  const blob = DriveApp.getFileById(id).getBlob();
  return { ok: true, id: id, veri: "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes()) };
}

// Ana sayfadaki liste için birçok fotoğrafın küçük hâli tek istekte (Drive'ın hazır küçük resmi; yoksa asıl dosya).
function kucukFotolar(idler) {
  const izinli = {};
  tumSatirlar("Talepler").forEach(function (r) { String(r.fotolar || "").split(",").forEach(function (x) { if (x) izinli[x] = true; }); });
  const o = {};
  (Array.isArray(idler) ? idler : []).map(String).filter(function (id) { return izinli[id]; }).slice(0, 40).forEach(function (id) {
    try {
      const f = DriveApp.getFileById(id);
      const b = f.getThumbnail() || f.getBlob();
      o[id] = "data:" + (b.getContentType() || "image/jpeg") + ";base64," + Utilities.base64Encode(b.getBytes());
    } catch (e) { /* silinmiş ya da erişilemeyen dosya atlanır */ }
  });
  return { ok: true, fotolar: o };
}

function degerMetni(alan, v) {
  if (v === null || v === undefined || v === "") return "—";
  if (alan === "teslimSekli") return v === "adres" ? "Adrese" : (v === "mekan" ? "Mekâna" : "Şubeden");
  return String(v).replace(/\s*\n\s*/g, " / ");   // çok satırlı not, değişiklik listesinde tek satır kalsın
}

function talepKaydet(kisi, no, surum, alanlar) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  if (surum && r.sonDegisiklik !== surum) {
    return { ok: false, hata: "Bu talep siz bakarken " + (r.sonIslemYapan || "başka biri") + " tarafından değiştirildi. Liste yenilendi, değişikliğinizi tekrar yapın.", eskimis: true };
  }
  const notlar = [];
  const eskiSekil = r.teslimSekli, eskiAlim = r.alimNoktasi, eskiBolge = r.bolge;
  let degisti = false;
  DUZENLENEBILIR.forEach(function (alan) {
    if (!(alan in alanlar)) return;
    const tur = SEKMELER.Talepler.filter(function (a) { return a[1] === alan; })[0][2];
    let yeni = alanlar[alan];
    if (tur === "s") yeni = (yeni === "" || yeni === null) ? null : Number(yeni);
    else yeni = metin(yeni, alan === "adres" || alan === "tasarimNotu" ? 600 : 300);
    if (alan === "telefon") yeni = telefonWa(yeni);
    if (alan === "teslimSekli" && !sekilOku(yeni)) return;
    const eski = r[alan];
    const ayni = tur === "s" ? (eski === null ? null : Number(eski)) === yeni : String(eski || "") === String(yeni || "");
    if (ayni) return;
    degisti = true;
    // Fatura şubesi atölyedeki kâğıdı etkilemez; değişmesi siparişi "Değişti" yapmaz.
    if (FIS_ALANLARI[alan] && alan !== "faturaSubesi") notlar.push(FIS_ALANLARI[alan] + ": " + degerMetni(alan, eski) + " → " + degerMetni(alan, yeni));
    r[alan] = yeni;
  });
  if (!degisti) return { ok: true, talep: disTalep(r), degisiklikYok: true };
  if (r.teslimSekli === "sube" && !r.alimNoktasi) return { ok: false, hata: "Şubeden alım için alım şubesini seçin." };
  if (adresli(r.teslimSekli) && !r.bolge) return { ok: false, hata: "Teslimat ilçesini seçin." };
  if (r.teslimSekli !== "mekan") r.rezervasyonAdi = "";   // rezervasyon adı yalnızca mekâna teslimde anlamlı

  // Teslim şekli ya da alım noktası değiştiyse ve fatura şubesi elle seçilmediyse kurala göre yeniden belirle.
  if ((eskiSekil !== r.teslimSekli || eskiAlim !== r.alimNoktasi) && !("faturaSubesi" in alanlar)) r.faturaSubesi = faturaKurali(r);

  // Teslim şekli değiştiyse adres/şube satırlarını tek satırda topla: "Teslim: Adrese (Sarıyer) → Şubeden (Maslak)".
  if (eskiSekil !== r.teslimSekli) {
    const bagli = ["Teslim", "Alım noktası", "Bölge", "Adres", "Teslimat ücreti"].map(function (x) { return x + ": "; });
    const yer = function (sekil, alim, bolge) { return adresli(sekil) ? degerMetni("teslimSekli", sekil) + " (" + (bolge || "—") + ")" : "Şubeden (" + (alim || "—") + ")"; };
    const kalan = notlar.filter(function (n) { return !bagli.some(function (b) { return n.indexOf(b) === 0; }); });
    notlar.length = 0;
    notlar.push("Teslim: " + yer(eskiSekil, eskiAlim, eskiBolge) + " → " + yer(r.teslimSekli, r.alimNoktasi, r.bolge));
    Array.prototype.push.apply(notlar, kalan);
  }

  // Yazdırıldıktan sonra fişe giren bir alan değiştiyse atölyedeki kâğıt eskidi.
  if (notlar.length && Number(r.baskiSayisi || 0) > 0 && ["Teslim edildi", "Ödendi", "İptal"].indexOf(r.durum) < 0) {
    r.durum = "Değişti";
    r.degisiklik = (r.degisiklik ? r.degisiklik + "\n" : "") + notlar.join("\n");
  }
  r.sonDegisiklik = simdiStr();
  r.sonIslemYapan = kisi.ad;
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

function durumDegistir(kisi, no, durum) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  if (DURUMLAR.indexOf(durum) < 0) return { ok: false, hata: "Geçersiz durum." };
  if (durum === "Fiyat verildi" && !(Number(r.fiyat) > 0)) return { ok: false, hata: "Önce fiyatı yazıp kaydedin." };
  // "Değişti" → "Yazdırıldı": ekip küçük değişiklikte yeniden yazdırmaya gerek görmedi; bekleyen değişiklik notu silinir.
  if (durum === "Yazdırıldı" && r.durum === "Değişti") r.degisiklik = "";
  // Ödeme önceden alındıysa teslimle birlikte sipariş kapanır; "Ödendi"ye geçerken ödeme kaydı yoksa yazılır.
  if (durum === "Teslim edildi" && r.odemeAlindi) durum = "Ödendi";
  if (durum === "Ödendi" && !r.odemeAlindi) r.odemeAlindi = simdiStr() + " · " + kisi.ad;
  r.durum = durum;
  r.sonDegisiklik = simdiStr();
  r.sonIslemYapan = kisi.ad;
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

// Ödeme alındı / geri al. Siparişin durumundan bağımsız (IBAN ile önceden ödenebilir).
// Teslim edilmiş siparişte ödeme alınınca durum "Ödendi" olur; geri alınınca "Teslim edildi"ye döner.
function odemeIsaretle(kisi, no, alindi) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  if (r.durum === "İptal") return { ok: false, hata: "İptal edilmiş talepte ödeme işaretlenmez." };
  r.odemeAlindi = alindi ? simdiStr() + " · " + kisi.ad : "";
  let durumDegisti = false;
  if (alindi && r.durum === "Teslim edildi") { r.durum = "Ödendi"; durumDegisti = true; }
  if (!alindi && r.durum === "Ödendi") { r.durum = "Teslim edildi"; durumDegisti = true; }
  if (durumDegisti) { r.sonDegisiklik = simdiStr(); r.sonIslemYapan = kisi.ad; }
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

function yazdirildi(kisi, no) {
  const r = bul(no);
  if (!r) return { ok: false, hata: "Talep bulunamadı." };
  r.baskiSayisi = Number(r.baskiSayisi || 0) + 1;
  r.yazdirilma = simdiStr();
  r.degisiklik = "";
  // Şubeden elle girilen talepler "Yeni"/"Fiyat verildi"yken de yazdırılır: yazdırınca hepsi "Yazdırıldı" olur.
  if (["Yeni", "Fiyat verildi", "Onaylandı", "Değişti", "Yazdırıldı"].indexOf(r.durum) >= 0) r.durum = "Yazdırıldı";
  r.sonDegisiklik = r.yazdirilma;
  r.sonIslemYapan = kisi.ad;
  satirYaz("Talepler", r._satir, r);
  return { ok: true, talep: disTalep(r) };
}

// "X bakıyor" bilgisi: e-tabloya yazılmaz (sürümü bozmasın diye), önbellekte 10 dakika tutulur.
function inceliyorum(kisi, no) {
  const cache = CacheService.getScriptCache(), anahtar = "bakan:" + no;
  const onceki = cache.get(anahtar);
  cache.put(anahtar, kisi.ad + "|" + simdiStr(), 600);
  let bakan = null;
  if (onceki) { const p = onceki.split("|"); if (p[0] !== kisi.ad) bakan = { ad: p[0], zaman: p[1] }; }
  return { ok: true, bakan: bakan };
}
