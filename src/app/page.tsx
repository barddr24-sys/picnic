import { getPicnicState } from "@/lib/db";
import { PicnicBoard } from "@/components/PicnicBoard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialState = getPicnicState();
  return <PicnicBoard initialState={initialState} />;
}

