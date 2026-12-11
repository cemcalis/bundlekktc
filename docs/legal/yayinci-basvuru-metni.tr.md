# TASLAK — hukuk danışmanıyla gözden geçirin

> Bu metin `/yayinci-basvuru` sayfasının açıklama metnidir (formun üstünde görünür). Form alanları ve yönetim paneli eşlemesi aşağıdadır. Ton: yayıncıya saygılı, açık, sade.

# Yayıncılar için: Ada’da yer almak veya çıkmak

## Ada nedir, haberlerinizle ne yapar?

Ada, KKTC’ye odaklı bir haber derleme uygulamasıdır. Amacımız okuyucuyu **sizin haberinize götürmek**. Bunun için kamuya açık beslemenizden (RSS/Atom vb.) yalnızca şunları gösteririz:

- Haberin **başlığı** (orijinal başlık her zaman bir dokunuşla görünür),
- En çok **300 karakterlik kısa özet** (beslemenizin özet alanından),
- Besleme içinde yer alan **küçük bir görsel** (yalnızca izin verilen kaynaklar için, kendi görsel vekil sunucumuzdan; okurun IP adresi size gitmez),
- **Kaynak adınız, logonuz (izinliyse), yazar adı ve yayın saati,**
- Belirgin bir **“Haberin orijinalini oku”** bağlantısı (okuyucu sitenize gider).

**Yapmadıklarımız:** Haberin tam metnini saklamayız veya göstermeyiz. Sayfalarınızı izinsiz taramayız; `robots.txt` dosyanıza uyarız. Fotoğraflarınızı sizin yazılı izniniz olmadan Instagram, Facebook veya WhatsApp kartlarında kullanmayız. Kaynağınızın adını silmeyiz.

## Yapay zekâ ne yapar?

İzin verilen kaynaklar için yapay zekâ, **yalnızca başlık ve özetten** kısa bir “AI özeti” ve nötr bir başlık önerisi üretir. Bu içerik “AI özeti” diye etiketlenir, kaynağınıza atıf yapar ve orijinal habere bağlantı verir. Siz istemezseniz yapay zekâ işlemeyi kapatırız (aşağıdaki seçenek).

## Neden yer almak isteyebilirsiniz?

Okuyucu trafiğinizi artırabilir, haberleriniz yerel okuyucuya ulaşır, kaynağınız her kartta görünür. Katılım ücretsizdir ve **zorunlu değildir**.

## Ayrılmak veya sınırlamak istiyorsanız (opt-out)

Aşağıdaki formu doldurun veya {{PUBLISHER_EMAIL}} adresine yazın. Taleplerinize **24 saat içinde** ara tedbirle yanıt vermeyi hedefliyoruz (içerik gizlenir, kaynak duraklatılır, görsel önbelleği temizlenir). Seçenekleriniz:

1. **Tamamen çıkar:** Kaynağınız ve tüm haberleriniz kaldırılır; beslemenizi çekmeyiz.
2. **Yalnızca başlık + bağlantı:** Özet gösterilmez.
3. **Yapay zekâ kapalı:** Özet, nötr başlık, çeviri üretilmez.
4. **Görsel yok:** Görselleriniz gösterilmez.
5. **Sosyal medyada kullanma:** Haberleriniz Ada’nın Instagram/Facebook/WhatsApp paylaşımlarına girmez.
6. **Özet uzunluğunu sınırla:** Örneğin 120 karakter.

Teknik yoldan da bildirebilirsiniz: `robots.txt` içinde `User-agent: AdaBot` ile `Disallow`, sayfalarda `noai`, `nosnippet`, `max-snippet`, `max-image-preview:none` işaretleri veya `tdm-reservation` başlığı. Bunları otomatik denetleriz (ayda bir yeniden). Bot bilgisi: `{{DOMAIN}}/bot`.

## Ortaklık ve izin

Haberlerinizi daha zengin göstermek (büyük görsel, sosyal kartlarda fotoğraf, özel akış) için yazılı izin istiyoruz; bu izin karşılıklı olarak, istediğiniz zaman geri alınabilir şekilde verilir. İlgilenirseniz formda belirtin.

## Düzeltme ve itirazlar

Özetlerimizde bir hata görürseniz bildirin; doğrulanan hataları gündüz en geç 4 saat içinde düzeltir veya kaldırırız. Ayrıntılar için İçerik Kaldırma ve Telif Politikası’na bakın.

## Başvuru formu alanları (uygulama notu)

| Alan | Zorunlu | Not |
|---|---|---|
| Yayın adı ve alan adı | Evet | Kaynak eşlemesi için |
| Adınız, unvanınız, e-posta (kurumsal alan adı tercih edilir) | Evet | Doğrulama için |
| Talep türü (yukarıdaki 1–6 + “başka”) | Evet | Yönetim paneli bayraklarına eşlenir: `enabled`, `license.reuse`, `aiProcessing`, `images.*` |
| Haber bağlantısı/bağlantıları (belirli içerik için) | Hayır | |
| Telif iddiası ise: hak sahipliği ve açıklama | Koşullu | |
| Açıklama | Hayır | |
| Beyan: bilgilerim doğrudur ve yetkiliyim | Evet | |
| Gizlilik: başvurum yanıtlanmak için işlenir (KVKK Aydınlatma Metni) | Evet | Başvuru verisi 5 yıla kadar saklanır |

İletişim: {{PUBLISHER_EMAIL}} · {{COMPANY_NAME}} · {{COMPANY_ADDRESS}}
