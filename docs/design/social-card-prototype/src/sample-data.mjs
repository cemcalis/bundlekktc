// Fictional, generic KKTC-flavoured sample stories (no real people, no real outlets). Replace with API data in production.
export const CATEGORY_LABEL = { gundem: 'Gündem', siyaset: 'Siyaset', ekonomi: 'Ekonomi', spor: 'Spor', teknoloji: 'Bilim & Teknoloji', yasam: 'Yaşam', magazin: 'Magazin & Kültür-Sanat', dunya: 'Dünya' };
export const DATE_TR = '26 Kasım 2026, Perşembe';

export const stories = {
  harbor: { id: 's1', cat: 'gundem', scene: 'harbor', fx: 0.55, fy: 0.5, headline: 'Girne Limanı’nda yenileme çalışmaları yaz sezonuna yetişecek', summary: 'Belediye, rıhtım ve yaya yolu çalışmalarının Mayıs ayında bitmesini hedefliyor. Sezon öncesi trafik düzenlemesi de planlanıyor.', source: 'Sahil Postası', time: '14:32', sourceCount: 3, short: '4kQz' },
  stadium: { id: 's2', cat: 'spor', scene: 'stadium', fx: 0.5, fy: 0.55, headline: 'Lefkoşa’daki hafta sonu maçı öncesi iki takım da kadrosunu açıkladı', summary: 'Sakatlıklar nedeniyle her iki teknik ekip de savunmada değişikliğe gitti. Karşılaşma cumartesi akşamı oynanacak.', source: 'Güney Kıyı Haber', time: '13:10', sourceCount: 4, short: 'p9Xa' },
  orchard: { id: 's3', cat: 'yasam', scene: 'orchard', fx: 0.5, fy: 0.6, headline: 'Güzelyurt’ta narenciye hasadı başladı: üreticiler verimden memnun', summary: 'Soğuk geçen birkaç gecenin ardından meyve kalitesinin yüksek olduğunu söyleyen üreticiler, ilk sevkiyatın bu hafta yapılacağını belirtti.', source: 'Zeytin Haber', time: '11:48', sourceCount: 2, short: 'Zt3m' },
  campus: { id: 's4', cat: 'teknoloji', scene: 'campus', fx: 0.5, fy: 0.5, headline: 'Üniversite öğrencileri güneş enerjili otobüs durağı geliştirdi', summary: 'Prototip durak, telefon şarj noktası ve gerçek zamanlı sefer ekranı içeriyor. Proje kampüs dışında da denenecek.', source: 'Mavi Defter', time: '10:05', sourceCount: 2, short: 'c7Lw' },
  market: { id: 's5', cat: 'ekonomi', scene: 'market', fx: 0.5, fy: 0.5, headline: 'Sera sebze fiyatlarında hafta başında düşüş görüldü', summary: 'Halde domates ve salatalık kilogram fiyatları geriledi. Esnaf, düşüşün hava koşullarına bağlı olduğunu ve geçici olabileceğini söylüyor.', source: 'Örnek Gazete', time: '09:20', sourceCount: 3, short: 'm2Vd' },
  festival: { id: 's6', cat: 'magazin', scene: 'festival', fx: 0.5, fy: 0.45, headline: 'Gazimağusa Kültür Sanat Festivali’nin programı açıklandı', summary: 'On gün sürecek festivalde konserler, sokak tiyatrosu ve ücretsiz atölyeler yer alacak. Biletler önümüzdeki hafta satışa çıkıyor.', source: 'Demo Haber', time: '08:45', sourceCount: 2, short: 'f5Qn' },
  noimage: { id: 's7', cat: 'siyaset', scene: null, headline: 'Meclis genel kurulu yarın toplanıyor: gündemde yasa tasarıları var', summary: 'Toplantıda bütçe ve vergi düzenlemelerine ilişkin tasarıların görüşülmesi bekleniyor. Oturum öğleden sonra başlayacak.', source: 'Örnek Gazete', time: '07:55', sourceCount: 5, short: 'g8Rb' },
  breaking: { id: 's8', cat: 'gundem', scene: null, headline: 'Girne–Lefkoşa yolunda trafik kazası: ulaşım tek şeritten sağlanıyor', summary: '', source: 'Sahil Postası', time: '15:07', sourceCount: 3, short: 'b1Kx', breaking: true },
  breakingPower: { id: 's9', cat: 'yasam', scene: null, headline: 'Lefkoşa’nın bazı mahallelerinde elektrik kesintisi: ekipler sahada', summary: '', source: 'Demo Haber', time: '15:21', sourceCount: 2, short: 'e4Pf', breaking: true },
};

export const digest = { title: 'Günün Özeti', edition: 'Sabah bülteni', date: DATE_TR, items: [stories.harbor, stories.stadium, stories.orchard, stories.campus, stories.market] };

export const services = {
  date: DATE_TR, updated: '07:30', sourceNote: 'Örnek veri',
  weather: [{ city: 'Lefkoşa', t: 19, icon: 'Sun' }, { city: 'Girne', t: 17, icon: 'CloudSun' }, { city: 'Gazimağusa', t: 18, icon: 'Cloud' }, { city: 'Güzelyurt', t: 20, icon: 'Sun' }],
  fx: [{ k: 'USD', v: '43,10', d: 0.12 }, { k: 'EUR', v: '50,05', d: -0.08 }, { k: 'GBP', v: '57,40', d: 0.21 }, { k: 'Gram altın', v: '5.980', d: 0.65 }],
  pharmacies: [{ d: 'Lefkoşa', n: 'Çınar Eczanesi', p: '0392 000 00 01' }, { d: 'Girne', n: 'Sahil Eczanesi', p: '0392 000 00 02' }, { d: 'Gazimağusa', n: 'Zeytin Eczanesi', p: '0392 000 00 03' }],
};
