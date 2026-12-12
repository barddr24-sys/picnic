import { getPicnicState } from "@/lib/db";
import { PicnicBoard } from "@/components/PicnicBoard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialState = await getPicnicState();
  return <PicnicBoard initialState={initialState} />;
}
