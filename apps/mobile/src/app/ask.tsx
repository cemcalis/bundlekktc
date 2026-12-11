import { useLocalSearchParams } from "expo-router";
import AskScreen from "@/features/ask/AskScreen";

export default function AskRoute() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  return <AskScreen initial={q} />;
}
