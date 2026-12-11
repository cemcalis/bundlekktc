/**
 * Fictional, KKTC-flavoured headline templates for the demo seed (no real events, no real people).
 * Placeholders: {yer} district/town name, {sayi} number, {kurum} institution, {gun} weekday.
 */
export interface Tpl {
  region: "kktc" | "tr" | "world";
  category: string;
  topics: string[];
  /** Use the place placeholder to derive district + place topic. */
  place?: boolean;
  titles: string[];
  excerpts: string[];
  sensitive?: string;
  election?: boolean;
}

export const PLACES: { id: string; tr: string }[] = [
  { id: "lefkosa", tr: "Lefkoşa" },
  { id: "girne", tr: "Girne" },
  { id: "gazimagusa", tr: "Gazimağusa" },
  { id: "guzelyurt", tr: "Güzelyurt" },
  { id: "iskele", tr: "İskele" },
  { id: "lefke", tr: "Lefke" },
  { id: "alsancak", tr: "Alsancak" },
  { id: "lapta", tr: "Lapta" },
  { id: "degirmenlik", tr: "Değirmenlik" },
  { id: "gecitkale", tr: "Geçitkale" },
];

export const KURUMLAR = [
  "Bayındırlık Bakanlığı",
  "Sağlık Bakanlığı",
  "Milli Eğitim Bakanlığı",
  "Kıb-Tek",
  "Belediye Meclisi",
  "Turizm Dairesi",
  "Tarım Dairesi",
  "Ticaret Odası",
];

export const GUNLER = ["pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi", "pazar"];

export const TEMPLATES: Tpl[] = [
  {
    region: "kktc",
    category: "gundem",
    topics: ["trafik"],
    place: true,
    titles: [
      "{yer}’te trafik kazası: {sayi} kişi hafif yaralandı",
      "{yer} ana yolunda zincirleme kaza, trafik bir süre aksadı",
      "{yer}’te motosiklet kazası: sürücü hastaneye kaldırıldı",
    ],
    excerpts: [
      "Polis kaynaklarından alınan bilgiye göre kaza sabah saatlerinde meydana geldi. Yaralılar en yakın devlet hastanesine götürüldü, olayla ilgili soruşturma sürüyor.",
      "Kazanın ardından ekipler bölgeye sevk edildi. Yolun bir şeridi kısa süreliğine trafiğe kapatıldı, sürücülerin alternatif güzergâhları kullanması istendi.",
    ],
  },
  {
    region: "kktc",
    category: "gundem",
    topics: ["elektrik"],
    place: true,
    titles: [
      "{yer}’te yarın elektrik kesintisi: hangi mahalleler etkilenecek?",
      "{yer} bölgesinde planlı elektrik kesintisi duyuruldu",
      "Kıb-Tek duyurdu: {yer}’te {gun} günü saatlerce elektrik olmayacak",
    ],
    excerpts: [
      "Kıb-Tek, şebeke bakım çalışmaları nedeniyle bazı mahallelerde elektriğin saat 09.00 ile 15.00 arasında kesileceğini açıkladı. Vatandaşlardan önlem alması istendi.",
      "Yetkililer, bakım ve onarım çalışmalarının tamamlanmasının ardından enerjinin aşamalı olarak verileceğini belirtti.",
    ],
  },
  {
    region: "kktc",
    category: "yasam",
    topics: ["saglik"],
    place: true,
    titles: [
      "{yer}’te nöbetçi eczaneler bugün hangileri? Güncel liste",
      "{yer} Devlet Hastanesi’nde yeni poliklinik hizmete girdi",
      "Sağlık Bakanlığı’ndan {yer} için aşı kampanyası duyurusu",
    ],
    excerpts: [
      "Eczacılar Birliği’nin açıkladığı listeye göre nöbetçi eczaneler gece boyunca hizmet verecek. Vatandaşlar telefonla önceden teyit alabilir.",
      "Yeni poliklinik, haftanın beş günü randevulu olarak hasta kabul edecek. Yetkililer bekleme sürelerinin kısalmasını hedeflediklerini söyledi.",
    ],
  },
  {
    region: "kktc",
    category: "yasam",
    topics: ["egitim"],
    place: true,
    titles: [
      "{yer}’te okullarda yeni dönem hazırlığı sürüyor",
      "Milli Eğitim Bakanlığı: {yer} okullarında {sayi} yeni sınıf açılıyor",
      "{yer}’te öğrencilere ücretsiz kırtasiye desteği",
    ],
    excerpts: [
      "Bakanlık yetkilileri, bölgedeki okulların bakım ve boya çalışmalarının büyük ölçüde tamamlandığını, eksiklerin önümüzdeki günlerde giderileceğini belirtti.",
      "Veliler, servis ve kantin düzenlemelerinin de zamanında netleşmesini beklediklerini dile getirdi.",
    ],
  },
  {
    region: "kktc",
    category: "ekonomi",
    topics: ["turizm"],
    place: true,
    titles: [
      "{yer}’te otel doluluk oranı yüzde {sayi}’e ulaştı",
      "Turizm sezonu uzuyor: {yer}’te kış rezervasyonları arttı",
      "{yer}’te yeni butik otel yatırımı için temel atıldı",
    ],
    excerpts: [
      "Turizm sektörü temsilcileri, hafta sonu rezervasyonlarının geçen yıla göre belirgin biçimde arttığını ve kış sezonuna yönelik talebin sürdüğünü söyledi.",
      "Sektör temsilcileri, ulaşım bağlantılarının güçlendirilmesinin sezonu daha da uzatabileceğini ifade etti.",
    ],
  },
  {
    region: "kktc",
    category: "ekonomi",
    topics: ["doviz", "altin"],
    titles: [
      "Dolar ve euro güne nasıl başladı? Güncel döviz kurları",
      "Altın fiyatları {gun} günü yükselişte: gram altın ne kadar?",
      "Döviz büroları açıklandı: sterlin bugün kaç lira?",
      "Piyasalarda gün sonu: döviz ve altında son durum",
    ],
    excerpts: [
      "Serbest piyasada döviz alım-satım kurları gün içinde dar bir bantta hareket etti. Uzmanlar, küresel gelişmelerin kurlar üzerindeki etkisinin süreceğini belirtiyor.",
      "Gram altın ve ons fiyatlarında gün içi dalgalanma yaşandı. Yatırımcılar yeni verileri takip ediyor.",
    ],
  },
  {
    region: "kktc",
    category: "ekonomi",
    topics: ["tarim"],
    place: true,
    titles: [
      "{yer}’te çiftçilere zeytin hasadı için destek açıklandı",
      "Narenciye üreticileri {yer}’te toplandı: fiyat ve ihracat tartışıldı",
      "Tarım Dairesi’nden {yer} üreticilerine sulama uyarısı",
    ],
    excerpts: [
      "Üreticiler, girdi maliyetlerinin arttığını ve destek ödemelerinin zamanında yapılmasını beklediklerini ifade etti. Yetkililer takvimin önümüzdeki hafta açıklanacağını söyledi.",
      "Dairenin açıklamasında, su kaynaklarının verimli kullanılması için bölgesel planlamanın devreye alındığı belirtildi.",
    ],
  },
  {
    region: "kktc",
    category: "gundem",
    topics: ["belediye"],
    place: true,
    titles: [
      "{yer} Belediyesi’nden yol ve kaldırım çalışması: {sayi} sokak yenilenecek",
      "{yer}’te çöp toplama saatleri değişti",
      "{yer} Belediye Meclisi toplandı: bütçe ve imar gündemde",
      "{yer}’te park düzenlemesi tamamlandı, vatandaşların kullanımına açıldı",
    ],
    excerpts: [
      "Belediye yetkilileri, çalışmaların aşamalı yürütüleceğini ve trafik akışının mümkün olduğunca aksatılmayacağını belirtti. Esnafa önceden bilgi verildi.",
      "Meclis toplantısında gündem maddeleri oy çokluğuyla kabul edildi, bir sonraki oturum önümüzdeki ay yapılacak.",
    ],
  },
  {
    region: "kktc",
    category: "gundem",
    topics: ["asayis"],
    place: true,
    sensitive: "crime-public",
    titles: [
      "{yer}’te iş yerinde hırsızlık: polis şüphelileri arıyor",
      "{yer}’te uyuşturucu operasyonu: {sayi} kişi gözaltına alındı",
      "{yer}’te araç hırsızlığı iddiası, soruşturma başlatıldı",
    ],
    excerpts: [
      "Polis, olayla ilgili inceleme başlattığını ve çevredeki kamera kayıtlarının değerlendirildiğini açıkladı. Soruşturma sürüyor.",
      "Gözaltına alınan kişilerin ifadelerinin alındığı, işlemlerin tamamlanmasının ardından mahkemeye sevk edilecekleri bildirildi.",
    ],
  },
  {
    region: "kktc",
    category: "siyaset",
    topics: ["secim"],
    election: true,
    sensitive: "election",
    titles: [
      "Partilerden erken seçim tartışması: takvim netleşmedi",
      "Meclis’te gergin oturum: muhalefet ve hükümet karşı karşıya",
      "Seçim bölgelerinde hazırlıklar hızlandı, adaylar belirleniyor",
      "Siyasi partiler yeni dönem programlarını açıkladı",
    ],
    excerpts: [
      "Parti sözcüleri yaptıkları açıklamalarda farklı takvim önerileri dile getirdi. Konunun önümüzdeki günlerde Meclis gündeminde yer alması bekleniyor.",
      "Tartışmalar bütçe ve kamu maaşları başlıklarında yoğunlaştı. Taraflar karşılıklı açıklamalar yaptı.",
    ],
  },
  {
    region: "kktc",
    category: "siyaset",
    topics: ["universite"],
    titles: [
      "Üniversiteler arası burs protokolü imzalandı",
      "Yükseköğretim Kurulu’ndan yeni düzenleme: öğrenci kontenjanları güncellendi",
      "Üniversitelerde kayıt dönemi başladı: yeni öğrencileri neler bekliyor?",
    ],
    excerpts: [
      "Protokol kapsamında başarılı öğrencilere burs ve konaklama desteği sağlanacak. Yetkililer iş birliğinin ilerleyen dönemde genişletileceğini söyledi.",
      "Yeni düzenleme akademik takvimi ve kayıt koşullarını etkiliyor. Ayrıntılar kurumların internet sitelerinde yayımlandı.",
    ],
  },
  {
    region: "kktc",
    category: "spor",
    topics: ["futbol"],
    place: true,
    titles: [
      "{yer} ekibi liderliğe yükseldi: haftanın karşılaşmaları tamamlandı",
      "Süper Lig’de {sayi}. hafta programı açıklandı",
      "{yer} takımında teknik direktör değişikliği",
      "Kıbrıs Türk futbolunda derbi heyecanı: maç öncesi son durum",
    ],
    excerpts: [
      "Karşılaşmada kazanan taraf üç puanı hanesine yazdırdı. Teknik direktörler maç sonrası performanslarından memnun olduklarını söyledi.",
      "Federasyon, haftanın programını ve hakem atamalarını duyurdu. Karşılaşmalar hafta sonu oynanacak.",
    ],
  },
  {
    region: "kktc",
    category: "spor",
    topics: ["basketbol"],
    place: true,
    titles: [
      "Basketbol Süper Ligi’nde {yer} galibiyet serisini sürdürdü",
      "{yer} basketbol takımı yeni transferini açıkladı",
      "Genç basketbolcular {yer}’te turnuvada ter döktü",
    ],
    excerpts: [
      "Son çeyrekte öne geçen ev sahibi takım karşılaşmayı farklı skorla kazandı. Antrenör, savunma disiplinine dikkat çekti.",
      "Kulüp yönetimi yeni sezon hedeflerini paylaştı ve genç sporculara fırsat verileceğini belirtti.",
    ],
  },
  {
    region: "kktc",
    category: "teknoloji",
    topics: ["yapay-zeka"],
    titles: [
      "Yapay zekâ destekli kamu hizmetleri için pilot uygulama başladı",
      "Üniversitede yapay zekâ laboratuvarı açıldı",
      "Girişimciler için teknoloji hızlandırma programı başvuruları açıldı",
      "Kamuda e-devlet hizmetleri genişliyor: yeni başvuru ekranları yayında",
    ],
    excerpts: [
      "Yetkililer, pilot dönemde vatandaş geri bildirimlerinin toplanacağını ve uygulamanın yaygınlaştırılmasına buna göre karar verileceğini belirtti.",
      "Program kapsamında girişimciler mentörlük ve ofis desteğinden yararlanacak. Başvurular iki hafta açık kalacak.",
    ],
  },
  {
    region: "kktc",
    category: "yasam",
    topics: ["cevre"],
    place: true,
    titles: [
      "{yer}’te sahil temizliği: gönüllüler {sayi} çuval atık topladı",
      "Çevre Dairesi’nden {yer} için deniz suyu kalitesi açıklaması",
      "{yer}’te yağmur sonrası su baskınları: ekipler sahada",
    ],
    excerpts: [
      "Etkinliğe öğrenciler ve çevre gönüllüleri katıldı. Organizatörler, düzenli temizlik günlerinin sürdürüleceğini söyledi.",
      "Ekipler tıkanan mazgalları temizledi, riskli noktalarda önlem aldı. Meteoroloji yeni yağış uyarısı yaptı.",
    ],
  },
  {
    region: "kktc",
    category: "yasam",
    topics: ["ulasim"],
    place: true,
    titles: [
      "{yer}’te otobüs güzergâhları güncellendi",
      "Ercan Havalimanı’nda yoğunluk: yolculara erken gelme uyarısı",
      "Yol yapım çalışması nedeniyle {yer} girişinde trafik düzenlemesi",
    ],
    excerpts: [
      "Yeni güzergâh ve sefer saatleri önümüzdeki pazartesi günü yürürlüğe girecek. Güncel hat bilgileri durak panolarında duyurulacak.",
      "Yetkililer, yolcuların uçuş saatinden en az iki saat önce havalimanında olmasını önerdi.",
    ],
  },
  {
    region: "kktc",
    category: "magazin",
    topics: [],
    place: true,
    titles: [
      "{yer}’te caz festivali programı açıklandı",
      "Yerel sanatçılardan {yer}’te ücretsiz konser",
      "{yer} Kültür Sanat Günleri bu hafta sonu başlıyor",
      "Sinema günleri {yer}’te: kısa film gösterimleri ve söyleşiler",
    ],
    excerpts: [
      "Etkinlik programında konserler, atölyeler ve sergiler yer alıyor. Giriş ücretsiz, kontenjan sınırlı olacak.",
      "Organizatörler, festivalin yerel sanatçılara görünürlük kazandırmayı amaçladığını belirtti.",
    ],
  },
  {
    region: "kktc",
    category: "yasam",
    topics: [],
    place: true,
    titles: [
      "Hava durumu: {yer}’te {gun} günü sağanak bekleniyor",
      "Meteoroloji uyardı: kıyı kesimlerde rüzgârın hızı artacak",
      "Kar yağışı Beşparmak dağlarında etkili oldu",
    ],
    excerpts: [
      "Meteoroloji Dairesi’nin tahminine göre hava parçalı bulutlu ve yer yer yağışlı olacak. Sıcaklıklar mevsim normallerinde seyredecek.",
      "Denizcilerin ve sürücülerin dikkatli olması, gerekli önlemleri alması istendi.",
    ],
  },
  // Türkiye
  {
    region: "tr",
    category: "ekonomi",
    topics: ["doviz", "borsa"],
    titles: [
      "Borsa İstanbul güne yükselişle başladı",
      "Türkiye’de enflasyon verisi açıklandı: aylık değişim ne oldu?",
      "Merkez Bankası faiz kararını duyurdu",
      "Dolar/TL güne nasıl başladı? Piyasada son durum",
    ],
    excerpts: [
      "Endeks güne yükselişle başladı, bankacılık hisseleri öne çıktı. Analistler kararın küresel gelişmelerle birlikte değerlendirilmesi gerektiğini söylüyor.",
      "Açıklanan verilerde gıda ve hizmet kalemleri öne çıktı. Ekonomistler önümüzdeki aylara ilişkin beklentilerini paylaştı.",
    ],
  },
  {
    region: "tr",
    category: "gundem",
    topics: [],
    titles: [
      "İstanbul’da sağanak uyarısı: valilikten açıklama",
      "Ankara’da üniversite öğrencileri için yeni yurt kontenjanı",
      "İzmir’de toplu taşıma ücretlerine güncelleme",
      "Türkiye’de yeni eğitim yılı takvimi açıklandı",
    ],
    excerpts: [
      "Yetkililer vatandaşların hava durumu uyarılarını takip etmesini istedi. Gerekli durumlarda ekipler hazır bekletiliyor.",
      "Düzenlemenin gelecek ay yürürlüğe girmesi bekleniyor. Ayrıntılar resmi duyuruyla paylaşılacak.",
    ],
  },
  {
    region: "tr",
    category: "spor",
    topics: ["futbol"],
    titles: [
      "Türkiye’de derbi öncesi son durum: kadrolar belli oldu",
      "Milli takım aday kadrosu açıklandı",
      "Süper Lig’de haftanın maç programı belli oldu",
    ],
    excerpts: [
      "Teknik heyet açıklamasında sakat ve cezalı oyuncuların durumunu paylaştı. Maçın hakemi de belli oldu.",
      "Aday kadroda yeni isimler dikkat çekti. Hazırlık kampı önümüzdeki hafta başlayacak.",
    ],
  },
  {
    region: "tr",
    category: "teknoloji",
    topics: ["yapay-zeka"],
    titles: [
      "Türkiye’de yapay zekâ stratejisi için yeni adım",
      "Yerli yazılım şirketinden büyük yatırım turu",
      "Siber güvenlik uyarısı: sahte mesajlara dikkat",
    ],
    excerpts: [
      "Yetkililer, ulusal strateji kapsamında eğitim ve altyapı yatırımlarının artırılacağını açıkladı.",
      "Uzmanlar, kullanıcıların bilinmeyen bağlantılara tıklamamasını ve iki adımlı doğrulamayı açmasını öneriyor.",
    ],
  },
  // Dünya
  {
    region: "world",
    category: "dunya",
    topics: [],
    titles: [
      "Avrupa’da enerji fiyatları gündemde: liderler zirvede buluştu",
      "Küresel iklim zirvesinde yeni taahhütler açıklandı",
      "Doğu Akdeniz’de deniz güvenliği görüşmeleri sürüyor",
      "Birleşmiş Milletler’den insani yardım çağrısı",
    ],
    excerpts: [
      "Liderler, enerji arz güvenliği ve fiyat istikrarı konularında ortak bir bildiriye varmaya çalışıyor. Zirvenin ikinci gününde yeni toplantılar yapılacak.",
      "Taraf ülkeler emisyon azaltımına ilişkin hedeflerini güncelledi. Çevre örgütleri taahhütlerin yetersiz olduğunu savundu.",
    ],
  },
  {
    region: "world",
    category: "ekonomi",
    topics: ["altin", "doviz"],
    titles: [
      "Ons altın rekor seviyeye yaklaştı",
      "Küresel piyasalarda haftanın ilk işlem günü: endeksler karışık",
      "Petrol fiyatları yükseldi: Brent varil fiyatı ne kadar?",
    ],
    excerpts: [
      "Yatırımcılar merkez bankalarının faiz kararlarını bekliyor. Analistler dalgalanmanın kısa vadede sürebileceğini belirtti.",
      "Arz kaygıları fiyatları yukarı çekti. Uzmanlar talep tarafındaki yavaşlamaya dikkat çekiyor.",
    ],
  },
  {
    region: "world",
    category: "teknoloji",
    topics: ["yapay-zeka"],
    titles: [
      "Yeni nesil yapay zekâ modelleri tanıtıldı",
      "Teknoloji devlerinden veri merkezi yatırımı",
      "Akıllı telefon pazarında yeni dönem: katlanabilir ekranlar yaygınlaşıyor",
    ],
    excerpts: [
      "Şirket yetkilileri yeni modellerin daha az enerjiyle daha hızlı çalıştığını söyledi. Bağımsız testler henüz yayımlanmadı.",
      "Yatırımın önümüzdeki iki yıl içinde tamamlanması planlanıyor. Bölge ekonomisine katkı sağlaması bekleniyor.",
    ],
  },
  {
    region: "world",
    category: "spor",
    topics: ["futbol", "basketbol"],
    titles: [
      "Avrupa kupalarında gecenin sonuçları",
      "Şampiyonlar Ligi’nde son 16 turu eşleşmeleri belli oldu",
      "NBA’de gecenin maçları: sürpriz sonuçlar",
    ],
    excerpts: [
      "Geceye damga vuran karşılaşmalarda sürpriz skorlar çıktı. Puan durumunda üst sıralar karıştı.",
      "Kura çekimi sonrası teknik direktörler rakipleri hakkında ilk değerlendirmelerini yaptı.",
    ],
  },
];
