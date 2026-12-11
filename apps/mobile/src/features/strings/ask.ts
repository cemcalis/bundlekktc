import type { Entries } from "./define";

export const askStrings = {
  "ask.intro": [
    "Son haberlerden yanıt alın. Yanıtlar yalnızca Ada’daki haberlere dayanır.",
    "Get answers drawn only from the latest stories on {brand}.",
  ],
  "ask.send": ["Sor", "Ask"],
  "ask.thinking": ["Haberler taranıyor", "Reading the news"],
  "ask.consentAccept": ["Anladım, devam et", "I understand, continue"],
  "ask.consentDecline": ["Vazgeç", "Cancel"],
  "ask.citations": ["Dayanak haberler", "Sources"],
  "ask.refused.thin_evidence": [
    "Bu soru için yeterli haber bulamadım.",
    "I could not find enough reporting to answer that.",
  ],
  "ask.refused.election": [
    "Seçim dönemi kuralları nedeniyle yorum yapılmıyor. Haberlere göz atın.",
    "No commentary during the election period. See the stories instead.",
  ],
  "ask.refused.advice": [
    "Tıbbi, hukuki ya da finansal tavsiye veremem.",
    "I cannot give medical, legal or financial advice.",
  ],
  "ask.refused.off_topic": [
    "Yalnızca haberlerle ilgili soruları yanıtlayabilirim.",
    "I can only answer questions about the news.",
  ],
  "ask.refused.personal_data": [
    "Kişisel veri içeren sorular yanıtlanmaz.",
    "Questions with personal data are not answered.",
  ],
  "ask.refused.unavailable": [
    "Yanıt servisi şu an kullanılamıyor.",
    "The answer service is unavailable right now.",
  ],
  "ask.rate": [
    "Çok sık soruyorsunuz. Biraz bekleyip tekrar deneyin.",
    "You are asking too often. Please wait a moment.",
  ],
  "ask.error": [
    "Yanıt alınamadı. Bağlantınızı kontrol edin.",
    "Could not get an answer. Check your connection.",
  ],
  "ask.suggest1": ["Bugün Girne’de neler oldu?", "What happened in Kyrenia today?"],
  "ask.suggest2": ["Döviz kurunda son durum ne?", "What is the latest on exchange rates?"],
  "ask.suggest3": ["Hafta sonu hava nasıl olacak?", "What will the weekend weather be?"],
  "ask.reportAnswer": ["Yanıt hatalı mı?", "Is this answer wrong?"],
  "ask.charCount": ["{count}/{max}", "{count}/{max}"],
} satisfies Entries;
