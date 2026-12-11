# TASLAK — hukuk danışmanıyla gözden geçirin

> Bu metin bir taslaktır; hukuki görüş değildir. Yayımlamadan önce Türkiye ve KKTC hukuk danışmanlarınca incelenmeli, `{{...}}` ile işaretli alanlar doldurulmalıdır. Uygulamanın gerçek çalışma biçimiyle birebir uyumlu olduğundan emin olunmalıdır (bkz. `docs/research/legal-compliance.md`).

# Gizlilik Politikası

**{{APP_NAME}}** · Yürürlük tarihi: {{EFFECTIVE_DATE}} · Sürüm: 0.1 (taslak)

## 1. Biz kimiz?

{{APP_NAME}} (“Ada”, “biz”), KKTC ve çevresindeki yerel kaynaklardan haberleri bir araya getiren bir haber derleme hizmetidir (web sitesi, mobil uygulama ve programlama arayüzü). Hizmeti **{{COMPANY_NAME}}** (adres: {{COMPANY_ADDRESS}}; MERSİS/ticaret sicil no: {{MERSIS_NO}} / {{TRADE_REGISTRY_NO}}; vergi dairesi ve no: {{TAX_OFFICE}} / {{TAX_NO}}) işletir ve kişisel verileriniz bakımından **veri sorumlusudur**. İletişim: {{PRIVACY_EMAIL}} · İrtibat kişisi / veri koruma sorumlusu: {{DPO_OR_CONTACT}}.

## 2. Kısaca

- Üyelik, e-posta, telefon, ad-soyad veya şifre **istemiyoruz**. Hesap yoktur.
- İsterseniz kaynakları takip etmek, haber kaydetmek veya bildirim almak için cihazınıza özel **anonim bir cihaz profili** oluşturulur. Bu profil sizi adınızla tanımaz; ancak cihaza bağlı bir kimlik numarası içerdiği için hukuken kişisel veri sayılabilir ve biz de ona öyle davranırız.
- Reklam amaçlı takip yapmıyoruz; üçüncü taraf reklam veya profil çıkaran araçlar kullanmıyoruz.
- Haberler yayıncılarına aittir. Biz yalnızca başlık, kısa özet, küçük görsel ve orijinale bağlantı gösteririz.
- Yapay zekâ özetleri yalnızca haberin başlığından ve özetinden üretilir; kişisel verilerinizi yapay zekâya göndermeyiz. (İstisna: “Haberlere Sor” özelliğine yazdığınız soru, siz onay verdikten sonra, yanıt üretmek için yapay zekâ sağlayıcımıza iletilir.)
- Tüm verilerinizi uygulamadan tek dokunuşla silebilirsiniz.

## 3. Hangi verileri işliyoruz, neden ve hangi hukuki sebeple?

| Veri | Ne zaman | Amaç | Hukuki sebep (KVKK m.5) | Saklama |
|---|---|---|---|---|
| Cihaz profili kimliği (rastgele anahtar), takip/sessize alma listeleri, kaydedilen haberler, okuma geçmişi | Takip etmek, kaydetmek gibi kişiselleştirme özelliklerini ilk kez kullandığınızda | İstediğiniz kişiselleştirmeyi sunmak | Sözleşmenin ifası (m.5/2-c); meşru menfaat (m.5/2-f) | Siz silene dek veya **12 ay** hiç kullanılmazsa silinir |
| Bildirim (push) belirteci, bildirim tercihleri, sessiz saatler | Bildirimleri açıp izin verdiğinizde | Son dakika ve seçtiğiniz bildirimleri göndermek | Açık rıza (m.5/1); işletim sistemi izni ve uygulama içi tercihle verilir, istediğiniz zaman geri alınır | Geri çekilene dek; teslim edilemeyen belirteç silinir; 60 gün hiç açılmazsa silinir |
| Kullanım istatistikleri (hangi ekran açıldı, hangi özellik kullanıldı) | Uygulama/site kullanımı | Hizmeti iyileştirmek, hataları bulmak; **toplu ve anonim** ölçüm | Meşru menfaat (m.5/2-f) | Ham olay kaydı **90 gün**; sonra yalnızca toplu, anonim sayılar |
| “Haberlere Sor” sorunuz ve yanıtı | Özelliği kullandığınızda | Yanıt üretmek, kötüye kullanımı önlemek | Açık rıza (ilk kullanımda ayrı onay) | **30 gün**, cihaz profilinize bağlanmaz |
| Sunucu erişim kayıtları (IP adresi, tarayıcı/uygulama türü, zaman) | Her istekte | Güvenlik, kötüye kullanımı önleme, yasal yükümlülükler | Hukuki yükümlülük (m.5/2-ç); meşru menfaat | **{{LOG_RETENTION_DAYS}}** gün (taslak: 30; kendi sunucularımızda 180) |
| Hata/çökme bilgileri | Uygulama hata verdiğinde | Hataları gidermek | Meşru menfaat | 90 gün |
| Bize yazdığınız e-posta ve başvurular | Bize ulaştığınızda | Talebi yanıtlamak, yasal kayıt tutmak | Hukuki yükümlülük; meşru menfaat | Başvuru sonuçlanana dek ve en çok 5 yıl |

Özel nitelikli kişisel verileri (sağlık, din, siyasi görüş vb.) bilerek işlemeyiz. “Haberlere Sor” kutusuna kişisel veri yazmamanızı rica ederiz.

**Konum:** Hassas konum toplamayız. Şehir/ilçe seçimini cihazınızda saklarız; hava durumu ve nöbetçi eczane için yalnızca seçtiğiniz ilçe adı sunucuya gider.

## 4. Anonim cihaz profili nasıl çalışır?

Uygulamayı yalnızca okumak için kullanıyorsanız sunucumuzda size ait bir profil **oluşturulmaz**. Bir kaynağı takip ettiğinizde, haber kaydettiğinizde veya bildirim açtığınızda cihazınızda rastgele bir anahtar üretilir ve profil bu anahtara bağlanır. Anahtar cihazınızda güvenli depolamada tutulur. Uygulamayı silerseniz veya “Verilerimi sil” derseniz profil kalıcı olarak silinir. Kullanım istatistikleri için ayrı, düzenli aralıklarla değişen bir tanımlayıcı kullanılır; bu tanımlayıcı profil anahtarınızla ilişkilendirilmez.

## 5. Çerezler ve yerel depolama

Web sitesinde zorunlu olmayan çerez kullanmayız. Tema, dil, bildirim ve kişiselleştirme tercihlerinizi cihazınızda yerel depolamada saklarız. Ayrıntılar için Çerez Politikası’na bakın.

## 6. Verileriniz kimlerle paylaşılır?

Satmayız, kiralamayız, reklam ağlarıyla paylaşmayız. Hizmeti sunmak için aşağıdaki **hizmet sağlayıcılarla (veri işleyenler)** çalışırız:

| Sağlayıcı | Ne için | Hangi veri | Konum |
|---|---|---|---|
| {{HOSTING_PROVIDER}} | Sunucu barındırma ve yedekleme | Tüm sunucu verileri | {{HOSTING_REGION}} |
| Anthropic, PBC | Haber özetleri ve “Haberlere Sor” yanıtları için yapay zekâ | Haber başlıkları ve kısa özetleri; yalnızca onay verdiğinizde sorduğunuz soru | ABD |
| Expo (650 Industries, Inc.) ve Apple / Google bildirim servisleri | Mobil bildirim iletimi | Bildirim belirteci, bildirim başlığı ve metni | ABD ve diğer ülkeler |
| Meta Platforms (Instagram, Facebook, WhatsApp) | **Yalnızca** biz o kanallarda yayın yaptığımızda | Yayınladığımız haber kartları (kişisel veriniz gönderilmez) | İrlanda / ABD |

Yasal olarak yetkili kamu kurumlarının mevzuata uygun taleplerini yerine getirmek zorunda kalabiliriz. Şirket birleşme/devri halinde veriler, bu politika kapsamında korunarak devralana geçer; önceden bilgilendirilirsiniz.

## 7. Yurt dışına aktarım

Yukarıdaki bazı sağlayıcılar Türkiye veya KKTC dışındadır. Aktarımı 6698 sayılı KVKK m.9 uyarınca yeterlilik kararı, standart sözleşme (Kurul’a bildirimle), bağlayıcı şirket kuralları veya — istisnai ve arızi hallerde — açık rıza gibi uygun güvencelerle yaparız. Aktarımlar mümkün olduğunca kişisel veri içermeyen verilerle (haber başlıkları) sınırlıdır. Uygulanan güvence hakkında bilgi için {{PRIVACY_EMAIL}} adresine yazın. *(Taslak notu: hangi mekanizmanın seçildiği danışmanla netleştirilecek.)*

## 8. Yapay zekâ

- Özetler, “neden önemli”, anahtar noktalar ve nötr başlıklar **yapay zekâ ile üretilir**, “AI özeti” etiketi taşır ve hata içerebilir. Mutlaka orijinal habere bakın.
- Yapay zekâ yalnızca kaynakların verdiği başlık ve kısa özetten üretim yapar; cihaz kimliğiniz veya profiliniz yapay zekâ sağlayıcısına gönderilmez.
- Sağlayıcımızın API koşullarına göre girdiler ve çıktılar varsayılan olarak 30 gün içinde silinir ve model eğitiminde kullanılmaz. *(Taslak notu: sözleşme ve güncel koşullarla doğrulanacak.)*
- Hatalı bir özet görürseniz “Hatalı mı?” düğmesiyle bildirin.

## 9. Çocuklar

{{APP_NAME}} 13 yaş ve üzeri içindir. Yaşınızı sormayız. 18 yaşından küçükseniz uygulamayı ebeveyn veya vasinizin bilgisiyle kullanmanızı öneririz. 13 yaşından küçük bir çocuğun verisini topladığımızı fark edersek sileriz.

## 10. Güvenlik

Aktarımda şifreleme (TLS), erişim sınırlaması, sır yönetimi, düzenli yedekleme ve günlük izleme uygularız. Bir ihlal olursa mevzuata uygun sürelerde (KVKK’da 72 saat) Kurul’a ve gerekirse sizlere bildiririz.

## 11. Haklarınız

KVKK m.11 uyarınca ve GDPR benzeri ilkelerle: verinizin işlenip işlenmediğini öğrenme; bilgi isteme; amacına uygun kullanılıp kullanılmadığını öğrenme; yurt içi/yurt dışı aktarım yapılan kişileri bilme; düzeltme isteme; silme/yok etme isteme; bu işlemlerin aktarılan üçüncü kişilere bildirilmesini isteme; otomatik analiz sonucu aleyhinize bir sonuca itiraz etme; zarar halinde tazminat isteme. Rızanızı istediğiniz an geri çekebilirsiniz.

**Nasıl kullanırsınız?** (1) Uygulamada **Ayarlar > Gizlilik > Verilerimi sil / Verilerimi indir**; (2) {{PRIVACY_EMAIL}} adresine yazın. Başvurunuzu en geç **30 gün** içinde yanıtlarız. Hesabımız olmadığından verinizi yalnızca cihazınıza ait anahtarla bulabiliriz; bu nedenle başvuruda uygulamanın Ayarlar ekranında gösterilen “Destek kodu”nu iletmeniz gerekebilir. Yanıtımızdan memnun kalmazsanız Kişisel Verileri Koruma Kurumu’na ve/veya KKTC’deki yetkili kuruma şikâyet hakkınız saklıdır.

## 12. Değişiklikler

Bu politikayı güncelleyebiliriz. Önemli değişiklikleri uygulama içinde ve sitede duyururuz; “Yürürlük tarihi” güncellenir.

## 13. İletişim

{{COMPANY_NAME}} · {{COMPANY_ADDRESS}} · {{PRIVACY_EMAIL}} · KEP: {{KEP_ADDRESS}} · Telefon: {{PHONE}}
