// biome-ignore-all lint/security/noDangerouslySetInnerHtml: JSON-LD is serialized by serializeJsonLd (escapes "<"), built from typed API data
import { type JsonLd as Node, serializeJsonLd } from "./jsonld";

/** Server-rendered structured data: one <script> per node, present in the initial HTML. */
export function JsonLd({ nodes }: { nodes: Node[] }) {
  return (
    <>
      {nodes.map((n) => (
        <script
          key={String(n["@id"] ?? n["@type"])}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(n) }}
        />
      ))}
    </>
  );
}
