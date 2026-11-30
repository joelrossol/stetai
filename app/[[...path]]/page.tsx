import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { isOwner } from "@/lib/server/http";

/** The whole app is one page that reads the address itself, so moving around never waits on the server. */
export default async function Page() {
  if (!(await isOwner())) redirect("/login");
  return <Shell />;
}
