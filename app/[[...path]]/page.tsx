import { redirect } from "next/navigation";
import { Studio } from "@/components/studio";
import { isOwner } from "@/lib/server/http";

/** The whole app is one page that reads the address itself, so moving around never waits on the server. */
export default async function Page() {
  if (!(await isOwner())) redirect("/login");
  return <Studio />;
}
