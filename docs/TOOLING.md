# Token tasarrufu araçları (kullanıcı düzeyi, tüm projeler)

Kurulum tarihi: 2026-12-07 · macOS · Claude Code. Anahtar/token hiçbir yere yazılmadı.
Yedek: `~/.claude/backups/tooling-20261207-133517/` (settings.json, claude.json, plugins meta).

**KURAL:** Kullanıcı bir aracın adını yazarsa (ör. "RTK", "Graphify", "Ponytail", "UI UX Pro Max"), aşağıda o ada ait
"## <Ad> — deneme isteği" bölümünü kullan. Köşeli parantezli `[bilgileri]` kullanıcıya sor, tahmin etme, sonra isteği çalıştır.

## Durum

| Araç | Resmi kaynak | Kurulum (ÇALIŞAN komut) | Doğrulama |
|---|---|---|---|
| RTK 1.3.0 | github.com/rtk-ai/rtk | `brew install rtk` → `rtk init -g --auto-patch --skip-env` → Claude Code'u yeniden başlat | `rtk gain` (pnpm list: %99,8 tasarruf) |
| Ponytail 5.3.3 | github.com/DietrichGebert/ponytail | `claude plugin marketplace add DietrichGebert/ponytail` → `claude plugin install ponytail@ponytail` | `claude plugin list`; SessionStart hook'u elle çalıştırıldı: "PONYTAIL MODE ACTIVE — level: full" |
| Graphify 0.9.127 | github.com/Graphify-Labs/graphify (PyPI: `graphifyy`, iki y) | `brew install uv` → `uv tool install graphifyy` → `graphify install` | `graphify update .` (106 dosya → 754 düğüm, 1225 bağlantı, LLM'siz) |
| UI UX Pro Max 2.15.0 | github.com/nextlevelbuilder/ui-ux-pro-max-skill | `claude plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill` → `claude plugin install ui-ux-pro-max@ui-ux-pro-max-skill` | `search.py "..." --design-system` çıktı verdi |

Değişen dosyalar: `~/.claude/settings.json` (RTK `hooks.PreToolUse` Bash; `enabledPlugins`; `extraKnownMarketplaces`),
`~/.claude/CLAUDE.md` (`@RTK.md`, graphify bölümü, bu dosyaya işaretçi), `~/.claude/RTK.md`, `~/.claude/skills/graphify/`.

Önemli notlar:
- RTK yalnızca ajanın Bash komut çıktılarını kısaltır; `rtk bypass <komut>` ile filtresiz çalışır. Proxy (`rtk claude`) KURULMADI.
- Ponytail "lazy senior dev" modu: en kısa çözümü ister. Kapatmak: "stop ponytail" / "normal mode". Seviye: `/ponytail lite|full|ultra`. Webhook boş, hiçbir veri dışarı gitmez.
- Graphify: kod haritası yerel ve ücretsiz (`graphify update <klasör>`). Doküman/PDF/görsel için `/graphify` anlamsal geçiş yapar → model tokeni harcar; büyük klasörlerde önce kullanıcıya sor.
- Oturum başına sabit yük: Ponytail ~430, UI UX Pro Max ~711 token.
- Kaldırma: `rtk init -g --uninstall`; `claude plugin uninstall <ad>`; `graphify uninstall`.

## RTK — deneme isteği
`[proje klasörü]` içinde `rtk git status`, `rtk ls [alt klasör]` ve `rtk [test/liste komutu, ör. pnpm list --depth 0]` çalıştır, sonra `rtk gain` çıktısını göster ve kazancı Türkçe özetle.

## Graphify — deneme isteği
`[klasör yolu]` için `graphify update [klasör yolu]` (yalnızca kod, LLM'siz) çalıştır; ardından `graphify query "[proje hakkında soru]"` ile cevap ver ve düğüm/bağlantı sayısını söyle. `graphify-out/` klasörünün nereye yazılacağını önce onaya sun.

## Ponytail — deneme isteği
Ponytail modu açıkken `[yapılacak küçük özellik veya düzeltme]` işini yap; sonra `/ponytail-review` ile sonucu denetle, kaç satır/dosya eklendiğini ve atlanan riskleri raporla.

## UI UX Pro Max — deneme isteği
`[ürün/ekran türü, ör. haber uygulaması ana ekranı]` için, `[tercih edilen stil/ton]` dikkate alınarak ui-ux-pro-max ile tasarım sistemi öner (stil, renk paleti, font çifti, sayfa deseni) ve `[hedef stack, ör. Next.js + Tailwind]` için uygulama notları ver.
