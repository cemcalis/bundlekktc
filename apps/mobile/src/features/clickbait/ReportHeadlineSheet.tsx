import { ReportSheet } from "@/features/story/ReportSheet";

/** "Başlık yanıltıcı mı?": anonymous report; three reports revert the AI headline to the original. */
export function ReportHeadlineSheet({
  shortId,
  aiHeadline,
  visible,
  onClose,
}: {
  shortId: string;
  aiHeadline: boolean;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <ReportSheet
      visible={visible}
      onClose={onClose}
      target={
        aiHeadline
          ? { targetKind: "ai_text", targetShortId: shortId, aiKind: "headline" }
          : { targetKind: "story", targetShortId: shortId }
      }
    />
  );
}
